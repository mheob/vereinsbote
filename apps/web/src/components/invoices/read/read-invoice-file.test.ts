import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom';
import { describe, expect, it } from 'vite-plus/test';

import { MAX_INVOICE_XML_READ_BYTES } from '@/server/invoices/limits';

import type { XmlParser } from './invoice-xml';
import { readInvoiceFile } from './read-invoice-file';
import { buildZugferdPdf, ciiInvoiceXml, ublInvoiceXml } from './testing';

/** xmldom as strict as the browser: an error stops the parse, as a `parsererror` would. */
const parser: XmlParser = new DOMParser({ onError: onErrorStopParsing });

function xmlFile(bytes: Uint8Array): { bytes: Uint8Array; type: 'application/xml' } {
	return { bytes, type: 'application/xml' };
}

function pdfFile(bytes: Uint8Array): { bytes: Uint8Array; type: 'application/pdf' } {
	return { bytes, type: 'application/pdf' };
}

function encoded(text: string, encoding: 'latin1' | 'utf16le' | 'utf8' = 'utf8'): Uint8Array {
	return Uint8Array.from(Buffer.from(text, encoding));
}

describe(readInvoiceFile, () => {
	it('reads an XML file', async () => {
		const file = xmlFile(encoded(ublInvoiceXml({ number: 'RE-9' })));

		await expect(readInvoiceFile(file, parser)).resolves.toMatchObject({
			invoice: { number: 'RE-9', root: 'ublInvoice' },
			ok: true,
			source: 'xml',
		});
	});

	it('reads an XML file with a byte order mark', async () => {
		const file = xmlFile(encoded(`\uFEFF${ciiInvoiceXml({ number: 'RE-10' })}`));

		await expect(readInvoiceFile(file, parser)).resolves.toMatchObject({
			invoice: { number: 'RE-10' },
			ok: true,
			source: 'xml',
		});
	});

	it('reads the XML embedded in a PDF', async () => {
		const file = pdfFile(buildZugferdPdf(ciiInvoiceXml({ number: 'RE-11' }), { compress: true }));

		await expect(readInvoiceFile(file, parser)).resolves.toMatchObject({
			invoice: { number: 'RE-11', root: 'cii' },
			ok: true,
			source: 'embedded',
		});
	});

	it('finds no XML in a PDF without one', async () => {
		const file = pdfFile(buildZugferdPdf(null));

		await expect(readInvoiceFile(file, parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'noXml',
		});
	});

	it('cannot read a broken PDF', async () => {
		const file = pdfFile(buildZugferdPdf(ciiInvoiceXml()).slice(0, 200));

		await expect(readInvoiceFile(file, parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('says an embedded XML that is no invoice is not one', async () => {
		const file = pdfFile(
			buildZugferdPdf('<?xml version="1.0" encoding="UTF-8"?><weather><day/></weather>'),
		);

		await expect(readInvoiceFile(file, parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'notInvoice',
		});
	});

	it('refuses an embedded XML with a document type declaration', async () => {
		const xml = ciiInvoiceXml().replace('?>', '?>\n<!DOCTYPE rsm:CrossIndustryInvoice>');
		const file = pdfFile(buildZugferdPdf(xml));

		await expect(readInvoiceFile(file, parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'doctype',
		});
	});

	it('refuses an XML file above 1 MiB before decoding it', async () => {
		const file = xmlFile(encoded(`<a>${' '.repeat(MAX_INVOICE_XML_READ_BYTES)}`));

		await expect(readInvoiceFile(file, parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'tooLarge',
		});
	});

	it.each([
		['UTF-16', encoded(ciiInvoiceXml(), 'utf16le')],
		['UTF-16 with a byte order mark', encoded(`\uFEFF${ciiInvoiceXml()}`, 'utf16le')],
		['invalid UTF-8', encoded('<a>\u00C3(</a>', 'latin1')],
		['a control character', encoded(ciiInvoiceXml({ buyerName: 'Muster\u0007GmbH' }))],
		['a declared UTF-7', encoded(ciiInvoiceXml().replace('encoding="UTF-8"', 'encoding="UTF-7"'))],
	])('cannot read an XML file the server refuses on upload: %s', async (_, bytes) => {
		await expect(readInvoiceFile(xmlFile(bytes), parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('keeps tab, carriage return and line feed', async () => {
		const xml = ciiInvoiceXml({ buyerName: 'Muster\tMetallbau' }).replaceAll('\n', '\r\n');
		const file = xmlFile(encoded(xml));

		await expect(readInvoiceFile(file, parser)).resolves.toMatchObject({
			invoice: { buyerName: 'Muster Metallbau' },
			ok: true,
		});
	});

	it.each([
		['uncompressed', buildZugferdPdf(ciiInvoiceXml())],
		['compressed', buildZugferdPdf(ciiInvoiceXml(), { compress: true })],
	])('cannot read a PDF that came as XML: %s', async (_, pdf) => {
		await expect(readInvoiceFile(xmlFile(pdf), parser)).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});
});
