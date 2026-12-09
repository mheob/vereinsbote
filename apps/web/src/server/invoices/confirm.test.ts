import { randomUUID } from 'node:crypto';

import { count, eq, inArray } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { storeAttachment } from '@/server/attachments/attachments';
import { bytesOf } from '@/server/attachments/testing';
import { insertContact, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import {
	attachments,
	auditLog,
	contacts as contactRows,
	contactSuppressions,
	invoiceEntries,
	occasions,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { OccasionInvalidError } from '@/server/occasions/errors';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';
import { createMemoryStorage } from '@/server/storage/memory';
import { getTemplate } from '@/server/templates/templates';
import { APP_ORIGIN, saveTemplate } from '@/server/templates/testing';
import { insertWave } from '@/server/waves/testing';

import type { ConfirmedInvoices, InvoiceConfirmation, InvoiceItem } from './confirm';
import { confirmInvoices } from './confirm';
import type { InvoiceClub } from './testing';
import { insertInvoicePartner, setUpInvoiceClub, uploadInvoicePdf } from './testing';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const VALUES = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2026-11-30',
	dueDate: '2026-12-14',
	note: 'Danke!',
	number: 'RE-1',
};

/**
 * Gives the occasion's template another subject.
 *
 * @param c The club.
 * @param subject The subject, with placeholders.
 */
async function setSubject(c: InvoiceClub, subject: string): Promise<void> {
	const [occasion] = await c.db.select().from(occasions).where(eq(occasions.id, c.occasionId));
	const template = await getTemplate(c.db, c.editor, occasion?.templateId ?? '');
	const { body, name, preheader, salutationForm, salutationTexts } = template;
	await saveTemplate(
		c.db,
		c.editor,
		template.id,
		{ body, name, preheader, salutationForm, salutationTexts, subject },
		template.version,
	);
}

/**
 * An invoice for a partner with a file of its own.
 *
 * @param c The club.
 * @param number The invoice number, also the customer number of the partner.
 * @returns The item, with the partner's id.
 */
async function invoiceFor(c: InvoiceClub, number: string): Promise<InvoiceItem> {
	const contactId = await insertInvoicePartner(
		c.db,
		`K-${number}`,
		`rechnung-${number}@example.test`,
	);
	const file = await uploadInvoicePdf(c.db, c.sender, c.occasionId, { name: `${number}.pdf` });
	return { attachmentIds: [file], contactId, values: { ...VALUES, number } };
}

/**
 * The invoices with other values for one of them.
 *
 * @param items The invoices.
 * @param index Which one changes.
 * @param changes The values that differ.
 * @returns The changed invoices.
 */
function withValues(
	items: readonly InvoiceItem[],
	index: number,
	changes: Partial<InvoiceItem['values']>,
): InvoiceItem[] {
	return items.map((item, position) =>
		position === index ? { ...item, values: { ...item.values, ...changes } } : item,
	);
}

/**
 * The first two invoices with their partners or their files swapped.
 *
 * @param items The invoices.
 * @param field What is swapped.
 * @returns The two invoices.
 */
function swapped(
	items: readonly InvoiceItem[],
	field: 'attachmentIds' | 'contactId',
): InvoiceItem[] {
	const [a, b] = items;
	if (a === undefined || b === undefined) throw new Error('Two invoices expected.');
	return field === 'contactId'
		? [
				{ ...a, contactId: b.contactId },
				{ ...b, contactId: a.contactId },
			]
		: [
				{ ...a, attachmentIds: b.attachmentIds },
				{ ...b, attachmentIds: a.attachmentIds },
			];
}

// What a second confirmation of the same files changes.
const CHANGES: readonly (readonly [string, (items: readonly InvoiceItem[]) => InvoiceItem[]])[] = [
	['another amount', (items) => withValues(items, 0, { amount: '99.00' })],
	['another note', (items) => withValues(items, 1, { note: 'Anders' })],
	['another number', (items) => withValues(items, 0, { number: 'RE-9' })],
	['another date', (items) => withValues(items, 0, { date: '2026-12-01' })],
	['no due date', (items) => withValues(items, 0, { dueDate: null })],
	['another currency', (items) => withValues(items, 1, { currency: 'USD' })],
	['the partners swapped', (items) => swapped(items, 'contactId')],
	['the files swapped', (items) => swapped(items, 'attachmentIds')],
];

/**
 * A confirmation of invoices.
 *
 * @param c The club.
 * @param invoices The invoices.
 * @param changes What differs from the default: a fresh key, at once.
 * @returns The input of `confirmInvoices`.
 */
function confirmationOf(
	c: InvoiceClub,
	invoices: readonly InvoiceItem[],
	changes: Partial<InvoiceConfirmation> = {},
): InvoiceConfirmation {
	return {
		invoices,
		notBefore: null,
		occasionId: c.occasionId,
		requestId: randomUUID(),
		...changes,
	};
}

/**
 * How many waves, entries and invoice rows exist.
 *
 * @param db The database.
 * @returns The counts.
 */
async function countsOf(
	db: Db,
): Promise<{ entries: number; invoices: number; log: number; waves: number }> {
	const [wavesRow] = await db.select({ n: count() }).from(waves);
	const [entriesRow] = await db.select({ n: count() }).from(outboxEntries);
	const [invoicesRow] = await db.select({ n: count() }).from(invoiceEntries);
	const [logRow] = await db.select({ n: count() }).from(auditLog);
	return {
		entries: entriesRow?.n ?? 0,
		invoices: invoicesRow?.n ?? 0,
		log: logRow?.n ?? 0,
		waves: wavesRow?.n ?? 0,
	};
}

/**
 * How many files no wave holds.
 *
 * @param db The database.
 * @returns The number of free files.
 */
async function freeFiles(db: Db): Promise<number> {
	const rows = await db.select().from(attachments);
	return rows.filter((row) => row.waveId === null && row.entryId === null).length;
}

/**
 * The id of a confirmed wave.
 *
 * @param answer What `confirmInvoices` answered.
 * @returns The id, or an empty text for a refusal.
 */
function waveIdOf(answer: ConfirmedInvoices): string {
	return 'waveId' in answer ? answer.waveId : '';
}

/**
 * Confirms two invoices at once.
 *
 * @returns The club, the invoices, the confirmation, the answer and the wave's id.
 */
async function confirmedRun(): Promise<{
	c: InvoiceClub;
	items: InvoiceItem[];
	input: InvoiceConfirmation;
	answer: ConfirmedInvoices;
	waveId: string;
}> {
	const c = await setUpInvoiceClub(await createTestDb());
	const items = [await invoiceFor(c, '1'), await invoiceFor(c, '2')];
	const input = confirmationOf(c, items);
	const answer = await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);
	return { answer, c, input, items, waveId: waveIdOf(answer) };
}

