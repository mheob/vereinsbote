/*
 * The tick step of the date rules (Design 8): before the outbox, it turns every switched-on, live
 * occasion with a date rule into waves on its days, so the day's mails go out in the same tick.
 *
 * Per occasion it plans the days (`planDays`): days that fell out of the catch-up window unrun or
 * blocked are recorded as missed (a blocked one keeps its problem), the due ones (the catch-up
 * window and always today) run oldest first. The occasion first passes the checks of
 * `checkOccasion`, once per run, as none depends on the day; a problem blocks every due day (the
 * days stay open, a warning already sent for one is kept) and the run goes on with the next
 * occasion. Otherwise the members of each day (`membersOn`) are written in one transaction: the
 * occasion held as `confirmWave` holds it, the logbook rows (`date_rule_mails`, unique per
 * occasion, contact key and year: the only guard against a second mail), and for the new `mail`
 * rows one wave with its entries, which go at the occasion's time on the day (or at once when it
 * is past). The day is then done; a later run of the same day adds only members it has not seen,
 * in a further wave, and gives the mail to a member whose row for „bitte anders gratulieren“ of
 * today it finds with an address now. A past day is never evaluated again.
 *
 * The wave of the day is made with the first run after midnight, so the daily limit's reserve
 * (`reservedToday`) counts its entries early (Design 8.1). The step uses the database only, checks
 * the deadline before every occasion and day, and leaves no day half made: a day is one
 * transaction. A failing occasion does not stop the others; the failures are thrown at the end.
 */
import { parseDate } from '@internationalized/date';
import { and, eq, gte, inArray, isNotNull, isNull, max, sql } from 'drizzle-orm';

import { writeAudit } from '@/server/audit/audit';
import { todayInClubZone } from '@/server/contacts/calendar';
import type { Db } from '@/server/db/client';
import { dateRuleDays, dateRuleMails, occasions, waves } from '@/server/db/schema';
import { errorLabelWithCause } from '@/server/error-label';
import { reportError } from '@/server/monitoring/report';
import type { OccasionDateRule, OccasionRecord } from '@/server/occasions/occasions';
import { liveDateRuleOccasions } from '@/server/occasions/occasions';
import type { TickContext, TickStep } from '@/server/tick/tick';
import { holdCompiledImages } from '@/server/waves/compile-template';
import { planMails } from '@/server/waves/merge';
import { insertWaveEntries } from '@/server/waves/waves';

import type { Candidate } from './candidates';
import { membersOn } from './candidates';
import { clubInstant } from './clock';
import type { DayProblem, ReadyTemplate } from './compile';
import { checkOccasion } from './compile';
import { planDays } from './due-days';
import { CATCH_UP_DAYS } from './limits';
import { addDays } from './rule';

/**
 * What became of a day: its waves were made (`done`), a problem keeps it open (`blocked`), or the
 * occasion was switched off, archived or changed since it was read, and nothing was written
 * (`skipped`; the next run reads it anew).
 */
type DayOutcome = 'blocked' | 'done' | 'skipped';

/** What `runDay` needs besides the occasion and the day. */
interface DayContext {
	/** The instant of the run: when late mails may go, and the time of the day's row. */
	readonly now: Date;
	/** The origin of the app (`APP_URL`), to compile the template. */
	readonly appOrigin: string;
}

/** An occasion with a date rule that is switched on: it has its rule and the day it is on since. */
type SwitchedOn = Readonly<OccasionRecord> & {
	readonly activeSince: string;
	readonly dateRule: OccasionDateRule;
};

/** A member the day writes a logbook row for: a mail, or no usable address. */
type LoggedCandidate = Candidate & { readonly decision: 'mail' | 'noAddress' };

/** A day of an occasion whose checks passed, as a run writes it. */
interface CheckedDay {
	/** The occasion as the run read it. */
	readonly occasion: Readonly<OccasionRecord>;
	readonly template: ReadyTemplate;
	/** The occasion's time of day, `HH:MM`. */
	readonly sendTime: string;
	/** The occasion's date, `YYYY-MM-DD`. */
	readonly day: string;
	/** The instant of the run. */
	readonly now: Date;
}

/** Everything the transaction of a day writes. */
interface DayWrite {
	/** The occasion as the run read it. */
	readonly occasion: Readonly<OccasionRecord>;
	readonly template: ReadyTemplate;
	/** The occasion's date, `YYYY-MM-DD`. */
	readonly day: string;
	/** When the mails may go: the occasion's time on the day, or the run's instant when it is past. */
	readonly notBefore: Date;
	/** The instant of the run. */
	readonly now: Date;
	/** The members of the day with a mail or without a usable address. */
	readonly candidates: readonly LoggedCandidate[];
}

