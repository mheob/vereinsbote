import { and, eq, sql } from 'drizzle-orm';

import { translate } from '@/i18n/translate';
import type { Db } from '@/server/db/client';
import { systemState, user } from '@/server/db/schema';
import type { NoticeWait, Recipient } from '@/server/mail/notice-delivery';
import { WARNING_RETRY_MS, deliverNotice } from '@/server/mail/notice-delivery';
import type { SystemMail, SystemMailer } from '@/server/mail/system-mailer';
import { createSystemMailer } from '@/server/mail/system-mailer';
import { clearState, getState, setState } from '@/server/system-state';
import type { TickContext, TickStep } from '@/server/tick/tick';

import { formatClubDate } from './calendar';
import { getImportState } from './import-state';
import type { ContactSettings } from './settings';
import { getContactSettings } from './settings';

const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const WEEK_MS = DAYS_PER_WEEK * MS_PER_DAY;

/**
 * How far ahead of the tick's clock a recorded time may lie before it counts as wrong: a retry
 * never waits longer than `WARNING_RETRY_MS`, so a later one, like a claim from the future, came
 * from a clock that ran ahead.
 */
const CLOCK_AHEAD_MS = WARNING_RETRY_MS;

/** The warning goes out at most once in this time. */
const STALE_WARNING_INTERVAL_MS = WEEK_MS;

/** When the next try of a warning nobody received may start. */
interface RetryMarker {
	readonly at: string;
}

/** How old the last member import is, judged against the configured weeks. */
interface ImportFreshness {
	/** When the last member import was confirmed; null before the first one. */
	lastImportAt: Date | null;
	/** True when the last import is older than `weeks`; never before the first import. */
	stale: boolean;
	weeks: number;
}

/**
 * Tells whether the member data is old.
 *
 * @param db The database.
 * @param now The instant to judge at.
 * @param known The settings, when the caller has read them already.
 * @returns The last import, the weeks and whether the data is stale.
 */
async function getImportFreshness(
	db: Db,
	now: Date,
	known?: Readonly<Pick<ContactSettings, 'staleImportWeeks'>>,
): Promise<ImportFreshness> {
	const [settings, state] = await Promise.all([
		known ?? getContactSettings(db),
		getImportState(db, 'member'),
	]);
	const { lastConfirmedAt } = state;
	const { staleImportWeeks: weeks } = settings;
	const stale =
		lastConfirmedAt !== null && lastConfirmedAt.getTime() + weeks * WEEK_MS < now.getTime();
	return { lastImportAt: lastConfirmedAt, stale, weeks };
}

/**
 * Claims the weekly warning: one atomic upsert that succeeds only when no warning was recorded
 * or the last one is at least a week old. The clock is the tick's, so tests can move it.
 *
 * @param db The database.
 * @param now The tick's instant.
 * @returns True when this run owns the warning of the week.
 */
async function claimWeek(db: Db, now: Date): Promise<boolean> {
	const claimed = await db
		.insert(systemState)
		.values({ key: 'stale_import_warned_at', value: { at: now.toISOString() } })
		.onConflictDoUpdate({
			set: { updatedAt: sql`now()`, value: sql`excluded.value` },
			// A value without a readable time counts as old, and so does one dated beyond the tick's
			// clock (a clock that ran ahead once): it must not block the warning until it is reached.
			setWhere: sql`coalesce((${systemState.value}->>'at')::timestamptz, '-infinity') <= ${new Date(now.getTime() - STALE_WARNING_INTERVAL_MS).toISOString()}::timestamptz or (${systemState.value}->>'at')::timestamptz > ${new Date(now.getTime() + CLOCK_AHEAD_MS).toISOString()}::timestamptz`,
			target: systemState.key,
		})
		.returning({ key: systemState.key });
	return claimed.length > 0;
}

/**
 * Gives the week back when the warning reached nobody or its audit entry failed, so a later tick
 * warns again: the earlier claim returns, or the row goes when there was none.
 *
 * @param db The database.
 * @param previous The value the claim replaced, or null.
 */
async function releaseWeek(db: Db, previous: unknown): Promise<void> {
	await (previous === null
		? clearState(db, 'stale_import_warned_at')
		: setState(db, 'stale_import_warned_at', previous));
}

/**
 * The active admins, who get the warnings of the system.
 *
 * @param db The database.
 * @returns Their addresses, languages and names, by address.
 */
