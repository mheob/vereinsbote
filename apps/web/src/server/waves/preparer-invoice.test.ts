import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { attachmentStorageKey } from '@/server/attachments/attachments';
import type { Db } from '@/server/db/client';
import {
	attachments,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	invoiceEntries,
	outboxEntries,
	waveContacts,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { confirmInvoices } from '@/server/invoices/confirm';
import type { InvoiceClub } from '@/server/invoices/testing';
import {
	insertInvoicePartner,
	setUpInvoiceClub,
	uploadInvoicePdf,
	useInvoiceStarter,
} from '@/server/invoices/testing';
import type { ClaimedEntry, PrepareEntry, PreparedMail } from '@/server/sending/outbox';
import { testEnv } from '@/server/sending/testing';
import type { OutgoingMail } from '@/server/sending/transport';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import { APP_ORIGIN } from '@/server/templates/testing';

import { wavePreparer } from './preparer';

/** 10:00 in Berlin. */
const NOW = new Date('2026-11-26T09:00:00.000Z');
const NORMAL_ADDRESS = 'k-k-1@example.test';
const VALUES = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2026-11-20',
	dueDate: '2026-12-04',
	note: 'Danke für eure Hilfe!',
	number: 'RE-1',
};

/** Two confirmed invoices: the partner `K-1` with `eins.pdf`, the partner `K-2` with `zwei.pdf`. */
interface InvoiceRun {
	readonly c: InvoiceClub;
	readonly storage: ObjectStorage;
	readonly one: string;
	readonly two: string;
	readonly fileOne: string;
}

/**
 * The outbox entry that holds a contact, as the outbox hands it to the preparer.
 *
 * @param db The database.
 * @param contactId The contact.
 * @returns The entry with a Message-ID of its own.
 */
async function entryOf(db: Db, contactId: string): Promise<ClaimedEntry> {
	const [row] = await db
		.select({
			attempts: outboxEntries.attempts,
			id: outboxEntries.id,
			priority: outboxEntries.priority,
			senderId: outboxEntries.senderId,
			sourceId: outboxEntries.sourceId,
		})
		.from(outboxEntries)
		.innerJoin(waveContacts, eq(waveContacts.entryId, outboxEntries.id))
		.where(eq(waveContacts.contactId, contactId));
	if (row === undefined) throw new Error('No entry holds the contact.');
	return {
		...row,
		firstAttemptAt: null,
		messageId: `<${row.id}@example.org>`,
		senderId: row.senderId ?? '',
		source: 'wave',
	};
}

/**
 * Confirms two invoices of a club, each with a PDF of its own.
 *
 * @returns The club and what it confirmed.
 */
async function confirmedInvoices(): Promise<InvoiceRun> {
	const c = await setUpInvoiceClub(await createTestDb());
	await useInvoiceStarter(c);
	const storage = createMemoryStorage();
	const one = await insertInvoicePartner(c.db, 'K-1');
	const two = await insertInvoicePartner(c.db, 'K-2');
	const fileOne = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
		name: 'eins.pdf',
		storage,
	});
	const fileTwo = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
		name: 'zwei.pdf',
		storage,
	});
	const answer = await confirmInvoices(
		c.db,
		c.sender,
		{
			invoices: [
				{ attachmentIds: [fileOne], contactId: one, values: VALUES },
				{ attachmentIds: [fileTwo], contactId: two, values: { ...VALUES, number: 'RE-2' } },
			],
			notBefore: null,
			occasionId: c.occasionId,
			requestId: randomUUID(),
		},
		APP_ORIGIN,
		NOW,
	);
	if ('refused' in answer) throw new Error(`Refused: ${JSON.stringify(answer.refused)}`);
	return { c, fileOne, one, storage, two };
}

/**
 * What the preparer makes of the entry of a partner.
 *
 * @param run The run.
 * @param contactId The partner.
 * @returns The prepared mail, skip or failure.
 */
async function prepareFor(run: InvoiceRun, contactId: string): Promise<PreparedMail> {
	const entry = await entryOf(run.c.db, contactId);
	return wavePreparer.prepare(run.c.db, entry, {
		env: testEnv(),
		now: NOW,
		storage: run.storage,
	});
}