/** A logbook row the day inserted, or turned into a mail. */
interface NewRow {
	readonly id: string;
	readonly contactKey: string;
	readonly state: (typeof dateRuleMails.$inferSelect)['state'];
}

/** A day's statuses that finish it; a blocked day stays open. */
const FINISHED_STATUSES = ['done', 'missed'] as const;
/** Rows per statement: well below the 65,535 parameters of a PostgreSQL statement. */
const CHUNK = 500;

/**
 * Runs a write for the rows in chunks, one statement each, and collects what each returns.
 *
 * @param rows The rows.
 * @param write Writes one chunk.
 * @returns What the writes returned, in order.
 */
async function inChunks<T, R>(
	rows: readonly T[],
	write: (chunk: readonly T[]) => Promise<readonly R[]>,
): Promise<R[]> {
	const results: R[] = [];
	for (let start = 0; start < rows.length; start += CHUNK) {
		// oxlint-disable-next-line no-await-in-loop -- one statement at a time on the transaction
		results.push(...(await write(rows.slice(start, start + CHUNK))));
	}
	return results;
}

/**
 * The switched-on, live occasions with a date rule of every area, area by area.
 *
 * @param db The database.
 * @returns The occasions.
 */
async function switchedOnOccasions(db: Db): Promise<SwitchedOn[]> {
	const areas = await db
		.selectDistinct({ areaId: occasions.areaId })
		.from(occasions)
		.where(
			and(
				eq(occasions.trigger, 'dateRule'),
				isNull(occasions.archivedAt),
				isNotNull(occasions.activeSince),
			),
		)
		.orderBy(occasions.areaId);
	const found: OccasionRecord[] = [];
	for (const { areaId } of areas) {
		// oxlint-disable-next-line no-await-in-loop -- one area after another on one connection
		found.push(...(await liveDateRuleOccasions(db, areaId)));
	}
	return found.filter(
		(occasion): occasion is SwitchedOn =>
			occasion.activeSince !== null && occasion.dateRule !== null,
	);
}

/**
 * The finished days of an occasion that matter to the plan: those of the catch-up window, and the
 * latest of all. Older finished days lie before the latest, which ends the missed days.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param today Today in the club's time zone.
 * @returns The finished days of the window and the latest finished day.
 */
async function finishedDays(
	db: Db,
	occasionId: string,
	today: string,
): Promise<{ finished: ReadonlySet<string>; latestFinished: string | null }> {
	const finishedOf = and(
		eq(dateRuleDays.occasionId, occasionId),
		inArray(dateRuleDays.status, [...FINISHED_STATUSES]),
	);
	const windowStart = addDays(today, -CATCH_UP_DAYS);
	const recent = await db
		.select({ day: dateRuleDays.day })
		.from(dateRuleDays)
		.where(and(finishedOf, gte(dateRuleDays.day, windowStart)));
	const [latest] = await db
		.select({ day: max(dateRuleDays.day) })
		.from(dateRuleDays)
		.where(finishedOf);
	return { finished: new Set(recent.map(({ day }) => day)), latestFinished: latest?.day ?? null };
}

/**
 * Records days that fell out of the catch-up window as missed: an unrun day, and a blocked one,
 * which keeps its problem and loses its warning (the missed days are warned about on their own).
 * A done or missed day stays as it is.
 *
 * @param db The database.
 * @param missed The occasion, the missed days and the instant of the run.
 */
async function recordMissed(
	db: Db,
	missed: Readonly<{ occasionId: string; days: readonly string[]; now: Date }>,
): Promise<void> {
	const { days, now, occasionId } = missed;
	if (days.length === 0) return;
	await db
		.insert(dateRuleDays)
		.values(days.map((day) => ({ day, occasionId, status: 'missed' as const, updatedAt: now })))
		.onConflictDoUpdate({
			set: { status: 'missed', updatedAt: now, warnedAt: null },
			setWhere: eq(dateRuleDays.status, 'blocked'),
			target: [dateRuleDays.occasionId, dateRuleDays.day],
		});
}

/**
 * Marks the day done, clearing a problem and its warning.
 *
 * @param tx The transaction.
 * @param write The day.
 */
