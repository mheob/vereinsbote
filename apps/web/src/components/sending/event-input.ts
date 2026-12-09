/* oxlint-disable typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into */
/*
 * The event of the send flow as the user types it (Design 11.1): the draft of the section „Termin“,
 * the event it gives, checked by the server's own `checkEvent`, and the errors its fields show.
 * Pure, so the rules are tested without React. Dates are the club's calendar dates and times
 * (Europe/Berlin), as the date pickers give them.
 */
import type { CalendarDate, CalendarDateTime } from '@internationalized/date';
import { parseDate, toCalendarDate, toCalendarDateTime } from '@internationalized/date';

import type { Locale } from '@/i18n/locale';
import { intlLocale } from '@/i18n/locale';
import type { CompiledMail } from '@/mail/render/compile';
import { usesGroupValues } from '@/mail/render/group-slots';
import type { EventProblem, WaveEvent } from '@/server/events/event';
import {
	checkEvent,
	MAX_EVENT_TEXT_LENGTH,
	MAX_EVENT_YEARS_AHEAD,
	splitMoment,
	startsBefore,
} from '@/server/events/event';

import type { When } from './schedule';
import { scheduledInstant } from './schedule';

/** A day, or a day with a time. */
type EventMoment = CalendarDate | CalendarDateTime;

/** The section „Termin“ as the user filled it. */
interface EventDraft {
	/** Whether the wave has an event („Termin angeben“). */
	readonly used: boolean;
	readonly title: string;
	readonly location: string;
	readonly allDay: boolean;
	/** A day for an all-day event, else a day with a time; null while the field is empty. */
	readonly start: EventMoment | null;
	readonly end: EventMoment | null;
	/** Whether the mail carries the calendar file; counts only with an event. */
	readonly ics: boolean;
}

/** Which fields show an error. */
type EventFieldErrors = Readonly<Record<'end' | 'location' | 'start' | 'title', boolean>>;

/** `YYYY-MM-DDTHH:MM`: a date-time to the minute. */
const MINUTE_TEXT_LENGTH = 16;

/** The section before the user touched it: no event. */
const EMPTY_EVENT_DRAFT: EventDraft = {
	allDay: false,
	end: null,
	ics: false,
	location: '',
	start: null,
	title: '',
	used: false,
};

const NO_FIELD_ERRORS: EventFieldErrors = {
	end: false,
	location: false,
	start: false,
	title: false,
};

/**
 * Whether a moment has a time.
 *
 * @param moment The moment.
 * @returns True for a day with a time.
 */
function hasTime(moment: EventMoment): moment is CalendarDateTime {
	return 'hour' in moment;
}

/**
 * A moment of the draft as the event writes it: `YYYY-MM-DD` for an all-day event, else
 * `YYYY-MM-DDTHH:MM`; empty when the field is empty or lacks its time, which `checkEvent` refuses.
 *
 * @param moment The moment, or null.
 * @param allDay Whether the event is all-day.
 * @returns The text.
 */
function momentText(moment: EventMoment | null, allDay: boolean): string {
	if (moment === null) return '';
	if (allDay) return toCalendarDate(moment).toString();
	// `toString` gives the seconds too: the event keeps the minute.
	return hasTime(moment) ? moment.toString().slice(0, MINUTE_TEXT_LENGTH) : '';
}

/**
 * The draft as the event `checkEvent` takes.
 *
 * @param draft The draft.
 * @returns The event as typed.
 */
function typedEvent(draft: Readonly<EventDraft>): WaveEvent {
	return {
		allDay: draft.allDay,
		end: momentText(draft.end, draft.allDay),
		ics: draft.ics,
		location: draft.location,
		start: momentText(draft.start, draft.allDay),
		title: draft.title,
	};
}

/**
 * The event of the wave: none while the section is not used, else the checked event or the first
 * problem in the order the server checks.
 *
 * @param draft The draft.
 * @param today The club's today, `YYYY-MM-DD`.
 * @returns The event (null for none) or its problem.
 */
function eventOf(
	draft: Readonly<EventDraft>,
	today: string,
): { event: WaveEvent | null } | { problem: EventProblem } {
	if (!draft.used) return { event: null };
	const checked = checkEvent(typedEvent(draft), today);
	return checked.ok ? { event: checked.event } : { problem: checked.problem };
}

/**
 * Whether the user typed nothing into the section: no text and no date.
 *
 * @param draft The draft.
 * @returns True when every field is empty.
 */
function isEmpty(draft: Readonly<EventDraft>): boolean {
	return draft.title === '' && draft.location === '' && draft.start === null && draft.end === null;
}

/**
 * A text as the request takes it: one longer than the request's limit goes as empty, which the
 * server refuses as it would refuse the long one.
 *
 * @param text The text as typed.
 * @returns The text, or empty.
 */
function fittingText(text: string): string {
	return text.length > MAX_EVENT_TEXT_LENGTH ? '' : text;
}

/**
 * The event the flow counts with: none while the section is not used or wholly empty (a template
 * that needs an event then names it as missing), the checked event when it passes, else the event
 * as typed, so the server names it as the wave's event problem rather than a missing event.
 *
 * @param draft The draft.
 * @param today The club's today, `YYYY-MM-DD`.
 * @returns The event to count with, or null.
 */
