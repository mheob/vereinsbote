import { describe, expect, it } from 'vite-plus/test';

import { insertContact } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { contactBounces, contactOptOuts, contactSuppressions } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';

import type { InvoiceRecipient } from './recipient';
import { invoiceRecipients } from './recipient';
import { setUpInvoiceClub } from './testing';

/**
 * Marks an address of a partner as bounced.
 *
 * @param db The test database.
 * @param contactKey The partner's key.
 * @param email The normalized address.
 */
async function bounce(db: Db, contactKey: string, email: string): Promise<void> {
	await db.insert(contactBounces).values({ contactKey, email, kind: 'partner', source: 'graph' });
}

/**
 * The recipient of one contact.
 *
 * @param db The test database.
 * @param id The contact.
 * @returns The recipient, undefined when it is missing.
 */
async function recipientOf(db: Db, id: string): Promise<InvoiceRecipient | undefined> {
	const found = await invoiceRecipients(db, [id]);
	return found.get(id);
}

describe(invoiceRecipients, () => {
	it('sends to the invoice e-mail when one is set', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, {
			customerNumber: 'K-1',
			email: 'info@firma.test',
			invoiceEmail: 'rechnung@firma.test',
			kind: 'partner',
		});
		const got = await recipientOf(db, id);

		expect(got?.address).toBe('rechnung@firma.test');
		expect(got?.block).toBeNull();
		expect(got?.contact.id).toBe(id);
	});

	it('ignores a mark of the normal address when an invoice e-mail is set', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, {
			customerNumber: 'K-2',
			email: 'info@firma.test',
			invoiceEmail: 'rechnung@firma.test',
			kind: 'partner',
		});
		await bounce(db, 'nr:K-2', 'info@firma.test');

		const got = await recipientOf(db, id);

		expect(got?.block).toBeNull();
	});

	it('blocks a mark of the invoice e-mail', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, {
			customerNumber: 'K-3',
			email: 'info@firma.test',
			invoiceEmail: 'rechnung@firma.test',
			kind: 'partner',
		});
		await bounce(db, 'nr:K-3', 'rechnung@firma.test');

		const got = await recipientOf(db, id);

		expect(got?.block).toBe('invalidEmail');
	});

	it('blocks a mark of the e-mail without an invoice e-mail', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, {
			customerNumber: 'K-4',
			email: 'info@firma.test',
			kind: 'partner',
		});
		await bounce(db, 'nr:K-4', 'info@firma.test');
		const got = await recipientOf(db, id);

		expect(got?.block).toBe('invalidEmail');
		expect(got?.address).toBe('info@firma.test');
	});

	it('blocks a suppression', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, {
			customerNumber: 'K-5',
			email: 'info@firma.test',
			kind: 'partner',
		});
		await db.insert(contactSuppressions).values({ contactKey: 'nr:K-5', kind: 'partner' });

		const got = await recipientOf(db, id);

		expect(got?.block).toBe('suppressed');
	});

	it('blocks a partner without any address', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { customerNumber: 'K-6', kind: 'partner' });
		const got = await recipientOf(db, id);

		expect(got?.block).toBe('noEmail');
		expect(got?.address).toBeNull();
	});

	it('does not block an opt-out of the area or the occasion', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);
		const id = await insertContact(db, {
			customerNumber: 'K-7',
			email: 'info@firma.test',
			kind: 'partner',
		});
		await db.insert(contactOptOuts).values([
			{ areaId: club.partnersAreaId, contactKey: 'nr:K-7', kind: 'partner', scope: 'area' },
			{ contactKey: 'nr:K-7', kind: 'partner', occasionId: club.occasionId, scope: 'occasion' },
		]);

		const got = await recipientOf(db, id);

		expect(got?.block).toBeNull();
	});

	it('leaves out members and unknown ids', async () => {
		const db = await createTestDb();
		const member = await insertContact(db, { email: 'm@example.org', kind: 'member' });
		const got = await invoiceRecipients(db, [member, '00000000-0000-4000-8000-000000000000']);

		expect(got.size).toBe(0);

		const none = await invoiceRecipients(db, []);

		expect(none.size).toBe(0);
	});
});
