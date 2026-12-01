/*
 * The Sunday preview of the date rules (Design 9.3): on Sunday, with the first run from 08:00 on
 * the club's clock, every area with a switched-on occasion with a date rule mails the coming mails
 * of Monday to Sunday to its responsibles (`areaResponsibles`: the active users with `send` in it,
 * each in their language, and its notice address in German). Only on Sunday: a Sunday without a
 * run has no preview, and Monday catches nothing up. A week without coming mails sends nothing.
 *
 * Each preview follows the order of the warnings (`warnings.ts`): its marker in `system_state`
 * (per area and Sunday) is claimed first and holds the members the mail names as „bitte anders
 * gratulieren“ (Design 9.4), then the mails go, then the activity log, which names the area and
 * counts only. A preview that reached nobody gives the marker back and waits an hour
 * (`WARNING_RETRY_MS`); one whose log entry fails gives it back and fails. Names appear in the
 * mail only; logs carry codes and ids.
 */
import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import { intlLocale } from '@/i18n/locale';
import type { Locale } from '@/i18n/locale';
import { translate } from '@/i18n/translate';
import type { MessageKey } from '@/i18n/translate';
import { writeAudit } from '@/server/audit/audit';
import { formatCalendarDate, todayInClubZone } from '@/server/contacts/calendar';
import { WARNING_RETRY_MS, getImportFreshness } from '@/server/contacts/stale-import';
import type { Recipient } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { areas, occasions } from '@/server/db/schema';
import { errorLabel, errorLabelWithCause } from '@/server/error-label';
import type { SystemMail, SystemMailer } from '@/server/mail/system-mailer';
import { clearState, getState, setState } from '@/server/system-state';
import type { StateKey } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import type { AddressReason } from './address-cases';
import { clubInstant, isSundayInClubZone } from './clock';
import { areaResponsibles } from './responsibles';
import { addDays } from './rule';
import { upcomingDetails } from './upcoming';
import type { UpcomingDetail, UpcomingRange, UpcomingState } from './upcoming';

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

/** What the preview mail shows of a coming mail. */
type PreviewItem = Pick<
	UpcomingDetail,
	'day' | 'name' | 'occasionName' | 'reason' | 'state' | 'years'
>;

/** What a preview mail says, to one recipient. */
interface PreviewInput {
	readonly locale: Locale;
	/** The recipient's name; empty for the notice address. */
	readonly name: string;
	readonly areaName: string;
	/** Monday to Sunday. */
	readonly week: UpcomingRange;
	/**
	 * The coming mails of the week by day, occasion and name, as `upcomingDetails` gives them, or the
	 * problem that keeps the area's list back.
	 */
	readonly mails: readonly PreviewItem[] | Readonly<{ problem: 'field' }>;
	/** Whether the last member import is older than the configured weeks. */
	readonly stale: boolean;
	/** The start page. */
	readonly link: string;
}

/** The mark of a listed mail that is not simply coming. */
const MARK_KEYS: Readonly<Record<Exclude<UpcomingState, 'coming' | 'noAddress'>, MessageKey>> = {
	notSent: 'mail.system.datePreview.mark.notSent',
	sent: 'mail.system.datePreview.mark.sent',
	stopped: 'mail.system.datePreview.mark.stopped',
};

/** Why a member of „bitte anders gratulieren“ gets no mail. */
const REASON_KEYS: Readonly<Record<AddressReason, MessageKey>> = {
	invalidEmail: 'mail.system.datePreview.reason.invalidEmail',
	noEmail: 'mail.system.datePreview.reason.noEmail',
	rejected: 'mail.system.datePreview.reason.rejected',
};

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

/**
 * The years of a mail as text.
 *
 * @param locale The language.
 * @param years The years.
 * @returns „40 Jahre“, „1 Jahr“.
 */
function yearsText(locale: Locale, years: number): string {
	return years === 1
		? translate(locale, 'mail.system.datePreview.yearsOne')
		: translate(locale, 'mail.system.datePreview.years', { years });
}

/**
 * The line of a listed mail: „Name – Anlass, 40 Jahre“, with its mark unless it is coming.
 *
 * @param locale The language.
 * @param item The mail.
 * @returns The line.
 */
function mailLine(locale: Locale, item: Readonly<PreviewItem>): string {
	const line = translate(locale, 'mail.system.datePreview.line', {
		name: item.name,
		occasion: item.occasionName,
		years: yearsText(locale, item.years),
	});
	if (item.state === 'coming' || item.state === 'noAddress') return line;
	const mark = translate(locale, MARK_KEYS[item.state]);
	return translate(locale, 'mail.system.datePreview.lineMarked', { line, mark });
}

/**
 * A day with its weekday, in the recipient's language.
 *
 * @param locale The language.
 * @param day The day, `YYYY-MM-DD`.
 * @returns „Montag, 30. November 2026“.
 */
function fullDay(locale: Locale, day: string): string {
	return new Intl.DateTimeFormat(intlLocale(locale), {
		dateStyle: 'full',
		timeZone: 'UTC',
	}).format(new Date(`${day}T00:00:00Z`));
}

