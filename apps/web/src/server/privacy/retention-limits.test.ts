import { describe, expect, it } from 'vite-plus/test';

import {
	DEFAULT_RETENTION,
	isValidRetentionMonths,
	monthsBefore,
	RETENTION_LIMITS,
} from './retention-limits';

describe(isValidRetentionMonths, () => {
	it.each([
		['sendLogMonths', 1],
		['sendLogMonths', 24],
		['auditLogMonths', 3],
		['auditLogMonths', 36],
		['orphanMonths', 1],
		['orphanMonths', 36],
	] as const)('takes %s = %d', (setting, months) => {
		expect(isValidRetentionMonths(setting, months)).toBe(true);
	});

	it.each([
		['sendLogMonths', 0],
		['sendLogMonths', 25],
		['sendLogMonths', 6.5],
		['sendLogMonths', Number.NaN],
		['auditLogMonths', 2],
		['auditLogMonths', 37],
		['orphanMonths', 0],
		['orphanMonths', 37],
	] as const)('refuses %s = %d', (setting, months) => {
		expect(isValidRetentionMonths(setting, months)).toBe(false);
	});
});

describe('the default retention', () => {
	it('holds the defaults of the limits', () => {
		expect(DEFAULT_RETENTION).toStrictEqual({
			auditLogMonths: 12,
			orphanMonths: 12,
			sendLogMonths: 6,
		});
		expect(RETENTION_LIMITS.sendLogMonths.default).toBe(6);
	});
});

describe(monthsBefore, () => {
	it('clamps the day to the last day of the target month', () => {
		expect(monthsBefore(new Date('2026-08-31T10:00:00Z'), 6)).toStrictEqual(
			new Date('2026-02-28T10:00:00Z'),
		);
	});

	it('crosses the turn of the year', () => {
		expect(monthsBefore(new Date('2027-01-15T00:00:00Z'), 1)).toStrictEqual(
			new Date('2026-12-15T00:00:00Z'),
		);
	});
});
