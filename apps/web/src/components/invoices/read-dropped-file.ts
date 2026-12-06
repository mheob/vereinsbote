/*
 * Reads a file of the invoice flow in the browser (Design 8.2). The reader and the PDF library it
 * loads come by `import()` when a file is read, so they stay out of the page bundle; the production
 * server build drops the import (`import.meta.env.SSR && import.meta.env.PROD` is a constant
 * there). Whatever goes wrong — the import, the parser, the file — the invoice says „Datei nicht
 * lesbar“: a reading never rejects.
 */
import type { XmlParser } from './read/invoice-xml';
import type { DroppedFile } from './read/pairing';
import type { FileReading } from './read/read-invoice-file';

/** What a reading that failed in an unexpected way gives. */
const UNREADABLE: FileReading = { ok: false, reason: 'unreadable' };

/**
 * Reads the values of an invoice from a file.
 *
 * @param bytes The file's bytes.
 * @param type Its type as the server sniffed it.
 * @param parser The XML parser; the browser's `DOMParser` when none is given (tests give one).
 * @returns The reading; `unreadable` when the reader could not be loaded or failed.
 */
async function readDroppedFile(
	bytes: Uint8Array,
	type: DroppedFile['type'],
	parser?: Readonly<XmlParser>,
): Promise<FileReading> {
	try {
		if (import.meta.env.SSR && import.meta.env.PROD) throw new Error('browser only');
		const { readInvoiceFile } = await import('./read/read-invoice-file');
		// Made inside `try`: a runtime without `DOMParser` gives „Datei nicht lesbar“.
		return await readInvoiceFile({ bytes, type }, parser ?? new DOMParser());
	} catch {
		return UNREADABLE;
	}
}

export { readDroppedFile };
