/*
 * Whether a read document is an invoice or a credit note (Design 6.1), and whether it fits the
 * document type of an occasion. A module without imports but `limits.ts`, so that the browser (the
 * flow reads the files there) and the server can use it.
 */
import type { DocumentType } from './limits';

/** What a read document is: an invoice or a credit note. */
type DocumentKind = 'invoice' | 'creditNote';

/** What decides the kind of a read document (`ReadInvoice` of the browser's reader). */
interface DocumentFacts {
	/** The root element: a UBL invoice, a UBL credit note or a CII document. */
	readonly root: 'ublInvoice' | 'ublCreditNote' | 'cii';
	/** BT-3, e.g. `380` (invoice) or `381` (credit note); null when not read. */
	readonly typeCode: string | null;
	/** BT-115 as a decimal with a point, may be negative; null when not read. */
	readonly payable: string | null;
}

/** The type code of a credit note (UNTDID 1001). */
const CREDIT_NOTE_TYPE_CODE = '381';

/**
 * The kind of a read document: a credit note is a UBL `CreditNote`, a CII document with the type
 * code 381 or a document whose payable amount is below zero (some programs write a correction as an
 * invoice with a negative amount); every other document is an invoice.
 *
 * @param read What was read from the document.
 * @returns `creditNote` or `invoice`.
 */
function documentKindOf(read: Readonly<DocumentFacts>): DocumentKind {
	if (read.root === 'ublCreditNote') return 'creditNote';
	if (read.root === 'cii' && read.typeCode === CREDIT_NOTE_TYPE_CODE) return 'creditNote';
	if (read.payable !== null && Number(read.payable) < 0) return 'creditNote';
	return 'invoice';
}

/**
 * Whether a document of a kind may go out through an occasion of a document type: invoices through
 * an occasion for invoices, credit notes through one for credit notes.
 *
 * @param type The occasion's document type.
 * @param kind The document's kind.
 * @returns True when they are the same.
 */
function fitsDocumentType(type: DocumentType, kind: DocumentKind): boolean {
	return type === kind;
}

/**
 * The amount without its sign: a credit note says „wir schreiben … gut“, never a minus.
 *
 * @param payable A decimal with a point, e.g. `-12.50`.
 * @returns The decimal without a leading `-` or `+`, e.g. `12.50`.
 */
function unsignedAmount(payable: string): string {
	return payable.replace(/^[+-]/u, '');
}

export { documentKindOf, fitsDocumentType, unsignedAmount };
export type { DocumentFacts, DocumentKind };