async function finishDay(tx: Db, write: Readonly<DayWrite>): Promise<void> {
	const done = { problem: null, status: 'done' as const, updatedAt: write.now, warnedAt: null };
	await tx
		.insert(dateRuleDays)
		.values({ ...done, day: write.day, occasionId: write.occasion.id })
		.onConflictDoUpdate({ set: done, target: [dateRuleDays.occasionId, dateRuleDays.day] });
}

/**
 * Holds the occasion until the transaction ends, as `confirmWave` does, so it can be neither
 * changed nor removed while the day is written, and checks that it is as the run read it.
 *
 * @param tx The transaction.
 * @param occasion The occasion as the run read it.
 * @returns False when it is gone, archived, switched off or changed since.
 */
async function holdSwitchedOn(tx: Db, occasion: Readonly<OccasionRecord>): Promise<boolean> {
	const [row] = await tx
		.select({
			activeSince: occasions.activeSince,
			archivedAt: occasions.archivedAt,
			version: occasions.version,
		})
		.from(occasions)
		.where(eq(occasions.id, occasion.id))
		.for('share');
	return row?.archivedAt === null && row.activeSince !== null && row.version === occasion.version;
}

/**
 * Blocks days for a problem in one statement, unless the occasion changed since it was read: the
 * days stay open, and a warning already sent for one of them is kept.
 *
 * @param db The database.
 * @param occasion The occasion as the run read it.
 * @param blocked The days, the problem and the instant of the run.
 * @returns `blocked`, or `skipped` when the occasion is gone, archived, off or changed.
 */
async function blockDays(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	blocked: Readonly<{ days: readonly string[]; problem: DayProblem; now: Date }>,
): Promise<'blocked' | 'skipped'> {
	const { now, problem } = blocked;
	const occasionId = occasion.id;
	const rows = blocked.days.map((day) => ({
		day,
		occasionId,
		problem,
		status: 'blocked' as const,
		updatedAt: now,
	}));
	return db.transaction(async (tx) => {
		if (!(await holdSwitchedOn(tx, occasion))) return 'skipped';
		await tx
			.insert(dateRuleDays)
			.values(rows)
			.onConflictDoUpdate({
				set: { problem, status: 'blocked', updatedAt: now },
				target: [dateRuleDays.occasionId, dateRuleDays.day],
			});
		return 'blocked';
	});
}

/**
 * Why a member of the day has no usable address, as the logbook records it.
 *
 * @param candidate The member.
 * @returns The reason for „bitte anders gratulieren“, or null for a mail.
 */
function addressReason(candidate: Readonly<LoggedCandidate>): 'invalidEmail' | 'noEmail' | null {
	const { decision, reason } = candidate;
	if (decision === 'mail') return null;
	return reason === 'invalidEmail' ? 'invalidEmail' : 'noEmail';
}

/**
 * Writes the logbook rows of the day's members; a member with a row of the year keeps it.
 *
 * @param tx The transaction.
 * @param write The day and its members.
 * @returns The new rows.
 */
async function insertLogbook(tx: Db, write: Readonly<DayWrite>): Promise<NewRow[]> {
	const { day, occasion } = write;
	const { year } = parseDate(day);
	return inChunks(write.candidates, async (chunk) =>
		tx
			.insert(dateRuleMails)
			.values(
				chunk.map((candidate) => ({
					contactId: candidate.row.contact.id,
					contactKey: candidate.row.contact.contactKey,
					occasionDate: day,
					occasionId: occasion.id,
					reason: addressReason(candidate),
					state: candidate.decision,
					year,
					years: candidate.years,
				})),
			)
			.onConflictDoNothing()
			.returning({
				contactKey: dateRuleMails.contactKey,
				id: dateRuleMails.id,
				state: dateRuleMails.state,
			}),
	);
}

/**
 * Gives the mail to the members of today whose row for „bitte anders gratulieren“ the day found
 * with an address now: their row of today turns into a mail row, its reason and the stamp of the
 * warning that named the case cleared (ruling R26: the mail's own end, a refusal or a bounce, is a
 * new case to warn about; while it waits it is no case). Only today: a past day is never evaluated
 * again (Design 8.3). A stopped row or a mail row never changes.
 *
 * @param tx The transaction.
 * @param write The day and its members.
 * @param inserted The logbook rows the day inserted.
 * @returns The rows that turned into mail rows.
 */
