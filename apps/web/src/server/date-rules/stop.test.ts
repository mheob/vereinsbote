import { randomUUID } from 'node:crypto';

import { and, asc, eq, inArray, like } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setFieldAreas } from '@/server/contacts/settings';
import { insertContact, userWith } from '@/server/contacts/testing';
import {
	auditLog,
	contacts,
	dateRuleMails,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import { insertOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';
import { testEnv } from '@/server/sending/testing';
import { stopWave } from '@/server/waves/stop';

import { dateRuleFailure } from './failures';
import type { DayOutcome } from './step';
import { runDay } from './step';
import type { StopInput } from './stop';
import { releaseDateRuleMail, stopDateRuleMail } from './stop';
import type { DateRuleClub, OccasionOptions } from './testing';
import { insertMember, setUpDateRuleClub } from './testing';
import { upcomingMails } from './upcoming';

/** The day the tests' birthdays fall on, a Wednesday. */
const DAY = '2026-03-11';
/** 40 years before `DAY`: the rule (from 30, every 10 years) names it. */
const BORN = '1986-03-11';
/** The year of `DAY`, the year of the logbook. */
const YEAR = 2026;
/** 10:00 in Berlin on the Sunday before `DAY`. */
const SUNDAY = new Date('2026-03-08T09:00:00.000Z');
/** 10:00 in Berlin on the Tuesday before `DAY`. */
const TUESDAY = new Date('2026-03-10T09:00:00.000Z');
/** 00:20 on `DAY` in Berlin: the first run of the day. */
const NIGHT = new Date('2026-03-10T23:20:00.000Z');
/** 07:00 on `DAY` in Berlin, before the occasion's time (08:00). */
const MORNING = new Date('2026-03-11T06:00:00.000Z');
/** 12:00 on `DAY` in Berlin. */
const NOON = new Date('2026-03-11T11:00:00.000Z');
/** 23:50 on `DAY` in Berlin: the last minutes of the day. */
const LATE_EVENING = new Date('2026-03-11T22:50:00.000Z');
/** 00:10 on the day after `DAY` in Berlin. */
const NEXT_DAY = new Date('2026-03-11T23:10:00.000Z');
/** The origin of the app in the test environment. */
const ORIGIN = testEnv().appUrl.origin;
const NOT_DUE = { failure: 'notDue', ok: false } as const;
const NOT_STOPPED = { failure: 'notStopped', ok: false } as const;
const TOO_LATE = { failure: 'tooLate', ok: false } as const;
const GONE = { failure: 'gone', ok: false } as const;

/** The club of the date rule fixtures with a user who may send in "Mitglieder". */
interface StopClub extends DateRuleClub {
	/** `send` in "Mitglieder". */
	readonly sender: Principal;
}

/** What a test compares after stops, releases and runs. */
interface StopState {
	readonly logbook: readonly string[];
	readonly waves: readonly (readonly string[])[];
	readonly logged: readonly string[];
}

/**
 * A club with its switched-on birthdays and a user with `send` in "Mitglieder".
 *
 * @param options Changes to the rule of the birthdays.
 * @returns The club.
 */
async function stopClub(options: OccasionOptions = {}): Promise<StopClub> {
	const c = await setUpDateRuleClub(options);
	return { ...c, sender: await userWith(c.db, { [c.membersAreaId]: 'send' }) };
}

/**
 * The input of a stop or a release of the club's birthdays.
 *
 * @param c The club.
 * @param contactId The member.
 * @param year The year; the year of `DAY` by default.
 * @returns The input.
 */
function inputFor(c: DateRuleClub, contactId: string, year: number = YEAR): StopInput {
	return { contactId, occasionId: c.occasion.id, year };
}

/**
 * Stops a mail of the club's birthdays as the club's sender.
 *
 * @param c The club.
 * @param input The mail.
 * @param now The instant.
 * @returns `stopped` or `cancelled`; for a refusal the failure a server function gives.
 */
async function stop(c: StopClub, input: StopInput, now: Date): Promise<unknown> {
	try {
		return await stopDateRuleMail(c.db, c.sender, input, now);
	} catch (error) {
		return dateRuleFailure(error) ?? error;
	}
}

/**
 * Releases a mail of the club's birthdays as the club's sender.
 *
 * @param c The club.
 * @param input The mail.
 * @param now The instant.
 * @returns `released`; for a refusal the failure a server function gives.
 */
async function release(c: StopClub, input: StopInput, now: Date): Promise<unknown> {
	try {
		await releaseDateRuleMail(c.db, c.sender, input, now);
		return 'released';
	} catch (error) {
		return dateRuleFailure(error) ?? error;
	}
}

/**
 * Runs `DAY` of the club's birthdays as the step does.
 *
 * @param c The club.
 * @param now The instant of the run.
 * @returns What became of the day.
 */
async function runAt(c: DateRuleClub, now: Date): Promise<DayOutcome> {
	return runDay(c.db, c.occasion, DAY, { appOrigin: ORIGIN, now });
}

/**
 * The logbook of the club's birthdays.
 *
 * @param c The club.
 * @returns Per row the contact key, the state, the reason and the status of its entry, by key.
 */
async function logbookOf(c: DateRuleClub): Promise<string[]> {
	const rows = await c.db
		.select({
			entryStatus: outboxEntries.status,
			key: dateRuleMails.contactKey,
			reason: dateRuleMails.reason,
			state: dateRuleMails.state,
		})
		.from(dateRuleMails)
		.leftJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
		.where(eq(dateRuleMails.occasionId, c.occasion.id))
		.orderBy(asc(dateRuleMails.contactKey));
	return rows.map(({ entryStatus, key, reason, state }) =>
		[key, state, reason ?? '-', entryStatus ?? '-'].join(' '),
	);
}

/**
 * The waves of the club's birthdays, oldest first.
 *
 * @param c The club.
 * @returns Per wave its entries as contact key and status, by key.
 */
async function wavesOf(c: DateRuleClub): Promise<string[][]> {
	const rows = await c.db
		.select({ key: waveContacts.contactKey, status: outboxEntries.status, waveId: waves.id })
		.from(waves)
		.innerJoin(outboxEntries, eq(outboxEntries.waveId, waves.id))
		.innerJoin(waveContacts, eq(waveContacts.entryId, outboxEntries.id))
		.where(eq(waves.occasionId, c.occasion.id))
		.orderBy(asc(waves.createdAt), asc(waveContacts.contactKey));
	const byWave = new Map<string, string[]>();
	for (const { key, status, waveId } of rows) {
		byWave.set(waveId, [...(byWave.get(waveId) ?? []), `${key} ${status}`]);
	}
	return [...byWave.values()];
}

/**
 * The activity log of stopped and released mails, in order.
 *
 * @param c The club.
 * @returns The entries: action, target, actor and details.
 */
async function auditOf(c: DateRuleClub): Promise<unknown[]> {
	return c.db
		.select({
			action: auditLog.action,
			actor: auditLog.actorUserId,
			details: auditLog.details,
			target: auditLog.target,
		})
		.from(auditLog)
		.where(like(auditLog.action, 'occasion.mail_%'))
		.orderBy(asc(auditLog.id));
}

/**
 * What became of the club's birthdays.
 *
 * @param c The club.
 * @returns The logbook, the waves and the activity log of stops and releases (action and target).
 */
async function stateOf(c: DateRuleClub): Promise<StopState> {
	const logged = await c.db
		.select({ action: auditLog.action, target: auditLog.target })
		.from(auditLog)
		.where(like(auditLog.action, 'occasion.mail_%'))
		.orderBy(asc(auditLog.id));
	return {
		logbook: await logbookOf(c),
		logged: logged.map(({ action, target }) => `${action} ${target ?? '-'}`),
		waves: await wavesOf(c),
	};
}

/**
 * Sets the status of the entry of a member's mail of the club's birthdays.
 *
 * @param c The club.
 * @param contactKey The member's contact key.
 * @param status The status.
 * @throws {Error} When the member has no entry.
 */
async function setEntryStatus(
	c: DateRuleClub,
	contactKey: string,
	status: (typeof outboxEntries.$inferSelect)['status'],
): Promise<void> {
	const [row] = await c.db
		.select({ entryId: dateRuleMails.entryId })
		.from(dateRuleMails)
		.where(
			and(eq(dateRuleMails.occasionId, c.occasion.id), eq(dateRuleMails.contactKey, contactKey)),
		);
	const entryId = row?.entryId;
	if (entryId === undefined || entryId === null) throw new Error('The member has no entry.');
	await c.db.update(outboxEntries).set({ status }).where(eq(outboxEntries.id, entryId));
}

/**
 * The only wave of the club's birthdays.
 *
 * @param c The club.
 * @returns Its id.
 * @throws {Error} When there is not exactly one.
 */
async function onlyWave(c: DateRuleClub): Promise<string> {
	const rows = await c.db
		.select({ id: waves.id })
		.from(waves)
		.where(eq(waves.occasionId, c.occasion.id));
	const [row] = rows;
	if (row === undefined || rows.length !== 1) throw new Error(`Expected one wave: ${rows.length}`);
	return row.id;
}

describe('stop and release for other contact kinds', () => {
	it('answers a partner like a gone contact and leaves the member with the same number alone', async () => {
		const c = await stopClub();
		const member = await insertMember(c.db, '1', { birthDate: BORN });

		await expect(stop(c, inputFor(c, member), SUNDAY)).resolves.toBe('stopped');

		const partner = await insertContact(c.db, {
			birthDate: BORN,
			customerNumber: '1',
			email: 'partner-1@example.org',
			kind: 'partner',
		});

		await expect(release(c, inputFor(c, partner), TUESDAY)).resolves.toStrictEqual(GONE);
		await expect(stop(c, inputFor(c, partner), SUNDAY)).resolves.toStrictEqual(GONE);
		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 stopped - -'],
			logged: ['occasion.mail_stopped member:1'],
			waves: [],
		});
	});
});

