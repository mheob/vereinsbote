/*
 * The limits and presets of invoices and credit notes (Design 8). A module without imports, so that
 * browser code (the flow's forms, the mail preview) can use it.
 */

/** The kinds of document an invoice occasion sends: invoices, or credit notes. */
const DOCUMENT_TYPES = ['invoice', 'creditNote'] as const;
type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** The most invoices one run of the flow confirms. */
const MAX_INVOICES_PER_RUN = 10;
/** The most characters of an invoice number. */
const MAX_INVOICE_NUMBER_LENGTH = 100;
/** The most characters of the personal note. */
const MAX_INVOICE_NOTE_LENGTH = 1000;
/** The most bytes of an XML invoice the browser reads (UTF-8). */
const MAX_INVOICE_XML_READ_BYTES = 1_048_576;
/** The most free files of an invoice occasion per user. */
const INVOICE_MAX_FREE_FILES = 20;
/** The most bytes of the free files of an invoice occasion per user (40 MiB). */
const INVOICE_MAX_FREE_BYTES = 41_943_040;
/** The longest buyer identifier of a file the partner suggestion looks at. */
const MAX_BUYER_ID_LENGTH = 200;
/** The longest buyer e-mail of a file the partner suggestion looks at. */
const MAX_BUYER_EMAIL_LENGTH = 320;
/** The currency of an amount unless the file or the user names another. */
const DEFAULT_CURRENCY = 'EUR';

/** Up to twelve digits, a point and up to two decimals. */
const AMOUNT = /^\d{1,12}(?:\.\d{1,2})?$/u;
/** An ISO 4217 code. */
const CURRENCY = /^[A-Z]{3}$/u;

/** The values of one invoice as the flow confirms them. */
interface InvoiceValuesInput {
	readonly number: string;
	/** `YYYY-MM-DD`; null when not set. */
	readonly date: string | null;
	/** `YYYY-MM-DD`; null when not set. */
	readonly dueDate: string | null;
	/** With a point and up to two decimals, e.g. `1234.56`; null when not set. */
	readonly amount: string | null;
	/** An ISO 4217 code; null when no amount is set. */
	readonly currency: string | null;
	/** The personal note; `''` for none. */
	readonly note: string;
}

/**
 * Whether a text is an amount of an invoice: a decimal number with a point, up to twelve digits
 * before it and up to two after it, greater than zero.
 *
 * @param text The text.
 * @returns True for e.g. `1234.56`, false for `0`, `1,5`, `1.234` or `1e3`.
 */
function isAmount(text: string): boolean {
	return AMOUNT.test(text) && Number(text) > 0;
}

/**
 * Whether a text is a currency code.
 *
 * @param text The text.
 * @returns True for three capital letters, e.g. `EUR`.
 */
function isCurrency(text: string): boolean {
	return CURRENCY.test(text);
}

export {
	DEFAULT_CURRENCY,
	DOCUMENT_TYPES,
	INVOICE_MAX_FREE_BYTES,
	INVOICE_MAX_FREE_FILES,
	isAmount,
	isCurrency,
	MAX_BUYER_EMAIL_LENGTH,
	MAX_BUYER_ID_LENGTH,
	MAX_INVOICE_NOTE_LENGTH,
	MAX_INVOICE_NUMBER_LENGTH,
	MAX_INVOICE_XML_READ_BYTES,
	MAX_INVOICES_PER_RUN,
};
export type { DocumentType, InvoiceValuesInput };
