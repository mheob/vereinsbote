import { describe, expect, it } from 'vite-plus/test';

import {
	checkEvent,
	EVENT_KEYS,
	eventValues,
	SAMPLE_EVENT,
	startsBefore,
	type WaveEvent,
} from '@/server/events/event';

const timed: WaveEvent = {
	allDay: false,
	end: '2027-06-12T23:00',
	ics: true,
	location: 'Vereinsheim',
	start: '2027-06-12T18:00',
	title: 'Sommerfest',
};
const allDay: WaveEvent = { ...timed, allDay: true, end: '2027-06-13', start: '2027-06-12' };
const TODAY = '2027-05-01';

describe(eventValues, () => {
	it('formats a timed event', () => {
		const values = eventValues(timed);

		expect(values.get(EVENT_KEYS.start)).toBe('Samstag, 12. Juni 2027, 18:00 Uhr');
		expect(values.get(EVENT_KEYS.end)).toBe('Samstag, 12. Juni 2027, 23:00 Uhr');
		expect(values.get(EVENT_KEYS.title)).toBe('Sommerfest');
		expect(values.get(EVENT_KEYS.location)).toBe('Vereinsheim');
	});

	it('formats an all-day event without a time', () => {
		const values = eventValues(allDay);

		expect(values.get('event.start')).toBe('Samstag, 12. Juni 2027');
		expect(values.get('event.end')).toBe('Sonntag, 13. Juni 2027');
	});

	it('ends a one-day all-day event on its start', () => {
		const values = eventValues({ ...allDay, end: '2027-06-12' });

		expect(values.get('event.end')).toBe(values.get('event.start'));
	});

	it('has a sample', () => {
		expect(SAMPLE_EVENT.title).toBe('Sommerfest');
		expect(SAMPLE_EVENT.start).toBe('2027-06-12T18:00');
		expect(SAMPLE_EVENT.ics).toBe(true);
	});
});

describe(checkEvent, () => {
	it('accepts and trims', () => {
		const result = checkEvent({ ...timed, location: ' Hof ', title: '  Fest ' }, TODAY);

		expect(result).toStrictEqual({ event: { ...timed, location: 'Hof', title: 'Fest' }, ok: true });
	});

	it('returns the six event fields only, never a key the input carries besides', () => {
		const input = { ...timed, extra: 'x' };

		expect(checkEvent(input, TODAY)).toStrictEqual({ event: timed, ok: true });
	});

	it('refuses an empty or too long title', () => {
		expect(checkEvent({ ...timed, title: '  ' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'title',
		});
		expect(checkEvent({ ...timed, title: 'a'.repeat(201) }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'title',
		});
		expect(checkEvent({ ...timed, title: 'a'.repeat(200) }, TODAY).ok).toBe(true);
	});

	it('refuses control characters in the title and the location', () => {
		expect(checkEvent({ ...timed, title: 'Fest\u0000' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'title',
		});
		expect(checkEvent({ ...timed, title: 'Fest\tFeier' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'title',
		});
		expect(checkEvent({ ...timed, location: 'Hof\u0007' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'location',
		});
	});

	it('refuses an empty location', () => {
		expect(checkEvent({ ...timed, location: '' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'location',
		});
		expect(checkEvent({ ...timed, location: '   ' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'location',
		});
	});

	it('refuses a timed end equal to the start', () => {
		expect(checkEvent({ ...timed, end: timed.start }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'end',
		});
	});

	it('refuses an end that is before the start as an instant', () => {
		const gap = { ...timed, end: '2027-03-28T03:00', start: '2027-03-28T02:30' };

		expect(checkEvent(gap, TODAY)).toStrictEqual({ ok: false, problem: 'end' });
	});

	it('refuses a too long location', () => {
		expect(checkEvent({ ...timed, location: 'a'.repeat(201) }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'location',
		});
	});

	it('refuses an end before the start', () => {
		expect(checkEvent({ ...timed, end: '2027-06-12T17:59' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'end',
		});
		expect(checkEvent({ ...allDay, end: '2027-06-11' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'end',
		});
	});

	it('accepts an all-day event ending on its start', () => {
		expect(checkEvent({ ...allDay, end: allDay.start }, TODAY).ok).toBe(true);
	});

	it('refuses a start more than two years ahead', () => {
		expect(checkEvent({ ...allDay, end: '2029-05-02', start: '2029-05-02' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'range',
		});
		expect(checkEvent({ ...allDay, end: '2029-05-01', start: '2029-05-01' }, TODAY).ok).toBe(true);
	});

	it('accepts a start on 29 February 2028', () => {
		expect(checkEvent({ ...allDay, end: '2028-02-29', start: '2028-02-29' }, TODAY).ok).toBe(true);
	});

	it('measures the range from a 29 February as today', () => {
		const leapDay = '2028-02-29';

		expect(checkEvent({ ...allDay, end: '2030-02-28', start: '2030-02-28' }, leapDay).ok).toBe(
			true,
		);
		expect(
			checkEvent({ ...allDay, end: '2030-03-01', start: '2030-03-01' }, leapDay),
		).toStrictEqual({
			ok: false,
			problem: 'range',
		});
	});

	it('compares a timed end as an instant inside the repeated hour of the autumn change', () => {
		const repeated = { ...timed, end: '2027-10-31T03:30', start: '2027-10-31T02:30' };

		expect(checkEvent(repeated, TODAY).ok).toBe(true);
		expect(checkEvent({ ...repeated, end: '2027-10-31T02:15' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'end',
		});
	});

	it('accepts a timed event that ends on a later day', () => {
		expect(checkEvent({ ...timed, end: '2027-06-14T10:00' }, TODAY).ok).toBe(true);
	});

	it('refuses malformed or impossible dates', () => {
		expect(checkEvent({ ...timed, start: '2027-02-30T10:00' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'start',
		});
		expect(checkEvent({ ...timed, start: '2027-06-12' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'start',
		});
		expect(checkEvent({ ...timed, end: 'nonsense' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'end',
		});
	});
});

describe(startsBefore, () => {
	it('compares a timed start as an instant on the club clock', () => {
		// 18:00 in Berlin in summer is 16:00 UTC.
		expect(startsBefore(timed, new Date('2027-06-12T15:59:00Z'))).toBe(false);
		expect(startsBefore(timed, new Date('2027-06-12T16:00:00Z'))).toBe(false);
		expect(startsBefore(timed, new Date('2027-06-12T16:01:00Z'))).toBe(true);
	});

	it('compares an all-day start as the club day, so the day itself is not before', () => {
		// 23:30 and 00:30 in Berlin.
		expect(startsBefore(allDay, new Date('2027-06-12T21:30:00Z'))).toBe(false);
		expect(startsBefore(allDay, new Date('2027-06-12T22:30:00Z'))).toBe(true);
	});

	it('takes a year typed wrong as long past', () => {
		const typo = { ...timed, end: '2026-06-12T23:00', start: '2026-06-12T18:00' };

		expect(startsBefore(typo, new Date('2027-05-01T08:00:00Z'))).toBe(true);
	});
});