async function upgradeToday(
	tx: Db,
	write: Readonly<DayWrite>,
	inserted: readonly NewRow[],
): Promise<NewRow[]> {
	const { day, occasion } = write;
	if (day !== todayInClubZone(write.now)) return [];
	const known = new Set(inserted.map(({ contactKey }) => contactKey));
	const keys = write.candidates
		.filter(({ decision }) => decision === 'mail')
		.map(({ row }) => row.contact.contactKey)
		.filter((key) => !known.has(key));
	const { year } = parseDate(day);
	return inChunks(keys, async (chunk) =>
		tx
			.update(dateRuleMails)
			.set({ reason: null, reportedAt: null, state: 'mail' })
			.where(
				and(
					eq(dateRuleMails.occasionId, occasion.id),
					eq(dateRuleMails.year, year),
					inArray(dateRuleMails.contactKey, [...chunk]),
					eq(dateRuleMails.state, 'noAddress'),
					eq(dateRuleMails.occasionDate, day),
				),
			)
			.returning({
				contactKey: dateRuleMails.contactKey,
				id: dateRuleMails.id,
				state: dateRuleMails.state,
			}),
	);
}

/**
 * Records the entry of each new `mail` row in the logbook.
 *
 * @param tx The transaction.
 * @param rows The new rows of the mails.
 * @param entries The entry of each contact, by contact key.
 */
async function linkEntries(
	tx: Db,
	rows: readonly NewRow[],
	entries: ReadonlyMap<string, string>,
): Promise<void> {
	const links = rows.flatMap(({ contactKey, id }) => {
		const entryId = entries.get(contactKey);
		return entryId === undefined ? [] : [{ entryId, id }];
	});
	await inChunks(links, async (chunk) => {
		const cases = chunk.map(({ entryId, id }) => sql`when ${id}::uuid then ${entryId}::uuid`);
		const ids = chunk.map(({ id }) => id);
		const space = sql` `;
		const whens = sql.join(cases, space);
		await tx
			.update(dateRuleMails)
			.set({ entryId: sql`case ${dateRuleMails.id} ${whens} end` })
			.where(inArray(dateRuleMails.id, ids));
		return [];
	});
}

/**
 * Makes the wave of the day's new mails with its entries and logs it, without a user.
 *
 * @param tx The transaction.
 * @param write The day: the occasion, its template, when the mails may go and the instant.
 * @param members The members that get a mail.
 * @returns The entry of each member, by contact key.
 */
async function createWave(
	tx: Db,
	write: Readonly<DayWrite>,
	members: readonly Candidate[],
): Promise<Map<string, string>> {
	const { notBefore, occasion, template } = write;
	const [wave] = await tx
		.insert(waves)
		.values({
			areaId: occasion.areaId,
			compiled: template.mail,
			createdByUserId: null,
			kind: 'personal',
			notBefore,
			occasionDay: write.day,
			occasionId: occasion.id,
			requestId: crypto.randomUUID(),
			salutationTexts: template.salutationTexts,
			senderId: occasion.senderId,
			templateId: template.templateId,
			templateVersion: template.templateVersion,
			unsubscribe: occasion.unsubscribe,
		})
		.returning({ id: waves.id });
	if (wave === undefined) throw new Error('Inserting the wave of the day returned no row.');
	const contacts = members.map(({ row }) => row.contact);
	const mails = planMails('personal', contacts);
	const { senderId } = occasion;
	const waveId = wave.id;
	const entries = await insertWaveEntries(tx, {
		mails,
		notBefore,
		priority: 'personal',
		senderId,
		waveId,
	});
	await writeAudit(tx, {
		action: 'wave.created',
		actorUserId: null,
		at: write.now,
		details: { mails: mails.length, occasionId: occasion.id },
		target: `wave:${waveId}`,
	});
	return entries;
}

/**
 * Makes the wave of the members whose `mail` row this day inserted or turned into a mail and links
 * their entries; none when every member had a row of the year already. It holds the images of the
 * compiled mail first (`holdCompiledImages`): one deleted since the run compiled the template fails
 * the occasion's run, which the next tick compiles and writes again.
 *
 * @param tx The transaction.
 * @param write The day and its members.
 * @param written The logbook rows the day inserted or turned into mail rows.
 * @throws {WaveImageGoneError} When an image of the compiled mail was deleted since.
 */
async function writeMails(
	tx: Db,
	write: Readonly<DayWrite>,
	written: readonly NewRow[],
): Promise<void> {
	const rows = written.filter(({ state }) => state === 'mail');
	if (rows.length === 0) return;
	const keys = new Set(rows.map(({ contactKey }) => contactKey));
	const members = write.candidates.filter(({ row }) => keys.has(row.contact.contactKey));
	await holdCompiledImages(tx, write.template);
	await linkEntries(tx, rows, await createWave(tx, write, members));
}