/**
 * Gives files to another wave of the occasion.
 *
 * @param c The club.
 * @param ids The files.
 */
async function takeFiles(c: InvoiceClub, ids: readonly string[]): Promise<void> {
	const waveId = await insertWave(c.db, c.occasionId);
	await c.db
		.update(attachments)
		.set({ waveId })
		.where(inArray(attachments.id, [...ids]));
}

/**
 * Deletes the rows of files.
 *
 * @param c The club.
 * @param ids The files.
 */
async function deleteFiles(c: InvoiceClub, ids: readonly string[]): Promise<void> {
	await c.db.delete(attachments).where(inArray(attachments.id, [...ids]));
}

/**
 * The database, whose transactions start only after a file was taken from the flow: the race
 * between the checks before the transaction and the lock inside it.
 *
 * @param c The club.
 * @param take Takes the file: deletes it or gives it to another wave.
 * @returns The database.
 */
function takingDb(c: InvoiceClub, take: () => Promise<unknown>): Db {
	return new Proxy(c.db, {
		get(target, property, receiver): unknown {
			if (property !== 'transaction') return Reflect.get(target, property, receiver) as unknown;
			return async (run: Parameters<Db['transaction']>[0]) => {
				await take();
				return target.transaction(run);
			};
		},
	});
}

/**
 * Confirms and expects a refusal that wrote nothing.
 *
 * @param c The club.
 * @param input The confirmation.
 * @param actor Who confirms; the club's sender by default.
 * @returns What was refused, and whether the counts stayed.
 */
