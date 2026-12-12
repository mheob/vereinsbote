import { writeAudit } from '@/server/audit/audit';
import { todayInClubZone } from '@/server/contacts/calendar';
import { errorLabelWithCause } from '@/server/error-label';
import { getState, setState } from '@/server/system-state';
import type { TickContext, TickStep } from '@/server/tick/tick';

import { orphanMarksTask, orphansTask } from './orphans';
import { auditLogTask } from './prune-audit-log';
import { dateRuleDaysTask, dateRuleMailsTask } from './prune-date-rules';
import { quotaDaysTask, senderMarkersTask, testMailClaimsTask } from './prune-leftovers';
import { logosTask } from './prune-logos';
import { archivedOccasionsTask } from './prune-occasions';
import { processedIdsTask } from './prune-processed-ids';
import { wavesTask } from './prune-waves';
import type { RetentionMonths } from './retention-limits';
import { getRetentionMonths } from './settings';

/** What a task gets: the tick context, the retention periods and the club day of the run. */
interface RetentionContext extends TickContext {
	readonly months: RetentionMonths;
	/** The club day of the run, `YYYY-MM-DD`. */
	readonly today: string;
	/**
	 * Reports rows a task has just deleted and committed. A task calls it after every committed
	 * delete, so a task that throws later still has its deletions counted in `retention.ran`.
	 */
	readonly recordDeleted: (count: number) => void;
}

/** One kind of data the step deletes after its retention period. */
interface RetentionTask {
	/** The key in the details of `retention.ran`, e.g. `auditLog`. */
	readonly name: string;
	/**
	 * Deletes chunks until `ctx.deadline` and reports each committed delete through
	 * `ctx.recordDeleted`; `done` when nothing due is left.
	 */
	readonly run: (ctx: RetentionContext) => Promise<Readonly<{ done: boolean }>>;
}

/**
 * The tasks in the order they run (plan decision 3): the orphaned entries are marked first and
 * deleted last.
 */
const RETENTION_TASKS: readonly RetentionTask[] = [
	orphanMarksTask,
	wavesTask,
	archivedOccasionsTask,
	dateRuleMailsTask,
	dateRuleDaysTask,
	auditLogTask,
	processedIdsTask,
	senderMarkersTask,
	testMailClaimsTask,
	quotaDaysTask,
	logosTask,
	orphansTask,
];

/** The tasks' input of a run: the context without the recorder, which belongs to the run. */
type RunBase = Omit<RetentionContext, 'recordDeleted'>;

interface RunOutcome {
	readonly counts: Readonly<Record<string, number>>;
	readonly failures: readonly unknown[];
	readonly moreWork: boolean;
}

/**
 * Runs one task; an error becomes a failure that names the task (and nothing else: the cause may
 * carry addresses) and counts as done, so the following tasks still run. What the task recorded
 * before it threw stays counted.
 *
 * @param ctx The context of the run, with the recorder of the task.
 * @param task The task.
 * @returns Whether the task is done, and its failure if it threw.
 */
async function runTask(
	ctx: RetentionContext,
	task: RetentionTask,
): Promise<{ done: boolean; failure: Error | null }> {
	try {
		return { ...(await task.run(ctx)), failure: null };
	} catch (error) {
		// oxlint-disable-next-line no-console -- the task name and the codes only
		console.error('retention task failed', task.name, errorLabelWithCause(error));
		return {
			done: true,
			failure: new Error(`retention task ${task.name} failed`, { cause: error }),
		};
	}
}

/**
 * Runs the tasks in order until one is not done or the deadline passes; collects what fails.
 *
 * @param base The context of the run.
 * @param tasks The tasks.
 * @returns The counts of deleted rows by task, the failures and whether work is left.
 */
async function runTasks(base: RunBase, tasks: readonly RetentionTask[]): Promise<RunOutcome> {
	const counts: Record<string, number> = {};
	const failures: unknown[] = [];
	for (const task of tasks) {
		if (base.now().getTime() >= base.deadline) return { counts, failures, moreWork: true };
		const ctx: RetentionContext = {
			...base,
			recordDeleted: (count) => {
				if (count > 0) counts[task.name] = (counts[task.name] ?? 0) + count;
			},
		};
		// oxlint-disable-next-line no-await-in-loop -- one task after another keeps the database load low
		const result = await runTask(ctx, task);
		if (result.failure !== null) failures.push(result.failure);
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
async function finishRun(ctx: RunBase, outcome: RunOutcome): Promise<boolean> {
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
 * A tick that deleted something, even one that failed, writes one `retention.ran` entry with the
 * counts the tasks recorded.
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
			const base: RunBase = { ...tickContext, months, today };
			const moreWork = await finishRun(base, await runTasks(base, tasks));
			return { moreWork };
		},
	};
}

const retention = createRetentionStep(RETENTION_TASKS);

export { createRetentionStep, RETENTION_TASKS, retention };
export type { RetentionContext, RetentionTask };
