import { CalendarDate, CalendarDateTime } from '@internationalized/date';
import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import type { CompiledMail } from '@/mail/render/compile';
import { compileMail } from '@/mail/render/compile';
import { checkEvent, MAX_EVENT_TEXT_LENGTH } from '@/server/events/event';

import type { EventDraft } from './event-input';
import {
	beginsBeforeWave,
	countedEventOf,
	EMPTY_EVENT_DRAFT,
	eventFieldErrors,
	eventOf,
	eventRequired,
	eventWhen,
	withAllDay,
	withRequirement,
} from './event-input';

const ORIGIN = 'https://verein.example.org';
/** The club's today in the tests. */
const TODAY = '2026-11-26';

/** An evening event on 12 June 2027, filled in. */
const EVENING: EventDraft = {
	allDay: false,
	end: new CalendarDateTime(2027, 6, 12, 23, 0),
	ics: true,
	location: 'Vereinsheim',
	start: new CalendarDateTime(2027, 6, 12, 18, 0),
	title: 'Sommerfest',
	used: true,
};

/** The evening event as `checkEvent` takes it. */
const SUMMER_PARTY_TYPED = {
	allDay: false,
	end: '2027-06-12T23:00',
	ics: true,
	location: 'Vereinsheim',
	start: '2027-06-12T18:00',
	title: 'Sommerfest',
};

/**
 * Compiles a mail with a subject.
 *
 * @param subject The subject.
 * @returns The compiled mail.
 */
async function compiledWith(subject: string): Promise<CompiledMail> {
	const result = await compileMail(
		{
			body: { blocks: [], kind: 'blocks', layout: { kind: 'standard' } },
			media: new Map(),
			preheader: '',
			subject,
		},
		DEFAULT_BRAND,
		ORIGIN,
	);
	if (!result.ok) throw new Error('The test mail does not compile.');
	return result.mail;
}

describe(eventOf, () => {
	it('gives no event while the section is not used, whatever it holds', () => {
		expect(eventOf(EMPTY_EVENT_DRAFT, TODAY)).toStrictEqual({ event: null });
		// The calendar file goes only with an event: without one, its tick counts for nothing.
		expect(eventOf({ ...EVENING, ics: true, used: false }, TODAY)).toStrictEqual({ event: null });
	});

	it('gives an all-day event as days, the end its last day', () => {
		const draft: EventDraft = {
			...EVENING,
			allDay: true,
			end: new CalendarDate(2027, 6, 13),
			start: new CalendarDate(2027, 6, 12),
		};

		expect(eventOf(draft, TODAY)).toStrictEqual({
			event: {
				allDay: true,
				end: '2027-06-13',
				ics: true,
				location: 'Vereinsheim',
				start: '2027-06-12',
				title: 'Sommerfest',
			},
		});
	});

	it('gives a timed event to the minute, with the texts trimmed', () => {
		const draft = { ...EVENING, location: ' Vereinsheim ', title: '  Sommerfest ' };

		expect(eventOf(draft, TODAY)).toStrictEqual({
			event: {
				allDay: false,
				end: '2027-06-12T23:00',
				ics: true,
				location: 'Vereinsheim',
				start: '2027-06-12T18:00',
				title: 'Sommerfest',
			},
		});
	});

	it('takes the days of date-times in an all-day event', () => {
		expect(eventOf({ ...EVENING, allDay: true }, TODAY)).toHaveProperty(
			'event.start',
			'2027-06-12',
		);
	});

	it('names an end before the start', () => {
		const draft = { ...EVENING, end: new CalendarDateTime(2027, 6, 12, 17, 0) };

		expect(eventOf(draft, TODAY)).toStrictEqual({ problem: 'end' });
		expect(eventOf({ ...draft, end: draft.start }, TODAY)).toStrictEqual({ problem: 'end' });
	});

	it('names the first value that is missing, in the order the server checks them', () => {
		expect(eventOf({ ...EMPTY_EVENT_DRAFT, used: true }, TODAY)).toStrictEqual({
			problem: 'title',
		});
		expect(eventOf({ ...EVENING, location: '  ' }, TODAY)).toStrictEqual({ problem: 'location' });
		expect(eventOf({ ...EVENING, start: null }, TODAY)).toStrictEqual({ problem: 'start' });
		expect(eventOf({ ...EVENING, end: null }, TODAY)).toStrictEqual({ problem: 'end' });
		// A day where a time is due is no start.
		expect(eventOf({ ...EVENING, start: new CalendarDate(2027, 6, 12) }, TODAY)).toStrictEqual({
			problem: 'start',
		});
	});

	it('names a start more than two years ahead', () => {
		const draft = {
			...EVENING,
			end: new CalendarDateTime(2028, 11, 27, 23, 0),
			start: new CalendarDateTime(2028, 11, 27, 18, 0),
		};

		expect(eventOf(draft, TODAY)).toStrictEqual({ problem: 'range' });
	});
});