async function activeAdmins(db: Db): Promise<Recipient[]> {
	return db
		.select({ email: user.email, locale: user.locale, name: user.name })
		.from(user)
		.where(and(eq(user.isAdmin, true), eq(user.status, 'active')))
		.orderBy(user.email);
}

/**
 * The warning to one admin.
 *
 * @param recipient The admin.
 * @param about The link to the import and the date of the last import.
 * @param about.link The link to the import.
 * @param about.lastImportAt When the last member import was confirmed.
 * @returns The mail.
 */
function warningMail(
	recipient: Readonly<Recipient>,
	about: Readonly<{ link: string; lastImportAt: Date }>,
): SystemMail {
	const { locale } = recipient;
	const date = formatClubDate(about.lastImportAt, locale);
	return {
		content: {
			button: { label: translate(locale, 'mail.system.staleImport.button'), url: about.link },
			heading: translate(locale, 'mail.system.staleImport.heading'),
			paragraphs: [
				translate(locale, 'mail.system.greeting', { name: recipient.name }),
				translate(locale, 'mail.system.staleImport.text', { date }),
			],
		},
		locale,
		subject: translate(locale, 'mail.system.staleImport.subject'),
		to: recipient.email,
	};
}

/**
 * Whether a warning that reached nobody still waits for its next try.
 *
 * @param db The database.
 * @param now The tick's instant.
 * @returns True within an hour of that try; a time beyond that hour is wrong and does not wait.
 */
async function isWaiting(db: Db, now: Date): Promise<boolean> {
	const retry = await getState<RetryMarker>(db, 'stale_import_retry_at');
	if (retry === null) return false;
	const until = Date.parse(retry.at);
	return until > now.getTime() && until <= now.getTime() + CLOCK_AHEAD_MS;
}

/**
 * The system mailer of a tick: the tick's database, environment and clock.
 *
 * @param ctx The context of the tick.
 * @returns The mailer.
 */
function tickMailer(ctx: TickContext): SystemMailer {
	return createSystemMailer({ db: ctx.db, env: ctx.env, now: ctx.now });
}

/**
 * The wait of a warning that reached nobody, in `stale_import_retry_at`.
 *
 * @param db The database.
 * @param now The tick's instant; the wait starts from it.
 * @returns The wait.
 */
function retryWait(db: Db, now: Date): Pick<NoticeWait, 'clear' | 'start'> {
	return {
		clear: async () => clearState(db, 'stale_import_retry_at'),
		start: async () => {
			const at = new Date(now.getTime() + WARNING_RETRY_MS).toISOString();
			await setState(db, 'stale_import_retry_at', { at });
		},
	};
}

/**
 * Builds the tick step that warns the active admins once a week while the member data is old.
 * The admins are read, then the week is claimed before sending, so no admin gets it twice
 * (`deliverNotice`). A warning that reached nobody (no
 * system sender, the provider refused, no active admin) writes no log entry, gives the week back
 * and is tried again an hour later, like the sending warnings.
 *
 * @param createMailer Makes the mailer from the tick's context; tests pass a capturing one.
 * @returns The `stale-import-warning` step.
 */
function createStaleImportWarningStep(
	createMailer: (ctx: TickContext) => SystemMailer = tickMailer,
): TickStep {
	return {
		name: 'stale-import-warning',
		async run(ctx) {
			const now = ctx.now();
			const { lastImportAt, stale } = await getImportFreshness(ctx.db, now);
			if (!stale || lastImportAt === null || (await isWaiting(ctx.db, now))) {
				return { moreWork: false };
			}
			const previous = await getState<unknown>(ctx.db, 'stale_import_warned_at');
			const link = new URL('/contacts/import/members', ctx.env.appUrl).toString();
			const recipients = await activeAdmins(ctx.db);
			await deliverNotice(ctx.db, {
				audit: { action: 'import.stale_warning', details: {} },
				claim: async () => claimWeek(ctx.db, now),
				giveBack: async () => releaseWeek(ctx.db, previous),
				logLabel: 'stale import warning failed',
				mail: (recipient) => warningMail(recipient, { lastImportAt, link }),
				mailer: createMailer(ctx),
				recipients,
				wait: retryWait(ctx.db, now),
			});
			return { moreWork: false };
		},
	};
}

const staleImportWarning = createStaleImportWarningStep();

export {
	STALE_WARNING_INTERVAL_MS,
	activeAdmins,
	createStaleImportWarningStep,
	getImportFreshness,
	staleImportWarning,
	tickMailer,
};
export type { ImportFreshness };
