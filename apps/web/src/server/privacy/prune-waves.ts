/*
 * The send log's retention (design 7.2, plan decision 4): a wave whose latest moment (made,
 * earliest start, stop, last sent entry) lies before the period and none of whose entries is
 * planned or on its way goes, with its files first. Uncertain and failed entries do not hold it:
 * after the period their decision is moot. The cascade takes the outbox entries, their recipients
 * (`wave_contacts`), the invoice values and the attachment rows; the event stands on the wave.
 * Bounce marks and the date rules' logbook keep their rows (`entry_id` becomes null).
 */
import type { SQL } from 'drizzle-orm';
import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';

import { attachmentStorageKey } from '@/server/attachments/attachments';
import type { Db } from '@/server/db/client';
import { attachments, outboxEntries, waves } from '@/server/db/schema';
import { errorLabelWithCause } from '@/server/error-label';
import type { ObjectStorage } from '@/server/storage/storage';

import { monthsBefore } from './retention-limits';
import type { RetentionContext, RetentionTask } from './retention-step';

/** Waves per query of the task (each wave is deleted in a transaction of its own). */
const WAVES_BATCH_SIZE = 20;

/**
 * The latest moment of a wave: made, earliest start, stop and the last sent entry. `greatest`
 * skips what is null; `created_at` never is.
 */
const latestMoment = sql`greatest(${waves.createdAt}, ${waves.notBefore}, ${waves.stoppedAt}, (select max(${outboxEntries.sentAt}) from ${outboxEntries} where ${outboxEntries.waveId} = ${waves.id}))`;

/** An entry of the wave waits for the outbox or is on its way. */
const stillSends = sql`exists (select 1 from ${outboxEntries} where ${outboxEntries.waveId} = ${waves.id} and ${outboxEntries.status} in ('planned', 'sending'))`;

/** A file hangs at the wave or at one of its entries. */
const hasFiles = sql`exists (select 1 from ${attachments} where ${attachments.waveId} = ${waves.id} or ${attachments.entryId} in (select ${outboxEntries.id} from ${outboxEntries} where ${outboxEntries.waveId} = ${waves.id}))`;

/**
 * The condition of an expired wave, on the table `waves`.
 *
 * @param cutoff Waves whose latest moment is before it are old.
 * @param withFiles Whether waves with files count; without a storage they cannot be deleted.
 * @returns The condition.
 */
function expired(cutoff: Date, withFiles: boolean): SQL | undefined {
	return and(
		// The latest moment is never before `created_at`: a cheap first test.
		lt(waves.createdAt, cutoff),
		sql`${latestMoment} < ${cutoff.toISOString()}::timestamptz`,
		sql`not ${stillSends}`,
		withFiles ? undefined : sql`not ${hasFiles}`,
	);
}

/**
 * The expired waves, the oldest latest moment first.
 *
 * @param db The database.
 * @param cutoff Waves whose latest moment is before it are old (`monthsBefore(now, sendLogMonths)`).
 * @param options Whether waves with files count, and how many waves at most.
 * @param options.withFiles False leaves out the waves with a file at the wave or an entry.
 * @param options.limit The most waves to list.
 * @returns Their ids.
 */
async function expiredWaveIds(
	db: Db,
	cutoff: Date,
	options: Readonly<{ withFiles: boolean; limit: number }>,
): Promise<string[]> {
	const rows = await db
		.select({ id: waves.id })
		.from(waves)
		.where(expired(cutoff, options.withFiles))
		.orderBy(latestMoment, asc(waves.id))
		.limit(options.limit);
	return rows.map(({ id }) => id);
}

/**
 * Locks a wave and all its entries (`for update`; the wave first, as `resendUncertain` takes the
 * wave before its entry) and tests the condition again under the locks.
 *
 * @param tx The transaction.
 * @param waveId The wave.
 * @param expiry The condition of an expired wave.
 * @param expiry.cutoff Waves whose latest moment is before it are old.
 * @param expiry.withFiles Whether a wave with files counts.
 * @returns True when the wave exists and is still expired.
 */
async function lockExpiredWave(
	tx: Db,
	waveId: string,
	expiry: Readonly<{ cutoff: Date; withFiles: boolean }>,
): Promise<boolean> {
	const [wave] = await tx
		.select({ id: waves.id })
		.from(waves)
		.where(eq(waves.id, waveId))
		.for('update');
	if (wave === undefined) return false;
	await tx
		.select({ id: outboxEntries.id })
		.from(outboxEntries)
		.where(eq(outboxEntries.waveId, waveId))
		.orderBy(asc(outboxEntries.id))
		.for('update');
	const [still] = await tx
		.select({ id: waves.id })
		.from(waves)
		.where(and(eq(waves.id, waveId), expired(expiry.cutoff, expiry.withFiles)));
	return still !== undefined;
}

/**
 * Deletes the objects of all files of a wave and of its entries, one after another; a missing
 * object is no error.
 *
 * @param tx The transaction.
 * @param storage The object storage.
 * @param waveId The wave.
 */
