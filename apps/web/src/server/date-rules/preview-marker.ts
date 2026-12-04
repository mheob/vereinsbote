/*
 * The marker of an area's Sunday preview of the date rules in `system_state` (Design 9.3, 9.4): it
 * says that the preview of a Sunday went out (or is claimed), and names the members it listed as
 * „bitte anders gratulieren“, so the warnings about address cases name them no second time.
 * `preview-mail.ts` writes it and deletes it after `PREVIEW_MARKER_KEEP_DAYS`, `address-cases.ts`
 * reads it. Pure.
 */
import type { StateKey } from '@/server/system-state';

import { addDays } from './rule';

/** The days of a week. */
const WEEK_DAYS = 7;
/** `Date#getUTCDay` of a Sunday. */
const SUNDAY = 0;
/** What every marker's key starts with. */
const PREVIEW_MARKER_PREFIX = 'date_rule_preview:';
/**
 * How long a marker is kept after its Sunday: eight weeks. It serves the week its preview listed,
 * while the warnings about address cases ask whom it named; a case is warned about within hours.
 * A marker deleted too early costs at most one warning more.
 */
const PREVIEW_MARKER_KEEP_DAYS = 56;

/**
 * The marker of a Sunday preview: the members it named as „bitte anders gratulieren“, each as
 * `${occasionId}|${contactKey}|${year}` (`namedKey`).
 */
interface PreviewMarker {
	readonly named: readonly string[];
}

/** What names a member in the marker: the key of the logbook. */
interface NamedMember {
	readonly occasionId: string;
	readonly contactKey: string;
	readonly year: number;
}

/**
 * The key of an area's preview of a Sunday in `system_state`.
 *
 * @param areaId The area.
 * @param sunday The Sunday, `YYYY-MM-DD`.
 * @returns `date_rule_preview:<areaId>:<sunday>`.
 */
function previewMarkerKey(areaId: string, sunday: string): StateKey {
	return `${PREVIEW_MARKER_PREFIX}${areaId}:${sunday}`;
}

/**
 * How the marker names a member of „bitte anders gratulieren“: like the logbook, by occasion,
 * contact key and year.
 *
 * @param member The occasion, the member's contact key and the year.
 * @returns `${occasionId}|${contactKey}|${year}`.
 */
function namedKey(member: Readonly<NamedMember>): string {
	return `${member.occasionId}|${member.contactKey}|${member.year}`;
}

/**
 * The Sunday whose preview lists a day: the last Sunday before it (a Sunday is the last day of the
 * week the Sunday before lists).
 *
 * @param day The day, `YYYY-MM-DD`.
 * @returns The Sunday, `YYYY-MM-DD`.
 */
function previewSundayOf(day: string): string {
	const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
	return addDays(day, -(weekday === SUNDAY ? WEEK_DAYS : weekday));
}

export {
	namedKey,
	PREVIEW_MARKER_KEEP_DAYS,
	PREVIEW_MARKER_PREFIX,
	previewMarkerKey,
	previewSundayOf,
};
export type { NamedMember, PreviewMarker };
