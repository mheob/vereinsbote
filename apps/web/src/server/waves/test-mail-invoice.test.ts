import { count, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { ContactNotFoundError } from '@/server/contacts/errors';
import { insertContact, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { auditLog, occasions, testMailClaims, user } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { SAMPLE_EVENT } from '@/server/events/event';
import type { InvoiceClub } from '@/server/invoices/testing';
import {
	insertInvoicePartner,
	setUpInvoiceClub,
	uploadInvoicePdf,
	useInvoiceStarter,
} from '@/server/invoices/testing';
import { OccasionInvalidError } from '@/server/occasions/errors';
import type { FakeCall } from '@/server/sending/testing';
import { fakeProviders, resendConnection, senderOn, testEnv } from '@/server/sending/testing';
import { createMemoryStorage } from '@/server/storage/memory';

import { WaveAttachmentsGoneError } from './errors';
import type { TestMailInput } from './test-mail';
import { sendTestMail } from './test-mail';
import { setUpWaveClub } from './testing';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const INVOICE = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2026-11-20',
	dueDate: '2026-12-04',
	note: 'Danke für eure Hilfe!',
	number: 'RE-1',
};

interface InvoiceTestClub extends InvoiceClub {
	readonly partnerId: string;
	readonly storage: ReturnType<typeof createMemoryStorage>;
}

/**
 * An invoice club whose occasion sends through Resend, with a partner and the invoice starter.
 *
 * @returns The club.
 */
async function invoiceTestClub(): Promise<InvoiceTestClub> {
	const c = await setUpInvoiceClub(await createTestDb());
	const connectionId = await resendConnection(c.db, c.admin);
	const senderId = await senderOn(c.db, c.admin, connectionId, 'rechnung@example.org', [
		c.partnersAreaId,
	]);
	await c.db.update(occasions).set({ senderId }).where(eq(occasions.id, c.occasionId));
	await useInvoiceStarter(c);
	const partnerId = await insertInvoicePartner(c.db, 'K-1');
	return { ...c, partnerId, storage: createMemoryStorage() };
}

/**
 * A test mail of the club's invoice occasion.
 *
 * @param c The club.
 * @param fetch The fake providers' `fetch`.
 * @param input What differs from a test mail for the partner with the invoice values.
 * @returns What `sendTestMail` gave.
 */
async function invoiceTestMail(
	c: InvoiceTestClub,
	fetch: typeof globalThis.fetch,
	input: Partial<TestMailInput> = {},
): ReturnType<typeof sendTestMail> {
	return sendTestMail(
		{ db: c.db, env: testEnv(), fetch, now: () => NOW, storage: c.storage },
		c.sender,
		{
			attachmentIds: [],
			contactId: c.partnerId,
			invoice: INVOICE,
			occasionId: c.occasionId,
			...input,
		},
	);
}

/**
 * The mails the fake providers took.
 *
 * @param calls The requests the fake saw.
 * @returns The send requests.
 */
function sends(calls: readonly FakeCall[]): FakeCall[] {
	return calls.filter(({ url }) => url.endsWith('/emails') || url.endsWith('/sendMail'));
}

/**
 * The body of the only mail the fake providers took.
 *
 * @param calls The requests the fake saw.
 * @returns Its body.
 * @throws {Error} When not exactly one mail was sent.
 */
function onlyBody(calls: readonly FakeCall[]): string {
	const [sent, ...more] = sends(calls);
	if (sent === undefined || more.length > 0) throw new Error('Not exactly one mail was sent.');
	return sent.body;
}

/**
 * The address of a user.
 *
 * @param db The database.
 * @param userId The user.
 * @returns The address.
 */
async function addressOf(db: Db, userId: string): Promise<string> {
	const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
	if (row === undefined) throw new Error('The user does not exist.');
	return row.email;
}

/**
 * How many test mail claims and log entries a user's test mails left.
 *
 * @param db The database.
 * @param userId The user.
 * @returns The claims and the `wave.test_sent` entries.
 */
async function recordsOf(db: Db, userId: string): Promise<{ claims: number; logged: number }> {
	const [claims] = await db
		.select({ n: count() })
		.from(testMailClaims)
		.where(eq(testMailClaims.userId, userId));
	const [logged] = await db
		.select({ n: count() })
		.from(auditLog)
		.where(eq(auditLog.action, 'wave.test_sent'));
	return { claims: claims?.n ?? 0, logged: logged?.n ?? 0 };
}

describe('the test mail of an invoice occasion', () => {
	it('goes to the user with the values and the files of the invoice and no unsubscribe link', async () => {
		const c = await invoiceTestClub();
		const file = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
			name: 'eins.pdf',
			storage: c.storage,
		});
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { attachmentIds: [file] })).resolves.toStrictEqual({
			ok: true,
		});

		const body = onlyBody(fake.calls);

		const fileSchema = z.object({ filename: z.string() });
		const payload = z
			.object({
				attachments: z.array(fileSchema),
				html: z.string(),
				subject: z.string(),
				text: z.string(),
				to: z.array(z.string()),
			})
			.parse(JSON.parse(body));

		expect({
			files: payload.attachments.map(({ filename }) => filename),
			subject: payload.subject,
			to: payload.to,
		}).toStrictEqual({
			files: ['eins.pdf'],
			subject: '[Test] Rechnung RE-1',
			to: [await addressOf(c.db, c.sender.userId)],
		});
		expect(
			[payload.html, payload.text].map((part) => part.includes('1.234,56\u00A0€')),
		).toStrictEqual([true, true]);
		expect(payload.text).toContain('Danke für eure Hilfe!');
		expect(body).not.toMatch(/List-Unsubscribe|k-k-1@example\.test/iu);
	});

	it('counts in the test mail claims and the log', async () => {
		const c = await invoiceTestClub();

		await invoiceTestMail(c, fakeProviders().fetch);

		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 1, logged: 1 });
	});

	it('needs the invoice values', async () => {
		const c = await invoiceTestClub();
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { invoice: undefined })).rejects.toMatchObject({
			problem: 'trigger',
		});
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 0, logged: 0 });
	});

	it('refuses invoice values for an occasion that is no invoice occasion', async () => {
		const c = await setUpWaveClub();
		const member = await insertContact(c.db, { kind: 'member' });
		const fake = fakeProviders();

		await expect(
			sendTestMail(
				{ db: c.db, env: testEnv(), fetch: fake.fetch, now: () => NOW, storage: null },
				c.sender,
				{ attachmentIds: [], contactId: member, invoice: INVOICE, occasionId: c.occasionId },
			),
		).rejects.toThrow(OccasionInvalidError);
		expect(sends(fake.calls)).toHaveLength(0);
	});

	it('takes no event for an invoice occasion', async () => {
		const c = await invoiceTestClub();
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { event: SAMPLE_EVENT })).rejects.toMatchObject({
			problem: 'trigger',
		});
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 0, logged: 0 });
	});

	it('takes partners only', async () => {
		const c = await invoiceTestClub();
		const member = await insertContact(c.db, { kind: 'member' });
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { contactId: member })).rejects.toThrow(
			ContactNotFoundError,
		);
		expect(sends(fake.calls)).toHaveLength(0);
	});

	it("refuses a colleague's file", async () => {
		const c = await invoiceTestClub();
		const colleague = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		const file = await uploadInvoicePdf(c.db, colleague, c.occasionId, { storage: c.storage });
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { attachmentIds: [file] })).rejects.toThrow(
			WaveAttachmentsGoneError,
		);
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 0, logged: 0 });
	});

	it('refuses two PDFs, one file per type at most, before it claims', async () => {
		const c = await invoiceTestClub();
		const one = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
			name: 'eins.pdf',
			storage: c.storage,
		});
		const two = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
			name: 'zwei.pdf',
			storage: c.storage,
		});
		const fake = fakeProviders();

		await expect(invoiceTestMail(c, fake.fetch, { attachmentIds: [one, two] })).rejects.toThrow(
			WaveAttachmentsGoneError,
		);
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 0, logged: 0 });
	});

	it('refuses invalid values before it claims', async () => {
		const c = await invoiceTestClub();
		const fake = fakeProviders();

		await expect(
			invoiceTestMail(c, fake.fetch, { invoice: { ...INVOICE, amount: '12,5' } }),
		).resolves.toStrictEqual({ keys: ['invoice.amount'], refused: 'values' });
		expect(sends(fake.calls)).toHaveLength(0);
		await expect(recordsOf(c.db, c.sender.userId)).resolves.toStrictEqual({ claims: 0, logged: 0 });
	});

	it('names a missing required value as before', async () => {
		const c = await invoiceTestClub();

		await expect(
			invoiceTestMail(c, fakeProviders().fetch, {
				invoice: { ...INVOICE, amount: null, currency: null },
			}),
		).resolves.toStrictEqual({ keys: ['invoice.amount'], refused: 'missing' });
	});
});