async function deleteObjects(tx: Db, storage: ObjectStorage, waveId: string): Promise<void> {
	const entries = tx
		.select({ id: outboxEntries.id })
		.from(outboxEntries)
		.where(eq(outboxEntries.waveId, waveId));
	const ofWave = or(eq(attachments.waveId, waveId), inArray(attachments.entryId, entries));
	const files = await tx.select({ id: attachments.id }).from(attachments).where(ofWave);
	for (const { id } of files) {
		// oxlint-disable-next-line no-await-in-loop -- one object after another keeps the storage load low
		await storage.delete(attachmentStorageKey(id));
	}
}

/**
 * Deletes an expired wave in one transaction: it locks the wave and all its entries, tests the
 * condition again, deletes the objects of all files of the wave and its entries, then the wave;
 * the cascade takes the rest. A failing storage rolls the transaction back, so the wave keeps all
 * its rows and the next run finds it again. Without a storage a wave with files stays.
 *
 * @param db The database.
 * @param storage The object storage; null when none is set up.
 * @param waveId The wave.
 * @param cutoff Waves whose latest moment is before it are old.
 * @returns `deleted`, or `kept` when the wave is no longer expired or is gone.
 */
// oxlint-disable-next-line max-params -- the plan fixes this signature
async function deleteExpiredWave(
	db: Db,
	storage: ObjectStorage | null,
	waveId: string,
	cutoff: Date,
): Promise<'deleted' | 'kept'> {
	return db.transaction(async (tx) => {
		const withFiles = storage !== null;
		if (!(await lockExpiredWave(tx, waveId, { cutoff, withFiles }))) return 'kept';
		if (storage !== null) await deleteObjects(tx, storage, waveId);
		await tx.delete(waves).where(eq(waves.id, waveId));
		return 'deleted';
	});
}

/** What one run of the task carries from wave to wave. */
interface RunState {
	readonly cutoff: Date;
	/** Waves of this run that stay (kept on the second test, or failed): later queries skip them. */
	readonly passed: ReadonlySet<string>;
	/** Remembers a wave that stays. */
	readonly pass: (waveId: string) => void;
	/** Collects the failure of a wave. */
	readonly fail: (error: unknown) => void;
}

/**
 * Tells whether the tick's deadline has passed.
 *
 * @param ctx The context of the run.
 * @returns True when no more work may start.
 */
function pastDeadline(ctx: RetentionContext): boolean {
	return ctx.now().getTime() >= ctx.deadline;
}

/**
 * Deletes one wave and records it; a wave that stays or fails is remembered as passed, a failure
 * is collected and logged by its codes only.
 *
 * @param ctx The context of the run.
 * @param state The state of the run.
 * @param waveId The wave.
 */
async function deleteOne(ctx: RetentionContext, state: RunState, waveId: string): Promise<void> {
	try {
		const outcome = await deleteExpiredWave(ctx.db, ctx.storage, waveId, state.cutoff);
		if (outcome === 'deleted') {
			ctx.recordDeleted(1);
			return;
		}
	} catch (error) {
		// oxlint-disable-next-line no-console -- the codes only: a message may name a storage key
		console.error('expired wave not deleted', errorLabelWithCause(error));
		state.fail(error);
	}
	state.pass(waveId);
}

/**
 * Deletes the expired waves chunk after chunk, until none is left or the deadline passes.
 *
 * @param ctx The context of the run.
 * @param state The state of the run.
 * @param batchSize Waves per query.
 * @returns True when no expired wave this run could delete is left.
 */
async function deleteExpiredWaves(
	ctx: RetentionContext,
	state: RunState,
	batchSize: number,
): Promise<boolean> {
	const withFiles = ctx.storage !== null;
	for (;;) {
		if (pastDeadline(ctx)) return false;
		// The passed waves are still expired: ask for as many more, so a chunk holds new ones.
		const limit = batchSize + state.passed.size;
		// oxlint-disable-next-line no-await-in-loop -- one chunk after another
		const found = await expiredWaveIds(ctx.db, state.cutoff, { limit, withFiles });
		const fresh = found.filter((waveId) => !state.passed.has(waveId));
		for (const waveId of fresh) {
			if (pastDeadline(ctx)) return false;
			// oxlint-disable-next-line no-await-in-loop -- one wave after another keeps the load low
			await deleteOne(ctx, state, waveId);
		}
		if (found.length < limit) return true;
	}
}

/**
 * Builds the task that deletes the expired waves with their files, the oldest first, each in a
 * transaction of its own. A wave whose files cannot be deleted stays with all its rows; the task
 * goes on with the next and throws an `AggregateError` of the failures at the end.
 *
 * @param batchSize Waves per query; tests make it small.
 * @returns The `waves` retention task.
 */
function createWavesTask(batchSize: number = WAVES_BATCH_SIZE): RetentionTask {
	return {
		name: 'waves',
		async run(ctx) {
			const passed = new Set<string>();
			const failures: unknown[] = [];
			const state: RunState = {
				cutoff: monthsBefore(ctx.now(), ctx.months.sendLogMonths),
				fail: (error) => {
					failures.push(error);
				},
				pass: (waveId) => {
					passed.add(waveId);
				},
				passed,
			};
			const done = await deleteExpiredWaves(ctx, state, batchSize);
			if (failures.length > 0) {
				throw new AggregateError(failures, 'Deleting expired waves failed.');
			}
			return { done };
		},
	};
}

const wavesTask = createWavesTask();

export { createWavesTask, deleteExpiredWave, expiredWaveIds, wavesTask };
