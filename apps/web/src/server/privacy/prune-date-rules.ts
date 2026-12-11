/*
 * The retention of the date rules' bookkeeping (design 7.4). The logbook keeps its rows for 366
 * days and the step's catch-up window after the occasion's date, so no member gets a second mail
 * of a year, and then until the send log's period has passed. A day row goes after 366 days; the
 * latest day of each occasion stays, as the step resumes from it. Dates are club days compared as
 * dates in SQL.
 */
import { and, inArray, lt, sql } from 'drizzle-orm';

import { CATCH_UP_DAYS } from '@/server/date-rules/limits';
import { dateRuleDays, dateRuleMails } from '@/server/db/schema';

import { monthsBefore } from './retention-limits';
import type { RetentionTask } from './retention-step';

/** Rows per delete statement. */
const DATE_RULES_BATCH_SIZE = 1000;
/** Days after which a day row may go: a year with a leap day. */
const DATE_RULE_DAYS_TO_KEEP = 366;
/**
 * Days after which a logbook row may go: a year with a leap day and the days the step still
 * catches up, so a row and a day the step can still run never share a year (the logbook's unique
 * key holds a year).
 */
const LOGBOOK_DAYS_TO_KEEP = DATE_RULE_DAYS_TO_KEEP + CATCH_UP_DAYS;

/**
 * Builds the task that deletes the logbook rows whose occasion date is more than 366 days and the
 * step's catch-up window before the club day and which were made before the send log's cutoff.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `dateRuleMails` retention task.
 */
function createDateRuleMailsTask(batchSize: number = DATE_RULES_BATCH_SIZE): RetentionTask {
	return {
		name: 'dateRuleMails',
		async run(ctx) {
			const cutoff = monthsBefore(ctx.now(), ctx.months.sendLogMonths);
			const isOld = and(
				sql`${dateRuleMails.occasionDate} < ${ctx.today}::date - ${LOGBOOK_DAYS_TO_KEEP}::integer`,
				lt(dateRuleMails.createdAt, cutoff),
			);
			for (;;) {
				if (ctx.now().getTime() >= ctx.deadline) return { done: false };
				const old = ctx.db
					.select({ id: dateRuleMails.id })
					.from(dateRuleMails)
					.where(isOld)
					.limit(batchSize);
				// oxlint-disable-next-line no-await-in-loop -- each chunk is one short statement, by design
				const rows = await ctx.db
					.delete(dateRuleMails)
					.where(and(inArray(dateRuleMails.id, old), isOld))
					.returning({ id: dateRuleMails.id });
				ctx.recordDeleted(rows.length);
				if (rows.length < batchSize) return { done: true };
			}
		},
	};
}

/**
 * Builds the task that deletes the day rows more than 366 days before the club day, except the
 * latest day of each occasion.
 *
 * @param batchSize Rows per delete statement; tests make it small.
 * @returns The `dateRuleDays` retention task.
 */
function createDateRuleDaysTask(batchSize: number = DATE_RULES_BATCH_SIZE): RetentionTask {
	return {
		name: 'dateRuleDays',
		async run(ctx) {
			// The select lists `day` first (sorted keys), so the tuple does too. Inside the subquery the table is the inner one; `later` is the occasion's newer day.
			const isOld = and(
				sql`${dateRuleDays.day} < ${ctx.today}::date - ${DATE_RULE_DAYS_TO_KEEP}::integer`,
				sql`exists (select 1 from date_rule_days later where later.occasion_id = ${dateRuleDays.occasionId} and later.day > ${dateRuleDays.day})`,
			);
			for (;;) {
				if (ctx.now().getTime() >= ctx.deadline) return { done: false };
				const old = ctx.db
					.select({ day: dateRuleDays.day, occasionId: dateRuleDays.occasionId })
					.from(dateRuleDays)
					.where(isOld)
					.limit(batchSize);
				// oxlint-disable-next-line no-await-in-loop -- each chunk is one short statement, by design
				const rows = await ctx.db
					.delete(dateRuleDays)
					.where(sql`(${dateRuleDays.day}, ${dateRuleDays.occasionId}) in ${old}`)
					.returning({ day: dateRuleDays.day });
				ctx.recordDeleted(rows.length);
				if (rows.length < batchSize) return { done: true };
			}
		},
	};
}

const dateRuleMailsTask = createDateRuleMailsTask();
const dateRuleDaysTask = createDateRuleDaysTask();

export { createDateRuleDaysTask, createDateRuleMailsTask, dateRuleDaysTask, dateRuleMailsTask };
