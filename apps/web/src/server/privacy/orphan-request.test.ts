import { describe, expect, it } from 'vite-plus/test';

import type { OrphanRef } from './orphan-request';
import { orphanDeletionRequest, orphanPageCount, orphanPageRequest } from './orphan-request';

const REF: OrphanRef = { contactKey: 'nr:1', type: 'suppression' };

/**
 * A deletion of a number of entries.
 *
 * @param refs The entries.
 * @returns The request.
 */
function deletion(refs: readonly unknown[]): unknown {
	return { kind: 'member', refs };
}

describe('the orphan deletion request', () => {
	it.each([
		[1, true],
		[100, true],
		[101, false],
		[0, false],
	])('takes %i entries: %s', (count, taken) => {
		const refs = Array.from({ length: count }, () => REF);

		expect(orphanDeletionRequest.safeParse(deletion(refs)).success).toBe(taken);
	});

	it.each([
		['an opt-out without a uuid', { id: 'nr:1', type: 'optOut' }],
		['a bounce mark without an address', { contactKey: 'nr:1', type: 'bounce' }],
		['an empty key', { contactKey: '', type: 'suppression' }],
		['an unknown type', { contactKey: 'nr:1', type: 'contact' }],
	])('refuses %s', (_case, ref) => {
		expect(orphanDeletionRequest.safeParse(deletion([ref])).success).toBe(false);
	});
});

describe('the orphan page request', () => {
	it('takes a kind and a page from 1', () => {
		expect(orphanPageRequest.safeParse({ kind: 'partner', page: 1 }).success).toBe(true);
		expect(orphanPageRequest.safeParse({ kind: 'partner', page: 0 }).success).toBe(false);
		expect(orphanPageRequest.safeParse({ kind: 'staff', page: 1 }).success).toBe(false);
	});
});

describe(orphanPageCount, () => {
	it.each([
		[0, 1],
		[100, 1],
		[101, 2],
	])('fills %i entries into %i pages', (total, pages) => {
		expect(orphanPageCount(total)).toBe(pages);
	});
});
