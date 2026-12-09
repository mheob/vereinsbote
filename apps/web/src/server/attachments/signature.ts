/* oxlint-disable no-magic-numbers -- the numbers are the specification of the three file signatures */
/*
 * What an attachment really is, and the name the recipients see. No server imports. The type
 * comes from the first bytes of the file, never from its name or from what the browser reports.
 */
import type { StoredAttachmentType } from '@/server/sending/transport';

const MAX_NAME_LENGTH = 200;
const FALLBACK_NAME = 'Anhang';

const PDF = [37, 80, 68, 70, 45];
const JPEG = [255, 216, 255];
const PNG = [137, 80, 78, 71];

const EXTENSIONS: Readonly<Record<StoredAttachmentType, string>> = {
	'application/pdf': 'pdf',
	'application/xml': 'xml',
	'image/jpeg': 'jpg',
	'image/png': 'png',
};
/** Extensions the file name may carry; the one that fits the type replaces any of them. */
const KNOWN_EXTENSION = /\.(?:pdf|jpe?g|png|xml)$/iu;

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
	return signature.every((byte, index) => bytes[index] === byte);
}

const NO_XML = { xml: false } as const;
const DOCUMENT_TYPE = /<!doctype/iu;
/** A C0 control character but tab, CR and LF: UTF-16 text read as UTF-8 is full of NULs. */
// oxlint-disable-next-line no-control-regex -- the control characters are what is refused
const CONTROL = /[\u0000-\u0008\v\f\u000E-\u001F]/u;
/** The start of an XML declaration: `<?xml` and white space (not `<?xml-stylesheet`). */
const DECLARATION = /^<\?xml[\t\n\r ]/u;
const DECLARATION_END = '?>';
const ENCODING_NAME = /encoding/iu;
/** A declared encoding in quotes, e.g. ` encoding="UTF-8"`. */
const ENCODING = /[\t\n\r ]encoding[\t\n\r ]*=[\t\n\r ]*(?:"(?<double>[^"]*)"|'(?<single>[^']*)')/u;
/** The one encoding a declaration may name, in any case. */
const UTF_8 = /^utf-8$/iu;

function decodeUtf8(bytes: Uint8Array): string | null {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return null;
	}
}

/**
 * Whether a document starts with an XML declaration that names an encoding other than UTF-8, or
 * names one in a way this check cannot read. No declaration, or one without an encoding, means
 * UTF-8.
 *
 * @param body The text without a byte order mark and leading white space.
 * @returns True when a reader could take the bytes for another encoding.
 */
function declaresOtherEncoding(body: string): boolean {
	if (!DECLARATION.test(body)) return false;
	const end = body.indexOf(DECLARATION_END);
	const declaration = end === -1 ? body : body.slice(0, end);
	if (!ENCODING_NAME.test(declaration)) return false;
	const groups = ENCODING.exec(declaration)?.groups;
	return !UTF_8.test(groups?.double ?? groups?.single ?? '');
}

/**
 * Decodes an XML file as the club may attach it and the invoice flow reads it: valid UTF-8 (a
 * byte order mark is dropped) without a C0 control character but tab, CR and LF, so no UTF-16,
 * whose readers would find a document type declaration this check cannot see; and no XML
 * declaration of another encoding, as UTF-7 can spell `<!DOCTYPE` as `+ADw-!DOCTYPE`. The
 * server's signature check and the browser's invoice reader share it, so the browser never reads
 * values from a file the server refuses. Browser-safe: this module has no server imports.
 *
 * @param bytes The file, or the file embedded in a PDF.
 * @returns The text, or null when the bytes are no such XML text.
 */
function decodeXmlText(bytes: Uint8Array): string | null {
	const text = decodeUtf8(bytes);
	if (text === null || CONTROL.test(text)) return null;
	// `trimStart` drops a byte order mark the decoder left, and white space.
	return declaresOtherEncoding(text.trimStart()) ? null : text;
}

/**
 * Whether the bytes are an XML document the club may attach: a text `decodeXmlText` gives, then
 * optional white space and `<?xml` or `<`, and no document type declaration anywhere (no
 * entities to expand in the recipient's reader).
 *
 * @param bytes The content.
 * @returns Whether it is such an XML document.
 */
function isXml(bytes: Uint8Array): boolean {
	const body = decodeXmlText(bytes)?.trimStart() ?? '';
	return body.startsWith('<') && !DOCUMENT_TYPE.test(body);
}

/**
 * Reads the type of a file from its signature.
 *
 * @param bytes The content.
 * @param options With `xml` a well-formed looking XML document counts too (only invoice occasions).
 * @param options.xml Whether XML is accepted.
 * @returns The type, or null for anything but PDF, JPEG, PNG and, if asked for, XML.
 */
function sniffAttachmentType(
	bytes: Uint8Array,
	options: Readonly<{ xml: boolean }> = NO_XML,
): StoredAttachmentType | null {
	if (startsWith(bytes, PDF)) return 'application/pdf';
	if (startsWith(bytes, JPEG)) return 'image/jpeg';
	if (startsWith(bytes, PNG)) return 'image/png';
	if (options.xml && isXml(bytes)) return 'application/xml';
	return null;
}

/**
 * Reduces a reported file name to one a mail can carry: the last path segment, without control
 * characters and the characters that file systems and headers dislike, with the extension of the
 * sniffed type, at most 200 characters, valid Unicode. Umlauts stay.
 *
 * @param name The name the browser reported.
 * @param type The sniffed type.
 * @returns The name.
 */
function safeFileName(name: string, type: StoredAttachmentType): string {
	const base = name.split(/[/\\]/u).pop() ?? '';
	const cleaned = base
		// oxlint-disable-next-line no-control-regex -- removing the control characters is the point
		.replaceAll(/[\u0000-\u001F\u007F"*:<>?|]/gu, '')
		.replaceAll(/\s+/gu, ' ')
		.trim()
		.replace(KNOWN_EXTENSION, '')
		.replace(/^\.+/u, '')
		.trim();
	const extension = `.${EXTENSIONS[type]}`;
	const room = MAX_NAME_LENGTH - extension.length;
	const stem = cleaned.slice(0, room).toWellFormed().trim();
	return `${stem === '' ? FALLBACK_NAME : stem}${extension}`;
}

export { decodeXmlText, safeFileName, sniffAttachmentType };
