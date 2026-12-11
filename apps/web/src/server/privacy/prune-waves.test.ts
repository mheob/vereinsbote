import { randomUUID } from 'node:crypto';

import { eq, inArray } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { emptyTemplate } from '@/mail/starters/starters';
import { attachmentStorageKey, storeAttachment } from '@/server/attachments/attachments';
import { pdfBytes } from '@/server/attachments/testing';
import { insertContact } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import {
	attachments,
	contactBounces,
	dateRuleMails,
	invoiceEntries,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import { SAMPLE_EVENT } from '@/server/events/event';
import { testEnv } from '@/server/sending/testing';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import type { WaveClub } from '@/server/waves/testing';
import { confirmTestWave, insertWave, setUpWaveClub, waveEntryIds } from '@/server/waves/testing';

import { createWavesTask, deleteExpiredWave, expiredWaveIds, wavesTask } from './prune-waves';
import { monthsBefore } from './retention-limits';
import type { RetentionContext } from './retention-step';

const NOW = new Date('2026-12-11T12:00:00Z');
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const SEND_LOG_MONTHS = 6;
const CUTOFF = monthsBefore(NOW, SEND_LOG_MONTHS);
const INVITATION = emptyTemplate({ name: 'Einladung', subject: 'Einladung zu {{event.title}}' });

type EntryStatus = (typeof outboxEntries.$inferSelect)['status'];

/**
 * A moment some months before `NOW` (after it for a negative number).
 *
 * @param months The months.
 * @returns The moment.
 */
function monthsAgo(months: number): Date {
	return monthsBefore(NOW, months);
}

interface ContextOptions {
	readonly storage?: ObjectStorage | null;
	readonly deadline?: number;
	readonly now?: () => Date;
	readonly record?: (count: number) => void;
}

/**
 * A context for the task, with a send log period of six months.
 *
 * @param db The database.
 * @param options The storage (none by default), the deadline, the clock and the recorder.
 * @returns The context.
 */
function context(db: Db, options: Readonly<ContextOptions> = {}): RetentionContext {
	return {
		db,
		deadline: options.deadline ?? NOW.getTime() + HOUR_MS,
		env: testEnv(),
		months: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: SEND_LOG_MONTHS },
		now: options.now ?? (() => NOW),
		recordDeleted: options.record ?? (() => null),
		storage: options.storage ?? null,
		subrequests: null,
		today: '2026-12-11',
	};
}

interface EntrySpec {
	readonly status: EntryStatus;
	readonly sentAt?: Date;
}

interface WaveSpec {
	readonly createdAt: Date;
	readonly notBefore?: Date;
	readonly stoppedAt?: Date;
	readonly entries?: readonly EntrySpec[];
}

/**
 * A wave row of the club's occasion with bare entries, made, started and stopped when given.
 *
 * @param c The club.
 * @param spec The moments of the wave and the status and sending time of each entry.
 * @returns The id of the wave.
 */
async function waveWith(c: WaveClub, spec: Readonly<WaveSpec>): Promise<string> {
	const waveId = await insertWave(c.db, c.occasionId, { createdAt: spec.createdAt });
	await c.db
		.update(waves)
		.set({ notBefore: spec.notBefore ?? null, stoppedAt: spec.stoppedAt ?? null })
		.where(eq(waves.id, waveId));
	const entries = spec.entries ?? [];
	if (entries.length > 0) {
		await c.db.insert(outboxEntries).values(
			entries.map(({ sentAt, status }) => ({
				notBefore: spec.createdAt,
				priority: 'group' as const,
				senderId: c.senderId,
				sentAt: sentAt ?? null,
				source: 'wave' as const,
				sourceId: waveId,
				status,
				waveId,
			})),
		);
	}
	return waveId;
}

/**
 * An expired wave: made 7 months ago, its one entry sent then.
 *
 * @param c The club.
 * @param months How many months ago; 7 by default.
 * @returns The id of the wave.
 */
async function expiredWave(c: WaveClub, months = 7): Promise<string> {
	return waveWith(c, {
		createdAt: monthsAgo(months),
		entries: [{ sentAt: monthsAgo(months), status: 'sent' }],
	});
}

