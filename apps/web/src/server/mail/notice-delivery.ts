/*
 * The delivery of the notices the tick mails to people: the warnings to the admins about the
 * senders and the old member data, and the date rules' preview to the responsibles of an area.
 * Every notice goes the same way: its recipients are read first, then the notice is claimed (a
 * marker, so two runs never send it twice), then the mails go one after the other, then the
 * activity log. A notice that reached nobody (every mail failed, no recipient, no way to send)
 * gives its claim back and waits an hour, without a log entry. One that reached somebody stays
 * claimed, so nobody gets it twice; when its log entry fails, the claim goes back and the error
 * goes on, so the next run sends it again. A failed mail is logged by its code, never by address.
 * A run delivers its notices one after another, none past the tick's deadline (`deliverEach`).
 */
import type { Locale } from '@/i18n/locale';
import type { AuditAction } from '@/server/audit/audit';
import { writeAudit } from '@/server/audit/audit';
import type { Db } from '@/server/db/client';
import { errorLabel, errorLabelWithCause } from '@/server/error-label';
import type { StateKey } from '@/server/system-state';
import { getState, setState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import type { SystemMail, SystemMailer } from './system-mailer';

/** A notice that reached nobody waits this long before the next try. */
const WARNING_RETRY_MS = 3_600_000;

/** Who gets a notice: an address, a language and a name (empty for an address without a user). */
interface Recipient {
	email: string;
	locale: Locale;
	name: string;
}

/** What the mails of a notice came to. */
interface SendOutcome {
	sent: number;
	failed: number;
	error?: string;
}

/** The wait of a notice that reached nobody. */
interface NoticeWait {
	/** Whether an earlier try still waits. */
	readonly isWaiting: () => Promise<boolean>;
	/** Starts the wait of `WARNING_RETRY_MS`. */
	readonly start: () => Promise<void>;
	/** Forgets the wait. */
	readonly clear: () => Promise<void>;
}

/** The ends of the waits of a kind of notice, by retry key, as ISO 8601. */
type WaitMap = Record<string, string>;

/**
 * A wait kept in a map under one key of `system_state`, next to the waits of the other notices of
 * its kind (e.g. `sending_warning_retry`, by warning). Writing the map forgets the waits that
 * ended, so it holds no more than the notices of the last hour.
 *
 * @param db The database.
 * @param at Where the wait is kept and when the run is.
 * @param at.map The key of the map in `system_state`.
 * @param at.retryKey The notice's entry in the map.
 * @param at.now The instant of the run; a wait starts and is judged from it.
 * @returns The wait.
 */
function waitInMap(
	db: Db,
	at: Readonly<{ map: StateKey; retryKey: string; now: Date }>,
): NoticeWait {
	const { map, now, retryKey } = at;
	const setEnd = async (until: Date | null): Promise<void> => {
		const waits = (await getState<WaitMap>(db, map)) ?? {};
		const { [retryKey]: earlier, ...rest } = waits;
		if (until === null && earlier === undefined) return;
		const running = Object.fromEntries(
			Object.entries(rest).filter(([, end]) => Date.parse(end) > now.getTime()),
		);
		await setState(
			db,
			map,
			until === null ? running : { ...running, [retryKey]: until.toISOString() },
		);
	};
	return {
		clear: async () => setEnd(null),
		isWaiting: async () => {
			const waits = await getState<WaitMap>(db, map);
			const until = waits?.[retryKey];
			return until !== undefined && Date.parse(until) > now.getTime();
		},
		start: async () => setEnd(new Date(now.getTime() + WARNING_RETRY_MS)),
	};
}

/** A notice to deliver: who gets what, how it is claimed and given back, and its log entry. */
interface Notice {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	readonly mailer: SystemMailer;
	/** Who gets it; read before the claim, so a failing read claims nothing. */
	readonly recipients: readonly Readonly<Recipient>[];
	readonly mail: (recipient: Readonly<Recipient>) => SystemMail;
	/** What the log calls a failed mail. */
	readonly logLabel: string;
	/** Claims the notice; false when it is claimed already, and then nothing goes out. */
	readonly claim: () => Promise<boolean>;
	/** Gives the claim back, with whatever else the claim did. */
	readonly giveBack: () => Promise<void>;
	/** The activity log entry of the system; the outcome of the mails joins its details. */
	readonly audit: Readonly<{
		action: AuditAction;
		target?: string;
		details: Readonly<Record<string, unknown>>;
	}>;
	readonly wait: Pick<NoticeWait, 'clear' | 'start'>;
}

/**
 * Mails every recipient of a notice, one after the other; a failure is counted and logged by its
 * code only, never by address, and does not stop the rest.
 *
 * @param notice The notice.
 * @returns How many mails went out, how many failed and the code of the last failure.
 */
async function mailAll(notice: Readonly<Notice>): Promise<SendOutcome> {
	const outcome: SendOutcome = { failed: 0, sent: 0 };
	for (const recipient of notice.recipients) {
		try {
			// oxlint-disable-next-line no-await-in-loop -- one mail after the other, a failure must not stop the rest
			await notice.mailer.send(notice.mail(recipient));
			outcome.sent += 1;
		} catch (error) {
			outcome.failed += 1;
			outcome.error = errorLabel(error);
			// oxlint-disable-next-line no-console -- the code only, never the address
			console.error(notice.logLabel, outcome.error);
		}
	}
	return outcome;
}

/**
 * Writes the activity log entry of a notice; when that fails the claim goes back and the error
 * goes on.
 *
 * @param db The database.
 * @param notice The notice.
 * @param outcome What the mails came to.
 */
async function logNotice(
	db: Db,
	notice: Readonly<Notice>,
	outcome: Readonly<SendOutcome>,
): Promise<void> {
	try {
		await writeAudit(db, {
			action: notice.audit.action,
			actorUserId: null,
			details: { ...notice.audit.details, ...outcome },
			target: notice.audit.target,
		});
	} catch (error) {
		// Without its log entry the notice does not count: the next run tries again.
		await notice.giveBack();
		throw error;
	}
}

/**
 * Claims a notice, sends it and logs it. The claim relies on the tick lock: one run at a time
 * takes it. A notice that reached nobody gives the claim back and waits; it writes no log entry.
 * One that reached somebody stays claimed and ends an earlier wait. A log entry that fails gives
 * the claim back and throws.
 *
 * @param db The database.
 * @param notice The notice, with its recipients read already.
 * @returns True when the notice stays claimed.
 */
async function deliverNotice(db: Db, notice: Readonly<Notice>): Promise<boolean> {
	if (!(await notice.claim())) return false;
	const outcome = await mailAll(notice);
	if (outcome.sent === 0) {
		await notice.giveBack();
		await notice.wait.start();
		return false;
	}
	await logNotice(db, notice, outcome);
	await notice.wait.clear();
	return true;
}

/** How a run delivers each of its notices. */
interface EachNotice<Item> {
	/** Delivers the notice of an item, e.g. with `deliverNotice`. */
	readonly deliver: (item: Item) => Promise<void>;
	/** What the log names an item by when it fails: an id, never a name or an address. */
	readonly idOf: (item: Item) => string;
	/** What the log calls a failed item. */
	readonly label: string;
}

/**
 * Delivers the notice of one item; a failure is logged by the item's id and its codes and
 * returned.
 *
 * @param each How the notice is delivered and logged.
 * @param item The item.
 * @returns The failure, or null.
 */
async function tryNotice<Item>(
	each: Readonly<EachNotice<Item>>,
	item: Item,
): Promise<Readonly<{ error: unknown }> | null> {
	try {
		await each.deliver(item);
		return null;
	} catch (error) {
		// oxlint-disable-next-line no-console -- the id and the codes only
		console.error(each.label, each.idOf(item), errorLabelWithCause(error));
		return { error };
	}
}

/**
 * Delivers the notices of a run one after another, none past the tick's deadline; those left
 * follow with the next run. A failing one is logged by its id and codes and does not stop the
 * others; the failures are thrown together at the end.
 *
 * @param ctx The tick's clock and deadline.
 * @param items What the notices are about, in order.
 * @param each How each is delivered and logged.
 * @returns Whether the deadline left notices.
 * @throws {AggregateError} When notices failed.
 */
async function deliverEach<Item>(
	ctx: Readonly<Pick<TickContext, 'deadline' | 'now'>>,
	items: readonly Item[],
	each: Readonly<EachNotice<Item>>,
): Promise<{ moreWork: boolean }> {
	const failures: unknown[] = [];
	const settle = (moreWork: boolean): { moreWork: boolean } => {
		if (failures.length > 0) throw new AggregateError(failures, `${each.label}.`);
		return { moreWork };
	};
	for (const item of items) {
		if (ctx.now().getTime() >= ctx.deadline) return settle(true);
		// oxlint-disable-next-line no-await-in-loop -- one notice after another, within the deadline
		const failure = await tryNotice(each, item);
		if (failure !== null) failures.push(failure.error);
	}
	return settle(false);
}

export { WARNING_RETRY_MS, deliverEach, deliverNotice, waitInMap };
export type { EachNotice, Notice, NoticeWait, Recipient, SendOutcome };
