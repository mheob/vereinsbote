/*
 * The retention of archived occasions (design 7.3): an archived occasion whose last wave the send
 * log's retention deleted has nothing left to show. It goes with its opt-outs for this occasion,
 * its logbook and its days (the cascade), and the audit log gets the entry of a deletion without
 * an actor.
 */
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';

import { writeAudit } from '@/server/audit/audit';
import type { Db } from '@/server/db/client';
import { occasions, waves } from '@/server/db/schema';

import type { RetentionContext, RetentionTask } from './retention-step';

/** Occasions per query of the task (each occasion is deleted in a transaction of its own). */
const OCCASIONS_BATCH_SIZE = 50;

/** The occasion has no wave. */
const hasNoWave = sql`not exists (select 1 from ${waves} where ${waves.occasionId} = ${occasions.id})`;

/**
 * The archived occasions without a wave, in a stable order.
 *
 * @param db The database.
 * @param limit The most occasions to list.
 * @returns Their ids.
 */
async function archivedWithoutWaves(db: Db, limit: number): Promise<string[]> {
	const rows = await db
		.select({ id: occasions.id })
		.from(occasions)
		.where(and(isNotNull(occasions.archivedAt), hasNoWave))
		.orderBy(asc(occasions.id))
		.limit(limit);
	return rows.map(({ id }) => id);
}

/**
 * Deletes an archived occasion in one transaction: locks the row (a wave being made holds it),
 * counts the waves again and deletes it with the same audit entry as `removeOccasion`, without an
 * actor.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns True when it was deleted, false when it has a wave again, is not archived or is gone.
 */
async function deleteArchivedOccasion(db: Db, occasionId: string): Promise<boolean> {
	return db.transaction(async (tx) => {
		const [locked] = await tx
			.select({ areaId: occasions.areaId })
			.from(occasions)
			.where(and(eq(occasions.id, occasionId), isNotNull(occasions.archivedAt)))
			.for('update');
		if (locked === undefined) return false;
		const [empty] = await tx
			.select({ id: occasions.id })
			.from(occasions)
			.where(and(eq(occasions.id, occasionId), hasNoWave));
		if (empty === undefined) return false;
		await tx.delete(occasions).where(eq(occasions.id, occasionId));
		await writeAudit(tx, {
			action: 'occasion.deleted',
			actorUserId: null,
			details: { areaId: locked.areaId },
			target: `occasion:${occasionId}`,
		});
		return true;
	});
}

/**
 * Deletes the listed occasions one after another until the deadline.
 *
 * @param ctx The context of the run.
 * @param ids The occasions.
 * @returns How many were deleted, and whether the deadline stopped the chunk.
 */
async function deleteChunk(
	ctx: RetentionContext,
	ids: readonly string[],
): Promise<{ deleted: number; timedOut: boolean }> {
	let deleted = 0;
	for (const occasionId of ids) {
		if (ctx.now().getTime() >= ctx.deadline) return { deleted, timedOut: true };
		// oxlint-disable-next-line no-await-in-loop -- one occasion after another
		if (await deleteArchivedOccasion(ctx.db, occasionId)) {
			deleted += 1;
			ctx.recordDeleted(1);
		}
	}
	return { deleted, timedOut: false };
}

/**
 * Builds the task that deletes the archived occasions without waves.
 *
 * @param batchSize Occasions per query; tests make it small.
 * @returns The `archivedOccasions` retention task.
 */
function createArchivedOccasionsTask(batchSize: number = OCCASIONS_BATCH_SIZE): RetentionTask {
	return {
		name: 'archivedOccasions',
		async run(ctx) {
			while (ctx.now().getTime() < ctx.deadline) {
				// oxlint-disable-next-line no-await-in-loop -- one chunk after another
				const found = await archivedWithoutWaves(ctx.db, batchSize);
				// oxlint-disable-next-line no-await-in-loop -- one chunk after another
				const { deleted, timedOut } = await deleteChunk(ctx, found);
				if (timedOut) return { done: false };
				if (found.length < batchSize) return { done: true };
				// A whole chunk that stayed (a wave came meanwhile) would be found again: next tick.
				if (deleted === 0) return { done: false };
			}
			return { done: false };
		},
	};
}

const archivedOccasionsTask = createArchivedOccasionsTask();

export { archivedOccasionsTask, createArchivedOccasionsTask, deleteArchivedOccasion };
