import { describe, expect, it } from 'vite-plus/test';

import { overlappingOccasions } from './overlaps';
import type { OverlapCandidate } from './overlaps';

const AREA = '00000000-0000-4000-8000-000000000001';
const OTHER_AREA = '00000000-0000-4000-8000-000000000002';

/**
 * An occasion with a birthday rule for every member, switched on, in the area.
 *
 * @param id The id and the name.
 * @param changes What differs.
 * @returns The candidate.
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

describe(overlappingOccasions, () => {
	it('names the other switched-on occasions of the area with the same field', () => {
		const own = occasion('own', { activeSince: null });
		const others = [own, occasion('Geburtstag Senioren'), occasion('Geburtstag Jugend')];

		expect(overlappingOccasions(own, others)).toStrictEqual([
			'Geburtstag Senioren',
			'Geburtstag Jugend',
		]);
	});

	it('counts groups as overlapping when either has none or both have the same', () => {
		const own = occasion('own', { dateRule: { field: 'birthDate', group: 'Tennis' } });
		const others = [
			occasion('all'),
			occasion('same', { dateRule: { field: 'birthDate', group: 'Tennis' } }),
			occasion('other', { dateRule: { field: 'birthDate', group: 'Fußball' } }),
		];

		expect(overlappingOccasions(own, others)).toStrictEqual(['all', 'same']);
		expect(overlappingOccasions(occasion('own'), others)).toStrictEqual(['all', 'same', 'other']);
	});

	it('leaves out other fields, other areas, switched-off, archived and manual occasions', () => {
		const own = occasion('own');
		const others = [
			occasion('entry', { dateRule: { field: 'entryDate', group: null } }),
			occasion('elsewhere', { areaId: OTHER_AREA }),
			occasion('off', { activeSince: null }),
			occasion('archived', { archivedAt: new Date('2027-02-01T00:00:00Z') }),
			occasion('manual', { dateRule: null }),
		];

		expect(overlappingOccasions(own, others)).toStrictEqual([]);
	});

	it('names none for a manual occasion', () => {
		expect(
			overlappingOccasions(occasion('own', { dateRule: null }), [occasion('a')]),
		).toStrictEqual([]);
	});
});