describe(stopDateRuleMail, () => {
	it('stops a mail before its day, so the run of the day makes none unless it was released', async () => {
		const c = await stopClub();
		const kept = await insertMember(c.db, '1', { birthDate: BORN });
		const released = await insertMember(c.db, '2', { birthDate: BORN });
		const outcomes = [
			await stop(c, inputFor(c, kept), SUNDAY),
			await stop(c, inputFor(c, released), SUNDAY),
		];
		const [row] = await c.db.select().from(dateRuleMails).where(eq(dateRuleMails.contactId, kept));

		expect({ outcomes, row }).toMatchObject({
			outcomes: ['stopped', 'stopped'],
			row: {
				contactKey: 'nr:1',
				entryId: null,
				occasionDate: DAY,
				reason: null,
				state: 'stopped',
				stoppedByUserId: c.sender.userId,
				year: YEAR,
				years: 40,
			},
		});
		await expect(release(c, inputFor(c, released), TUESDAY)).resolves.toBe('released');
		await expect(runAt(c, NIGHT)).resolves.toBe('done');

		const actor = c.sender.userId;
		const details = { occasionId: c.occasion.id, year: YEAR };

		expect({ audit: await auditOf(c), ...(await stateOf(c)) }).toStrictEqual({
			audit: [
				{ action: 'occasion.mail_stopped', actor, details, target: 'member:1' },
				{ action: 'occasion.mail_stopped', actor, details, target: 'member:2' },
				{ action: 'occasion.mail_released', actor, details, target: 'member:2' },
			],
			logbook: ['nr:1 stopped - -', 'nr:2 mail - planned'],
			logged: [
				'occasion.mail_stopped member:1',
				'occasion.mail_stopped member:2',
				'occasion.mail_released member:2',
			],
			waves: [['nr:2 planned']],
		});
	});

	it('cancels the planned entry of a mail made already; released that day, the next run makes it anew', async () => {
		const c = await stopClub();
		const releasedToday = await insertMember(c.db, '1', { birthDate: BORN });
		const releasedLate = await insertMember(c.db, '2', { birthDate: BORN });
		await runAt(c, NIGHT);
		const outcomes = [
			await stop(c, inputFor(c, releasedToday), MORNING),
			await stop(c, inputFor(c, releasedLate), MORNING),
		];

		expect({ logbook: await logbookOf(c), outcomes }).toStrictEqual({
			logbook: ['nr:1 stopped - cancelled', 'nr:2 stopped - cancelled'],
			outcomes: ['cancelled', 'cancelled'],
		});
		await expect(release(c, inputFor(c, releasedToday), LATE_EVENING)).resolves.toBe('released');

		await runAt(c, LATE_EVENING);

		await expect(release(c, inputFor(c, releasedLate), NEXT_DAY)).resolves.toStrictEqual(TOO_LATE);
		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 mail - planned', 'nr:2 stopped - cancelled'],
			logged: [
				'occasion.mail_stopped member:1',
				'occasion.mail_stopped member:2',
				'occasion.mail_released member:1',
			],
			waves: [['nr:1 cancelled', 'nr:2 cancelled'], ['nr:1 planned']],
		});
	});

	it('cannot stop a mail on its way or ended, and changes nothing then', async () => {
		const c = await stopClub();
		const ids = [];
		for (const number of ['1', '2', '3']) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, for a fixed order
			ids.push(await insertMember(c.db, number, { birthDate: BORN }));
		}
		await runAt(c, NIGHT);
		await setEntryStatus(c, 'nr:1', 'sending');
		await setEntryStatus(c, 'nr:2', 'sent');
		await setEntryStatus(c, 'nr:3', 'failed');
		const outcomes = [];
		for (const id of ids) {
			// oxlint-disable-next-line no-await-in-loop -- one stop after another
			outcomes.push(await stop(c, inputFor(c, id), NOON));
		}

		expect({ outcomes, ...(await stateOf(c)) }).toStrictEqual({
			logbook: ['nr:1 mail - sending', 'nr:2 mail - sent', 'nr:3 mail - failed'],
			logged: [],
			outcomes: [TOO_LATE, TOO_LATE, TOO_LATE],
			waves: [['nr:1 sending', 'nr:2 sent', 'nr:3 failed']],
		});
	});

	it('refuses a member who is not due on a day of the year from today on', async () => {
		const c = await stopClub();
		const due = await insertMember(c.db, '1', { birthDate: BORN });
		// 35 years: the rule does not name them.
		const notNamed = await insertMember(c.db, '2', { birthDate: '1991-03-11' });
		const withoutDate = await insertMember(c.db, '3');
		const partner = await insertContact(c.db, { birthDate: BORN, kind: 'partner' });
		const manualId = await insertOccasion(c.db, c.admin, c.membersAreaId);
		const refused = {
			dayPassed: await stop(c, inputFor(c, due), NEXT_DAY),
			lastYear: await stop(c, inputFor(c, due, YEAR - 1), SUNDAY),
			manualOccasion: await stop(c, { ...inputFor(c, due), occasionId: manualId }, SUNDAY),
			// 41 years, which the rule does not name.
			nextYear: await stop(c, inputFor(c, due, YEAR + 1), SUNDAY),
			notNamed: await stop(c, inputFor(c, notNamed), SUNDAY),
			partner: await stop(c, inputFor(c, partner), SUNDAY),
			withoutDate: await stop(c, inputFor(c, withoutDate), SUNDAY),
		};

		expect({ ...refused, logbook: await logbookOf(c) }).toStrictEqual({
			dayPassed: NOT_DUE,
			lastYear: NOT_DUE,
			logbook: [],
			manualOccasion: NOT_DUE,
			nextYear: NOT_DUE,
			notNamed: NOT_DUE,
			partner: GONE,
			withoutDate: NOT_DUE,
		});
		// Until the end of its day.
		await expect(stop(c, inputFor(c, due), LATE_EVENING)).resolves.toBe('stopped');
		await expect(logbookOf(c)).resolves.toStrictEqual(['nr:1 stopped - -']);
	});

	it('stops a planned mail whose member left the group after the wave was made (ruling R16)', async () => {
		const c = await stopClub({ rule: { group: 'Chor' } });
		const singer = { birthDate: BORN, groups: ['Chor'] };
		const leftChoir = await insertMember(c.db, '1', { ...singer, firstName: 'Erika' });
		const hidden = await insertMember(c.db, '2', { ...singer, firstName: 'Hanna' });
		const sending = await insertMember(c.db, '3', { ...singer, firstName: 'Paul' });
		await runAt(c, NIGHT);
		await c.db
			.update(contacts)
			.set({ groups: [] })
			.where(inArray(contacts.id, [leftChoir, hidden, sending]));
		await setEntryStatus(c, 'nr:3', 'sending');
		const shown = upcomingMails(c.db, c.sender, c.membersAreaId, { days: 1, from: DAY });

		await expect(shown).resolves.toMatchObject({
			hidden: [],
			mails: [
				{ name: 'Erika', state: 'coming' },
				{ name: 'Hanna', state: 'coming' },
			],
		});
		await expect(stop(c, inputFor(c, leftChoir), MORNING)).resolves.toBe('cancelled');
		// Only a planned mail: one on its way is not due any more.
		await expect(stop(c, inputFor(c, sending), MORNING)).resolves.toStrictEqual(NOT_DUE);

		// Behind the field gate like every other stop.
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		await expect(stop(c, inputFor(c, hidden), MORNING)).resolves.toStrictEqual(NOT_DUE);
		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 stopped - cancelled', 'nr:2 mail - planned', 'nr:3 mail - sending'],
			logged: ['occasion.mail_stopped member:1'],
			waves: [['nr:1 cancelled', 'nr:2 planned', 'nr:3 sending']],
		});
	});

	it('refuses a stop once the area no longer sees the field of the rule, and writes nothing', async () => {
		const c = await stopClub();
		const due = await insertMember(c.db, '1', { birthDate: BORN });
		// Only "Finanzen" sees the birth date now: an answer must not tell anything about it.
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		await expect(stop(c, inputFor(c, due), SUNDAY)).resolves.toStrictEqual(NOT_DUE);
		await expect(stateOf(c)).resolves.toStrictEqual({ logbook: [], logged: [], waves: [] });
	});

	it('stops a mail of the next year in the last days of a year', async () => {
		const c = await stopClub();
		const id = await insertMember(c.db, '1', { birthDate: '1987-01-02' });
		const lastDays = new Date('2026-12-30T09:00:00.000Z');

		await expect(stop(c, inputFor(c, id, 2027), lastDays)).resolves.toBe('stopped');
		await expect(c.db.select().from(dateRuleMails)).resolves.toStrictEqual([
			expect.objectContaining({
				occasionDate: '2027-01-02',
				state: 'stopped',
				year: 2027,
				years: 40,
			}),
		]);
	});

	it('turns a row for „bitte anders gratulieren“ into a stop, without its reason', async () => {
		const c = await stopClub();
		const id = await insertMember(c.db, '1', { birthDate: BORN, email: null });
		await runAt(c, NIGHT);

		await expect(logbookOf(c)).resolves.toStrictEqual(['nr:1 noAddress noEmail -']);
		await expect(stop(c, inputFor(c, id), MORNING)).resolves.toBe('stopped');

		// An address the same day no longer brings the mail.
		await c.db.update(contacts).set({ email: 'mitglied-1@example.org' }).where(eq(contacts.id, id));
		await runAt(c, NOON);

		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 stopped - -'],
			logged: ['occasion.mail_stopped member:1'],
			waves: [],
		});
	});

	it('changes and logs nothing for a mail stopped already', async () => {
		const c = await stopClub();
		const other = await userWith(c.db, { [c.membersAreaId]: 'send' });
		const beforeDay = await insertMember(c.db, '1', { birthDate: BORN });
		const onDay = await insertMember(c.db, '2', { birthDate: BORN });
		await stop(c, inputFor(c, beforeDay), SUNDAY);
		await runAt(c, NIGHT);
		await stop(c, inputFor(c, onDay), MORNING);
		for (const id of [beforeDay, onDay]) {
			// oxlint-disable-next-line no-await-in-loop -- one stop after another
			await expect(stopDateRuleMail(c.db, other, inputFor(c, id), NOON)).resolves.toBe('stopped');
		}
		const stoppedBy = await c.db
			.select({ by: dateRuleMails.stoppedByUserId })
			.from(dateRuleMails)
			.orderBy(asc(dateRuleMails.contactKey));

		expect({ stoppedBy, ...(await stateOf(c)) }).toStrictEqual({
			logbook: ['nr:1 stopped - -', 'nr:2 stopped - cancelled'],
			logged: ['occasion.mail_stopped member:1', 'occasion.mail_stopped member:2'],
			stoppedBy: [{ by: c.sender.userId }, { by: c.sender.userId }],
			waves: [['nr:2 cancelled']],
		});
	});

	it('needs send in the area', async () => {
		const c = await stopClub();
		const editor = await userWith(c.db, { [c.membersAreaId]: 'edit' });
		const id = await insertMember(c.db, '1', { birthDate: BORN });
		await stop(c, inputFor(c, id), SUNDAY);
		// The admin has `edit` in "Mitglieder"; the admin role alone gives nothing more.
		for (const actor of [editor, c.admin, c.reader]) {
			// oxlint-disable-next-line no-await-in-loop -- one user after another
			await expect(stopDateRuleMail(c.db, actor, inputFor(c, id), SUNDAY)).rejects.toThrow(
				ForbiddenError,
			);
			// oxlint-disable-next-line no-await-in-loop -- see above
			await expect(releaseDateRuleMail(c.db, actor, inputFor(c, id), SUNDAY)).rejects.toThrow(
				ForbiddenError,
			);
		}

		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 stopped - -'],
			logged: ['occasion.mail_stopped member:1'],
			waves: [],
		});
	});

	it('says gone for a deleted contact or occasion', async () => {
		const c = await stopClub();
		const id = await insertMember(c.db, '1', { birthDate: BORN });
		const unknownOccasion = { ...inputFor(c, id), occasionId: randomUUID() };
		await stop(c, inputFor(c, id), SUNDAY);
		await c.db.delete(contacts).where(eq(contacts.id, id));
		const refused = {
			deletedContact: [
				await stop(c, inputFor(c, id), SUNDAY),
				await release(c, inputFor(c, id), SUNDAY),
			],
			unknownOccasion: [
				await stop(c, unknownOccasion, SUNDAY),
				await release(c, unknownOccasion, SUNDAY),
			],
		};

		expect({ ...refused, logbook: await logbookOf(c) }).toStrictEqual({
			deletedContact: [GONE, GONE],
			logbook: ['nr:1 stopped - -'],
			unknownOccasion: [GONE, GONE],
		});
	});
});

