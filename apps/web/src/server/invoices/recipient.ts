/*
 * The recipients of invoices (Design 6.2, plan decision 9): partners by id, each with the address
 * the invoice goes to and why it may not. No rights check: the callers check (`invoiceOccasion`).
 * Opt-outs of the area or of the occasion do not count: an invoice is no circular.
 */

import { and, eq, inArray, sql } from 'drizzle-orm';

import { suppressionOfContact } from '@/server/contacts/filters';
import { invoiceAddressOf } from '@/server/contacts/invoice-address';
import type { Db } from '@/server/db/client';
import { contactBounces, contacts, contactSuppressions } from '@/server/db/schema';
import type { ContactRow } from '@/server/waves/recipients';

/** Why an invoice cannot go to a partner. */
type InvoiceBlock = 'invalidEmail' | 'noEmail' | 'suppressed';

interface InvoiceRecipient {
	readonly contact: ContactRow;
	/** The invoice address (`invoiceAddressOf`); null without one. */
	readonly address: string | null;
	readonly block: InvoiceBlock | null;
}

/**
 * The partners among some contacts with their invoice address and block. One query: the mark of
 * the address hangs on kind, key and the invoice address (`coalesce(invoice_email, email)`).
 *
 * @param db The database.
 * @param contactIds The contacts.
 * @returns The partners by id; members and deleted contacts are missing.
 */
async function invoiceRecipients(
	db: Db,
	contactIds: readonly string[],
): Promise<Map<string, InvoiceRecipient>> {
	if (contactIds.length === 0) return new Map();
	const rows = await db
		.select({
			contact: contacts,
			invalidEmail: sql<boolean>`${contactBounces.email} is not null`,
			suppressed: sql<boolean>`${contactSuppressions.contactKey} is not null`,
		})
		.from(contacts)
		.leftJoin(contactSuppressions, suppressionOfContact)
		.leftJoin(
			contactBounces,
			and(
				eq(contactBounces.kind, contacts.kind),
				eq(contactBounces.contactKey, contacts.contactKey),
				eq(
					contactBounces.email,
					sql`coalesce(nullif(trim(${contacts.invoiceEmail}), ''), ${contacts.email})`,
				),
			),
		)
		.where(and(eq(contacts.kind, 'partner'), inArray(contacts.id, [...contactIds])));
	return new Map(
		rows.map(({ contact, invalidEmail, suppressed }) => {
			const address = invoiceAddressOf(contact);
			let block: InvoiceBlock | null = null;
			if (suppressed) block = 'suppressed';
			else if (address === null) block = 'noEmail';
			else if (invalidEmail) block = 'invalidEmail';
			return [contact.id, { address, block, contact }];
		}),
	);
}

export { invoiceRecipients };
export type { InvoiceBlock, InvoiceRecipient };
