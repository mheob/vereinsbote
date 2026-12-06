import { describe, expect, it } from 'vite-plus/test';

import { longGermanDate, occasionValues, SAMPLE_OCCASION_YEARS } from './values';

describe(occasionValues, () => {
	it('gives the years and the long German date', () => {
		const values = occasionValues(40, '2027-03-12');

		expect(values.get('occasion.years')).toBe('40');
		expect(values.get('occasion.date')).toBe('12. März 2027');
		expect(values.size).toBe(2);
	});

	it('does not shift the day with the time zone', () => {
		expect(occasionValues(1, '2027-01-01').get('occasion.date')).toBe('1. Januar 2027');
		expect(occasionValues(1, '2027-12-31').get('occasion.date')).toBe('31. Dezember 2027');
	});

	it('has the sample years of the preview', () => {
		expect(SAMPLE_OCCASION_YEARS).toBe(40);
	});
});

describe(longGermanDate, () => {
	it('writes a calendar date as a long German date without shifting the day', () => {
		expect(longGermanDate('2027-03-12')).toBe('12. März 2027');
		expect(longGermanDate('2027-01-01')).toBe('1. Januar 2027');
		expect(longGermanDate('2027-12-31')).toBe('31. Dezember 2027');
	});
});