describe(countedEventOf, () => {
	it('counts no event while the section is not used or is wholly empty', () => {
		expect(countedEventOf(EMPTY_EVENT_DRAFT, TODAY)).toBeNull();
		expect(countedEventOf({ ...EVENING, used: false }, TODAY)).toBeNull();
		// Ticked, but nothing typed: the template's missing event is the problem.
		expect(countedEventOf({ ...EMPTY_EVENT_DRAFT, ics: true, used: true }, TODAY)).toBeNull();
	});

	it('counts a valid event as checked, its texts trimmed', () => {
		expect(countedEventOf({ ...EVENING, title: ' Sommerfest ' }, TODAY)).toStrictEqual({
			allDay: false,
			end: '2027-06-12T23:00',
			ics: true,
			location: 'Vereinsheim',
			start: '2027-06-12T18:00',
			title: 'Sommerfest',
		});
	});

	it('counts a wrong event as typed, so the server names it as the event problem', () => {
		const counted = countedEventOf(
			{ ...EVENING, end: new CalendarDateTime(2027, 6, 12, 17, 0) },
			TODAY,
		);

		const typed = {
			allDay: false,
			end: '2027-06-12T17:00',
			ics: true,
			location: 'Vereinsheim',
			start: '2027-06-12T18:00',
			title: 'Sommerfest',
		};

		expect(counted).toStrictEqual(typed);
		expect(checkEvent(typed, TODAY)).toStrictEqual({ ok: false, problem: 'end' });
		// One field typed is enough: the rest is missing, not the event.
		expect(countedEventOf({ ...EMPTY_EVENT_DRAFT, title: 'S', used: true }, TODAY)).toHaveProperty(
			'title',
			'S',
		);
	});

	it('counts a text too long for the request as empty, which the server refuses the same', () => {
		const long = 'x'.repeat(MAX_EVENT_TEXT_LENGTH + 1);
		const counted = countedEventOf({ ...EVENING, location: long }, TODAY);

		expect(counted).toHaveProperty('location', '');
		expect(checkEvent({ ...SUMMER_PARTY_TYPED, location: '' }, TODAY)).toStrictEqual({
			ok: false,
			problem: 'location',
		});
	});
});

describe(eventRequired, () => {
	it('is true for a mail with an event placeholder', async () => {
		expect(eventRequired(await compiledWith('Einladung zu {{event.title}}'))).toBe(true);
		expect(eventRequired(await compiledWith('Am {{event.start | "bald"}}'))).toBe(true);
	});

	it('is false for a mail without one and while there is no mail', async () => {
		expect(eventRequired(await compiledWith('Einladung'))).toBe(false);
		expect(eventRequired(null)).toBe(false);
	});
});

describe(withRequirement, () => {
	it('uses the section when the template needs an event, else leaves the draft', () => {
		expect(withRequirement(EMPTY_EVENT_DRAFT, true)).toStrictEqual({
			...EMPTY_EVENT_DRAFT,
			used: true,
		});
		expect(withRequirement(EMPTY_EVENT_DRAFT, false)).toBe(EMPTY_EVENT_DRAFT);
	});
});

describe(withAllDay, () => {
	it('keeps the days when the event becomes all-day', () => {
		expect(withAllDay(EVENING, true)).toStrictEqual({
			...EVENING,
			allDay: true,
			end: new CalendarDate(2027, 6, 12),
			start: new CalendarDate(2027, 6, 12),
		});
	});

	it('keeps the days at midnight when it gets times again, and leaves empty fields empty', () => {
		const allDay = { ...EVENING, allDay: true, end: null, start: new CalendarDate(2027, 6, 12) };

		expect(withAllDay(allDay, false)).toStrictEqual({
			...allDay,
			allDay: false,
			start: new CalendarDateTime(2027, 6, 12, 0, 0),
		});
		expect(withAllDay(EVENING, false)).toStrictEqual(EVENING);
	});
});

