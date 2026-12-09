import { describe, expect, it } from 'vite-plus/test';

import type { WaveEvent } from '@/server/events/event';
import { ICS_CONTENT_TYPE, icsAttachments, icsFileName, icsOf } from '@/server/events/ics';

const timed: WaveEvent = {
	allDay: false,
	end: '2027-06-12T23:00',
	ics: true,
	location: 'Vereinsheim',
	start: '2027-06-12T18:00',
	title: 'Sommerfest',
};
const meta = { host: 'verein.test', stamp: new Date('2027-05-01T08:00:00Z'), waveId: 'wave-1' };
const lines = (text: string): string[] => text.split('\r\n');

describe(icsOf, () => {
	it('writes a calendar with CRLF lines', () => {
		const text = icsOf(timed, meta);

		expect(text.endsWith('\r\n')).toBe(true);
		expect(lines(text).slice(0, 6)).toStrictEqual([
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Vereinsbote//DE',
			'CALSCALE:GREGORIAN',
			'METHOD:PUBLISH',
			'BEGIN:VEVENT',
		]);
		expect(lines(text).slice(-3)).toStrictEqual(['END:VEVENT', 'END:VCALENDAR', '']);
	});

	it('identifies the event and names no people', () => {
		const text = icsOf(timed, meta);

		expect(lines(text)).toStrictEqual(
			expect.arrayContaining([
				'UID:wave-1@verein.test',
				'DTSTAMP:20270501T080000Z',
				'SUMMARY:Sommerfest',
				'LOCATION:Vereinsheim',
			]),
		);
		expect(text).not.toMatch(/ORGANIZER|ATTENDEE/u);
	});

	it('converts club time to UTC in summer and winter', () => {
		const summer = lines(icsOf(timed, meta));

		expect(summer).toContain('DTSTART:20270612T160000Z');
		expect(summer).toContain('DTEND:20270612T210000Z');

		const winter = icsOf({ ...timed, end: '2027-12-12T19:00', start: '2027-12-12T18:00' }, meta);

		expect(lines(winter)).toContain('DTSTART:20271212T170000Z');
	});

	it('moves a skipped spring time forward', () => {
		const text = icsOf({ ...timed, end: '2027-03-28T04:00', start: '2027-03-28T02:30' }, meta);

		expect(lines(text)).toContain('DTSTART:20270328T013000Z');
	});

	it('writes all-day events with an exclusive end', () => {
		const text = icsOf({ ...timed, allDay: true, end: '2027-06-13', start: '2027-06-12' }, meta);

		expect(lines(text)).toContain('DTSTART;VALUE=DATE:20270612');
		expect(lines(text)).toContain('DTEND;VALUE=DATE:20270614');
	});

	it('escapes text', () => {
		const text = icsOf({ ...timed, title: 'Fest; Grill, Musik\\Tanz\nEnde' }, meta);

		expect(text).toContain(String.raw`SUMMARY:Fest\; Grill\, Musik\\Tanz\nEnde`);
	});

	it('folds long lines at 75 octets without splitting characters', () => {
		const text = icsOf(
			{ ...timed, location: 'ü'.repeat(100), title: 'Äöüß-Fest '.repeat(30) },
			meta,
		);
		const encoder = new TextEncoder();
		const all = lines(text);
		for (const line of all) {
			expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
		}

		expect(all.some((line) => line.startsWith(' '))).toBe(true);

		const unfolded = text.replaceAll('\r\n ', '');

		expect(unfolded).toContain(`SUMMARY:${'Äöüß-Fest '.repeat(30)}`);
		expect(unfolded).toContain(`LOCATION:${'ü'.repeat(100)}`);
		expect(unfolded).not.toContain('�');
	});

	it('never splits a 4-octet character at the 75-octet boundary', () => {
		// "SUMMARY:" has 8 octets, so 66 letters fill 74 and the emoji (4 octets) cannot fit.
		const title = `${'a'.repeat(66)}😀${'b'.repeat(10)}`;
		const text = icsOf({ ...timed, title }, meta);
		const encoder = new TextEncoder();
		const all = lines(text);
		for (const line of all) {
			expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
			expect(() => encodeURIComponent(line)).not.toThrow();
		}

		expect(all).toContain(`SUMMARY:${'a'.repeat(66)}`);
		expect(all).toContain(` 😀${'b'.repeat(10)}`);
		expect(text.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title}`);
	});

	it('writes an event on 29 February 2028', () => {
		const text = icsOf({ ...timed, allDay: true, end: '2028-02-29', start: '2028-02-29' }, meta);

		expect(lines(text)).toContain('DTSTART;VALUE=DATE:20280229');
		expect(lines(text)).toContain('DTEND;VALUE=DATE:20280301');
	});

	it('writes a timed event that ends on a later day', () => {
		const text = icsOf({ ...timed, end: '2027-06-13T10:00' }, meta);

		expect(lines(text)).toContain('DTSTART:20270612T160000Z');
		expect(lines(text)).toContain('DTEND:20270613T080000Z');
	});

	it('takes the first of the repeated hour when the clocks go back', () => {
		const text = icsOf({ ...timed, end: '2027-10-31T03:30', start: '2027-10-31T02:30' }, meta);

		expect(lines(text)).toContain('DTSTART:20271031T003000Z');
		expect(lines(text)).toContain('DTEND:20271031T023000Z');
	});

	it('is byte-identical for the same input', () => {
		expect(icsOf(timed, meta)).toBe(icsOf({ ...timed }, { ...meta, stamp: new Date(meta.stamp) }));
	});
});

describe(icsFileName, () => {
	it('cleans the title', () => {
		expect(icsFileName('Sommerfest / 2027')).toBe('Sommerfest 2027.ics');
	});

	it('falls back and limits the length', () => {
		expect(icsFileName(' / ')).toBe('termin.ics');
		expect(icsFileName('a'.repeat(300)).length).toBeLessThanOrEqual(100);
		expect(icsFileName('a'.repeat(300)).endsWith('.ics')).toBe(true);
	});

	it('leaves no leading dot, so no hidden file', () => {
		expect(icsFileName('.')).toBe('termin.ics');
		expect(icsFileName('...')).toBe('termin.ics');
		expect(icsFileName('...und Action!')).toBe('und Action!.ics');
	});

	it('has a content type', () => {
		expect(ICS_CONTENT_TYPE).toBe('text/calendar; charset=utf-8; method=PUBLISH');
	});
});

describe(icsAttachments, () => {
	it('gives the calendar file of an event that wants one', () => {
		const [file, ...rest] = icsAttachments(timed, meta);

		expect(rest).toStrictEqual([]);
		expect(file).toMatchObject({ contentType: ICS_CONTENT_TYPE, filename: 'Sommerfest.ics' });
		expect(new TextDecoder().decode(file?.bytes)).toBe(icsOf(timed, meta));
	});

	it('gives the same bytes for the same event and meta', () => {
		expect(icsAttachments(timed, meta)).toStrictEqual(icsAttachments(timed, meta));
	});

	it('gives none without an event or for an event without a file', () => {
		expect(icsAttachments(null, meta)).toStrictEqual([]);
		expect(icsAttachments({ ...timed, ics: false }, meta)).toStrictEqual([]);
	});
});
