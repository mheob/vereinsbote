/*
 * The rules of the retention periods: the default and range of each setting, and the date
 * before which an entry is old. Imports nothing: the settings form checks it in the browser too.
 */

type RetentionSetting = 'auditLogMonths' | 'orphanMonths' | 'sendLogMonths';

type RetentionMonths = Readonly<Record<RetentionSetting, number>>;

/** The default and the range (both ends included) of every retention period in months. */
const RETENTION_LIMITS: Readonly<
	Record<RetentionSetting, Readonly<{ default: number; max: number; min: number }>>
> = {
	auditLogMonths: { default: 12, max: 36, min: 3 },
	orphanMonths: { default: 12, max: 36, min: 1 },
	sendLogMonths: { default: 6, max: 24, min: 1 },
};

/** The periods without a stored setting. */
const DEFAULT_RETENTION: RetentionMonths = {
	auditLogMonths: RETENTION_LIMITS.auditLogMonths.default,
	orphanMonths: RETENTION_LIMITS.orphanMonths.default,
	sendLogMonths: RETENTION_LIMITS.sendLogMonths.default,
};

/**
 * Tells whether a number of months is valid for a setting: a whole number inside its range.
 *
 * @param setting The setting.
 * @param months The months.
 * @returns True when the setting takes them.
 */
function isValidRetentionMonths(setting: RetentionSetting, months: number): boolean {
	const { max, min } = RETENTION_LIMITS[setting];
	return Number.isInteger(months) && months >= min && months <= max;
}

/**
 * Goes back whole calendar months in UTC. The day is clamped to the last day of the target month.
 *
 * @param now The moment to start from.
 * @param months The months to go back.
 * @returns The earlier moment, with the same time of day.
 */
function monthsBefore(now: Date, months: number): Date {
	const target = new Date(now);
	// Day 1 first, so that the month change never overflows into the month after the target.
	target.setUTCDate(1);
	target.setUTCMonth(target.getUTCMonth() - months);
	const lastDay = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
	).getUTCDate();
	target.setUTCDate(Math.min(now.getUTCDate(), lastDay));
	return target;
}

export { DEFAULT_RETENTION, isValidRetentionMonths, monthsBefore, RETENTION_LIMITS };
export type { RetentionMonths, RetentionSetting };