/**
 * The mail of a prepared send.
 *
 * @param prepared What the preparer made.
 * @returns The mail and its recipient.
 * @throws {Error} When it is no mail.
 */
function sent(prepared: Readonly<PreparedMail>): { mail: OutgoingMail; recipient: string } {
	if (prepared.kind !== 'send') throw new Error(`No mail: ${JSON.stringify(prepared)}`);
	return { mail: prepared.mail, recipient: prepared.recipient };
}

/**
 * The file names of a mail.
 *
 * @param prepared What the preparer made.
 * @returns The names, in the mail's order.
 */
function namesOf(prepared: Readonly<PreparedMail>): string[] {
	return sent(prepared).mail.attachments.map(({ filename }) => filename);
}

/**
 * The prepare function of a run of the outbox.
 *
 * @returns The function the preparer starts for a run.
 * @throws {Error} When the preparer keeps nothing for a run.
 */
function startRun(): PrepareEntry {
	const start = wavePreparer.startRun;
	if (start === undefined) throw new Error('The wave preparer starts no run.');
	return start();
}

/**
 * Sets the invoice e-mail of a partner.
 *
 * @param db The database.
 * @param id The partner.
 * @param invoiceEmail The address, or null for none.
 */
// oxlint-disable-next-line max-params -- the database, the partner and the address
async function setInvoiceEmail(db: Db, id: string, invoiceEmail: string | null): Promise<void> {
	await db.update(contacts).set({ invoiceEmail }).where(eq(contacts.id, id));
}

