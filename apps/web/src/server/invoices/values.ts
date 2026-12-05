/*
 * The values of the invoice placeholders (`invoice.*`, Design 9) of a mail. Browser-safe: the
 * editor's preview fills in the sample invoice, the sending the values the flow confirmed. Mails to
 * contacts are German, so the dates read like the occasion date („12. März 2027“) and the amount
 * German with its currency behind it („1.234,56 €“), whatever the language of the page.
 */
import { longGermanDate } from '@/server/date-rules/values';

import type { InvoiceValuesInput } from './limits';
import { DEFAULT_CURRENCY } from './limits';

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

/** Keeps the number and its currency on one line. */
const NO_BREAK_SPACE = ' ';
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

export { formatInvoiceAmount, INVOICE_KEYS, invoiceValues, SAMPLE_INVOICE };