/**
 * Stores a file for a wave or one of its entries, its object and its row.
 *
 * @param c The club.
 * @param storage The storage of the object; none for the row alone.
 * @param target The wave, and the entry for an invoice's own file.
 * @param target.waveId The wave.
 * @param target.entryId The entry, if the file is the entry's own.
 * @returns The id of the file.
 */
async function fileOf(
	c: WaveClub,
	storage: ObjectStorage | null,
	target: Readonly<{ waveId: string; entryId?: string }>,
): Promise<string> {
	const id = randomUUID().replaceAll('-', '').slice(0, 22);
	await storage?.put(attachmentStorageKey(id), pdfBytes(), { contentType: 'application/pdf' });
	await c.db.insert(attachments).values({
		areaId: c.membersAreaId,
		entryId: target.entryId ?? null,
		id,
		name: 'rechnung.pdf',
		occasionId: c.occasionId,
		size: 100,
		type: 'application/pdf',
		waveId: target.waveId,
	});
	return id;
}

/**
 * Which of some waves still exist.
 *
 * @param db The database.
 * @param ids The waves.
 * @returns The ids of those that exist, in the given order.
 */
async function existing(db: Db, ids: readonly string[]): Promise<string[]> {
	const rows = await db
		.select({ id: waves.id })
		.from(waves)
		.where(inArray(waves.id, [...ids]));
	return ids.filter((id) => rows.some((row) => row.id === id));
}

/**
 * How many rows of a wave's parts are left: all files, all invoice values, and the given entries
 * with their recipients.
 *
 * @param db The database.
 * @param entryIds The entries of the wave.
 * @returns The counts.
 */
async function rowsLeft(
	db: Db,
	entryIds: readonly string[],
): Promise<Readonly<Record<'attachments' | 'entries' | 'invoiceEntries' | 'recipients', number>>> {
	const ids = [...entryIds];
	const files = await db.select({ id: attachments.id }).from(attachments);
	const entries = await db
		.select({ id: outboxEntries.id })
		.from(outboxEntries)
		.where(inArray(outboxEntries.id, ids));
	const values = await db.select({ entryId: invoiceEntries.entryId }).from(invoiceEntries);
	const recipients = await db
		.select({ entryId: waveContacts.entryId })
		.from(waveContacts)
		.where(inArray(waveContacts.entryId, ids));
	return {
		attachments: files.length,
		entries: entries.length,
		invoiceEntries: values.length,
		recipients: recipients.length,
	};
}

/**
 * Whether the objects of some files are still in a storage.
 *
 * @param storage The storage.
 * @param fileIds The files.
 * @returns One flag per file, in the given order.
 */
async function objectsLeft(storage: ObjectStorage, fileIds: readonly string[]): Promise<boolean[]> {
	return Promise.all(
		fileIds.map(async (id) => (await storage.get(attachmentStorageKey(id))) !== null),
	);
}

/**
 * A recorder of the counts a task reports.
 *
 * @returns The counts and the function that records them.
 */
function recorder(): { counts: number[]; record: (count: number) => void } {
	const counts: number[] = [];
	return {
		counts,
		record: (count) => {
			counts.push(count);
		},
	};
}

/**
 * A storage whose `delete` fails for one key.
 *
 * @param inner The storage that does the rest.
 * @param failingKey The key that cannot be deleted.
 * @returns The storage.
 */
function failingFor(inner: ObjectStorage, failingKey: string): ObjectStorage {
	return {
		...inner,
		async delete(key) {
			if (key === failingKey) throw new Error(`storage down at ${key}`);
			await inner.delete(key);
		},
	};
}

