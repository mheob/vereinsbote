/*
 * The texts of the dashboard (Design 10): the age of an instant („vor 5 Minuten“, „noch nie“), the
 * last run of the tick and its disturbance, the problems that block a day of an occasion, the
 * reasons of „bitte anders gratulieren“, the age of the imports, and the numbers of the outbox and
 * of an area's sending. Pure and browser-safe: the components show what these return.
 */
import { formatClubDateTime } from '@/components/sending/schedule';
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import type { MessageKey } from '@/i18n/translate';
import type { AreaDashboard, OtherwiseCase } from '@/server/dashboard/areas';
import type { OperationsOverview, OutboxCounts } from '@/server/dashboard/operations';
import type { DayProblem } from '@/server/date-rules/compile';

/** A label with its value, as the dashboard lists numbers and ages. */
type Line = Readonly<{ id: string; label: string; value: string }>;

/** The last run of the tick as the operations section has it. */
type LastTick = OperationsOverview['lastTick'];

/** The last imports as the operations section has them. */
type Imports = OperationsOverview['imports'];

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** The text of each problem that blocks a day; the type keeps every code of the step named. */
const PROBLEM_KEYS = {
	compile: 'dashboard.problem.compile',
	field: 'dashboard.problem.field',
	missingBrand: 'dashboard.problem.missingBrand',
	senderNotReleased: 'dashboard.problem.senderNotReleased',
} as const satisfies Readonly<Record<DayProblem, MessageKey>>;

/** The text of each reason of „bitte anders gratulieren“. */
const REASON_KEYS = {
	bounced: 'dashboard.reason.bounced',
	invalidEmail: 'dashboard.reason.invalidEmail',
	noEmail: 'dashboard.reason.noEmail',
	rejected: 'dashboard.reason.rejected',
} as const satisfies Readonly<Record<OtherwiseCase['reason'], MessageKey>>;

/**
 * A count with the text of one or of many.
 *
 * @param locale The language.
 * @param count The count, at least 1.
 * @param keys The text of one and the text of many (with `{count}`).
 * @returns The text.
 */
function countText(
	locale: Locale,
	count: number,
	keys: readonly [one: MessageKey, many: MessageKey],
): string {
	const [one, many] = keys;
	return count === 1 ? translate(locale, one) : translate(locale, many, { count });
}

/**
 * How long ago an instant was: „gerade eben“ within the first minute (and for an instant ahead),
 * then in whole minutes, hours and days; „noch nie“ without one or for one that cannot be read.
 *
 * @param at The instant, or null.
 * @param now The instant the age is judged at.
 * @param locale The language.
 * @returns The text.
 */
function ageText(at: Date | null, now: Date, locale: Locale): string {
	if (at === null || Number.isNaN(at.getTime())) return translate(locale, 'dashboard.age.never');
	const age = now.getTime() - at.getTime();
	if (age < MINUTE_MS) return translate(locale, 'dashboard.age.justNow');
	if (age < HOUR_MS) {
		return countText(locale, Math.floor(age / MINUTE_MS), [
			'dashboard.age.minutesOne',
			'dashboard.age.minutes',
		]);
	}
	if (age < DAY_MS) {
		return countText(locale, Math.floor(age / HOUR_MS), [
			'dashboard.age.hoursOne',
			'dashboard.age.hours',
		]);
	}
	return countText(locale, Math.floor(age / DAY_MS), [
		'dashboard.age.daysOne',
		'dashboard.age.days',
	]);
}

/**
 * When the tick last ran: its age and the instant on the club's clock, or that it never ran.
 *
 * @param lastTick The last run.
 * @param now The instant the age is judged at.
 * @param locale The language.
 * @returns The text.
 */
function lastRunText(lastTick: LastTick, now: Date, locale: Locale): string {
	if (lastTick.at === null) {
		return translate(locale, 'dashboard.tick.last', { age: ageText(null, now, locale) });
	}
	const at = new Date(lastTick.at);
	return translate(locale, 'dashboard.tick.lastAt', {
		age: ageText(at, now, locale),
		at: formatClubDateTime(at, locale),
	});
}

/**
 * The disturbance of the tick: its last run is older than an hour, or it never ran (Design 10.1).
 *
 * @param lastTick The last run.
 * @param locale The language.
 * @returns The text, or null while the runs come.
 */
function tickDisturbanceText(lastTick: LastTick, locale: Locale): string | null {
	if (!lastTick.stale) return null;
	return translate(
		locale,
		lastTick.at === null ? 'dashboard.tick.staleNever' : 'dashboard.tick.stale',
	);
}