/**
 * One paragraph per day with mails: the day, then a line per mail.
 *
 * @param locale The language.
 * @param items The mails that are no case for „bitte anders gratulieren“, by day.
 * @returns The paragraphs, by day.
 */
function dayParagraphs(locale: Locale, items: readonly Readonly<PreviewItem>[]): string[] {
	const byDay = new Map<string, string[]>();
	for (const item of items) {
		const lines = byDay.get(item.day) ?? [];
		lines.push(mailLine(locale, item));
		byDay.set(item.day, lines);
	}
	return [...byDay].map(([day, lines]) => [fullDay(locale, day), ...lines].join('\n'));
}

/**
 * The paragraph „Bitte anders gratulieren“: who gets no mail on their day, and why.
 *
 * @param locale The language.
 * @param items The cases without address.
 * @returns The paragraph, or none without cases.
 */
function otherwiseParagraphs(locale: Locale, items: readonly Readonly<PreviewItem>[]): string[] {
	if (items.length === 0) return [];
	const lines = items.map((item) =>
		translate(locale, 'mail.system.datePreview.otherwiseLine', {
			day: formatCalendarDate(item.day, locale),
			name: item.name,
			occasion: item.occasionName,
			reason: translate(locale, REASON_KEYS[item.reason ?? 'noEmail']),
			years: yearsText(locale, item.years),
		}),
	);
	return [[translate(locale, 'mail.system.datePreview.otherwise'), ...lines].join('\n')];
}

/**
 * The paragraphs of the list: what it is about, the days, „bitte anders gratulieren“; or the
 * problem that keeps the list back, without names and years.
 *
 * @param input The preview.
 * @returns The lead paragraph and the paragraphs of the list.
 */
function listParagraphs(input: Readonly<PreviewInput>): { lead: string; list: string[] } {
	const { areaName: area, locale, mails, week } = input;
	if ('problem' in mails) {
		return { lead: translate(locale, 'mail.system.datePreview.field', { area }), list: [] };
	}
	const going = mails.filter(({ state }) => state !== 'noAddress');
	const otherwise = mails.filter(({ state }) => state === 'noAddress');
	const range = {
		area,
		from: formatCalendarDate(week.from, locale),
		to: formatCalendarDate(addDays(week.from, week.days - 1), locale),
	};
	const introKey = going.length > 0 ? 'intro' : 'introNone';
	return {
		lead: translate(locale, `mail.system.datePreview.${introKey}`, range),
		list: [...dayParagraphs(locale, going), ...otherwiseParagraphs(locale, otherwise)],
	};
}

/**
 * The Sunday preview of an area for one recipient: the heading, a greeting, the coming mails of
 * the week by day (stopped ones marked, „Name – Anlass, 40 Jahre“), a paragraph „Bitte anders
 * gratulieren“ with the reason, the hint about old member data, and a button to the start page.
 * When the area no longer sees the field of its rules, the mail names that problem instead of a
 * list.
 *
 * @param input The language, the recipient's name, the area, the week, its mails, whether the
 *   member data is old, and the start page.
 * @returns The subject and the content.
 */