function countedEventOf(draft: Readonly<EventDraft>, today: string): WaveEvent | null {
	if (!draft.used || isEmpty(draft)) return null;
	const checked = eventOf(draft, today);
	if ('event' in checked) return checked.event;
	const typed = typedEvent(draft);
	return { ...typed, location: fittingText(typed.location), title: fittingText(typed.title) };
}

/**
 * Whether the mail needs an event: its template uses an event placeholder.
 *
 * @param mail The compiled template, or null while it is not compiled (or does not compile).
 * @returns True when the wave needs an event.
 */
function eventRequired(mail: CompiledMail | null): boolean {
	return mail !== null && usesGroupValues(mail, 'event');
}

/**
 * The draft with the section used when the template needs an event.
 *
 * @param draft The draft.
 * @param required Whether the template needs an event.
 * @returns The draft, used when required.
 */
function withRequirement(draft: Readonly<EventDraft>, required: boolean): Readonly<EventDraft> {
	return required && !draft.used ? { ...draft, used: true } : draft;
}

/**
 * The draft as an all-day event or one with times: the days stay, a day gets midnight.
 *
 * @param draft The draft.
 * @param allDay Whether the event is all-day.
 * @returns The draft with its moments converted.
 */
function withAllDay(draft: Readonly<EventDraft>, allDay: boolean): EventDraft {
	const convert = (moment: EventMoment | null): EventMoment | null => {
		if (moment === null) return null;
		if (allDay) return toCalendarDate(moment);
		return hasTime(moment) ? moment : toCalendarDateTime(moment);
	};
	return { ...draft, allDay, end: convert(draft.end), start: convert(draft.start) };
}

/**
 * Whether a typed text is wrong: there, but empty or too long once trimmed. An empty field is no
 * error at the field; the event itself says what lacks.
 *
 * @param text The text.
 * @returns True when the field shows its error.
 */
function textIsWrong(text: string): boolean {
	const trimmed = text.trim();
	return text !== '' && (trimmed === '' || trimmed.length > MAX_EVENT_TEXT_LENGTH);
}

/**
 * The errors the fields show while the user types: a text of spaces or too long, a start more than
 * two years ahead, an end before the start (whatever else is missing).
 *
 * @param draft The draft.
 * @param today The club's today, `YYYY-MM-DD`.
 * @returns Which fields show an error.
 */
function eventFieldErrors(draft: Readonly<EventDraft>, today: string): EventFieldErrors {
	if (!draft.used) return NO_FIELD_ERRORS;
	const latest = parseDate(today).add({ years: MAX_EVENT_YEARS_AHEAD });
	const { end, start } = draft;
	const datesOnly = checkEvent({ ...typedEvent(draft), location: 'x', title: 'x' }, today);
	return {
		end: start !== null && end !== null && !datesOnly.ok && datesOnly.problem === 'end',
		location: textIsWrong(draft.location),
		start: start !== null && toCalendarDate(start).compare(latest) > 0,
		title: textIsWrong(draft.title),
	};
}

/**
 * A date or date-time of the event as the UTC instant of its wall-clock time, which formatted in
 * UTC gives the club's date and time as they are.
 *
 * @param text A `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` text.
 * @returns The instant.
 */
function wallClockInstant(text: string): Date {
	const { day, time } = splitMoment(text);
	return new Date(`${day}T${time === '' ? '00:00' : time}:00Z`);
}

/**
 * When a checked event takes place, in the page's language: „Samstag, 12. Juni 2027, 18:00–23:00
 * Uhr“, or its days for an all-day event.
 *
 * @param event The checked event.
 * @param locale The language of the page.
 * @returns The text.
 */
function eventWhen(event: Readonly<WaveEvent>, locale: Locale): string {
	const format = new Intl.DateTimeFormat(intlLocale(locale), {
		dateStyle: 'full',
		timeZone: 'UTC',
		...(event.allDay ? {} : { timeStyle: 'short' }),
	});
	return format.formatRange(wallClockInstant(event.start), wallClockInstant(event.end));
}

/**
 * Whether the event begins before the wave goes out (the confirmation dialog warns, and sends it
 * all the same): „Geplant“ at the planned start on the club's clock, „Sofort“, or a planned start
 * not yet valid, when the dialog opened.
 *
 * @param event The checked event.
 * @param when „Sofort“ or „Geplant“.
 * @param at The planned start; null while it is not valid.
 * @param opened When the dialog opened.
 * @returns True when the event begins before the wave's start.
 */
// oxlint-disable-next-line max-params, typescript/prefer-readonly-parameter-types -- the dialog's four values; a date of @internationalized/date is an immutable value whose class the rule cannot see into
function beginsBeforeWave(
	event: Readonly<WaveEvent>,
	when: When,
	at: CalendarDateTime | null,
	opened: Date,
): boolean {
	return startsBefore(event, when === 'later' && at !== null ? scheduledInstant(at) : opened);
}

export {
	beginsBeforeWave,
	countedEventOf,
	EMPTY_EVENT_DRAFT,
	eventFieldErrors,
	eventOf,
	eventRequired,
	eventWhen,
	withAllDay,
	withRequirement,
};
export type { EventDraft, EventFieldErrors, EventMoment };