/**
 * Whether a code has a text of its own.
 *
 * @param code The code.
 * @returns True for a problem of a day.
 */
function isKnownProblem(code: string): code is keyof typeof PROBLEM_KEYS {
	return Object.hasOwn(PROBLEM_KEYS, code);
}

/**
 * The text of the problem that blocks a day of an occasion.
 *
 * @param problem The code, as the step stored it.
 * @param locale The language.
 * @returns The text; for a code the app does not know a general one that names it.
 */
function problemText(problem: string, locale: Locale): string {
	return isKnownProblem(problem)
		? translate(locale, PROBLEM_KEYS[problem])
		: translate(locale, 'dashboard.problem.unknown', { code: problem });
}

/**
 * The text of why a member gets no automatic mail because of the address.
 *
 * @param reason The reason.
 * @param locale The language.
 * @returns The text.
 */
function reasonText(reason: OtherwiseCase['reason'], locale: Locale): string {
	return translate(locale, REASON_KEYS[reason]);
}

/**
 * The age of the last member import with its limit (sub-plan 2), or that none was imported yet.
 *
 * @param members The freshness of the member data.
 * @param now The instant the age is judged at.
 * @param locale The language.
 * @returns The text.
 */
function memberImportText(members: Imports['members'], now: Date, locale: Locale): string {
	if (members.lastImportAt === null) return translate(locale, 'home.firstImport');
	const age = ageText(members.lastImportAt, now, locale);
	return translate(locale, members.stale ? 'dashboard.imports.stale' : 'dashboard.imports.fresh', {
		age,
		weeks: members.weeks,
	});
}

/**
 * The age of the last imports: of the members with its limit (sub-plan 2), or that none was
 * imported yet, and of the partners.
 *
 * @param imports When the last imports were confirmed, and whether the member data is old.
 * @param now The instant the ages are judged at.
 * @param locale The language.
 * @returns The lines, members first.
 */
function importLines(imports: Imports, now: Date, locale: Locale): Line[] {
	const { members, partners } = imports;
	const partnersAt = partners.lastImportAt === null ? null : new Date(partners.lastImportAt);
	return [
		{
			id: 'members',
			label: translate(locale, 'dashboard.imports.members'),
			value: memberImportText(members, now, locale),
		},
		{
			id: 'partners',
			label: translate(locale, 'dashboard.imports.partners'),
			value: ageText(partnersAt, now, locale),
		},
	];
}

/**
 * The numbers of the outbox: planned (of those due), sending, uncertain, failed, and the bounces
 * of the last 30 days.
 *
 * @param outbox The numbers.
 * @param locale The language.
 * @returns The lines, in that order.
 */
function outboxLines(outbox: OutboxCounts, locale: Locale): Line[] {
	const { bounced30d, due, failed, planned, sending, uncertain } = outbox;
	return [
		{
			id: 'planned',
			label: translate(locale, 'dashboard.outbox.planned'),
			value: translate(locale, 'dashboard.outbox.plannedCount', { count: planned, due }),
		},
		{ id: 'sending', label: translate(locale, 'dashboard.outbox.sending'), value: String(sending) },
		{
			id: 'uncertain',
			label: translate(locale, 'dashboard.outbox.uncertain'),
			value: String(uncertain),
		},
		{ id: 'failed', label: translate(locale, 'dashboard.outbox.failed'), value: String(failed) },
		{
			id: 'bounced',
			label: translate(locale, 'dashboard.outbox.bounced'),
			value: String(bounced30d),
		},
	];
}

/**
 * The numbers of an area's sending: its uncertain and failed entries, and its bounce marks.
 *
 * @param sending The numbers.
 * @param locale The language.
 * @returns The lines, in that order.
 */
function areaSendingLines(sending: AreaDashboard['sending'], locale: Locale): Line[] {
	return [
		{
			id: 'uncertain',
			label: translate(locale, 'dashboard.sending.uncertain'),
			value: String(sending.uncertain),
		},
		{
			id: 'failed',
			label: translate(locale, 'dashboard.sending.failed'),
			value: String(sending.failed),
		},
		{
			id: 'bounces',
			label: translate(locale, 'dashboard.sending.bounces'),
			value: String(sending.bounces),
		},
	];
}

export {
	ageText,
	areaSendingLines,
	importLines,
	lastRunText,
	outboxLines,
	problemText,
	reasonText,
	tickDisturbanceText,
};
export type { Line };
