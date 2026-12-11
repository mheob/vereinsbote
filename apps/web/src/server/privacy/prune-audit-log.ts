import { and, inArray, lt } from 'drizzle-orm';

import { auditLog } from '@/server/db/schema';

import { monthsBefore } from './retention-limits';
import type { RetentionTask } from './retention-step';

/** Audit log entries per delete statement. */
const AUDIT_LOG_BATCH_SIZE = 1000;

/**
 * Builds the task that deletes the audit log entries older than the retention period, chunk after
 * chunk until none is left or the tick's deadline passes.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `auditLog` retention task.
 */
function createAuditLogTask(batchSize: number = AUDIT_LOG_BATCH_SIZE): RetentionTask {
	return {
		name: 'auditLog',
		async run(ctx) {
			const cutoff = monthsBefore(ctx.now(), ctx.months.auditLogMonths);
			const isOld = lt(auditLog.at, cutoff);
			let deleted = 0;
			for (;;) {
				if (ctx.now().getTime() >= ctx.deadline) return { deleted, done: false };
				const old = ctx.db.select({ id: auditLog.id }).from(auditLog).where(isOld).limit(batchSize);
				// oxlint-disable-next-line no-await-in-loop -- each chunk is one short statement, by design
				const rows = await ctx.db
					.delete(auditLog)
					.where(and(inArray(auditLog.id, old), isOld))
					.returning({ id: auditLog.id });
				deleted += rows.length;
				if (rows.length < batchSize) return { deleted, done: true };
			}
		},
	};
}

const auditLogTask = createAuditLogTask();

export { auditLogTask, createAuditLogTask };
