import type { InvoiceValuesInput } from '@/server/invoices/limits';
import { invalidValueKeys } from '@/server/invoices/values';
import type { SendTestMailResult } from '@/server/waves/failures';

/** The refusal of a test mail because of invalid values. */
type ValuesRefusal = Extract<SendTestMailResult, { failure: 'refused' }>;

/**
 * Checks the values of an invoice before its test mail goes to the server, as the server checks
 * them (`invalidValueKeys`). Every bound of the request's schema (`testMailRequest`) is looser than
 * or equal to these checks, so a value the schema would refuse is refused here first, by name, not
 * as a generic failure of the request.
 *
 * @param values The values as they would be sent (`itemValues`).
 * @returns The refusal the server would give, or null when the values are valid.
 */
function valuesRefusal(values: Readonly<InvoiceValuesInput>): ValuesRefusal | null {
	const keys = invalidValueKeys(values);
	return keys.length === 0 ? null : { failure: 'refused', keys, ok: false, reason: 'values' };
}

export { valuesRefusal };
