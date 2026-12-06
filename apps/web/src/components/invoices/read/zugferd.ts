/*
 * Finds the XML embedded in a ZUGFeRD 2.x / Factur-X PDF (the catalog's `/Names /EmbeddedFiles`),
 * in the browser. `unpdf` (pdf.js built to run without a Worker) loads with `import()` on the first
 * PDF, so it stays out of the page bundle; the production server build drops the import
 * (`import.meta.env.SSR && import.meta.env.PROD` is a constant there, the unit tests run with
 * `PROD` false): the CI bundle check wants no PDF library in the server bundle. pdf.js gets
 * `useWasm: false`: the CSP has no `wasm-unsafe-eval`, and the flow reads no images or fonts.
 */
import type { PDFDocumentProxy } from 'unpdf/pdfjs';

import { decodeXmlBytes } from './invoice-xml';

/** The names ZUGFeRD 2.x, Factur-X and XRechnung give the embedded invoice, in this order. */
const EMBEDDED_XML_NAMES = ['factur-x.xml', 'zugferd-invoice.xml', 'xrechnung.xml'] as const;

/** A file embedded in a PDF. */
interface Attachment {
	/** Its key in the name tree, by which pdf.js gives its content. */
	readonly id: string;
	/** Its file name without a path. */
	readonly name: string;
}

type EmbeddedXml = { ok: true; xml: string } | { ok: false; reason: 'noXml' | 'unreadable' };

/** pdf.js says only what it reports as errors. */
const ERRORS_ONLY = 0;

/**
 * Picks the embedded invoice among the files of a PDF: a file with one of the known names first
 * (in the order of `EMBEDDED_XML_NAMES`, whatever its case), else the first `.xml` file.
 *
 * @param attachments The files in the order of the PDF.
 * @returns The file, or null when none is XML.
 */
function chooseXmlAttachment(attachments: readonly Attachment[]): Attachment | null {
	const lowerName = (attachment: Attachment): string => attachment.name.toLowerCase();
	for (const known of EMBEDDED_XML_NAMES) {
		const found = attachments.find((attachment) => lowerName(attachment) === known);
		if (found !== undefined) return found;
	}
	return attachments.find((attachment) => lowerName(attachment).endsWith('.xml')) ?? null;
}

/**
 * Takes the embedded invoice out of an opened PDF.
 *
 * @param document The PDF.
 * @returns The XML, or why there is none.
 */
async function xmlOfDocument(
	document: Readonly<Pick<PDFDocumentProxy, 'getAttachmentContent' | 'getAttachments'>>,
): Promise<EmbeddedXml> {
	const attachments = [...((await document.getAttachments()) ?? [])].map(([id, { filename }]) => ({
		id,
		name: filename,
	}));
	const chosen = chooseXmlAttachment(attachments);
	if (chosen === null) return { ok: false, reason: 'noXml' };
	const content = await document.getAttachmentContent(chosen.id);
	const xml = content === null ? null : decodeXmlBytes(content);
	return xml === null ? { ok: false, reason: 'unreadable' } : { ok: true, xml };
}

/**
 * Finds the XML embedded in a PDF. Its size is checked by `readInvoiceXml`.
 *
 * @param bytes The PDF; they stay usable (pdf.js gets a copy, as it takes over its buffer).
 * @returns The XML, `noXml` for a PDF without an XML file, `unreadable` for a broken PDF or an
 *   embedded file the server would refuse as XML (`decodeXmlBytes`).
 */
async function embeddedInvoiceXml(bytes: Uint8Array): Promise<EmbeddedXml> {
	if (import.meta.env.SSR && import.meta.env.PROD) throw new Error('browser only');
	// A library that fails to load is no fault of the file, so that error is not caught here.
	const { getResolvedPDFJS } = await import('unpdf');
	const { getDocument } = await getResolvedPDFJS();
	// Not unpdf's `getDocumentProxy`: it compiles a WebAssembly module to see whether it may, which
	// the CSP reports as a violation.
	const task = getDocument({ data: new Uint8Array(bytes), useWasm: false, verbosity: ERRORS_ONLY });
	try {
		return await xmlOfDocument(await task.promise);
	} catch {
		return { ok: false, reason: 'unreadable' };
	} finally {
		await task.destroy();
	}
}

export { chooseXmlAttachment, EMBEDDED_XML_NAMES, embeddedInvoiceXml };
export type { Attachment, EmbeddedXml };
