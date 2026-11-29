import { Time } from '@internationalized/date';
import { describe, expect, it } from 'vite-plus/test';

import {
	draftOf,
	groupChoices,
	groupKey,
	groupOfKey,
	inputOf,
	parseRuleValues,
	seriesProblem,
	valuesProblem,
	yearsOf,
} from './rule-input';

describe(parseRuleValues, () => {
	it('reads whole numbers separated by commas, sorted and without duplicates', () => {
		expect(parseRuleValues(' 75, 25,25 ,1, 150 ')).toStrictEqual({
			ok: true,
			values: [1, 25, 75, 150],
		});
	});

	it('reads an empty text and empty parts as no value', () => {
		expect(parseRuleValues('')).toStrictEqual({ ok: true, values: [] });
		expect(parseRuleValues(' , 25,, ')).toStrictEqual({ ok: true, values: [25] });
	});

	it('refuses what is no whole number from 1 to 150', () => {
		for (const text of ['0', '151', '2.5', '-3', '25 75', 'zehn', '1e2', '25;75']) {
			expect(parseRuleValues(text)).toStrictEqual({ ok: false, problem: 'invalid' });
		}
	});

	it('refuses more than 20 values, counted without duplicates', () => {
		const twenty = Array.from({ length: 20 }, (_, index) => index + 1);

		expect(parseRuleValues([...twenty, 20].join(','))).toStrictEqual({
			ok: true,
			values: twenty,
		});
		expect(parseRuleValues([...twenty, 21].join(','))).toStrictEqual({
			ok: false,
			problem: 'tooMany',
		});
	});
});

describe(seriesProblem, () => {
	it('accepts both empty or a whole number from 1 to 150', () => {
		expect(seriesProblem(null, null)).toBeNull();
		expect(seriesProblem(1, 10)).toBeNull();
		expect(seriesProblem(150, 1)).toBeNull();
	});

	it('asks for the value when only the other one is set', () => {
		expect(seriesProblem(null, 10)).toBe('missing');
	});

	it('refuses a value out of range', () => {
		expect(seriesProblem(0, 10)).toBe('range');
		expect(seriesProblem(151, null)).toBe('range');
		expect(seriesProblem(2.5, 1)).toBe('range');
	});
});

describe(valuesProblem, () => {
	it('accepts values, or none beside a start', () => {
		expect(valuesProblem('25, 75', null)).toBeNull();
		expect(valuesProblem('', 30)).toBeNull();
	});

	it('asks for a value or a start', () => {
		expect(valuesProblem(' , ', null)).toBe('missing');
	});

	it('names what is wrong with the text', () => {
		expect(valuesProblem('25, x', 30)).toBe('invalid');
		expect(valuesProblem(Array.from({ length: 21 }, (_, index) => index + 1).join(','), null)).toBe(
			'tooMany',
		);
	});
});

describe(yearsOf, () => {
	it('turns the empty number field into null', () => {
		expect(yearsOf(Number.NaN)).toBeNull();
		expect(yearsOf(30)).toBe(30);
	});
});

describe(draftOf, () => {
	it('starts a new rule with the birthday, 08:00 and every member', () => {
		const draft = draftOf(null);

		expect(draft).toMatchObject({
			field: 'birthDate',
			group: null,
			start: null,
			step: null,
			valuesText: '',
		});
		expect(draft.sendTime?.toString()).toBe('08:00:00');
	});

	it('takes a stored rule', () => {
		const draft = draftOf({
			field: 'entryDate',
			group: 'Tennis',
			sendTime: '17:30',
			start: 10,
			step: 5,
			values: [1, 25],
		});

		expect(draft).toMatchObject({
			field: 'entryDate',
			group: 'Tennis',
			start: 10,
			step: 5,
			valuesText: '1, 25',
		});
		expect(draft.sendTime?.toString()).toBe('17:30:00');
	});
});

describe(inputOf, () => {
	it('gives the rule as the server takes it', () => {
		expect(
			inputOf({
				field: 'birthDate',
				group: 'Fußball',
				sendTime: new Time(7, 5),
				start: 30,
				step: 10,
				valuesText: '75, 25',
			}),
		).toStrictEqual({
			field: 'birthDate',
			group: 'Fußball',
			sendTime: '07:05',
			start: 30,
			step: 10,
			values: [25, 75],
		});
	});

	it('gives nothing for values it cannot read or without a time', () => {
		const draft = { ...draftOf(null), start: 30, step: 10 };

		expect(inputOf({ ...draft, valuesText: '25, x' })).toBeNull();
		expect(inputOf({ ...draft, sendTime: null })).toBeNull();
	});
});

describe(groupChoices, () => {
	it('offers the groups and keeps a stored group that no member has any more', () => {
		expect(groupChoices(['Fußball', 'Tennis'], null)).toStrictEqual(['Fußball', 'Tennis']);
		expect(groupChoices(['Fußball', 'Tennis'], 'Tennis')).toStrictEqual(['Fußball', 'Tennis']);
		expect(groupChoices(['Fußball'], 'Schach')).toStrictEqual(['Fußball', 'Schach']);
	});
});

describe(groupKey, () => {
	it('gives every group and „every member“ a key of its own and reads it back', () => {
		const keys = [null, '', 'all', 'Tennis'].map((group) => groupKey(group));

		expect(new Set(keys).size).toBe(keys.length);
		expect(keys.map((key) => groupOfKey(key))).toStrictEqual([null, '', 'all', 'Tennis']);
	});
});