describe('the wave preparer for invoice entries', () => {
	it('sends to the invoice address with the values of the row and the files of the entry', async () => {
		const run = await confirmedInvoices();
		await setInvoiceEmail(run.c.db, run.one, 'Buchhaltung@Example.test');

		const prepared = await prepareFor(run, run.one);
		const { mail, recipient } = sent(prepared);

		expect(recipient).toBe('buchhaltung@example.test');
		expect(mail).toMatchObject({ listUnsubscribe: null, subject: 'Rechnung RE-1' });
		expect([mail.html, mail.text].map((part) => part.includes('1.234,56\u00A0€'))).toStrictEqual([
			true,
			true,
		]);
		expect(mail.text).toContain('Danke für eure Hilfe!');
		expect(namesOf(prepared)).toStrictEqual(['eins.pdf']);
	});

	it('gives each entry of a wave its own files only', async () => {
		const run = await confirmedInvoices();

		const second = await prepareFor(run, run.two);

		expect(sent(second).mail.subject).toBe('Rechnung RE-2');
		expect(namesOf(second)).toStrictEqual(['zwei.pdf']);
	});

	it('reads the files in the order they were uploaded', async () => {
		const run = await confirmedInvoices();
		const { c, storage } = run;
		const entry = await entryOf(c.db, run.one);
		const extra = await uploadInvoicePdf(c.db, c.sender, c.occasionId, {
			name: 'drei.pdf',
			storage,
		});
		await c.db
			.update(attachments)
			.set({ entryId: entry.id, waveId: entry.sourceId })
			.where(eq(attachments.id, extra));

		expect(namesOf(await prepareFor(run, run.one))).toStrictEqual(['eins.pdf', 'drei.pdf']);
	});

	it('follows a deleted and a changed invoice e-mail', async () => {
		const run = await confirmedInvoices();
		await setInvoiceEmail(run.c.db, run.one, 'rechnung@example.test');
		await setInvoiceEmail(run.c.db, run.two, 'neu@example.test');

		expect(sent(await prepareFor(run, run.one)).recipient).toBe('rechnung@example.test');
		expect(sent(await prepareFor(run, run.two)).recipient).toBe('neu@example.test');

		await setInvoiceEmail(run.c.db, run.one, null);

		expect(sent(await prepareFor(run, run.one)).recipient).toBe(NORMAL_ADDRESS);
	});

	it.each([
		['the partner is deleted', 'deleted'],
		['the partner is suppressed', 'suppressed'],
		['both addresses are empty', 'noEmail'],
		['the invoice address is marked invalid', 'invalidEmail'],
	] as const)('skips an entry when %s', async (_name, reason) => {
		const run = await confirmedInvoices();
		const { db } = run.c;
		const id = run.one;
		const marked = {
			contactKey: 'nr:K-1',
			email: NORMAL_ADDRESS,
			kind: 'partner',
			source: 'graph',
		} as const;
		const change: Record<typeof reason, () => Promise<unknown>> = {
			deleted: async () => db.delete(contacts).where(eq(contacts.id, id)),
			invalidEmail: async () => db.insert(contactBounces).values(marked),
			noEmail: async () => db.update(contacts).set({ email: null }).where(eq(contacts.id, id)),
			suppressed: async () =>
				db.insert(contactSuppressions).values({ contactKey: 'nr:K-1', kind: 'partner' }),
		};
		const entry = await entryOf(db, id);
		await change[reason]();

		await expect(
			wavePreparer.prepare(db, entry, { env: testEnv(), now: NOW, storage: run.storage }),
		).resolves.toStrictEqual({ kind: 'skip', reason });
	});

	it('skips an entry whose invoice e-mail is marked invalid, though the normal address is fine', async () => {
		const run = await confirmedInvoices();
		await setInvoiceEmail(run.c.db, run.one, 'rechnung@example.test');
		await run.c.db.insert(contactBounces).values({
			contactKey: 'nr:K-1',
			email: 'rechnung@example.test',
			kind: 'partner',
			source: 'graph',
		});

		await expect(prepareFor(run, run.one)).resolves.toStrictEqual({
			kind: 'skip',
			reason: 'invalidEmail',
		});
	});

	it('sends when only the normal address is marked while an invoice e-mail is set', async () => {
		const run = await confirmedInvoices();
		await setInvoiceEmail(run.c.db, run.one, 'rechnung@example.test');
		await run.c.db.insert(contactBounces).values({
			contactKey: 'nr:K-1',
			email: NORMAL_ADDRESS,
			kind: 'partner',
			source: 'graph',
		});

		expect(sent(await prepareFor(run, run.one)).recipient).toBe('rechnung@example.test');
	});

	it('ignores the opt-outs of the area and of the occasion', async () => {
		const run = await confirmedInvoices();
		const { c } = run;
		await c.db.insert(contactOptOuts).values([
			{ areaId: c.partnersAreaId, contactKey: 'nr:K-1', kind: 'partner', scope: 'area' },
			{ contactKey: 'nr:K-1', kind: 'partner', occasionId: c.occasionId, scope: 'occasion' },
		]);

		expect(sent(await prepareFor(run, run.one)).recipient).toBe(NORMAL_ADDRESS);
	});

	it('fails with attachmentMissing when the object of a file is gone', async () => {
		const run = await confirmedInvoices();
		await run.storage.delete(attachmentStorageKey(run.fileOne));

		await expect(prepareFor(run, run.one)).resolves.toStrictEqual({
			code: 'attachmentMissing',
			kind: 'fail',
		});
	});

	it('fails with invoiceGone when the row of the values is gone', async () => {
		const run = await confirmedInvoices();
		const entry = await entryOf(run.c.db, run.one);
		await run.c.db.delete(invoiceEntries).where(eq(invoiceEntries.entryId, entry.id));

		await expect(prepareFor(run, run.one)).resolves.toStrictEqual({
			code: 'invoiceGone',
			kind: 'fail',
		});
	});

	it('prepares the same mail twice, byte for byte', async () => {
		const run = await confirmedInvoices();

		const once = sent(await prepareFor(run, run.one)).mail;
		const again = sent(await prepareFor(run, run.one)).mail;

		expect(again).toStrictEqual(once);
	});

	it('keeps the files of each invoice apart within the function of one run', async () => {
		const run = await confirmedInvoices();
		const prepare = startRun();
		const ctx = { env: testEnv(), now: NOW, storage: run.storage };

		const first = await prepare(run.c.db, await entryOf(run.c.db, run.one), ctx);
		const second = await prepare(run.c.db, await entryOf(run.c.db, run.two), ctx);

		expect(namesOf(first)).toStrictEqual(['eins.pdf']);
		expect(namesOf(second)).toStrictEqual(['zwei.pdf']);
	});
});
