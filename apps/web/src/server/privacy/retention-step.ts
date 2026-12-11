import { writeAudit } from '@/server/audit/audit';
import { todayInClubZone } from '@/server/contacts/calendar';
import { errorLabel } from '@/server/error-label';
import { getState, setState } from '@/server/system-state';
import type { TickContext, TickStep } from '@/server/tick/tick';

import { auditLogTask } from './prune-audit-log';
import type { RetentionMonths } from './retention-limits';
import { getRetentionMonths } from './settings';

/** What a task gets: the tick context, the retention periods and the club day of the run. */
interface RetentionContext extends TickContext {
	readonly months: RetentionMonths;
	/** The club day of the run, `YYYY-MM-DD`. */
	readonly today: string;
}

/** One kind of data the step deletes after its retention period. */
interface RetentionTask {
	/** The key in the details of `retention.ran`, e.g. `auditLog`. */
	readonly name: string;
	/** Deletes chunks until `ctx.deadline`; `done` when nothing due is left. */
	readonly run: (ctx: RetentionContext) => Promise<Readonly<{ deleted: number; done: boolean }>>;
}

/**
 * The tasks in the order they run (plan decision 3). Later tasks of the sub-plan join at their
 * place.
 */
const RETENTION_TASKS: readonly RetentionTask[] = [auditLogTask];

interface RunOutcome {
	readonly counts: Readonly<Record<string, number>>;
	readonly failures: readonly unknown[];
	readonly moreWork: boolean;
}

/**
 * Runs one task; an error becomes a failure that names the task (and nothing else: the cause may
 * carry addresses) and counts as done, so the following tasks still run.
 *
 * @param ctx The context of the run.
 * @param task The task.
 * @returns What the task deleted, whether it is done, and its failure if it threw.
 */
async function runTask(
	ctx: RetentionContext,
	task: RetentionTask,
): Promise<{ deleted: number; done: boolean; failure: Error | null }> {
	try {
		return { ...(await task.run(ctx)), failure: null };
	} catch (error) {
		console.error('retention task failed', task.name, errorLabel(error));
		return {
			deleted: 0,
			done: true,
			failure: new Error(`retention task ${task.name} failed`, { cause: error }),
		};
	}
}

/**
 * Runs the tasks in order until one is not done or the deadline passes; collects what fails.
 *
 * @param ctx The context of the run.
 * @param tasks The tasks.
 * @returns The counts of deleted rows by task, the failures and whether work is left.
 */
async function runTasks(
	ctx: RetentionContext,
	tasks: readonly RetentionTask[],
): Promise<RunOutcome> {
	const counts: Record<string, number> = {};
	const failures: unknown[] = [];
	for (const task of tasks) {
		if (ctx.now().getTime() >= ctx.deadline) return { counts, failures, moreWork: true };
		// oxlint-disable-next-line no-await-in-loop -- one task after another keeps the database load low
		const result = await runTask(ctx, task);
		if (result.failure !== null) failures.push(result.failure);
		if (result.deleted > 0) counts[task.name] = result.deleted;
		if (!result.done) return { counts, failures, moreWork: true };
	}
	return { counts, failures, moreWork: false };
}

/**
 * Logs what the run deleted, stores the day when everything is done, and throws the failures.
 *
 * @param ctx The context of the run.
 * @param outcome What the tasks did.
 * @returns Whether work is left.
 */
async function finishRun(ctx: RetentionContext, outcome: RunOutcome): Promise<boolean> {
	if (Object.keys(outcome.counts).length > 0) {
		await writeAudit(ctx.db, {
			action: 'retention.ran',
			actorUserId: null,
			details: outcome.counts,
		});
	}
	if (outcome.failures.length > 0) throw new AggregateError(outcome.failures, 'Retention failed.');
	if (!outcome.moreWork) await setState(ctx.db, 'retention_day', ctx.today);
	return outcome.moreWork;
}

/**
 * Builds the daily step that deletes what outlived its retention period. It runs once per club
 * day: when every task finished without an error, the day is stored in `retention_day`. A task
 * that is not done stops the run with `moreWork` (the next tick continues with it); a task that
 * throws is collected, the others still run, and the step throws an `AggregateError` at the end.
 * A run that deleted something writes one `retention.ran` entry with the counts.
 *
 * @param tasks The tasks, in order.
 * @returns The `retention` tick step.
 */
function createRetentionStep(tasks: readonly RetentionTask[]): TickStep {
	return {
		name: 'retention',
		async run(tickContext) {
			const today = todayInClubZone(tickContext.now());
			if ((await getState<string>(tickContext.db, 'retention_day')) === today) {
				return { moreWork: false };
			}
			const months = await getRetentionMonths(tickContext.db);
			const ctx: RetentionContext = { ...tickContext, months, today };
			const moreWork = await finishRun(ctx, await runTasks(ctx, tasks));
			return { moreWork };
		},
	};
}

const retention = createRetentionStep(RETENTION_TASKS);

export { createRetentionStep, RETENTION_TASKS, retention };
export type { RetentionContext, RetentionTask };