describe(eventFieldErrors, () => {
	it('shows no error for a complete event or for empty fields', () => {
		const none = { end: false, location: false, start: false, title: false };

		expect(eventFieldErrors(EVENING, TODAY)).toStrictEqual(none);
		expect(eventFieldErrors({ ...EMPTY_EVENT_DRAFT, used: true }, TODAY)).toStrictEqual(none);
	});

	it('shows a text of spaces at its field', () => {
		expect(eventFieldErrors({ ...EVENING, location: ' ', title: '  ' }, TODAY)).toStrictEqual({
			end: false,
			location: true,
			start: false,
			title: true,
		});
	});

	it('shows an end before the start at the end, also while the title is missing', () => {
		const draft = { ...EVENING, end: new CalendarDateTime(2027, 6, 12, 17, 0), title: '' };

		expect(eventFieldErrors(draft, TODAY)).toStrictEqual({
			end: true,
			location: false,
			start: false,
			title: false,
		});
	});

	it('shows a start too far ahead at the start', () => {
		const draft = {
			...EVENING,
			allDay: true,
			end: new CalendarDate(2028, 11, 27),
			start: new CalendarDate(2028, 11, 27),
		};

		expect(eventFieldErrors(draft, TODAY)).toHaveProperty('start', true);
		expect(eventFieldErrors({ ...draft, end: null }, TODAY)).toHaveProperty('start', true);
	});

	it('shows nothing while the section is not used', () => {
		const draft = { ...EVENING, title: ' ', used: false };

		expect(eventFieldErrors(draft, TODAY)).toStrictEqual({
			end: false,
			location: false,
			start: false,
			title: false,
		});
	});
});

describe(eventWhen, () => {
	it('names a timed event from its start to its end in the page language', () => {
		const event = {
			allDay: false,
			end: '2027-06-12T23:00',
			ics: false,
			location: 'Vereinsheim',
			start: '2027-06-12T18:00',
			title: 'Sommerfest',
		};

		expect(eventWhen(event, 'de')).toBe('Samstag, 12. Juni 2027, 18:00–23:00 Uhr');
		// ICU puts a thin or narrow no-break space around the dash and before PM, depending on its version.
		expect(eventWhen(event, 'en').replaceAll(/[\u2009\u202F]/gu, ' ')).toBe(
			'Saturday, June 12, 2027, 6:00 – 11:00 PM',
		);
	});

	it('names an all-day event by its days, one day once', () => {
		const event = {
			allDay: true,
			end: '2027-06-12',
			ics: false,
			location: 'Vereinsheim',
			start: '2027-06-12',
			title: 'Sommerfest',
		};

		expect(eventWhen(event, 'de')).toBe('Samstag, 12. Juni 2027');
		expect(eventWhen({ ...event, end: '2027-06-13' }, 'de')).toBe(
			'Samstag, 12. – Sonntag, 13. Juni 2027',
		);
	});
});

describe(beginsBeforeWave, () => {
	const event = {
		allDay: false,
		end: '2027-06-12T23:00',
		ics: false,
		location: 'Vereinsheim',
		start: '2027-06-12T18:00',
		title: 'Sommerfest',
	};
	// 17:00 in Berlin, before the start.
	const opened = new Date('2027-06-12T15:00:00Z');

	it('judges „Sofort“ by when the dialog opened', () => {
		expect(beginsBeforeWave(event, 'now', null, opened)).toBe(false);
		expect(beginsBeforeWave(event, 'now', null, new Date('2027-06-12T17:00:00Z'))).toBe(true);
	});

	it('judges „Geplant“ by the planned start on the club clock', () => {
		expect(
			beginsBeforeWave(event, 'later', new CalendarDateTime(2027, 6, 12, 17, 59), opened),
		).toBe(false);
		expect(beginsBeforeWave(event, 'later', new CalendarDateTime(2027, 6, 12, 18, 1), opened)).toBe(
			true,
		);
	});

	it('judges „Geplant“ without a valid start by when the dialog opened', () => {
		expect(beginsBeforeWave(event, 'later', null, opened)).toBe(false);
	});

	it('judges an all-day event by the club day of the planned start', () => {
		const allDay = { ...event, allDay: true, end: '2027-06-12', start: '2027-06-12' };

		expect(
			beginsBeforeWave(allDay, 'later', new CalendarDateTime(2027, 6, 12, 23, 59), opened),
		).toBe(false);
		expect(beginsBeforeWave(allDay, 'later', new CalendarDateTime(2027, 6, 13, 0, 0), opened)).toBe(
			true,
		);
	});
});
