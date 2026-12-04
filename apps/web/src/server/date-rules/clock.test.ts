import { describe, expect, it } from 'vite-plus/test';

import { clubInstant, isClockTime, isSundayInClubZone } from './clock';

describe('clubInstant function', () => {
	it('follows summer and winter time', () => {
		expect(clubInstant('2026-07-01', '08:00').toISOString()).toBe('2026-07-01T06:00:00.000Z');
		expect(clubInstant('2026-12-01', '08:00').toISOString()).toBe('2026-12-01T07:00:00.000Z');
	});

	it('moves a skipped hour on (compatible)', () => {
		expect(clubInstant('2027-03-28', '02:30').toISOString()).toBe('2027-03-28T01:30:00.000Z');
	});
});

describe('isClockTime function', () => {
	it('takes HH:MM only', () => {
		expect(isClockTime('00:00')).toBe(true);
		expect(isClockTime('23:59')).toBe(true);

		for (const text of ['8:00', '24:00', '08:60', '08:00:00', ' 08:00', ''])
			expect(isClockTime(text)).toBe(false);
	});
});

describe('isSundayInClubZone function', () => {
	it('uses the club day, not the UTC day', () => {
		expect(isSundayInClubZone(new Date('2026-11-29T23:30:00Z'))).toBe(false);
		expect(isSundayInClubZone(new Date('2026-11-29T12:00:00Z'))).toBe(true);
		expect(isSundayInClubZone(new Date('2026-11-28T23:30:00Z'))).toBe(true);
	});
});