async function refusal(
	c: InvoiceClub,
	input: InvoiceConfirmation,
	actor = c.sender,
): Promise<unknown> {
	const before = await countsOf(c.db);
	const freeBefore = await freeFiles(c.db);
	const answer = await confirmInvoices(c.db, actor, input, APP_ORIGIN, NOW);

	await expect(countsOf(c.db)).resolves.toStrictEqual(before);
	await expect(freeFiles(c.db)).resolves.toBe(freeBefore);

	return 'refused' in answer ? answer.refused : answer;
}

describe(confirmInvoices, () => {
	it('makes one wave of personal mails without the unsubscribe link', async () => {
		const run = await confirmedRun();
		const [wave] = await run.c.db.select().from(waves).where(eq(waves.id, run.waveId));

		expect(run.answer).toMatchObject({ existing: false, mails: 2, notBefore: null });
		expect(wave).toMatchObject({
			kind: 'personal',
			occasionId: run.c.occasionId,
			requestId: run.input.requestId,
			unsubscribe: false,
		});
	});

	it('makes an entry per invoice, due at once, with the invoice address', async () => {
		const run = await confirmedRun();
		const entries = await run.c.db
			.select()
			.from(outboxEntries)
			.where(eq(outboxEntries.waveId, run.waveId));
		const contacts = await run.c.db.select().from(waveContacts);

		expect(entries).toHaveLength(2);
		expect(
			entries.map(({ notBefore, priority, status }) => ({ notBefore, priority, status })),
		).toStrictEqual([
			{ notBefore: NOW, priority: 'personal', status: 'planned' },
			{ notBefore: NOW, priority: 'personal', status: 'planned' },
		]);
		expect(contacts.map((row) => row.email).toSorted()).toStrictEqual([
			'rechnung-1@example.test',
			'rechnung-2@example.test',
		]);
	});

	it('stores the values of each invoice with its entry', async () => {
		const run = await confirmedRun();
		const rows = await run.c.db.select().from(invoiceEntries);

		expect(rows.map((row) => row.number).toSorted()).toStrictEqual(['1', '2']);
		expect(rows[0]).toMatchObject({
			amount: '1234.56',
			currency: 'EUR',
			dueDate: '2026-12-14',
			invoiceDate: '2026-11-30',
			note: 'Danke!',
			occasionId: run.c.occasionId,
		});
	});

	it('hangs the files of each invoice on its own entry and the wave', async () => {
		const run = await confirmedRun();
		const rows = await run.c.db.select().from(invoiceEntries);
		const files = await run.c.db.select().from(attachments);
		const links = files.map(({ entryId, id, waveId }) => ({
			number: rows.find((row) => row.entryId === entryId)?.number,
			own: run.items.find((item) => item.attachmentIds.includes(id))?.values.number,
			waveId,
		}));

		expect(links).toHaveLength(2);
		expect(links.every(({ number, own }) => number === own)).toBe(true);
		expect(links.every(({ waveId }) => waveId === run.waveId)).toBe(true);
	});

	it('logs the wave with its count of mails and nothing of the invoices', async () => {
		const run = await confirmedRun();
		const log = await run.c.db.select().from(auditLog).where(eq(auditLog.action, 'wave.created'));

		expect(log).toHaveLength(1);
		expect(log[0]?.target).toBe(`wave:${run.waveId}`);
		expect(log[0]?.details).toStrictEqual({ mails: 2, occasionId: run.c.occasionId });
	});

	it('gives the same wave to a second confirmation of the same flow and files', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const input = confirmationOf(c, [await invoiceFor(c, '1'), await invoiceFor(c, '2')]);
		const first = await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);
		const before = await countsOf(c.db);
		const second = await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);

		expect(second).toStrictEqual({ ...first, existing: true });
		await expect(countsOf(c.db)).resolves.toStrictEqual(before);
	});

	it.each(CHANGES)(
		'answers a second confirmation of the same files with %s as changed, naming the wave',
		async (_name, change) => {
			const { c, input, items, waveId } = await confirmedRun();
			const retry = { ...input, invoices: change(items) };

			await expect(refusal(c, retry)).resolves.toStrictEqual({ reason: 'changed', waveId });
		},
	);

	it.each(['1234.5', '001234.5'])(
		'takes the amount %s as the same as the one stored with two decimals',
		async (amount) => {
			const c = await setUpInvoiceClub(await createTestDb());
			const item = await invoiceFor(c, '1');
			const input = confirmationOf(c, [{ ...item, values: { ...item.values, amount } }]);
			const first = await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);

			await expect(confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toStrictEqual({
				...first,
				existing: true,
			});
		},
	);

	it('gives the same wave when the partners were deleted after the first confirmation', async () => {
		const { answer, c, input, items } = await confirmedRun();
		const partners = items.map(({ contactId }) => contactId);
		await c.db.delete(contactRows).where(inArray(contactRows.id, partners));

		await expect(confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toStrictEqual({
			...answer,
			existing: true,
		});
	});

	it('answers a flow of other files with stale and keeps those files free', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const requestId = randomUUID();
		await confirmInvoices(
			c.db,
			c.sender,
			confirmationOf(c, [await invoiceFor(c, '1')], { requestId }),
			APP_ORIGIN,
			NOW,
		);
		const other = confirmationOf(c, [await invoiceFor(c, '2')], { requestId });

		await expect(refusal(c, other)).resolves.toStrictEqual({ reason: 'stale' });
		await expect(freeFiles(c.db)).resolves.toBe(1);
	});

	it('answers stale or existing also when the occasion was archived since', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const requestId = randomUUID();
		const input = confirmationOf(c, [await invoiceFor(c, '1')], { requestId });
		// Uploaded before the archiving: an archived occasion takes no file.
		const other = confirmationOf(c, [await invoiceFor(c, '2')], { requestId });
		await confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);
		await c.db.update(occasions).set({ archivedAt: NOW }).where(eq(occasions.id, c.occasionId));

		await expect(confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW)).resolves.toMatchObject({
			existing: true,
			mails: 1,
		});
		await expect(refusal(c, other)).resolves.toStrictEqual({ reason: 'stale' });
		await expect(freeFiles(c.db)).resolves.toBe(1);
	});

	it('refuses an archived occasion', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const input = confirmationOf(c, [await invoiceFor(c, '1')]);
		await c.db.update(occasions).set({ archivedAt: NOW }).where(eq(occasions.id, c.occasionId));

		const refused = confirmInvoices(c.db, c.sender, input, APP_ORIGIN, NOW);

		await expect(refused).rejects.toThrow(OccasionInvalidError);
		await expect(countsOf(c.db)).resolves.toMatchObject({ waves: 0 });
	});

	it('refuses a template with occasion values', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await setSubject(c, 'Zum {{occasion.years}}. Mal');
		const input = confirmationOf(c, [await invoiceFor(c, '1')]);

		await expect(refusal(c, input)).resolves.toStrictEqual({
			problem: 'occasionValues',
			reason: 'template',
		});
	});

	it('refuses a value the template uses and the invoice lacks', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		await setSubject(c, 'Rechnung, fällig am {{invoice.dueDate}}');
		const first = await invoiceFor(c, '1');
		const second = await invoiceFor(c, '2');
		const lacking = { ...second, values: { ...second.values, dueDate: null } };

		await expect(refusal(c, confirmationOf(c, [first, lacking]))).resolves.toStrictEqual({
			index: 1,
			keys: ['invoice.dueDate'],
			reason: 'values',
		});
	});

	it('does not need the amount or the note when the template does not use them', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const item = await invoiceFor(c, '1');
		const bare = { ...item, values: { ...item.values, amount: null, currency: null, note: '' } };

		await expect(
			confirmInvoices(c.db, c.sender, confirmationOf(c, [bare]), APP_ORIGIN, NOW),
		).resolves.toMatchObject({ mails: 1 });

		const [row] = await c.db.select().from(invoiceEntries);

		expect(row).toMatchObject({ amount: null, currency: null, note: '' });
	});

	it.each([
		['an amount of zero', { amount: '0' }, 'invoice.amount'],
		['a currency in lower case', { currency: 'eur' }, 'invoice.currency'],
		['a currency without an amount', { amount: null }, 'invoice.currency'],
		['an amount without a currency', { currency: null }, 'invoice.currency'],
		['a note of 1001 characters', { note: 'x'.repeat(1001) }, 'invoice.note'],
		['a number of 101 characters', { number: 'N'.repeat(101) }, 'invoice.number'],
		['an empty number', { number: '' }, 'invoice.number'],
		['a number with a NUL', { number: 'RE-\u00001' }, 'invoice.number'],
		['a note with a bell', { note: 'Danke\u0007' }, 'invoice.note'],
		['a date that does not exist', { date: '2026-02-30' }, 'invoice.date'],
		['a due date in the wrong form', { dueDate: '14.12.2026' }, 'invoice.dueDate'],
	])('refuses %s', async (_name, change, key) => {
		const c = await setUpInvoiceClub(await createTestDb());
		const item = await invoiceFor(c, '1');
		const changed = { ...item, values: { ...item.values, ...change } };

		await expect(refusal(c, confirmationOf(c, [changed]))).resolves.toStrictEqual({
			index: 0,
			keys: [key],
			reason: 'values',
		});
	});

	it('refuses a suppressed partner, one without an address and a member', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const suppressed = await invoiceFor(c, '1');
		await c.db.insert(contactSuppressions).values({ contactKey: 'nr:K-1', kind: 'partner' });
		const noMail = await insertContact(c.db, { customerNumber: 'K-NOMAIL', kind: 'partner' });
		const member = await insertContact(c.db, { email: 'm@example.test', kind: 'member' });
		const file = async (): Promise<string> => uploadInvoicePdf(c.db, c.sender, c.occasionId);
		const withFile = async (contactId: string): Promise<InvoiceItem> => ({
			attachmentIds: [await file()],
			contactId,
			values: { ...VALUES, number: `X-${contactId.slice(0, 4)}` },
		});

		const withoutMail = await withFile(noMail);
		const ofMember = await withFile(member);

		await expect(refusal(c, confirmationOf(c, [suppressed]))).resolves.toStrictEqual({
			block: 'suppressed',
			index: 0,
			reason: 'recipient',
		});
		await expect(refusal(c, confirmationOf(c, [withoutMail]))).resolves.toStrictEqual({
			block: 'noEmail',
			index: 0,
			reason: 'recipient',
		});
		await expect(refusal(c, confirmationOf(c, [ofMember]))).resolves.toStrictEqual({
			block: 'gone',
			index: 0,
			reason: 'recipient',
		});
	});

	it('refuses files of another user, of another occasion, two of a type and none', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const colleague = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		const base = await invoiceFor(c, '1');
		const theirs = await uploadInvoicePdf(c.db, colleague, c.occasionId);
		const otherOccasion = await insertOccasion(c.db, c.admin, c.partnersAreaId, 'Andere', {
			documentType: 'invoice',
		});
		const foreign = await uploadInvoicePdf(c.db, c.sender, otherOccasion);
		const second = await uploadInvoicePdf(c.db, c.sender, c.occasionId);

		await expect(
			refusal(c, confirmationOf(c, [{ ...base, attachmentIds: [theirs] }])),
		).resolves.toStrictEqual({ index: 0, reason: 'files' });
		await expect(
			refusal(c, confirmationOf(c, [{ ...base, attachmentIds: [foreign] }])),
		).resolves.toStrictEqual({ index: 0, reason: 'files' });
		await expect(
			refusal(c, confirmationOf(c, [{ ...base, attachmentIds: [...base.attachmentIds, second] }])),
		).resolves.toStrictEqual({ index: 0, reason: 'files' });
		await expect(
			refusal(c, confirmationOf(c, [{ ...base, attachmentIds: [] }])),
		).resolves.toStrictEqual({ index: 0, reason: 'files' });
	});

	it('takes a PDF and an XML of one invoice, and refuses a file of two invoices', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const first = await invoiceFor(c, '1');
		const xml = await storeAttachment(c.db, createMemoryStorage(), c.sender, c.occasionId, {
			bytes: bytesOf('<?xml version="1.0"?><Invoice/>'),
			name: 'rechnung.xml',
		});
		const second = await invoiceFor(c, '2');
		const shared = { ...second, attachmentIds: first.attachmentIds };

		await expect(refusal(c, confirmationOf(c, [first, shared]))).resolves.toStrictEqual({
			index: 1,
			reason: 'files',
		});
		await expect(
			confirmInvoices(
				c.db,
				c.sender,
				confirmationOf(c, [{ ...first, attachmentIds: [...first.attachmentIds, xml.id] }]),
				APP_ORIGIN,
				NOW,
			),
		).resolves.toMatchObject({ mails: 1 });
	});

	it.each([
		['another wave took', takeFiles],
		['somebody deleted', deleteFiles],
	])('names the invoice whose file %s after the checks', async (_name, take) => {
		const c = await setUpInvoiceClub(await createTestDb());
		const lost = await invoiceFor(c, '2');
		const items = [await invoiceFor(c, '1'), lost, await invoiceFor(c, '3')];
		const answer = await confirmInvoices(
			takingDb(c, async () => take(c, lost.attachmentIds)),
			c.sender,
			confirmationOf(c, items),
			APP_ORIGIN,
			NOW,
		);

		expect(answer).toStrictEqual({ refused: { index: 1, reason: 'files' } });
		await expect(countsOf(c.db)).resolves.toMatchObject({ entries: 0, invoices: 0 });
	});

	it('refuses the same number twice in one run', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const first = await invoiceFor(c, '1');
		const second = await invoiceFor(c, '2');
		const again = { ...second, values: { ...second.values, number: 'RE-1' } };
		const third = await invoiceFor(c, '3');

		await expect(
			refusal(
				c,
				confirmationOf(c, [
					{ ...first, values: { ...first.values, number: 'RE-1' } },
					again,
					third,
				]),
			),
		).resolves.toStrictEqual({ indexes: [0, 1], reason: 'duplicateNumber' });
	});

	it('refuses files that exceed a graph request', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const item = await invoiceFor(c, '1');
		const big = await uploadInvoicePdf(c.db, c.sender, c.occasionId, { size: 3_000_000 });

		const second = await invoiceFor(c, '2');

		await expect(
			refusal(c, confirmationOf(c, [item, { ...second, attachmentIds: [big] }])),
		).resolves.toStrictEqual({ index: 1, reason: 'graphTooLarge' });
	});

	it.each([
		['in the past', new Date('2026-11-30T09:00:00.000Z')],
		['more than a year ahead', new Date('2027-12-02T09:00:00.000Z')],
	])('refuses a start %s', async (_name, notBefore) => {
		const c = await setUpInvoiceClub(await createTestDb());
		const input = confirmationOf(c, [await invoiceFor(c, '1')], { notBefore });

		await expect(refusal(c, input)).resolves.toStrictEqual({ reason: 'schedule' });
	});

	it('keeps a planned start and refuses no invoice and eleven', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const notBefore = new Date('2026-12-05T09:00:00.000Z');
		const planned = await confirmInvoices(
			c.db,
			c.sender,
			confirmationOf(c, [await invoiceFor(c, '1')], { notBefore }),
			APP_ORIGIN,
			NOW,
		);
		const [entry] = await c.db.select().from(outboxEntries);

		expect(planned).toMatchObject({ notBefore });
		expect(entry?.notBefore).toStrictEqual(notBefore);
		await expect(refusal(c, confirmationOf(c, []))).resolves.toStrictEqual({ reason: 'count' });

		const eleven: InvoiceItem[] = [];
		for (let number = 0; number < 11; number += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one partner and file after the other
			eleven.push(await invoiceFor(c, `E${number}`));
		}

		await expect(refusal(c, confirmationOf(c, eleven))).resolves.toStrictEqual({
			reason: 'count',
		});
	});

	it('stores the amount of a credit note as it comes', async () => {
		const c = await setUpInvoiceClub(await createTestDb(), 'creditNote');
		const item = await invoiceFor(c, 'G1');
		await confirmInvoices(c.db, c.sender, confirmationOf(c, [item]), APP_ORIGIN, NOW);
		const [row] = await c.db.select().from(invoiceEntries);

		expect(row).toMatchObject({ amount: '1234.56', number: 'G1' });
	});

	it('needs send in the area', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const input = confirmationOf(c, [await invoiceFor(c, '1')]);

		await expect(confirmInvoices(c.db, c.editor, input, APP_ORIGIN, NOW)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(confirmInvoices(c.db, c.admin, input, APP_ORIGIN, NOW)).rejects.toThrow(
			ForbiddenError,
		);
	});
});