describe('the waves retention task', () => {
	it('deletes an expired wave with its entries, recipients, invoice values, files and event', async () => {
		const c = await setUpWaveClub({ template: INVITATION });
		await insertContact(c.db, { email: 'anna@example.org', kind: 'member', memberNumber: '1' });
		await insertContact(c.db, { email: 'ben@example.org', kind: 'member', memberNumber: '2' });
		const storage = createMemoryStorage();
		const flyer = await storeAttachment(c.db, storage, c.sender, c.occasionId, {
			bytes: pdfBytes(),
			name: 'flyer.pdf',
		});
		const waveId = await confirmTestWave(c, NOW, [flyer.id], SAMPLE_EVENT);
		const entryIds = await waveEntryIds(c.db, waveId);
		const [firstEntry = ''] = entryIds;
		await c.db
			.update(waves)
			.set({ createdAt: monthsAgo(7) })
			.where(eq(waves.id, waveId));
		await c.db
			.update(outboxEntries)
			.set({ sentAt: monthsAgo(7), status: 'sent' })
			.where(eq(outboxEntries.waveId, waveId));
		const invoiceFile = await fileOf(c, storage, { entryId: firstEntry, waveId });
		await c.db
			.insert(invoiceEntries)
			.values({ entryId: firstEntry, number: 'R-2026-001', occasionId: c.occasionId });
		const { counts, record } = recorder();

		await expect(wavesTask.run(context(c.db, { record, storage }))).resolves.toStrictEqual({
			done: true,
		});
		expect(counts).toStrictEqual([1]);
		await expect(existing(c.db, [waveId])).resolves.toStrictEqual([]);
		await expect(rowsLeft(c.db, entryIds)).resolves.toStrictEqual({
			attachments: 0,
			entries: 0,
			invoiceEntries: 0,
			recipients: 0,
		});
		await expect(objectsLeft(storage, [flyer.id, invoiceFile])).resolves.toStrictEqual([
			false,
			false,
		]);
	});

	it('keeps a wave while an entry is planned or on its way', async () => {
		const c = await setUpWaveClub();
		const sent = { sentAt: monthsAgo(7), status: 'sent' } as const;
		const planned = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [sent, { status: 'planned' }],
		});
		const sending = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [sent, { status: 'sending' }],
		});
		const { counts, record } = recorder();

		await expect(wavesTask.run(context(c.db, { record }))).resolves.toStrictEqual({ done: true });
		expect(counts).toStrictEqual([]);
		await expect(existing(c.db, [planned, sending])).resolves.toStrictEqual([planned, sending]);
	});

	it('keeps a wave made 7 months ago that starts in 2 months', async () => {
		const c = await setUpWaveClub();
		const waveId = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [{ status: 'cancelled' }],
			notBefore: monthsAgo(-2),
		});

		await expect(wavesTask.run(context(c.db))).resolves.toStrictEqual({ done: true });
		await expect(existing(c.db, [waveId])).resolves.toStrictEqual([waveId]);
	});

	it('keeps a wave whose last entry was sent 5 months ago', async () => {
		const c = await setUpWaveClub();
		const waveId = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [
				{ sentAt: monthsAgo(7), status: 'sent' },
				{ sentAt: monthsAgo(5), status: 'sent' },
			],
		});

		await expect(wavesTask.run(context(c.db))).resolves.toStrictEqual({ done: true });
		await expect(existing(c.db, [waveId])).resolves.toStrictEqual([waveId]);
	});

	it('deletes a stopped wave once its stop is older than the period', async () => {
		const c = await setUpWaveClub();
		const cancelled = [{ status: 'cancelled' }, { status: 'cancelled' }] as const;
		const stoppedLongAgo = await waveWith(c, {
			createdAt: monthsAgo(8),
			entries: cancelled,
			stoppedAt: monthsAgo(7),
		});
		const stoppedLately = await waveWith(c, {
			createdAt: monthsAgo(8),
			entries: cancelled,
			stoppedAt: monthsAgo(5),
		});

		await wavesTask.run(context(c.db));

		await expect(existing(c.db, [stoppedLongAgo, stoppedLately])).resolves.toStrictEqual([
			stoppedLately,
		]);
	});

	it('does not keep an expired wave for an uncertain or a failed entry', async () => {
		const c = await setUpWaveClub();
		const sent = { sentAt: monthsAgo(7), status: 'sent' } as const;
		const uncertain = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [sent, { status: 'uncertain' }],
		});
		const failed = await waveWith(c, {
			createdAt: monthsAgo(7),
			entries: [sent, { status: 'failed' }],
		});
		const { counts, record } = recorder();

		await expect(wavesTask.run(context(c.db, { record }))).resolves.toStrictEqual({ done: true });
		expect(counts).toStrictEqual([1, 1]);
		await expect(existing(c.db, [uncertain, failed])).resolves.toStrictEqual([]);
	});

	it('keeps the bounce mark and the logbook row of a deleted entry, without the entry', async () => {
		const c = await setUpWaveClub();
		const waveId = await expiredWave(c);
		const [entryId = ''] = await waveEntryIds(c.db, waveId);
		await c.db.insert(contactBounces).values({
			contactKey: 'member:1',
			email: 'anna@example.org',
			entryId,
			kind: 'member',
			source: 'graph',
		});
		await c.db.insert(dateRuleMails).values({
			contactKey: 'member:1',
			entryId,
			occasionDate: '2026-05-11',
			occasionId: c.occasionId,
			state: 'mail',
			year: 2026,
			years: 40,
		});

		await wavesTask.run(context(c.db));

		await expect(existing(c.db, [waveId])).resolves.toStrictEqual([]);
		await expect(
			c.db.select({ entryId: contactBounces.entryId }).from(contactBounces),
		).resolves.toStrictEqual([{ entryId: null }]);
		await expect(
			c.db.select({ entryId: dateRuleMails.entryId }).from(dateRuleMails),
		).resolves.toStrictEqual([{ entryId: null }]);
	});

	it('keeps a wave with all its rows when a file cannot be deleted, and goes on', async () => {
		const c = await setUpWaveClub();
		const memory = createMemoryStorage();
		const stuck = await expiredWave(c, 9);
		const [stuckEntry = ''] = await waveEntryIds(c.db, stuck);
		const stuckFile = await fileOf(c, memory, { waveId: stuck });
		await c.db
			.insert(invoiceEntries)
			.values({ entryId: stuckEntry, number: 'R-2026-002', occasionId: c.occasionId });
		const next = await expiredWave(c, 8);
		const nextFile = await fileOf(c, memory, { waveId: next });
		const storage = failingFor(memory, attachmentStorageKey(stuckFile));
		const { counts, record } = recorder();

		const failure = await wavesTask
			.run(context(c.db, { record, storage }))
			.catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(AggregateError);
		expect(counts).toStrictEqual([1]);
		await expect(existing(c.db, [stuck, next])).resolves.toStrictEqual([stuck]);
		await expect(rowsLeft(c.db, [stuckEntry])).resolves.toStrictEqual({
			attachments: 1,
			entries: 1,
			invoiceEntries: 1,
			recipients: 0,
		});
		await expect(objectsLeft(memory, [stuckFile, nextFile])).resolves.toStrictEqual([true, false]);
	});

	it('deletes only waves without files when there is no storage', async () => {
		const c = await setUpWaveClub();
		const withWaveFile = await expiredWave(c);
		await fileOf(c, null, { waveId: withWaveFile });
		const withEntryFile = await expiredWave(c);
		const [entryId = ''] = await waveEntryIds(c.db, withEntryFile);
		await fileOf(c, null, { entryId, waveId: withEntryFile });
		const withoutFile = await expiredWave(c);

		await expect(wavesTask.run(context(c.db, { storage: null }))).resolves.toStrictEqual({
			done: true,
		});
		await expect(existing(c.db, [withWaveFile, withEntryFile, withoutFile])).resolves.toStrictEqual(
			[withWaveFile, withEntryFile],
		);
	});

	it('deletes more waves than a chunk in one run', async () => {
		const c = await setUpWaveClub();
		const ids = [await expiredWave(c), await expiredWave(c), await expiredWave(c)];
		const { counts, record } = recorder();

		await expect(createWavesTask(2).run(context(c.db, { record }))).resolves.toStrictEqual({
			done: true,
		});
		expect(counts).toStrictEqual([1, 1, 1]);
		await expect(existing(c.db, ids)).resolves.toStrictEqual([]);
	});

	it('stops at the deadline with the oldest waves deleted, and finishes in a later run', async () => {
		const c = await setUpWaveClub();
		const youngest = await expiredWave(c, 7);
		const oldest = await expiredWave(c, 9);
		const middle = await expiredWave(c, 8);
		const task = createWavesTask(2);
		let clock = NOW;
		const counts: number[] = [];
		// Each deleted wave takes a minute: the deadline passes once the first chunk is deleted.
		const firstRun = context(c.db, {
			deadline: NOW.getTime() + 2 * MINUTE_MS,
			now: () => clock,
			record: (count) => {
				counts.push(count);
				clock = new Date(clock.getTime() + MINUTE_MS);
			},
		});

		await expect(task.run(firstRun)).resolves.toStrictEqual({ done: false });
		expect(counts).toStrictEqual([1, 1]);
		await expect(existing(c.db, [oldest, middle, youngest])).resolves.toStrictEqual([youngest]);
		await expect(task.run(context(c.db))).resolves.toStrictEqual({ done: true });
		await expect(existing(c.db, [youngest])).resolves.toStrictEqual([]);
	});

	it('starts nothing once the deadline has passed', async () => {
		const c = await setUpWaveClub();
		const waveId = await expiredWave(c);

		const late = context(c.db, { deadline: NOW.getTime() });

		await expect(wavesTask.run(late)).resolves.toStrictEqual({ done: false });
		await expect(existing(c.db, [waveId])).resolves.toStrictEqual([waveId]);
	});
});

