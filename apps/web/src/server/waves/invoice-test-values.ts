/*
 * The invoice side of a test mail (Design 8.6): the values of the invoice, the partner it goes to
 * and the check of its files. It is its own module because it needs the invoice modules
 * (`invoices/confirm`, `invoices/values`), which the other test mail code does not know; the
 * generic test mail in `test-mail.ts` and `test-mail-content.ts` stays free of them.
 */
import { ContactNotFoundError } from '@/server/contacts/errors';
import type { Db } from '@/server/db/client';
import { filesFit } from '@/server/invoices/confirm';
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import { invalidValueKeys, invoiceValues } from '@/server/invoices/values';

import { partnerOf } from './invoice-entry';
import type { WaveAttachment } from './waves';

/**
 * The values of the contact an invoice test mail is for: its preview values and the invoice's.
 *
 * @param db The database.
 * @param contactId The contact; a partner.
 * @param invoice The invoice values.
 * @returns The invoice values by placeholder key.
 * @throws {ContactNotFoundError} When the contact is gone or no partner.
 */
async function invoiceOfContact(
	db: Db,
	contactId: string,
	invoice: Readonly<InvoiceValuesInput> | undefined,
): Promise<Map<string, string>> {
	const partner = await partnerOf(db, contactId);
	if (invoice === undefined || partner === undefined) throw new ContactNotFoundError();
	return invoiceValues(invoice);
}

/**
 * The invoice values of a test mail that are invalid, by placeholder key.
 *
 * @param invoice The values; none for an occasion that is no invoice occasion.
 * @returns The keys; none when the values are fit.
 */
function invalidTestValues(invoice: Readonly<InvoiceValuesInput> | undefined): string[] {
	return invoice === undefined ? [] : invalidValueKeys(invoice);
}

/**
 * Whether the files of an invoice's test mail are fit: none, or the user's own, PDF or XML, one of
 * each type at most (Design 8.6, ruling R10: the rule a confirmation applies).
 *
 * @param files The free files the test mail names.
 * @param userId Who tests.
 * @returns True when fit.
 */
function testFilesFit(files: readonly WaveAttachment[], userId: string): boolean {
	return files.length === 0 || filesFit(files, userId);
}

export { invalidTestValues, invoiceOfContact, testFilesFit };
