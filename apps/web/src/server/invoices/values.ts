/*
 * The values of the invoice placeholders (`invoice.*`, Design 9) of a mail. Browser-safe: the
 * editor's preview fills in the sample invoice, the sending the values the flow confirmed. The
 * checks of the values live here too, so that the flow's page checks them as the server does. Mails
 * to contacts are German, so the dates read like the occasion date („12. März 2027“) and the amount
 * German with its currency behind it („1.234,56 €“), whatever the language of the page.
 */
import { parseCalendarDate } from '@/server/contacts/calendar';
import { longGermanDate } from '@/server/date-rules/values';

import type { InvoiceValuesInput } from './limits';
import {
	DEFAULT_CURRENCY,
	isAmount,
	isCurrency,
	MAX_INVOICE_NOTE_LENGTH,
	MAX_INVOICE_NUMBER_LENGTH,
} from './limits';

/** The placeholder keys of the invoice values (the group `invoice` of the registry). */
const INVOICE_KEYS = {
	amount: 'invoice.amount',
	date: 'invoice.date',
	dueDate: 'invoice.dueDate',
	note: 'invoice.note',
	number: 'invoice.number',
} as const;

/** The invoice the editor's preview shows. */
const SAMPLE_INVOICE: InvoiceValuesInput = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-03-26',
	note: 'Vielen Dank für eure Unterstützung beim Sommerfest!',
	number: 'RE-2027-0042',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
/** A control character: none in the number, none but tab, CR and LF in the note. */
const CONTROL_CHARACTER = /\p{Cc}/u;
const NOTE_CONTROL_CHARACTER = /(?![\t\n\r])\p{Cc}/u;

/**
 * Whether an invoice number is one an invoice can have: not blank, at most
 * `MAX_INVOICE_NUMBER_LENGTH` characters and without a control character.
 *
 * @param number The number as typed or read.
 * @returns Whether it is valid.
 */
function isInvoiceNumber(number: string): boolean {
	return (
		number.trim() !== '' &&
		number.length <= MAX_INVOICE_NUMBER_LENGTH &&
		!CONTROL_CHARACTER.test(number)
	);
}

/** Keeps the number and its currency on one line. */
const NO_BREAK_SPACE = '\u00A0';
const AMOUNT_FORMAT = new Intl.NumberFormat('de-DE', {
	maximumFractionDigits: 2,
	minimumFractionDigits: 2,
});

/**
 * An amount as a mail shows it: German, with two decimals and the currency behind it, the euro as
 * „€“, any other currency by its code.
 *
 * @param amount The amount with a point (`isAmount`), e.g. `1234.56`.
 * @param currency The ISO 4217 code.
 * @returns E.g. „1.234,56 €“ or „0,50 USD“, with a no-break space.
 */
function formatInvoiceAmount(amount: string, currency: string): string {
	const unit = currency === DEFAULT_CURRENCY ? '€' : currency;
	return `${AMOUNT_FORMAT.format(Number(amount))}${NO_BREAK_SPACE}${unit}`;
}

/**
 * The values of the invoice placeholders: only those that are set, the note always (its slot is
 * never required, and an empty note leaves out its paragraph).
 *
 * @param values The values of one invoice.
 * @returns The values by placeholder key.
 */
function invoiceValues(values: Readonly<InvoiceValuesInput>): Map<string, string> {
	const result = new Map<string, string>();
	if (values.number !== '') result.set(INVOICE_KEYS.number, values.number);
	if (values.date !== null) result.set(INVOICE_KEYS.date, longGermanDate(values.date));
	if (values.dueDate !== null) result.set(INVOICE_KEYS.dueDate, longGermanDate(values.dueDate));
	if (values.amount !== null) {
		const amount = formatInvoiceAmount(values.amount, values.currency ?? DEFAULT_CURRENCY);
		result.set(INVOICE_KEYS.amount, amount);
	}
	result.set(INVOICE_KEYS.note, values.note);
	return result;
}

/**
 * Whether a text is a calendar date in the form `YYYY-MM-DD`.
 *
 * @param text The text.
 * @returns True for an existing day.
 */
function isIsoDate(text: string): boolean {
	return ISO_DATE.test(text) && parseCalendarDate(text).ok;
}

/**
 * The keys of the values that are invalid.
 *
 * @param values The values of one invoice.
 * @param values.amount The amount.
 * @param values.currency The currency.
 * @param values.date The invoice date.
 * @param values.dueDate The due date.
 * @param values.note The note.
 * @param values.number The invoice number.
 * @returns The keys; `invoice.currency` for a currency that is no code or has no amount. A control
 *   character (`\p{Cc}`) makes the number invalid, and the note unless it is a tab, CR or LF: the
 *   `text` columns refuse a NUL, and the others have no place in a mail.
 */
function invalidValueKeys({
	amount,
	currency,
	date,
	dueDate,
	note,
	number,
}: Readonly<InvoiceValuesInput>): string[] {
	const tests: readonly (readonly [string, boolean])[] = [
		[INVOICE_KEYS.number, !isInvoiceNumber(number)],
		[INVOICE_KEYS.date, date !== null && !isIsoDate(date)],
		[INVOICE_KEYS.dueDate, dueDate !== null && !isIsoDate(dueDate)],
		[INVOICE_KEYS.amount, amount !== null && !isAmount(amount)],
		[
			'invoice.currency',
			(amount === null) !== (currency === null) || (currency !== null && !isCurrency(currency)),
		],
		[INVOICE_KEYS.note, note.length > MAX_INVOICE_NOTE_LENGTH || NOTE_CONTROL_CHARACTER.test(note)],
	];
	return tests.filter(([, bad]) => bad).map(([key]) => key);
}

export {
	formatInvoiceAmount,
	INVOICE_KEYS,
	invalidValueKeys,
	invoiceValues,
	isInvoiceNumber,
	SAMPLE_INVOICE,
};