describe(expiredWaveIds, () => {
	it('lists the waves whose latest moment is oldest first, up to the limit', async () => {
		const c = await setUpWaveClub();
		// Made long ago, but sent only 7 months ago: younger than the one made 8 months ago.
		const sentLater = await waveWith(c, {
			createdAt: monthsAgo(10),
			entries: [{ sentAt: monthsAgo(7), status: 'sent' }],
		});
		const madeLater = await waveWith(c, { createdAt: monthsAgo(8) });
		const stoppedFirst = await waveWith(c, {
			createdAt: monthsAgo(11),
			stoppedAt: monthsAgo(9),
		});
		await waveWith(c, { createdAt: monthsAgo(2) });

		await expect(
			expiredWaveIds(c.db, CUTOFF, { limit: 10, withFiles: true }),
		).resolves.toStrictEqual([stoppedFirst, madeLater, sentLater]);
		await expect(
			expiredWaveIds(c.db, CUTOFF, { limit: 2, withFiles: true }),
		).resolves.toStrictEqual([stoppedFirst, madeLater]);
	});

	it('leaves out the waves with files unless asked for them', async () => {
		const c = await setUpWaveClub();
		const withFile = await expiredWave(c, 8);
		await fileOf(c, null, { waveId: withFile });
		const withoutFile = await expiredWave(c);

		await expect(
			expiredWaveIds(c.db, CUTOFF, { limit: 10, withFiles: false }),
		).resolves.toStrictEqual([withoutFile]);
		await expect(
			expiredWaveIds(c.db, CUTOFF, { limit: 10, withFiles: true }),
		).resolves.toStrictEqual([withFile, withoutFile]);
	});
});

describe(deleteExpiredWave, () => {
	it('keeps a wave that is not expired, and reports a missing one as kept', async () => {
		const c = await setUpWaveClub();
		const fresh = await waveWith(c, { createdAt: monthsAgo(1) });

		await expect(deleteExpiredWave(c.db, null, fresh, CUTOFF)).resolves.toBe('kept');
		await expect(deleteExpiredWave(c.db, null, randomUUID(), CUTOFF)).resolves.toBe('kept');
		await expect(existing(c.db, [fresh])).resolves.toStrictEqual([fresh]);
	});

	it('keeps an expired wave with a file without a storage', async () => {
		const c = await setUpWaveClub();
		const waveId = await expiredWave(c);
		await fileOf(c, null, { waveId });

		await expect(deleteExpiredWave(c.db, null, waveId, CUTOFF)).resolves.toBe('kept');
		await expect(deleteExpiredWave(c.db, createMemoryStorage(), waveId, CUTOFF)).resolves.toBe(
			'deleted',
		);
	});
});
