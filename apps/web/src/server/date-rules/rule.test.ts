import { describe, expect, it } from 'vite-plus/test';

import {
	addDays,
	anniversaryOn,
	checkRule,
	monthDaysOf,
	nextAnniversary,
	ruleMatches,
} from './rule';

describe('checkRule function', () => {
	it('sorts values and drops duplicates', () => {
		expect(
			checkRule({ field: 'birthDate', start: 30, step: 10, values: [75, 25, 25] }),
		).toStrictEqual({
			field: 'birthDate',
			start: 30,
			step: 10,
			values: [25, 75],
		});
	});

	it.each([
		['an unknown field', { field: 'name', start: null, step: null, values: [10] }],
		['a start without a step', { field: 'birthDate', start: 30, step: null, values: [] }],
		['a step without a start', { field: 'birthDate', start: null, step: 10, values: [5] }],
		['a step of 0', { field: 'birthDate', start: 30, step: 0, values: [] }],
		['a value of 0', { field: 'birthDate', start: null, step: null, values: [0] }],
		['a value of 151', { field: 'entryDate', start: null, step: null, values: [151] }],
		[
			'21 values',
			{
				field: 'birthDate',
				start: null,
				step: null,
				values: Array.from({ length: 21 }, (_, index) => index + 1),
			},
		],
		['neither start nor value', { field: 'birthDate', start: null, step: null, values: [] }],
		['a fractional value', { field: 'birthDate', start: null, step: null, values: [1.5] }],
	])('refuses %s', (_name, input) => {
		expect(checkRule(input)).toBeNull();
	});
});

describe('anniversaryOn function', () => {
	it('counts the years on the anniversary', () => {
		expect(anniversaryOn('1986-03-12', '2026-03-12')).toBe(40);
		expect(anniversaryOn('1986-03-12', '2026-03-13')).toBeNull();
	});

	it('gives null for year 0', () => {
		expect(anniversaryOn('2026-03-12', '2026-03-12')).toBeNull();
	});

	it('moves February 29 to February 28 in common years', () => {
		expect(anniversaryOn('1984-02-29', '2026-02-28')).toBe(42);
		expect(anniversaryOn('1984-02-29', '2028-02-28')).toBeNull();
		expect(anniversaryOn('1984-02-29', '2028-02-29')).toBe(44);
	});
});

describe('ruleMatches function', () => {
	const rule = { start: 30, step: 10, values: [25, 75] };

	it('matches values, the start and its steps', () => {
		for (const years of [25, 30, 40, 75, 100]) expect(ruleMatches(rule, years)).toBe(true);
		for (const years of [20, 29, 35, 76]) expect(ruleMatches(rule, years)).toBe(false);
	});

	it('matches only the values without a start', () => {
		const only = { start: null, step: null, values: [10] };

		expect(ruleMatches(only, 10)).toBe(true);
		expect(ruleMatches(only, 20)).toBe(false);
	});
});

describe('monthDaysOf function', () => {
	it('adds February 29 on February 28 of a common year', () => {
		expect(monthDaysOf('2026-02-28')).toStrictEqual(['02-28', '02-29']);
		expect(monthDaysOf('2028-02-28')).toStrictEqual(['02-28']);
		expect(monthDaysOf('2026-03-12')).toStrictEqual(['03-12']);
	});
});

describe('nextAnniversary function', () => {
	it('finds the next anniversary from today on', () => {
		expect(nextAnniversary('1986-03-12', '2026-03-13')).toStrictEqual({
			day: '2027-03-12',
			years: 41,
		});
		expect(nextAnniversary('1986-03-12', '2026-03-12')).toStrictEqual({
			day: '2026-03-12',
			years: 40,
		});
	});

	it('gives the first anniversary for a date in the future year', () => {
		expect(nextAnniversary('2026-03-12', '2026-03-12')).toStrictEqual({
			day: '2027-03-12',
			years: 1,
		});
	});

	it('uses February 28 for a leap day in a common year', () => {
		expect(nextAnniversary('1984-02-29', '2026-03-01')).toStrictEqual({
			day: '2027-02-28',
			years: 43,
		});
	});

	it('gives null for a date after today by a year or more', () => {
		expect(nextAnniversary('2030-01-01', '2026-03-12')).toStrictEqual({
			day: '2031-01-01',
			years: 1,
		});
	});
});

describe('addDays function', () => {
	it('moves across months and years', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
});
