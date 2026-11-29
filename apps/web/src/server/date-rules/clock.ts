/*
 * The club's clock for date rules (Design 6.2): times of day in Europe/Berlin and the instants they
 * stand for. Pure; `@internationalized/date` knows the time zone rules, also across a change of the
 * clocks.
 */
import { CalendarDateTime, fromDate, parseDate, toZoned } from '@internationalized/date';

import { CLUB_TIME_ZONE } from '@/server/contacts/calendar';

/** `HH:MM` from 00:00 to 23:59. */
const CLOCK_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
/** `Date#getUTCDay` of a Sunday. */
const SUNDAY = 0;

/**
 * Whether a text is a time of day, `HH:MM`.
 *
 * @param text The text.
 * @returns True from 00:00 to 23:59.
 */
function isClockTime(text: string): boolean {
	return CLOCK_TIME.test(text);
}

/**
 * The instant of a day and a time on the club's clock. A time the clocks skip in spring moves to
 * the hour after (`compatible`).
 *
 * @param day The day, `YYYY-MM-DD`.
 * @param time The time, `HH:MM`.
 * @returns The instant.
 */
function clubInstant(day: string, time: string): Date {
	const date = parseDate(day);
	const [hour = 0, minute = 0] = time.split(':').map(Number);
	const at = new CalendarDateTime(date.year, date.month, date.day, hour, minute);
	return toZoned(at, CLUB_TIME_ZONE, 'compatible').toDate();
}

/**
 * Whether an instant falls on a Sunday on the club's clock.
 *
 * @param now The instant.
 * @returns True on a Sunday in Europe/Berlin.
 */
function isSundayInClubZone(now: Date): boolean {
	const zoned = fromDate(now, CLUB_TIME_ZONE);
	return new Date(Date.UTC(zoned.year, zoned.month - 1, zoned.day)).getUTCDay() === SUNDAY;
}

export { clubInstant, isClockTime, isSundayInClubZone };
