/*
 * The retention of the processed ids (design 7.6): the Graph reports and Resend's webhook events
 * that the tick has seen are only kept so a retry changes nothing. After the send log's period a
 * retry no longer comes, so the ids go.
 */
import { and, inArray, lt, sql } from 'drizzle-orm';

import { processedReports, webhookEvents } from '@/server/db/schema';

import { monthsBefore } from './retention-limits';
import type { RetentionContext, RetentionTask } from './retention-step';

/** Rows per delete statement. */
const PROCESSED_IDS_BATCH_SIZE = 1000;

/** Deletes one chunk of the old rows of a table and returns how many it deleted. */
type DeleteChunk = (db: RetentionContext['db'], cutoff: Date, limit: number) => Promise<number>;

/**
 * Deletes a chunk of the processed reports before the cutoff.
 *
 * @param db The database.
 * @param cutoff Rows before it are old.
 * @param limit The most rows to delete.
 * @returns How many rows went.
 */
async function deleteReportsChunk(
	db: RetentionContext['db'],
	cutoff: Date,
	limit: number,
): Promise<number> {
	const isOld = lt(processedReports.processedAt, cutoff);
	const old = db
		.select({ connectionId: processedReports.connectionId, reportId: processedReports.reportId })
		.from(processedReports)
		.where(isOld)
		.limit(limit);
	const rows = await db
		.delete(processedReports)
		.where(
			and(sql`(${processedReports.connectionId}, ${processedReports.reportId}) in ${old}`, isOld),
		)
		.returning({ reportId: processedReports.reportId });
	return rows.length;
}

/**
 * Deletes a chunk of the webhook events before the cutoff.
 *
 * @param db The database.
 * @param cutoff Rows before it are old.
 * @param limit The most rows to delete.
 * @returns How many rows went.
 */
async function deleteEventsChunk(
	db: RetentionContext['db'],
	cutoff: Date,
	limit: number,
): Promise<number> {
	const isOld = lt(webhookEvents.receivedAt, cutoff);
	const old = db.select({ id: webhookEvents.id }).from(webhookEvents).where(isOld).limit(limit);
	const rows = await db
		.delete(webhookEvents)
		.where(and(inArray(webhookEvents.id, old), isOld))
		.returning({ id: webhookEvents.id });
	return rows.length;
}

const CHUNKS: readonly DeleteChunk[] = [deleteReportsChunk, deleteEventsChunk];

/**
 * Builds the task that deletes the processed reports and webhook events older than the send log's
 * period, chunk after chunk until none is left or the tick's deadline passes.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `processedIds` retention task.
 */
function createProcessedIdsTask(batchSize: number = PROCESSED_IDS_BATCH_SIZE): RetentionTask {
	return {
		name: 'processedIds',
		async run(ctx) {
			const cutoff = monthsBefore(ctx.now(), ctx.months.sendLogMonths);
			for (const deleteChunk of CHUNKS) {
				for (;;) {
					if (ctx.now().getTime() >= ctx.deadline) return { done: false };
					// oxlint-disable-next-line no-await-in-loop -- each chunk is one short statement, by design
					const count = await deleteChunk(ctx.db, cutoff, batchSize);
					ctx.recordDeleted(count);
					if (count < batchSize) break;
				}
			}
			return { done: true };
		},
	};
}

const processedIdsTask = createProcessedIdsTask();

export { createProcessedIdsTask, processedIdsTask };
