/*
 * Which value fields of an invoice show an error at the field: a value that is there but invalid,
 * as `invalidValueKeys` judges it (the server's check). An empty field shows none; the invoice
 * says what is missing. The amount and the currency judge their own text.
 */
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import { INVOICE_KEYS, invalidValueKeys } from '@/server/invoices/values';

/** Whether the field of the number, the date and the due date shows its error. */
interface ValueFieldErrors {
	readonly number: boolean;
	readonly date: boolean;
	readonly dueDate: boolean;
}

/**
 * The errors of the number and date fields.
 *
 * @param values The values of the invoice.
 * @returns Which fields show their error.
 */
function valueFieldErrors(values: Readonly<InvoiceValuesInput>): ValueFieldErrors {
	const invalid = new Set(invalidValueKeys(values));
	return {
		date: invalid.has(INVOICE_KEYS.date),
		dueDate: invalid.has(INVOICE_KEYS.dueDate),
		number: values.number !== '' && invalid.has(INVOICE_KEYS.number),
	};
}

export { valueFieldErrors };
export type { ValueFieldErrors };