/**
 * Writes a day in one transaction: holds the occasion (nothing is written when it changed), the
 * logbook rows, the wave of the new mails with its entries, and the day as done.
 *
 * @param db The database.
 * @param write The day and its members.
 * @returns Whether the day is done, or skipped because the occasion changed.
 */
async function writeDay(db: Db, write: Readonly<DayWrite>): Promise<'done' | 'skipped'> {
	return db.transaction(async (tx) => {
		if (!(await holdSwitchedOn(tx, write.occasion))) return 'skipped';
		const inserted = await insertLogbook(tx, write);
		const upgraded = await upgradeToday(tx, write, inserted);
		await writeMails(tx, write, [...inserted, ...upgraded]);
		await finishDay(tx, write);
		return 'done';
	});
}

/**
 * When the mails of a day may go: the occasion's time on the day (club clock), or now when that
 * is past (a day caught up, a member added late).
 *
 * @param day The day, `YYYY-MM-DD`.
 * @param sendTime The occasion's time of day, `HH:MM`.
 * @param now The instant of the run.
 * @returns The instant.
 */
function sendInstant(day: string, sendTime: string, now: Date): Date {
	const at = clubInstant(day, sendTime);
	return at.getTime() > now.getTime() ? at : now;
}

/**
 * The members of the day the logbook records: those with a mail and those without a usable
 * address; who may get no mail at all (a suppression, an exit, an opt-out) leaves no trace.
 *
 * @param db The database.
 * @param occasion The occasion.
 * @param day The day.
 * @returns The members.
 */
async function loggedMembers(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	day: string,
): Promise<LoggedCandidate[]> {
	const members = await membersOn(db, occasion, day);
	return members.filter(
		(candidate): candidate is LoggedCandidate => candidate.decision !== 'excluded',
	);
}

/**
 * Writes a day of an occasion whose checks passed: its members in one transaction.
 *
 * @param db The database.
 * @param checked The occasion, its template and time, the day and the instant of the run.
 * @returns Whether the day is done, or skipped because the occasion changed.
 */
async function writeCheckedDay(db: Db, checked: Readonly<CheckedDay>): Promise<'done' | 'skipped'> {
	const { day, now, occasion, template } = checked;
	const candidates = await loggedMembers(db, occasion, day);
	const notBefore = sendInstant(day, checked.sendTime, now);
	return writeDay(db, { candidates, day, notBefore, now, occasion, template });
}

/**
 * Runs a day of an occasion with a date rule (Design 8.1): checks the occasion, then writes the
 * day's members in one transaction, or blocks the day. A member who has a logbook row of the year
 * (a mail, a stop, „bitte anders gratulieren“) gets nothing, unless it is today's row for „bitte
 * anders gratulieren“ and the member has an address now; a run without new mails makes no wave.
 * Runs queries at once: never inside a transaction.
 *
 * @param db The database.
 * @param occasion The occasion as the run read it; switched on, with a date rule.
 * @param day The day, `YYYY-MM-DD`.
 * @param ctx The instant of the run and the origin of the app.
 * @returns `done`, `blocked` when a check failed, or `skipped` when the occasion was switched off,
 *   archived or changed since it was read (nothing written).
 * @throws {TypeError} For an occasion without a date rule: a programming error.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function runDay(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	day: string,
	ctx: Readonly<DayContext>,
): Promise<DayOutcome> {
	const rule = occasion.dateRule;
	if (rule === null) throw new TypeError('Only an occasion with a date rule has days to run.');
	const { now } = ctx;
	const checked = await checkOccasion(db, occasion, ctx.appOrigin);
	if ('problem' in checked) {
		return blockDays(db, occasion, { days: [day], now, problem: checked.problem });
	}
	const { sendTime } = rule;
	return writeCheckedDay(db, { day, now, occasion, sendTime, template: checked.mail });
}

/** One run of the step: the occasions one after another within the deadline. */
class DateRulesRun {
	/** What failed; the run throws it at its end. */
	private readonly failures: unknown[] = [];

	/**
	 * @param ctx The tick.
	 * @param clock The step's clock, read once before each occasion and each day.
	 */
	public constructor(
		private readonly ctx: TickContext,
		private readonly clock: () => Date,
	) {}

