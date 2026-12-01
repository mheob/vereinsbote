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
 */
import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import { todayInClubZone } from '@/server/contacts/calendar';
import { getImportFreshness } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { areas, occasions } from '@/server/db/schema';
import { errorLabelWithCause } from '@/server/error-label';
import { deliverNotice, waitInMap } from '@/server/mail/notice-delivery';
import type { NoticeWait } from '@/server/mail/notice-delivery';
import type { SystemMailer } from '@/server/mail/system-mailer';
import { clearState, getState, setState } from '@/server/system-state';
import type { StateKey } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import { clubInstant, isSundayInClubZone } from './clock';
import { previewMail } from './preview-content';
import { areaResponsibles } from './responsibles';
import { addDays } from './rule';
import { upcomingDetails } from './upcoming';
import type { UpcomingDetail, UpcomingRange } from './upcoming';

/** From this time on Sunday, on the club's clock, the preview goes out. */
const PREVIEW_TIME = '08:00';
/** The days the preview lists: Monday to Sunday of the coming week. */
const PREVIEW_DAYS = 7;

/**
 * The marker of a Sunday preview: the members it named as „bitte anders gratulieren“, each as
 * `${occasionId}|${contactKey}|${year}` (`namedKey`), so the warnings name them no second time.
 */
interface PreviewMarker {
	readonly named: readonly string[];
}

/**
 * The key of an area's preview of a Sunday in `system_state`.
 *
 * @param areaId The area.
 * @param sunday The Sunday, `YYYY-MM-DD`.
 * @returns `date_rule_preview:<areaId>:<sunday>`.
 */
function previewMarkerKey(areaId: string, sunday: string): StateKey {
	return `date_rule_preview:${areaId}:${sunday}`;
}

/**
 * How the marker names a member of „bitte anders gratulieren“: like the logbook, by occasion,
 * contact key and year.
 *
 * @param mail The coming mail.
 * @returns `${occasionId}|${contactKey}|${year}`.
 */
function namedKey(
	mail: Readonly<Pick<UpcomingDetail, 'contactKey' | 'occasionId' | 'year'>>,
): string {
	return `${mail.occasionId}|${mail.contactKey}|${mail.year}`;
}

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

/** The coming mails of an area's week, or the problem that keeps them back. */
type WeekMails = readonly UpcomingDetail[] | Readonly<{ problem: 'field' }>;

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
 * @param mails The coming mails of the week, or the problem.
 * @returns The marker; it names nobody when the list is kept back.
 */
function markerOf(mails: WeekMails): PreviewMarker {
	if ('problem' in mails) return { named: [] };
	const otherwise = mails.filter(({ state }) => state === 'noAddress');
	return { named: otherwise.map((mail) => namedKey(mail)) };
}

/**
 * What the activity log says about a preview: the numbers of its mails and of its cases without
 * address, or the problem that kept the list back. Never a name.
 *
 * @param mails The coming mails of the week, or the problem.
 * @returns The details.
 */
function previewDetails(mails: WeekMails): Readonly<Record<string, unknown>> {
	if ('problem' in mails) return { mails: 0, otherwise: 0, problem: mails.problem };
	const otherwise = mails.filter(({ state }) => state === 'noAddress').length;
	return { mails: mails.length - otherwise, otherwise };
}

/**
 * Sends an area's preview to its responsibles, each in their language (`deliverNotice`). The
 * responsibles and the freshness of the member data are read before the marker is claimed, so a
 * failing read leaves no marker that names members nobody was told about.
 *
 * @param run The run.
 * @param area The area.
 * @param mails The coming mails of the week, or the problem; not an empty list.
 */
async function deliverPreview(
	run: Readonly<PreviewRun>,
	area: Readonly<PreviewArea>,
	mails: WeekMails,
): Promise<void> {
	const { db } = run.ctx;
	const key = previewMarkerKey(area.id, run.sunday);
	const recipients = await areaResponsibles(db, area.id);
	const { stale } = await getImportFreshness(db, run.now);
	const { link, week } = run;
	await deliverNotice(db, {
		audit: {
			action: 'date_rules.preview_sent',
			details: previewDetails(mails),
			target: `area:${area.id}`,
		},
		claim: async () => {
			await setState(db, key, markerOf(mails));
			return true;
		},
		giveBack: async () => clearState(db, key),
		logLabel: 'date rule preview mail failed',
		mail: (recipient) => ({
			...previewMail({
				areaName: area.name,
				link,
				locale: recipient.locale,
				mails,
				name: recipient.name,
				stale,
				week,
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
 * mails is marked and sends nothing.
 *
 * @param run The run.
 * @param area The area.
 */
async function previewArea(run: Readonly<PreviewRun>, area: Readonly<PreviewArea>): Promise<void> {
	if (!(await isDue(run, area.id))) return;
	const mails = await upcomingDetails(run.ctx.db, area.id, run.week);
	if ('problem' in mails || mails.length > 0) {
		await deliverPreview(run, area, mails);
		return;
	}
	await setState(run.ctx.db, previewMarkerKey(area.id, run.sunday), markerOf(mails));
}

/**
 * Sends the preview of one area; a failure is logged by the area's id and its codes and returned.
 *
 * @param run The run.
 * @param area The area.
 * @returns The failure, or null.
 */
async function tryPreview(
	run: Readonly<PreviewRun>,
	area: Readonly<PreviewArea>,
): Promise<Readonly<{ error: unknown }> | null> {
	try {
		await previewArea(run, area);
		return null;
	} catch (error) {
		// oxlint-disable-next-line no-console -- the codes and the area's id only
		console.error('date rule preview failed', area.id, errorLabelWithCause(error));
		return { error };
	}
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
 * Sends the preview of every area that gets one, one after another, not past the tick's deadline;
 * the areas left follow with the next run. A failing area does not stop the others.
 *
 * @param run The run.
 * @returns The failures.
 */
async function previewAll(run: Readonly<PreviewRun>): Promise<unknown[]> {
	const failures: unknown[] = [];
	for (const area of await previewAreas(run.ctx.db)) {
		if (run.ctx.now().getTime() >= run.ctx.deadline) break;
		// oxlint-disable-next-line no-await-in-loop -- one area after another, within the deadline
		const failure = await tryPreview(run, area);
		if (failure !== null) failures.push(failure.error);
	}
	return failures;
}

/**
 * Sends the Sunday previews (Design 9.3): on Sunday from 08:00 on the club's clock, once per area
 * with a switched-on occasion with a date rule, the coming mails of Monday to Sunday to the area's
 * responsibles. Not past the tick's deadline; the areas left follow with the next run. A failing
 * area does not stop the others.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @throws {AggregateError} When previews failed; their markers are given back.
 */
async function sendSundayPreviews(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<void> {
	const now = ctx.now();
	if (!isPreviewTime(now)) return;
	const failures = await previewAll(runOf(ctx, mailer, now));
	if (failures.length > 0) throw new AggregateError(failures, 'A Sunday preview failed.');
}

export { namedKey, previewMarkerKey, sendSundayPreviews };
export type { PreviewMarker };
