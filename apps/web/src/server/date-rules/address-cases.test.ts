import { describe, expect, it } from 'vite-plus/test';

import { endedForAddress } from './address-cases';

describe(endedForAddress, () => {
	it.each([
		['skipped', 'noEmail'],
		['skipped', 'invalidEmail'],
		['failed', 'graph.recipient'],
		['failed', 'mime.address'],
		['failed', 'resend.rejected'],
	])('counts %s with %s as an address case', (status, code) => {
		expect(endedForAddress(status, code)).toBe(true);
	});

	it.each([
		['skipped', 'addressChanged'],
		['skipped', 'exited'],
		['failed', 'missing:contact.firstName'],
		['failed', 'graph.rejected'],
		['failed', null],
		['uncertain', 'outbox.interrupted'],
		['cancelled', null],
		// A skip code is no failure code, and the other way round.
		['failed', 'noEmail'],
		['skipped', 'graph.recipient'],
	])('does not count %s with %s', (status, code) => {
		expect(endedForAddress(status, code)).toBe(false);
	});
});
