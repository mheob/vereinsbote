/*
 * The `.ics` file of a wave's event (Design 11.3): one VEVENT, no organizer and no attendees. Pure
 * and deterministic: the same event and meta give the same bytes, as a retried mail must carry the
 * same file; the only time in it is the `stamp` passed in.
 */
import { parseDate } from '@internationalized/date';

import { clubInstant } from '@/server/date-rules/clock';
import { splitMoment, type WaveEvent } from '@/server/events/event';

const ICS_CONTENT_TYPE = 'text/calendar; charset=utf-8; method=PUBLISH';

/** RFC 5545 3.1: at most 75 octets a line, the line break not counted. */
const MAX_LINE_OCTETS = 75;
const MAX_FILE_NAME_LENGTH = 100;
const FILE_EXTENSION = '.ics';
const FALLBACK_NAME = 'termin';
/** The length of `YYYY-MM-DDTHH:MM:SS` in an ISO string. */
const ISO_SECONDS_LENGTH = 19;

const encoder = new TextEncoder();

/**
 * An instant for a DATE-TIME line.
 *
 * @param instant The instant.
 * @returns `YYYYMMDDTHHMMSSZ`.
 */
function utcStamp(instant: Date): string {
	return `${instant.toISOString().slice(0, ISO_SECONDS_LENGTH).replaceAll(/[-:]/gu, '')}Z`;
}

/**
 * Escapes a TEXT value (RFC 5545 3.3.11).
 *
 * @param text The text.
 * @returns The text with `\`, `;` and `,` escaped and line breaks as `\n`.
 */
function escapeText(text: string): string {
	return text
		.replaceAll('\\', String.raw`\\`)
		.replaceAll(';', String.raw`\;`)
		.replaceAll(',', String.raw`\,`)
		.replaceAll(/\r\n|\r|\n/gu, String.raw`\n`);
}

/**
 * Folds a line at 75 octets, never inside a UTF-8 character; continuations start with a space.
 *
 * @param line The line without its line break.
 * @returns The physical lines.
 */
function fold(line: string): string[] {
	const parts: string[] = [''];
	let octets = 0;
	for (const char of line) {
		const size = encoder.encode(char).length;
		// A continuation line holds its leading space, so it has one octet less.
		if (octets + size > (parts.length === 1 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1)) {
			parts.push('');
			octets = 0;
		}
		parts[parts.length - 1] += char;
		octets += size;
	}
	return parts.map((part, index) => (index === 0 ? part : ` ${part}`));
}

/**
 * The instant of an event time as a DATE-TIME.
 *
 * @param text A `YYYY-MM-DDTHH:MM` time on the club's clock.
 * @returns `YYYYMMDDTHHMMSSZ`.
 */
function instantOf(text: string): string {
	const { day, time } = splitMoment(text);
	return utcStamp(clubInstant(day, time));
}

/**
 * The start and end lines.
 *
 * @param event The event.
 * @returns `DTSTART` and `DTEND`; an all-day end is the exclusive day after the last day.
 */
function timeLines(event: Readonly<WaveEvent>): string[] {
	if (event.allDay) {
		const exclusiveEnd = parseDate(event.end).add({ days: 1 }).toString();
		return [
			`DTSTART;VALUE=DATE:${event.start.replaceAll('-', '')}`,
			`DTEND;VALUE=DATE:${exclusiveEnd.replaceAll('-', '')}`,
		];
	}
	return [`DTSTART:${instantOf(event.start)}`, `DTEND:${instantOf(event.end)}`];
}

/**
 * The calendar file of an event.
 *
 * @param event The checked event.
 * @param meta The wave's id and the host for the UID, and the time stamp of the file.
 * @returns The file's text, CRLF-terminated lines folded at 75 octets.
 */
function icsOf(
	event: Readonly<WaveEvent>,
	meta: Readonly<{ waveId: string; host: string; stamp: Date }>,
): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Vereinsbote//DE',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		`UID:${meta.waveId}@${meta.host}`,
		`DTSTAMP:${utcStamp(meta.stamp)}`,
		...timeLines(event),
		`SUMMARY:${escapeText(event.title)}`,
		`LOCATION:${escapeText(event.location)}`,
		'END:VEVENT',
		'END:VCALENDAR',
	];
	return `${lines.flatMap((line) => fold(line)).join('\r\n')}\r\n`;
}

/**
 * The name of the attachment for an event.
 *
 * @param title The event's title.
 * @returns The title without characters a file name cannot hold, at most 100 characters with
 *   `.ics`; `termin.ics` when nothing is left.
 */
function icsFileName(title: string): string {
	const cleaned = title
		.replaceAll(/[\\/:*?"<>|\p{Cc}]/gu, ' ')
		.replaceAll(/\s+/gu, ' ')
		.replace(/^[\s.]+/u, '');
	const base = cleaned
		.slice(0, MAX_FILE_NAME_LENGTH - FILE_EXTENSION.length)
		.replace(/[\uD800-\uDBFF]$/u, '')
		.trim();
	return `${base === '' ? FALLBACK_NAME : base}${FILE_EXTENSION}`;
}

/**
 * The calendar file a mail of a wave carries as its last attachment (Design 11.3), shaped as the
 * transport's attachment.
 *
 * @param event The wave's event, or null for a wave without one.
 * @param meta The wave's id and the host for the UID, and the time stamp of the file.
 * @returns The file, or none without an event or for an event without a file.
 */
function icsAttachments(
	event: Readonly<WaveEvent> | null,
	meta: Readonly<{ waveId: string; host: string; stamp: Date }>,
): { filename: string; contentType: typeof ICS_CONTENT_TYPE; bytes: Uint8Array }[] {
	if (event === null || !event.ics) return [];
	return [
		{
			bytes: encoder.encode(icsOf(event, meta)),
			contentType: ICS_CONTENT_TYPE,
			filename: icsFileName(event.title),
		},
	];
}

export { ICS_CONTENT_TYPE, icsAttachments, icsFileName, icsOf };
