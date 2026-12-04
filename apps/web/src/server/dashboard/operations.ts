/*
 * The operations section of the dashboard (Design 10.1), for admins only: the last run of the
 * tick with its failed steps (a disturbance when it is older than an hour or never ran), whether a
 * heartbeat URL is set, the numbers of the outbox, the state of the connections, whether a system
 * sender sends, and the age of the last imports. It holds no contact data, no name and no address:
 * counts, instants, step names and flags only, since the admin role alone gives no area
 * (Design 11). A database that is down cannot show here; the heartbeat tells about that.
 */

import type { SQL } from 'drizzle-orm';
import { and, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';

import { getImportState } from '@/server/contacts/import-state';
import type { ImportFreshness } from '@/server/contacts/stale-import';
import { getImportFreshness } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { outboxEntries } from '@/server/db/schema';
import type { Env } from '@/server/env';
import { hasSystemSender } from '@/server/mail/system-mailer';
import type { Principal } from '@/server/permissions/principal';
import { assertAdmin } from '@/server/permissions/principal';
import type { SendingNotice } from '@/server/sending/warnings';
import { sendingNotice } from '@/server/sending/warnings';
import type { CompletedTick } from '@/server/tick/tick';
import { getLastTick } from '@/server/tick/tick';

/** A last run older than this is a disturbance: the tick runs every 15 minutes (Design 10.1). */
const TICK_STALE_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** How many days back bounced entries count (Design 10.1). */
const BOUNCED_DAYS = 30;

/** The numbers of the outbox. */
type OutboxCounts = Readonly<{
	/** Entries that wait for the outbox. */
	planned: number;
	/** Of those, the ones whose time has come. */
	due: number;
	sending: number;
	uncertain: number;
	failed: number;
	/** Entries that came back as a hard bounce, of mails sent in the last 30 days. */
	bounced30d: number;
}>;

/** What the admins see about the operation of the app. */
interface OperationsOverview {
	readonly lastTick: Readonly<{
		/** When the last run ended, ISO 8601; null before the first one. */
		at: string | null;
		/** True when the last run is older than an hour or there was none. */
		stale: boolean;
		/** The names of the steps that failed in the last run. */
		failedSteps: readonly string[];
	}>;
	/** Whether a heartbeat URL is set. */
	readonly heartbeat: boolean;
	readonly outbox: OutboxCounts;
	/** A secret about to expire or a disturbed connection; null when all is well. */
	readonly sending: SendingNotice | null;
	/** No sender sends the system mails: login links and invitations do not go out. */
	readonly noSystemSender: boolean;
	readonly imports: Readonly<{
		members: Readonly<ImportFreshness>;
		/** When the last partner import was confirmed, ISO 8601; null before the first one. */
		partners: Readonly<{ lastImportAt: string | null }>;
	}>;
}

/**
 * The last run as the section shows it.
 *
 * @param tick The report of the last run, or null before the first one.
 * @param now The instant the age is judged at.
 * @returns When it ended, whether it is a disturbance, and its failed steps.
 */
function lastTickOf(tick: CompletedTick | null, now: Date): OperationsOverview['lastTick'] {
	if (tick === null) return { at: null, failedSteps: [], stale: true };
	const age = now.getTime() - Date.parse(tick.finishedAt);
	return {
		at: tick.finishedAt,
		failedSteps: tick.steps.filter(({ outcome }) => outcome === 'error').map(({ name }) => name),
		stale: Number.isNaN(age) || age > TICK_STALE_MS,
	};
}

/**
 * Counts the entries that meet a condition.
 *
 * @param condition The condition on `outbox_entries`.
 * @returns The count, as a number.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's SQL is a query builder; it is only read
function countOf(condition: SQL | undefined): SQL<number> {
	return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

/**
 * The numbers of the outbox, in one query.
 *
 * @param db The database.
 * @param now The instant: an entry is due from its `not_before` on, a bounce counts for 30 days.
 * @returns The numbers.
 */
async function outboxCounts(db: Db, now: Date): Promise<OutboxCounts> {
	const since = new Date(now.getTime() - BOUNCED_DAYS * DAY_MS);
	const { createdAt, notBefore, sentAt, status } = outboxEntries;
	const planned = eq(status, 'planned');
	// A bounce follows the send; an entry without one (it went out unclear) counts from its making.
	const sentSince = or(gte(sentAt, since), and(isNull(sentAt), gte(createdAt, since)));
	const bounced = and(eq(status, 'bounced'), sentSince);
	const due = and(planned, lte(notBefore, now));
	const counted = inArray(status, ['bounced', 'failed', 'planned', 'sending', 'uncertain']);
	const [row] = await db
		.select({
			bounced30d: countOf(bounced),
			due: countOf(due),
			failed: countOf(eq(status, 'failed')),
			planned: countOf(planned),
			sending: countOf(eq(status, 'sending')),
			uncertain: countOf(eq(status, 'uncertain')),
		})
		.from(outboxEntries)
		.where(counted);
	return row ?? { bounced30d: 0, due: 0, failed: 0, planned: 0, sending: 0, uncertain: 0 };
}

/**
 * The operations section of the dashboard (Design 10.1): the last run of the tick, the heartbeat,
 * the outbox, the connections, the system sender and the age of the imports. For admins only; it
 * holds no name and no address. Never inside a transaction: it runs queries in parallel.
 *
 * @param db The database.
 * @param actor Who asks; must be an admin.
 * @param env The environment: whether a heartbeat URL is set.
 * @param now The instant the run, the due entries, the bounces and the imports are judged at.
 * @returns The section.
 * @throws {ForbiddenError} When the actor is no admin.
 */
// oxlint-disable-next-line max-params -- the plan's interface and the admin it checks
async function operationsOverview(
	db: Db,
	actor: Principal,
	env: Readonly<Pick<Env, 'heartbeatUrl'>>,
	now: Date,
): Promise<OperationsOverview> {
	assertAdmin(actor);
	const [tick, outbox, sending, systemSender, members, partners] = await Promise.all([
		getLastTick(db),
		outboxCounts(db, now),
		sendingNotice(db, now),
		hasSystemSender(db),
		getImportFreshness(db, now),
		getImportState(db, 'partner'),
	]);
	return {
		heartbeat: env.heartbeatUrl !== null,
		imports: {
			members,
			partners: { lastImportAt: partners.lastConfirmedAt?.toISOString() ?? null },
		},
		lastTick: lastTickOf(tick, now),
		noSystemSender: !systemSender,
		outbox,
		sending,
	};
}

export { operationsOverview, TICK_STALE_MS };
export type { OperationsOverview, OutboxCounts };