describe(releaseDateRuleMail, () => {
	it('releases a mail whose whole wave was stopped, until the end of its day', async () => {
		const c = await stopClub();
		const releasedToday = await insertMember(c.db, '1', { birthDate: BORN });
		const releasedLate = await insertMember(c.db, '2', { birthDate: BORN });
		await runAt(c, NIGHT);
		await stopWave(c.db, c.sender, await onlyWave(c));

		await expect(logbookOf(c)).resolves.toStrictEqual([
			'nr:1 mail - cancelled',
			'nr:2 mail - cancelled',
		]);
		await expect(release(c, inputFor(c, releasedToday), LATE_EVENING)).resolves.toBe('released');

		await runAt(c, LATE_EVENING);

		await expect(release(c, inputFor(c, releasedLate), NEXT_DAY)).resolves.toStrictEqual(TOO_LATE);
		await expect(stateOf(c)).resolves.toStrictEqual({
			logbook: ['nr:1 mail - planned', 'nr:2 mail - cancelled'],
			logged: ['occasion.mail_released member:1'],
			waves: [['nr:1 cancelled', 'nr:2 cancelled'], ['nr:1 planned']],
		});
	});

	it('refuses a mail that is not stopped, and changes nothing then', async () => {
		const c = await stopClub();
		const coming = await insertMember(c.db, '1', { birthDate: BORN });
		const noAddress = await insertMember(c.db, '2', { birthDate: BORN, email: null });
		const sent = await insertMember(c.db, '3', { birthDate: BORN });

		// No row yet.
		await expect(release(c, inputFor(c, coming), SUNDAY)).resolves.toStrictEqual(NOT_STOPPED);

		await runAt(c, NIGHT);
		await setEntryStatus(c, 'nr:3', 'sent');
		const outcomes = [];
		for (const id of [coming, noAddress, sent]) {
			// oxlint-disable-next-line no-await-in-loop -- one release after another
			outcomes.push(await release(c, inputFor(c, id), MORNING));
		}

		expect({ outcomes, ...(await stateOf(c)) }).toStrictEqual({
			logbook: ['nr:1 mail - planned', 'nr:2 noAddress noEmail -', 'nr:3 mail - sent'],
			logged: [],
			outcomes: [NOT_STOPPED, NOT_STOPPED, NOT_STOPPED],
			waves: [['nr:1 planned', 'nr:3 sent']],
		});
	});
});
