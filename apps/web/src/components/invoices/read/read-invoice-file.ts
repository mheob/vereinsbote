/*
 * Reads a dropped file of the invoice flow in the browser (Design 8.2): an XML file directly, a
 * PDF through the XML embedded in it (ZUGFeRD 2.x / Factur-X). A file that cannot be read stays an
 * invoice with values typed by hand; the reason says why.
 */
import { decodeXmlText } from '@/server/attachments/signature';
import { MAX_INVOICE_XML_READ_BYTES } from '@/server/invoices/limits';

import type { ReadInvoice, XmlParser, XmlReadFailure } from './invoice-xml';
import { readInvoiceXml } from './invoice-xml';
import type { DroppedFile } from './pairing';
import { embeddedInvoiceXml } from './zugferd';

/** What a file gave: the values and where they came from, or why there are none. */
type FileReading =
	| { readonly ok: true; readonly invoice: ReadInvoice; readonly source: 'xml' | 'embedded' }
	| { readonly ok: false; readonly reason: XmlReadFailure | 'noXml' };

/**
 * Reads the XML text of a file.
 *
 * @param file The file and its sniffed type.
 * @returns The text and where it came from, or why there is none.
 */
async function xmlOf(
	file: Readonly<{ bytes: Uint8Array; type: DroppedFile['type'] }>,
): Promise<
	| { ok: true; source: 'xml' | 'embedded'; xml: string }
	| { ok: false; reason: 'noXml' | 'tooLarge' | 'unreadable' }
> {
	if (file.type === 'application/pdf') {
		const embedded = await embeddedInvoiceXml(file.bytes);
		return embedded.ok ? { ok: true, source: 'embedded', xml: embedded.xml } : embedded;
	}
	// Not decoded at all when too large; `readInvoiceXml` checks the text again.
	if (file.bytes.byteLength > MAX_INVOICE_XML_READ_BYTES) return { ok: false, reason: 'tooLarge' };
	const xml = decodeXmlText(file.bytes);
	return xml === null ? { ok: false, reason: 'unreadable' } : { ok: true, source: 'xml', xml };
}

/**
 * Reads the values of an invoice from a file.
 *
 * @param file The file's bytes and its type (sniffed from the content, never from the name).
 * @param parser The XML parser: the browser's `DOMParser`.
 * @returns The values and their source, or why the file gave none.
 */
async function readInvoiceFile(
	file: Readonly<{ bytes: Uint8Array; type: DroppedFile['type'] }>,
	parser: Readonly<XmlParser>,
): Promise<FileReading> {
	const text = await xmlOf(file);
	if (!text.ok) return text;
	const read = readInvoiceXml(text.xml, parser);
	return read.ok ? { invoice: read.invoice, ok: true, source: text.source } : read;
}

export { readInvoiceFile };
export type { FileReading };