	/**
	 * Runs every switched-on occasion until done or the deadline.
	 *
	 * @returns Whether the deadline left days to run.
	 * @throws {AggregateError} When occasions failed; their days run again next time.
	 */
	public async run(): Promise<{ moreWork: boolean }> {
		const moreWork = await this.runAll(await switchedOnOccasions(this.ctx.db));
		if (this.failures.length > 0) throw new AggregateError(this.failures, 'A date rule failed.');
		return { moreWork };
	}

	/**
	 * Runs the occasions one after another; a failing one is kept for the end.
	 *
	 * @param list The occasions.
	 * @returns True when the deadline stopped the run.
	 */
	private async runAll(list: readonly SwitchedOn[]): Promise<boolean> {
		for (const occasion of list) {
			const now = this.clock();
			if (now.getTime() >= this.ctx.deadline) return true;
			// oxlint-disable-next-line no-await-in-loop -- one occasion after another, within the deadline
			if (await this.tryOccasion(occasion, now)) return true;
		}
		return false;
	}

	/**
	 * Runs an occasion, keeping a failure for the end of the run.
	 *
	 * @param occasion The occasion.
	 * @param now The instant its run starts.
	 * @returns True when the deadline stopped it.
	 */
	private async tryOccasion(occasion: SwitchedOn, now: Date): Promise<boolean> {
		try {
			return await this.runOccasion(occasion, now);
		} catch (error) {
			// The run throws an AggregateError whose label hides the codes: name each failure here.
			reportError('date rule failed', error, occasion.id, errorLabelWithCause(error));
			this.failures.push(error);
			return false;
		}
	}

	/**
	 * Checks an occasion once and runs its due days, oldest first; a problem blocks every due day.
	 * A skipped day ends its run.
	 *
	 * @param occasion The occasion; switched on.
	 * @param now The instant its run starts: its club day is today.
	 * @returns True when the deadline stopped it with days left.
	 */
	private async runOccasion(occasion: SwitchedOn, now: Date): Promise<boolean> {
		const { db } = this.ctx;
		const days = await this.dueDays(occasion, now);
		const checked = await checkOccasion(db, occasion, this.ctx.env.appUrl.origin);
		if (!('problem' in checked)) return this.writeDays(occasion, days, checked.mail);
		await blockDays(db, occasion, { days, now, problem: checked.problem });
		return false;
	}

	/**
	 * Writes the due days of a checked occasion, oldest first, within the deadline. A skipped day
	 * ends its run.
	 *
	 * @param occasion The occasion.
	 * @param days The due days, oldest first.
	 * @param template Its compiled template.
	 * @returns True when the deadline stopped it with days left.
	 */
	private async writeDays(
		occasion: SwitchedOn,
		days: readonly string[],
		template: ReadyTemplate,
	): Promise<boolean> {
		const { sendTime } = occasion.dateRule;
		for (const day of days) {
			const now = this.clock();
			if (now.getTime() >= this.ctx.deadline) return true;
			const checked = { day, now, occasion, sendTime, template };
			// oxlint-disable-next-line no-await-in-loop -- the days of an occasion run one after another, oldest first
			if ((await writeCheckedDay(this.ctx.db, checked)) === 'skipped') return false;
		}
		return false;
	}

	/**
	 * Plans an occasion's days and records its missed days.
	 *
	 * @param occasion The occasion.
	 * @param now The instant its run starts.
	 * @returns The due days, oldest first.
	 */
	private async dueDays(occasion: SwitchedOn, now: Date): Promise<readonly string[]> {
		const { activeSince, id } = occasion;
		const today = todayInClubZone(now);
		const finished = await finishedDays(this.ctx.db, id, today);
		const plan = planDays({ activeSince, today, ...finished });
		await recordMissed(this.ctx.db, { days: plan.missed, now, occasionId: id });
		return plan.due;
	}
}

/**
 * Makes the step.
 *
 * @param deps The clock; the tick's own by default (tests set the club's day).
 * @param deps.now The clock.
 * @returns The `date-rules` tick step.
 */
function createDateRulesStep(deps: Readonly<{ now?: () => Date }> = {}): TickStep {
	return {
		name: 'date-rules',
		run: async (ctx) => new DateRulesRun(ctx, deps.now ?? ctx.now).run(),
	};
}

/** The step of every tick, on the tick's clock. */
const dateRules: TickStep = createDateRulesStep();

export { createDateRulesStep, dateRules, recordMissed, runDay };
export type { DayContext, DayOutcome };
