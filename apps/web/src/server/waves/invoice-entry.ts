/*
 * What the wave preparer reads of an entry of an invoice wave (Design 8.5, 8.7): the values of its
 * row and its partner with the current invoice address.
 */
import { eq } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { invoiceEntries } from '@/server/db/schema';
import type { InvoiceRecipient } from '@/server/invoices/recipient';
import { invoiceRecipients } from '@/server/invoices/recipient';
import { invoiceValues } from '@/server/invoices/values';
import type { ClaimedEntry, PreparedMail } from '@/server/sending/outbox';
import type { MailAttachment } from '@/server/sending/transport';
import type { ObjectStorage } from '@/server/storage/storage';

import type { ContactRow } from './recipients';
import { entryFiles } from './wave-files';

/**
 * The invoice values of an entry, from its row.
 *
 * @param db The database.
 * @param entryId The outbox entry.
 * @returns The values by placeholder key; null when the entry has no row.
 */
async function invoiceValuesOfEntry(db: Db, entryId: string): Promise<Map<string, string> | null> {
	const [row] = await db
		.select({
			amount: invoiceEntries.amount,
			currency: invoiceEntries.currency,
			date: invoiceEntries.invoiceDate,
			dueDate: invoiceEntries.dueDate,
			note: invoiceEntries.note,
			number: invoiceEntries.number,
		})
		.from(invoiceEntries)
		.where(eq(invoiceEntries.entryId, entryId));
	return row === undefined ? null : invoiceValues(row);
}

/**
 * The partner with the current invoice address and block, or none when it is gone or no partner.
 *
 * @param db The database.
 * @param contactId The contact the confirmation recorded; null once it was deleted.
 * @returns The partner, or undefined.
 */
async function partnerOf(db: Db, contactId: string | null): Promise<InvoiceRecipient | undefined> {
	if (contactId === null) return undefined;
	const found = await invoiceRecipients(db, [contactId]);
	return found.get(contactId);
}

/** What an entry of an invoice wave needs besides the wave's setup. */
interface InvoiceTarget {
	readonly address: string;
	readonly contact: ContactRow;
	/** The invoice values of the entry's row. */
	readonly own: ReadonlyMap<string, string>;
	readonly files: readonly MailAttachment[];
}

/**
 * Reads an entry of an invoice wave: its row of values, its partner's current invoice address and
 * its own files. The contact is checked again: deleted, suppressed, without an address or with the
 * invoice address marked invalid skips the entry; opt-outs never do.
 *
 * @param db The database.
 * @param entry The entry.
 * @param storage The object storage.
 * @param firstContactId Reads the id of the entry's first recorded contact (null for none).
 * @returns What the mail is made of, a skip or a failure.
 */
// oxlint-disable-next-line max-params -- the database, the entry, the storage and the contact
async function invoiceTarget(
	db: Db,
	entry: Readonly<ClaimedEntry>,
	storage: ObjectStorage | null,
	firstContactId: () => Promise<string | null>,
): Promise<InvoiceTarget | PreparedMail> {
	const own = await invoiceValuesOfEntry(db, entry.id);
	if (own === null) return { code: 'invoiceGone', kind: 'fail' };
	const partner = await partnerOf(db, await firstContactId());
	if (partner === undefined) return { kind: 'skip', reason: 'deleted' };
	const { address, block, contact } = partner;
	if (block !== null || address === null) return { kind: 'skip', reason: block ?? 'noEmail' };
	const files = await entryFiles(db, entry.id, storage);
	if (files === null) return { code: 'attachmentMissing', kind: 'fail' };
	return { address, contact, files, own };
}

export { invoiceTarget, invoiceValuesOfEntry, partnerOf };
export type { InvoiceTarget };
