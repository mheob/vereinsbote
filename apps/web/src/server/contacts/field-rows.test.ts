import { describe, expect, it } from 'vite-plus/test';

import { protectedFieldRows } from './field-rows';

const MEMBERS = 'a0000000-0000-4000-8000-000000000001';
const FINANCE = 'a0000000-0000-4000-8000-000000000002';
const YOUTH = 'a0000000-0000-4000-8000-000000000003';

describe(protectedFieldRows, () => {
	it('lists the fields in the order of the protection, custom fields with their name', () => {
		const customId = 'c0000000-0000-4000-8000-000000000001';
		const fieldAreas = new Map([
			['birthDate', [MEMBERS]],
			['address', [FINANCE, MEMBERS]],
			[`custom:${customId}`, [YOUTH]],
		] as const);

		expect(protectedFieldRows(fieldAreas, [{ id: customId, name: 'Verein' }])).toStrictEqual([
			{ areaIds: [MEMBERS], customName: null, key: 'birthDate' },
			{ areaIds: [FINANCE, MEMBERS], customName: null, key: 'address' },
			{ areaIds: [YOUTH], customName: 'Verein', key: `custom:${customId}` },
		]);
	});

	it('gives a field without areas an empty list', () => {
		expect(protectedFieldRows(new Map([['exitDate', []]]), [])).toStrictEqual([
			{ areaIds: [], customName: null, key: 'exitDate' },
		]);
	});
});