function previewMail(input: Readonly<PreviewInput>): Pick<SystemMail, 'content' | 'subject'> {
	const { locale } = input;
	const greeting =
		input.name === ''
			? translate(locale, 'mail.system.greetingWithoutName')
			: translate(locale, 'mail.system.greeting', { name: input.name });
	const { lead, list } = listParagraphs(input);
	const stale = input.stale ? [translate(locale, 'mail.system.datePreview.stale')] : [];
	return {
		content: {
			button: { label: translate(locale, 'mail.system.datePreview.button'), url: input.link },
			heading: translate(locale, 'mail.system.datePreview.heading'),
			paragraphs: [greeting, lead, ...stale, ...list],
		},
		subject: translate(locale, 'mail.system.datePreview.subject', { area: input.areaName }),
	};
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

/** When the preview of an area that reached nobody may be tried again, by area id. */
type RetryMap = Record<string, string>;

/**
 * Whether the preview of an area that reached nobody still waits for its next try.
 *
 * @param db The database.
 * @param areaId The area.
 * @param now The instant of the run.
 * @returns True within an hour of the failed try.
 */
async function isWaiting(db: Db, areaId: string, now: Date): Promise<boolean> {
	const retry = await getState<RetryMap>(db, 'date_rule_preview_retry');
	const until = retry?.[areaId];
	return until !== undefined && Date.parse(until) > now.getTime();
}

/**
 * Sets or forgets the wait of an area's preview.
 *
 * @param db The database.
 * @param areaId The area.
 * @param until The end of the wait, or null to forget it.
 */
async function setWaiting(db: Db, areaId: string, until: Date | null): Promise<void> {
	const retry = (await getState<RetryMap>(db, 'date_rule_preview_retry')) ?? {};
	const { [areaId]: earlier, ...rest } = retry;
	if (until === null && earlier === undefined) return;
	const next = until === null ? rest : { ...rest, [areaId]: until.toISOString() };
	await setState(db, 'date_rule_preview_retry', next);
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
	const { db } = run.ctx;
	const marker = await getState<PreviewMarker>(db, previewMarkerKey(areaId, run.sunday));
	return marker === null && !(await isWaiting(db, areaId, run.now));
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

/** What the mails of a preview came to. */
interface SendOutcome {
	sent: number;
	failed: number;
	error?: string;
}

/**
 * Mails every recipient, one after the other; a failure is counted and logged by its code only,
 * never by address.
 *
 * @param mailer The mailer.
 * @param recipients Who gets it.
 * @param mail What each one gets.
 * @returns How many mails went out, how many failed and the code of the last failure.
 */
async function mailAll(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
	recipients: readonly Readonly<Recipient>[],
	mail: (recipient: Readonly<Recipient>) => SystemMail,
): Promise<SendOutcome> {
	const outcome: SendOutcome = { failed: 0, sent: 0 };
	for (const recipient of recipients) {
		try {
			// oxlint-disable-next-line no-await-in-loop -- one mail after the other, a failure must not stop the rest
			await mailer.send(mail(recipient));
			outcome.sent += 1;
		} catch (error) {
			outcome.failed += 1;
			outcome.error = errorLabel(error);
			// oxlint-disable-next-line no-console -- the code only, never the address
			console.error('date rule preview mail failed', outcome.error);
		}
	}
	return outcome;
}

/**
 * Mails an area's preview to its responsibles, each in their language.
 *
 * @param run The run.
 * @param area The area.
 * @param mails The coming mails of the week, or the problem.
 * @returns What the mails came to.
 */
async function mailPreview(
	run: Readonly<PreviewRun>,
	area: Readonly<PreviewArea>,
	mails: WeekMails,
): Promise<SendOutcome> {
	const { db } = run.ctx;
	const { stale } = await getImportFreshness(db, run.now);
	const recipients = await areaResponsibles(db, area.id);
	return mailAll(run.mailer, recipients, (recipient) => ({
		...previewMail({
			areaName: area.name,
			link: run.link,
			locale: recipient.locale,
			mails,
			name: recipient.name,
			stale,
			week: run.week,
		}),
		locale: recipient.locale,
		to: recipient.email,
	}));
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
 * Writes the activity log entry of a preview; when that fails the marker goes back and the error
 * goes on, so the next run sends the preview again.
 *
 * @param db The database.
 * @param key The marker.
 * @param entry The area and the details.
 * @param entry.areaId The area.
 * @param entry.details The numbers.
 */
async function logPreview(
	db: Db,
	key: StateKey,
	entry: Readonly<{ areaId: string; details: Readonly<Record<string, unknown>> }>,
): Promise<void> {
	try {
		await writeAudit(db, {
			action: 'date_rules.preview_sent',
			actorUserId: null,
			details: entry.details,
			target: `area:${entry.areaId}`,
		});
	} catch (error) {
		await clearState(db, key);
		throw error;
	}
}

/**
 * Settles a preview after its mails. One that reached nobody gives its marker back and waits an
 * hour, without a log entry. One that reached somebody is logged and stays claimed.
 *
 * @param run The run.
 * @param area The area.
 * @param sent The mails of the week and what their mails came to.
 * @param sent.mails The coming mails of the week, or the problem.
 * @param sent.outcome What the mails came to.
 */
async function settlePreview(
	run: Readonly<PreviewRun>,
	area: Readonly<PreviewArea>,
	sent: Readonly<{ mails: WeekMails; outcome: Readonly<SendOutcome> }>,
): Promise<void> {
	const { db } = run.ctx;
	const key = previewMarkerKey(area.id, run.sunday);
	if (sent.outcome.sent === 0) {
		await clearState(db, key);
		await setWaiting(db, area.id, new Date(run.now.getTime() + WARNING_RETRY_MS));
		return;
	}
	const details = { ...previewDetails(sent.mails), ...sent.outcome };
	await logPreview(db, key, { areaId: area.id, details });
	await setWaiting(db, area.id, null);
}

/**
 * Sends the preview of one area, unless it went out or waits for its next try. The marker is
 * claimed first; a week without mails is marked and sends nothing.
 *
 * @param run The run.
 * @param area The area.
 */
async function previewArea(run: Readonly<PreviewRun>, area: Readonly<PreviewArea>): Promise<void> {
	if (!(await isDue(run, area.id))) return;
	const mails = await upcomingDetails(run.ctx.db, area.id, run.week);
	await setState(run.ctx.db, previewMarkerKey(area.id, run.sunday), markerOf(mails));
	if (!('problem' in mails) && mails.length === 0) return;
	const outcome = await mailPreview(run, area, mails);
	await settlePreview(run, area, { mails, outcome });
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

export { namedKey, previewMail, previewMarkerKey, sendSundayPreviews };
export type { PreviewItem, PreviewMarker };
