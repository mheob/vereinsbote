/*
 * Which days a switched-on rule still has to run (Design 6.3). Pure, on calendar dates, importing
 * only the rule module's `addDays`.
 */
import { CATCH_UP_DAYS } from './limits';
import { addDays } from './rule';

/** The days to run and the days that fell out of the catch-up window. */
interface DayPlan {
	readonly due: readonly string[];
	readonly missed: readonly string[];
}

/** The most missed days one plan lists (a year and a leap day). */
const MAX_MISSED_DAYS = 366;
/** One day, for steps of a day. */
const ONE_DAY = 1;

/**
 * The day before a day.
 *
 * @param day The day, `YYYY-MM-DD`.
 * @returns The day before.
 */
function dayBefore(day: string): string {
	return addDays(day, -ONE_DAY);
}

/**
 * Lists the days from `from` to `to`, both included, that are not finished.
 *
 * @param from The first day, `YYYY-MM-DD`.
 * @param to The last day, `YYYY-MM-DD`.
 * @param finished The days with status `done` or `missed`.
 * @returns The open days in order.
 */
function openDays(from: string, to: string, finished: ReadonlySet<string>): string[] {
	const days: string[] = [];
	for (let day = from; day <= to; day = addDays(day, ONE_DAY)) {
		if (!finished.has(day)) days.push(day);
	}
	return days;
}

/**
 * Plans the days of a rule: the unfinished days of the catch-up window before today and always
 * today (open until midnight); older unfinished days since the activation or the last finished day
 * are missed. A day is never before `activeSince`.
 *
 * @param input Today, the activation day, the finished days (`done` or `missed`, not `blocked`) and the latest of them.
 * @returns The days to run and the missed days.
 */
function planDays(
	input: Readonly<{
		today: string;
		activeSince: string;
		finished: ReadonlySet<string>;
		latestFinished: string | null;
	}>,
): DayPlan {
	const { activeSince, finished, latestFinished, today } = input;
	const windowStart = addDays(today, -CATCH_UP_DAYS);
	const dueFrom = activeSince > windowStart ? activeSince : windowStart;
	const due = [...openDays(dueFrom, dayBefore(today), finished), today];
	const afterLatest = latestFinished === null ? activeSince : addDays(latestFinished, ONE_DAY);
	let missedFrom = afterLatest > activeSince ? afterLatest : activeSince;
	const oldest = addDays(windowStart, -MAX_MISSED_DAYS);
	if (missedFrom < oldest) missedFrom = oldest;
	const missed = openDays(missedFrom, dayBefore(windowStart), finished);
	return { due, missed };
}

export { planDays };
export type { DayPlan };
