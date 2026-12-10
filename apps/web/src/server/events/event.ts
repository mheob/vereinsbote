/*
 * The event (Termin) of a wave (Design 11.2): its checks, the values of the `event.*` placeholders
 * and the sample the editor shows. Pure and browser-safe: the send flow's form uses `checkEvent`,
 * the confirmation fills the values. Dates are the club's calendar dates and times (Europe/Berlin).
 */
import { parseDate, parseDateTime } from '@internationalized/date';

import { todayInClubZone } from '@/server/contacts/calendar';
import { clubInstant } from '@/server/date-rules/clock';
import { longGermanDate } from '@/server/date-rules/values';

/** The longest title or location, in characters. */
const MAX_EVENT_TEXT_LENGTH = 200;
/** How far ahead an event may start, in years. */
const MAX_EVENT_YEARS_AHEAD = 2;

/**
 * An event of a wave. `start` and `end` are `YYYY-MM-DDTHH:MM` on the club's clock, or, for an
 * all-day event, `YYYY-MM-DD` with `end` the last day.
 */
interface WaveEvent {
	readonly title: string;
	readonly location: string;
	readonly allDay: boolean;
	readonly start: string;
	readonly end: string;
	/** Whether the mail carries an `.ics` file. */
	readonly ics: boolean;
}

type EventProblem = 'title' | 'location' | 'start' | 'end' | 'range';

type EventCheck = { ok: true; event: WaveEvent } | { ok: false; problem: EventProblem };

/** The placeholder keys of the event values. */
const EVENT_KEYS = {
	end: 'event.end',
	location: 'event.location',
	start: 'event.start',
	title: 'event.title',
} as const;

/** The event the editor's preview shows. */
const SAMPLE_EVENT: WaveEvent = {
	allDay: false,
	end: '2027-06-12T23:00',
	ics: true,
	location: 'Vereinsheim, Am Sportplatz 1',
	start: '2027-06-12T18:00',
	title: 'Sommerfest',
};

const CONTROL_CHARACTER = /\p{Cc}/u;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/u;
const DATE_TIME_FORMAT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'long' });

/**
 * Splits a date-time of the event into its day and time.
 *
 * @param text A `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` text.
 * @returns The day and the time (empty for a day alone).
 */
function splitMoment(text: string): { day: string; time: string } {
	const [day = '', time = ''] = text.split('T');
	return { day, time };
}

/**
 * Whether a text is a real date or date-time of the expected shape.
 *
 * @param text The text.
 * @param allDay Whether a day alone is expected, else a day and a time.
 * @returns True for an existing date.
 */
function isValid(text: string, allDay: boolean): boolean {
	if (!(allDay ? DAY_FORMAT : DATE_TIME_FORMAT).test(text)) {
		return false;
	}
	try {
		return (allDay ? parseDate(text) : parseDateTime(text)).toString().startsWith(text);
	} catch {
		return false;
	}
}

/**
 * Whether the end is too early: an all-day end may be the start's day, a timed end must be later
 * than the start as an instant (so not inside a skipped hour of the clocks' change).
 *
 * @param input The event with valid dates.
 * @returns True when the end is not allowed.
 */
function endsTooEarly(input: Readonly<WaveEvent>): boolean {
	if (input.allDay) {
		return input.end < input.start;
	}
	const start = splitMoment(input.start);
	const end = splitMoment(input.end);
	return clubInstant(end.day, end.time).getTime() <= clubInstant(start.day, start.time).getTime();
}

/**
 * Finds the first problem of the dates; both texts have the same shape, so the text order is the
 * time order.
 *
 * @param input The event.
 * @param today The club's today, `YYYY-MM-DD`.
 * @returns The problem, or `null`.
 */
function dateProblem(input: Readonly<WaveEvent>, today: string): EventProblem | null {
	if (!isValid(input.start, input.allDay)) {
		return 'start';
	}
	if (!isValid(input.end, input.allDay) || endsTooEarly(input)) {
		return 'end';
	}
	const latest = parseDate(today).add({ years: MAX_EVENT_YEARS_AHEAD }).toString();
	return splitMoment(input.start).day > latest ? 'range' : null;
}

/**
 * Checks an event: trims the texts, checks lengths (1 to 200 characters, no control character, the
 * location is required) and formats, that the end is after the start (an all-day end: on or after
 * the start's day) and that the start lies at most two years after today.
 *
 * @param input The event as typed.
 * @param today The club's today, `YYYY-MM-DD`.
 * @returns The trimmed event with the six fields of `WaveEvent` only (any other key of the input
 *   is left out), or the first problem.
 */
function checkEvent(input: Readonly<WaveEvent>, today: string): EventCheck {
	const title = input.title.trim();
	const location = input.location.trim();
	if (title === '' || title.length > MAX_EVENT_TEXT_LENGTH || CONTROL_CHARACTER.test(title)) {
		return { ok: false, problem: 'title' };
	}
	if (
		location === '' ||
		location.length > MAX_EVENT_TEXT_LENGTH ||
		CONTROL_CHARACTER.test(location)
	) {
		return { ok: false, problem: 'location' };
	}
	const problem = dateProblem(input, today);
	// Exactly the six fields, never the input spread: the wave stores what this returns.
	const { allDay, end, ics, start } = input;
	return problem === null
		? { event: { allDay, end, ics, location, start, title }, ok: true }
		: { ok: false, problem };
}

/**
 * Whether an event starts before an instant: a timed one at its start on the club's clock, an
 * all-day one on its first day in the club's calendar (the day itself is not before). The send flow
 * warns about such an event (a typo in the year, or a thank-you mail after it) but sends it.
 *
 * @param event The checked event.
 * @param instant The instant, e.g. now or the wave's planned start.
 * @returns True when the event starts before it.
 */
function startsBefore(event: Readonly<WaveEvent>, instant: Date): boolean {
	const { day, time } = splitMoment(event.start);
	return event.allDay
		? day < todayInClubZone(instant)
		: clubInstant(day, time).getTime() < instant.getTime();
}

/**
 * A date or date-time in words.
 *
 * @param text The date or date-time of the event.
 * @param allDay Whether it is a day alone.
 * @returns „Samstag, 12. Juni 2027“, with „, 18:00 Uhr“ for a time.
 */
function longMoment(text: string, allDay: boolean): string {
	const { day, time } = splitMoment(text);
	const weekday = WEEKDAY.format(new Date(`${day}T00:00:00Z`));
	const date = `${weekday}, ${longGermanDate(day)}`;
	return allDay ? date : `${date}, ${time} Uhr`;
}

/**
 * The values of the event placeholders.
 *
 * @param event The checked event.
 * @returns The values by placeholder key; start and end read „Samstag, 12. Juni 2027, 18:00 Uhr“
 *   (without the time for an all-day event).
 */
function eventValues(event: Readonly<WaveEvent>): Map<string, string> {
	return new Map([
		[EVENT_KEYS.title, event.title],
		[EVENT_KEYS.location, event.location],
		[EVENT_KEYS.start, longMoment(event.start, event.allDay)],
		[EVENT_KEYS.end, longMoment(event.end, event.allDay)],
	]);
}

export {
	checkEvent,
	EVENT_KEYS,
	eventValues,
	MAX_EVENT_TEXT_LENGTH,
	MAX_EVENT_YEARS_AHEAD,
	SAMPLE_EVENT,
	splitMoment,
	startsBefore,
};
export type { EventProblem, WaveEvent };
