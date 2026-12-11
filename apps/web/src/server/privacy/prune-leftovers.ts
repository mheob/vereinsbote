/*
 * The retention of leftovers (design 7.7): the bounce markers of senders that are gone, the test
 * mail claims after their rolling hour, and the quota days after a week. None of them holds
 * personal data, but none is read again either.
 */
import { and, inArray, like, lt, notInArray, sql } from 'drizzle-orm';

import { sendQuotaDays, senders, systemState, testMailClaims } from '@/server/db/schema';

import type { RetentionContext, RetentionTask } from './retention-step';

/** Rows per delete statement. */
const LEFTOVERS_BATCH_SIZE = 1000;
/** A test mail claim only counts within a rolling hour; a day is far past it. */
const TEST_MAIL_CLAIM_DAYS = 1;
const DAY_MS = 86_400_000;
/** The quota of a club day is only read for today. */
const QUOTA_DAY_KEEP_DAYS = 7;
/** The prefix of a sender's marker; `\_` is the escaped wildcard of `like`. */
const MARKER_PREFIX = String.raw`graph\_bounces\_since:`;
const MARKER_PREFIX_LENGTH = 'graph_bounces_since:'.length;

/** Deletes one chunk of due rows and returns how many it deleted. */
type DeleteChunk = (ctx: RetentionContext, limit: number) => Promise<number>;

/**
 * Builds a task that deletes chunks until none is due or the tick's deadline passes.
 *
 * @param name The name of the task.
 * @param batchSize Rows per delete statement.
 * @param deleteChunk Deletes one chunk.
 * @returns The task.
 */
function chunkedTask(name: string, batchSize: number, deleteChunk: DeleteChunk): RetentionTask {
	return {
		name,
		async run(ctx) {
			for (;;) {
				if (ctx.now().getTime() >= ctx.deadline) return { done: false };
				// oxlint-disable-next-line no-await-in-loop -- each chunk is one short statement, by design
				const count = await deleteChunk(ctx, batchSize);
				ctx.recordDeleted(count);
				if (count < batchSize) return { done: true };
			}
		},
	};
}

/**
 * Builds the task that deletes the bounce markers of senders that no longer exist.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `senderMarkers` retention task.
 */
function createSenderMarkersTask(batchSize: number = LEFTOVERS_BATCH_SIZE): RetentionTask {
	return chunkedTask('senderMarkers', batchSize, async ({ db }) => {
		const senderId = sql<string>`substring(${systemState.key} from ${MARKER_PREFIX_LENGTH + 1}::integer)`;
		const orphaned = and(
			like(systemState.key, `${MARKER_PREFIX}%`),
			notInArray(senderId, db.select({ id: sql<string>`${senders.id}::text` }).from(senders)),
		);
		const old = db
			.select({ key: systemState.key })
			.from(systemState)
			.where(orphaned)
			.limit(batchSize);
		const rows = await db
			.delete(systemState)
			.where(and(inArray(systemState.key, old), orphaned))
			.returning({ key: systemState.key });
		return rows.length;
	});
}

/**
 * Builds the task that deletes the test mail claims older than a day.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `testMailClaims` retention task.
 */
function createTestMailClaimsTask(batchSize: number = LEFTOVERS_BATCH_SIZE): RetentionTask {
	return chunkedTask('testMailClaims', batchSize, async ({ db, now }) => {
		const cutoff = new Date(now().getTime() - TEST_MAIL_CLAIM_DAYS * DAY_MS);
		const isOld = lt(testMailClaims.at, cutoff);
		const old = db
			.select({ id: testMailClaims.id })
			.from(testMailClaims)
			.where(isOld)
			.limit(batchSize);
		const rows = await db
			.delete(testMailClaims)
			.where(and(inArray(testMailClaims.id, old), isOld))
			.returning({ id: testMailClaims.id });
		return rows.length;
	});
}

/**
 * Builds the task that deletes the quota days more than seven club days back.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `quotaDays` retention task.
 */
function createQuotaDaysTask(batchSize: number = LEFTOVERS_BATCH_SIZE): RetentionTask {
	return chunkedTask('quotaDays', batchSize, async ({ db, today }) => {
		const isOld = sql`${sendQuotaDays.day} < ${today}::date - ${QUOTA_DAY_KEEP_DAYS}::integer`;
		const old = db
			.select({ day: sendQuotaDays.day, scope: sendQuotaDays.scope })
			.from(sendQuotaDays)
			.where(isOld)
			.limit(batchSize);
		const rows = await db
			.delete(sendQuotaDays)
			.where(and(sql`(${sendQuotaDays.day}, ${sendQuotaDays.scope}) in ${old}`, isOld))
			.returning({ day: sendQuotaDays.day });
		return rows.length;
	});
}

const senderMarkersTask = createSenderMarkersTask();
const testMailClaimsTask = createTestMailClaimsTask();
const quotaDaysTask = createQuotaDaysTask();

export {
	createQuotaDaysTask,
	createSenderMarkersTask,
	createTestMailClaimsTask,
	quotaDaysTask,
	senderMarkersTask,
	testMailClaimsTask,
};
