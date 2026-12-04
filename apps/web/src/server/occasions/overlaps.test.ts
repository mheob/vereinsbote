import { describe, expect, it } from 'vite-plus/test';

import type { ActiveRule, OverlapCandidate } from './overlaps';
import { activeRules, overlappingNames } from './overlaps';

const AREA = '00000000-0000-4000-8000-000000000001';
const OTHER_AREA = '00000000-0000-4000-8000-000000000002';

/**
 * An occasion with a birthday rule for every member, switched on, in the area.
 *
 * @param id The id and the name.
 * @param changes What differs.
 * @returns The occasion.
 */
function occasion(id: string, changes: Partial<OverlapCandidate> = {}): OverlapCandidate {
	return {
		activeSince: '2027-01-01',
		archivedAt: null,
		areaId: AREA,
		dateRule: { field: 'birthDate', group: null },
		id,
		name: id,
		...changes,
	};
}

/**
 * A switched-on birthday rule for every member in the area.
 *
 * @param id The id and the name.
 * @param changes What differs.
 * @returns The rule.
 */
function rule(id: string, changes: Partial<ActiveRule> = {}): ActiveRule {
	return { areaId: AREA, field: 'birthDate', group: null, id, name: id, ...changes };
}

describe(activeRules, () => {
	it('keeps the switched-on date rules of live occasions with their field and group', () => {
		const occasions = [
			occasion('on', { dateRule: { field: 'entryDate', group: 'Tennis' } }),
			occasion('off', { activeSince: null }),
			occasion('archived', { archivedAt: new Date('2027-02-01T00:00:00Z') }),
			occasion('manual', { dateRule: null }),
			occasion('elsewhere', { areaId: OTHER_AREA }),
		];

		expect(activeRules(occasions)).toStrictEqual([
			{ areaId: AREA, field: 'entryDate', group: 'Tennis', id: 'on', name: 'on' },
			{ areaId: OTHER_AREA, field: 'birthDate', group: null, id: 'elsewhere', name: 'elsewhere' },
		]);
	});
});

describe(overlappingNames, () => {
	const own = { areaId: AREA, field: 'birthDate', group: null, id: 'own' } as const;

	it('names the other rules of the area with the same field', () => {
		const rules = [rule('own'), rule('Geburtstag Senioren'), rule('Geburtstag Jugend')];

		expect(overlappingNames(own, rules)).toStrictEqual([
			'Geburtstag Senioren',
			'Geburtstag Jugend',
		]);
	});

	it('counts groups as overlapping when either has none or both have the same', () => {
		const rules = [
			rule('all'),
			rule('same', { group: 'Tennis' }),
			rule('other', { group: 'Fußball' }),
		];

		expect(overlappingNames({ ...own, group: 'Tennis' }, rules)).toStrictEqual(['all', 'same']);
		expect(overlappingNames(own, rules)).toStrictEqual(['all', 'same', 'other']);
	});

	it('leaves out other fields and other areas', () => {
		const rules = [
			rule('entry', { field: 'entryDate' }),
			rule('elsewhere', { areaId: OTHER_AREA }),
		];

		expect(overlappingNames(own, rules)).toStrictEqual([]);
	});

	it('compares a new occasion, which has no id yet, with every rule', () => {
		expect(overlappingNames({ ...own, id: null }, [rule('own')])).toStrictEqual(['own']);
	});
});
