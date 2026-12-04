/*
 * The sending of the Sunday preview of the date rules (Design 9.3): on Sunday, with the first run
 * from 08:00 on the club's clock, every area with a switched-on occasion with a date rule mails the
 * coming mails of Monday to Sunday (`preview-content.ts`) to its responsibles (`areaResponsibles`:
 * the active users with `send` in it, each in their language, and its notice address in German).
 * Only on Sunday: a Sunday without a run has no preview, and Monday catches nothing up. A week
 * without coming mails sends nothing.
 *
 * Each preview goes through `deliverNotice`: the responsibles and the freshness of the member data
 * are read, then its marker in `system_state` (per area and Sunday) is claimed and holds the
 * members the mail names as „bitte anders gratulieren“ (Design 9.4), then the mails go, then the
 * activity log, which names the area and counts only. A preview that reached nobody gives the
 * marker back and waits an hour (`WARNING_RETRY_MS`); one whose log entry fails gives it back and
 * fails. Names appear in the mail only; logs carry codes and ids.
 *
 * `prunePreviewMarkers` deletes the markers of Sundays more than eight weeks back
 * (`PREVIEW_MARKER_KEEP_DAYS`), as the last part of the notices step.
 */
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';

import { todayInClubZone } from '@/server/contacts/calendar';
import { getImportFreshness } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { areas, occasions, systemState } from '@/server/db/schema';
import type { NoticeWait } from '@/server/mail/notice-delivery';
import { deliverEach, deliverNotice, waitInMap } from '@/server/mail/notice-delivery';
import type { SystemMailer } from '@/server/mail/system-mailer';
import { clearState, getState, setState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import { clubInstant, isSundayInClubZone } from './clock';
import { PREVIEW_TIME } from './limits';
import { previewMail } from './preview-content';
import type { PreviewMarker } from './preview-marker';
import {
	namedKey,
	PREVIEW_MARKER_KEEP_DAYS,
	PREVIEW_MARKER_PREFIX,
	previewMarkerKey,
} from './preview-marker';
import { areaResponsibles } from './responsibles';
import { addDays } from './rule';
import type { HiddenOccasion, UpcomingDetail, UpcomingRange } from './upcoming';
import { upcomingDetails } from './upcoming';

/** The days the preview lists: Monday to Sunday of the coming week. */
const PREVIEW_DAYS = 7;

/** An area with a switched-on, live occasion with a date rule. */
interface PreviewArea {
	readonly id: string;
	readonly name: string;
}

/**
 * The areas that get a preview: those with a switched-on, live occasion with a date rule.
 *
 * @param db The database.
 * @returns The areas, by name.
 */
async function previewAreas(db: Db): Promise<PreviewArea[]> {
	return db
		.selectDistinct({ id: areas.id, name: areas.name })
		.from(occasions)
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(
			and(
				eq(occasions.trigger, 'dateRule'),
				isNull(occasions.archivedAt),
				isNotNull(occasions.activeSince),
			),
		)
		.orderBy(areas.name, areas.id);
}

/** What every preview of one run shares. */
interface PreviewRun {
	readonly ctx: TickContext;
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	readonly mailer: SystemMailer;
	readonly now: Date;
	/** The Sunday, `YYYY-MM-DD`. */
	readonly sunday: string;
	readonly week: UpcomingRange;
	/** The start page. */
	readonly link: string;
}

/**
 * The coming mails of an area's week, of the occasions whose field the area sees, and the
 * occasions whose field it no longer sees (ruling R25).
 */
interface WeekMails {
	readonly mails: readonly UpcomingDetail[];
	readonly hidden: readonly HiddenOccasion[];
}

/**
 * The wait of an area's preview that reached nobody, in `date_rule_preview_retry`.
 *
 * @param run The run; the wait starts and is judged from its instant.
 * @param areaId The area.
 * @returns The wait.
 */
function retryWait(run: Readonly<PreviewRun>, areaId: string): NoticeWait {
	return waitInMap(run.ctx.db, { map: 'date_rule_preview_retry', now: run.now, retryKey: areaId });
}

/**
 * Whether an area's preview of the Sunday is due: it has not gone out (or been claimed) and does
 * not wait for its next try.
 *
 * @param run The run.
 * @param areaId The area.
 * @returns True when the run should send it.
 */
async function isDue(run: Readonly<PreviewRun>, areaId: string): Promise<boolean> {
	const marker = await getState<PreviewMarker>(run.ctx.db, previewMarkerKey(areaId, run.sunday));
	return marker === null && !(await retryWait(run, areaId).isWaiting());
}

/**
 * The marker of a preview: the members it names as „bitte anders gratulieren“.
 *
 * @param week The coming mails of the week.
 * @returns The marker.
 */
function markerOf(week: Readonly<WeekMails>): PreviewMarker {
	const otherwise = week.mails.filter(({ state }) => state === 'noAddress');
	return { named: otherwise.map((mail) => namedKey(mail)) };
}

/**
 * What the activity log says about a preview: the numbers of its mails, of its cases without
 * address and of the occasions whose mails it could not list. Never a name.
 *
 * @param week The coming mails of the week.
 * @returns The details.
 */
function previewDetails(week: Readonly<WeekMails>): Readonly<Record<string, unknown>> {
	const otherwise = week.mails.filter(({ state }) => state === 'noAddress').length;
	return { hidden: week.hidden.length, mails: week.mails.length - otherwise, otherwise };
}

/**
 * The coming mails of an area's week: of the occasions whose field the area sees, and the others
 * by name (ruling R25).
 *
 * @param run The run.
 * @param areaId The area.
 * @returns The week.
 */
async function weekOf(run: Readonly<PreviewRun>, areaId: string): Promise<WeekMails> {
	const upcoming = await upcomingDetails(run.ctx.db, areaId, run.week);
	return { hidden: upcoming.hidden, mails: 'problem' in upcoming ? [] : upcoming.mails };
}

/**
 * Sends an area's preview to its responsibles, each in their language (`deliverNotice`). The
 * responsibles and the freshness of the member data are read before the marker is claimed, so a
 * failing read leaves no marker that names members nobody was told about.
 *
 * @param run The run.
 * @param area The area.
 * @param week The coming mails of the week; not empty, or with an occasion it cannot list.
 */
async function deliverPreview(
	run: Readonly<PreviewRun>,
	area: Readonly<PreviewArea>,
	week: Readonly<WeekMails>,
): Promise<void> {
	const { db } = run.ctx;
	const key = previewMarkerKey(area.id, run.sunday);
	const recipients = await areaResponsibles(db, area.id);
	const { stale } = await getImportFreshness(db, run.now);
	const { link } = run;
	const hidden = week.hidden.map(({ name }) => name);
	await deliverNotice(db, {
		audit: {
			action: 'date_rules.preview_sent',
			details: previewDetails(week),
			target: `area:${area.id}`,
		},
		claim: async () => {
			await setState(db, key, markerOf(week));
			return true;
		},
		giveBack: async () => clearState(db, key),
		logLabel: 'date rule preview mail failed',
		mail: (recipient) => ({
			...previewMail({
				areaName: area.name,
				hidden,
				link,
				locale: recipient.locale,
				mails: week.mails,
				name: recipient.name,
				stale,
				week: run.week,
			}),
			locale: recipient.locale,
			to: recipient.email,
		}),
		mailer: run.mailer,
		recipients,
		wait: retryWait(run, area.id),
	});
}

/**
 * Sends the preview of one area, unless it went out or waits for its next try. A week without
 * mails is marked and sends nothing, unless the preview cannot list an occasion (ruling R25).
 *
 * @param run The run.
 * @param area The area.
 */
async function previewArea(run: Readonly<PreviewRun>, area: Readonly<PreviewArea>): Promise<void> {
	if (!(await isDue(run, area.id))) return;
	const week = await weekOf(run, area.id);
	if (week.mails.length > 0 || week.hidden.length > 0) {
		await deliverPreview(run, area, week);
		return;
	}
	await setState(run.ctx.db, previewMarkerKey(area.id, run.sunday), markerOf(week));
}

/**
 * Whether an instant is Sunday from 08:00 on, on the club's clock.
 *
 * @param now The instant.
 * @returns True when the previews of the day may go out.
 */
function isPreviewTime(now: Date): boolean {
	const sunday = todayInClubZone(now);
	return isSundayInClubZone(now) && now.getTime() >= clubInstant(sunday, PREVIEW_TIME).getTime();
}

/**
 * What the previews of a Sunday share: the tick, the mailer, the week from Monday to Sunday and
 * the start page.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @param now The instant of the run, on a Sunday.
 * @returns The run.
 */
function runOf(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
	now: Date,
): PreviewRun {
	const sunday = todayInClubZone(now);
	return {
		ctx,
		link: new URL('/', ctx.env.appUrl).toString(),
		mailer,
		now,
		sunday,
		week: { days: PREVIEW_DAYS, from: addDays(sunday, 1) },
	};
}

/**
 * Sends the Sunday previews (Design 9.3): on Sunday from 08:00 on the club's clock, once per area
 * with a switched-on occasion with a date rule, the coming mails of Monday to Sunday to the area's
 * responsibles. Not past the tick's deadline; the areas left follow with the next run. A failing
 * area does not stop the others: it is logged by its id and codes (`deliverEach`).
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left areas.
 * @throws {AggregateError} When previews failed; their markers are given back.
 */
async function sendSundayPreviews(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const now = ctx.now();
	if (!isPreviewTime(now)) return { moreWork: false };
	const run = runOf(ctx, mailer, now);
	return deliverEach(ctx, await previewAreas(ctx.db), {
		deliver: async (area) => previewArea(run, area),
		idOf: ({ id }) => id,
		label: 'date rule preview failed',
	});
}

/**
 * Deletes the preview markers of Sundays more than `PREVIEW_MARKER_KEEP_DAYS` before the club's
 * today, in one statement. After that a marker only holds member keys that nobody reads. The
 * Sunday is the third part of the key (`date_rule_preview:<areaId>:<sunday>`); ISO days compare as
 * text.
 *
 * @param ctx The tick.
 * @returns No work left.
 */
async function prunePreviewMarkers(ctx: TickContext): Promise<{ moreWork: boolean }> {
	const cutoff = addDays(todayInClubZone(ctx.now()), -PREVIEW_MARKER_KEEP_DAYS);
	await ctx.db
		.delete(systemState)
		.where(
			and(
				sql`starts_with(${systemState.key}, ${PREVIEW_MARKER_PREFIX})`,
				sql`split_part(${systemState.key}, ':', 3) < ${cutoff}`,
			),
		);
	return { moreWork: false };
}

export { prunePreviewMarkers, sendSundayPreviews };
