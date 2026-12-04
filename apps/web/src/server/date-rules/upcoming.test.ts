import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setFieldAreas } from '@/server/contacts/settings';
import { userWith } from '@/server/contacts/testing';
import {
	contactBounces,
	contactSuppressions,
	dateRuleMails,
	occasions,
	outboxEntries,
} from '@/server/db/schema';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';
import { stopWave } from '@/server/waves/stop';
import { insertWave } from '@/server/waves/testing';

import type { DateRuleClub } from './testing';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';
import type { Upcoming, UpcomingDetail, UpcomingMail } from './upcoming';
import { comingDays, upcomingDetails, upcomingForArea, upcomingMails } from './upcoming';

/** From 2026-03-10 eight days on, to 2026-03-17. */
const RANGE = { days: 8, from: '2026-03-10' } as const;
/** The day the tests' birthdays fall on. */
const DAY = '2026-03-12';
/** 40 years before `DAY`: the rule (from 30, every 10 years) names it. */
const BORN = '1986-03-12';

/**
 * The state of a logbook row, and for a mail the status of its outbox entry with the code it
 * ended with.
 */
type Logged =
	| Readonly<{ state: 'mail'; entry: (typeof outboxEntries.$inferSelect)['status']; code?: string }>
	| Readonly<{ state: 'noAddress' }>
	| Readonly<{ state: 'stopped' }>;

/** No occasion of the area is hidden, and none of them has a coming mail. */
const NOTHING = { hidden: [], mails: [] } as const;

/**
 * The list of coming mails, which a test expects.
 *
 * @param upcoming What `upcomingForArea`, `upcomingDetails` or `upcomingMails` gave.
 * @returns The mails.
 * @throws {Error} When it named a problem instead.
 */
function listOf<Mail = UpcomingMail>(upcoming: Upcoming<Mail>): readonly Mail[] {
	if ('problem' in upcoming) throw new Error('The coming mails have a problem.');
	return upcoming.mails;
}

/**
 * Takes the members' birth date away from "Mitglieder": only "Finanzen" sees it now.
 *
 * @param c The club.
 */
async function hideBirthDate(c: DateRuleClub): Promise<void> {
	await setFieldAreas(c.db, c.admin, {
		areaIds: [c.partnersAreaId],
		fieldKey: 'birthDate',
		kind: 'member',
	});
}

/**
 * The coming mails as the tests compare them: the name, the day and the state.
 *
 * @param upcoming What `upcomingForArea` gave.
 * @returns One line per mail, in its order.
 */
function lines(upcoming: Upcoming<UpcomingMail>): string[] {
	return listOf(upcoming).map(
		({ day, name, occasionName, state }) => `${day} ${occasionName} ${name} ${state}`,
	);
}

/**
 * Writes a row to the logbook of the club's occasion, with an outbox entry for a mail.
 *
 * @param c The club.
 * @param memberNumber The member.
 * @param contactId The member's id.
 * @param logged The state of the row, and for a mail the status of its entry.
 * @param year The year of the row.
 * @returns The wave and the entry of a mail; null for another row.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of a logbook row
async function log(
	c: DateRuleClub,
	memberNumber: string,
	contactId: string,
	logged: Logged,
	year = 2026,
): Promise<{ entryId: string | null; waveId: string | null }> {
	let entryId: string | null = null;
	let waveId: string | null = null;
	if (logged.state === 'mail') {
		waveId = await insertWave(c.db, c.occasion.id);
		const [entry] = await c.db
			.insert(outboxEntries)
			.values({
				lastErrorCode: logged.code ?? null,
				priority: 'personal',
				senderId: c.occasion.senderId,
				source: 'wave',
				sourceId: waveId,
				status: logged.entry,
				waveId,
			})
			.returning({ id: outboxEntries.id });
		entryId = entry?.id ?? null;
	}
	await c.db.insert(dateRuleMails).values({
		contactId,
		contactKey: `nr:${memberNumber}`,
		entryId,
		occasionDate: `${year}-03-12`,
		occasionId: c.occasion.id,
		reason: logged.state === 'noAddress' ? 'noEmail' : null,
		state: logged.state,
		year,
		years: year - 1986,
	});
	return { entryId, waveId };
}

/**
 * The columns of a member of the logbook test: born on `BORN`, named after its number.
 *
 * @param memberNumber The member's number.
 * @returns The columns.
 */
function named(memberNumber: string): { birthDate: string; firstName: string } {
	return { birthDate: BORN, firstName: `Mitglied ${memberNumber}` };
}

/**
 * A member of the logbook test with a planned mail of the club's occasion.
 *
 * @param c The club.
 * @param memberNumber The member's number.
 * @returns The wave and the entry of the mail.
 * @throws {Error} When the logbook row got no entry.
 */
async function logPlanned(
	c: DateRuleClub,
	memberNumber: string,
): Promise<{ entryId: string; waveId: string }> {
	const contactId = await insertMember(c.db, memberNumber, named(memberNumber));
	const planned = { entry: 'planned', state: 'mail' } as const;
	const { entryId, waveId } = await log(c, memberNumber, contactId, planned);
	if (entryId === null || waveId === null) throw new Error('The test mail has no entry.');
	return { entryId, waveId };
}

describe(upcomingForArea, () => {
	it('lists the mails of the switched-on occasions by day, occasion and name', async () => {
		const c = await setUpDateRuleClub();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await dateRuleOccasion(c, 'Ausgeschaltet', { activeSince: null });
		const erika = await insertMember(c.db, '1', {
			birthDate: BORN,
			firstName: 'Erika',
			lastName: 'Muster',
		});
		const anna = await insertMember(c.db, '2', {
			birthDate: '1996-03-12',
			firstName: 'Anna',
			lastName: 'Beispiel',
		});
		const bernd = await insertMember(c.db, '3', {
			birthDate: '1976-03-17',
			firstName: 'Bernd',
			lastName: 'Probe',
		});
		const clara = await insertMember(c.db, '4', {
			entryDate: '2001-03-12',
			firstName: 'Clara',
			lastName: 'Test',
		});
		// Before and after the range.
		await insertMember(c.db, '5', { birthDate: '1986-03-09' });
		await insertMember(c.db, '6', { birthDate: '1986-03-18' });
		const birthday = {
			occasionId: c.occasion.id,
			occasionName: 'Geburtstage',
			state: 'coming',
		} as const;
		const mails = listOf(await upcomingForArea(c.db, c.membersAreaId, RANGE));

		expect(mails).toStrictEqual<UpcomingMail[]>([
			{
				contactId: clara,
				day: DAY,
				name: 'Clara Test',
				occasionId: entries.id,
				occasionName: 'Eintritte',
				state: 'coming',
				year: 2026,
				years: 25,
			},
			{ ...birthday, contactId: anna, day: DAY, name: 'Anna Beispiel', year: 2026, years: 30 },
			{ ...birthday, contactId: erika, day: DAY, name: 'Erika Muster', year: 2026, years: 40 },
			{
				...birthday,
				contactId: bernd,
				day: '2026-03-17',
				name: 'Bernd Probe',
				year: 2026,
				years: 50,
			},
		]);
	});

	it('leaves out the members who may get no mail and never names a date of the field', async () => {
		const c = await setUpDateRuleClub();
		const id = await insertMember(c.db, '1', { birthDate: BORN, firstName: 'Erika' });
		await insertMember(c.db, '2', { birthDate: BORN, exitDate: '2026-03-01' });
		await insertMember(c.db, '3', { birthDate: BORN });
		await c.db.insert(contactSuppressions).values({ contactKey: 'nr:3', kind: 'member' });
		const mails = listOf(await upcomingForArea(c.db, c.membersAreaId, RANGE));

		expect(mails).toStrictEqual([
			{
				contactId: id,
				day: DAY,
				name: 'Erika',
				occasionId: c.occasion.id,
				occasionName: 'Geburtstage',
				state: 'coming',
				year: 2026,
				years: 40,
			},
		]);

		// The ids are random and might hold the digits; nothing else may.
		const withoutIds = mails.map(({ contactId: _contact, occasionId: _occasion, ...rest }) => rest);

		expect(JSON.stringify(withoutIds)).not.toContain('1986');
	});

	it('takes the state from the logbook of the year', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', named('1'));
		await insertMember(c.db, '2', { ...named('2'), email: null });
		const logged: [string, Logged, Readonly<{ email?: null }>][] = [
			['3', { state: 'stopped' }, {}],
			['4', { entry: 'sent', state: 'mail' }, {}],
			['5', { entry: 'bounced', state: 'mail' }, {}],
			['6', { entry: 'planned', state: 'mail' }, {}],
			// The address came after the day was run: the logbook keeps the case.
			['7', { state: 'noAddress' }, {}],
			// The address went after the wave was made: the outbox will skip the mail.
			['8', { entry: 'planned', state: 'mail' }, { email: null }],
		];
		await Promise.all(
			logged.map(async ([n, row, values]) => {
				const contactId = await insertMember(c.db, n, { ...named(n), ...values });
				await log(c, n, contactId, row);
			}),
		);
		// A stop of last year does not count this year.
		const id = await insertMember(c.db, '9', named('9'));
		await log(c, '9', id, { state: 'stopped' }, 2025);

		await expect(upcomingForArea(c.db, c.membersAreaId, RANGE).then(lines)).resolves.toStrictEqual([
			`${DAY} Geburtstage Mitglied 1 coming`,
			`${DAY} Geburtstage Mitglied 2 noAddress`,
			`${DAY} Geburtstage Mitglied 3 stopped`,
			`${DAY} Geburtstage Mitglied 4 sent`,
			`${DAY} Geburtstage Mitglied 5 sent`,
			`${DAY} Geburtstage Mitglied 6 coming`,
			`${DAY} Geburtstage Mitglied 7 noAddress`,
			`${DAY} Geburtstage Mitglied 8 noAddress`,
			`${DAY} Geburtstage Mitglied 9 coming`,
		]);
	});

	it('shows a mail that ended without going out as it ended', async () => {
		const c = await setUpDateRuleClub();
		const logged: [string, Logged][] = [
			['11', { entry: 'cancelled', state: 'mail' }],
			['13', { code: 'graph.recipient', entry: 'failed', state: 'mail' }],
			['14', { code: 'mime.address', entry: 'failed', state: 'mail' }],
			['15', { code: 'resend.rejected', entry: 'failed', state: 'mail' }],
			// The address is back, but the logbook keeps any second mail of the year away.
			['16', { code: 'noEmail', entry: 'skipped', state: 'mail' }],
			['17', { code: 'invalidEmail', entry: 'skipped', state: 'mail' }],
			['18', { code: 'missing:contact.firstName', entry: 'failed', state: 'mail' }],
			['19', { code: 'outbox.interrupted', entry: 'uncertain', state: 'mail' }],
			['20', { code: 'addressChanged', entry: 'skipped', state: 'mail' }],
			['21', { entry: 'sending', state: 'mail' }],
		];
		await Promise.all(
			logged.map(async ([n, row]) => {
				const contactId = await insertMember(c.db, n, named(n));
				await log(c, n, contactId, row);
			}),
		);
		// „Welle stoppen“ on the automatic wave of member 12.
		const { waveId } = await logPlanned(c, '12');
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send' });
		await stopWave(c.db, sender, waveId);
		// The entry is gone: nothing will come either.
		const { entryId } = await logPlanned(c, '22');
		await c.db.delete(outboxEntries).where(eq(outboxEntries.id, entryId));

		await expect(upcomingForArea(c.db, c.membersAreaId, RANGE).then(lines)).resolves.toStrictEqual([
			`${DAY} Geburtstage Mitglied 11 stopped`,
			`${DAY} Geburtstage Mitglied 12 stopped`,
			`${DAY} Geburtstage Mitglied 13 noAddress`,
			`${DAY} Geburtstage Mitglied 14 noAddress`,
			`${DAY} Geburtstage Mitglied 15 noAddress`,
			`${DAY} Geburtstage Mitglied 16 noAddress`,
			`${DAY} Geburtstage Mitglied 17 noAddress`,
			`${DAY} Geburtstage Mitglied 18 notSent`,
			`${DAY} Geburtstage Mitglied 19 notSent`,
			`${DAY} Geburtstage Mitglied 20 notSent`,
			`${DAY} Geburtstage Mitglied 21 coming`,
			`${DAY} Geburtstage Mitglied 22 notSent`,
		]);
	});

	it('lists a planned mail whose member the rule no longer finds, as the logbook planned it (ruling R16)', async () => {
		const c = await setUpDateRuleClub({ rule: { group: 'Chor' } });
		const planned = { entry: 'planned', state: 'mail' } as const;
		// The wave was made while the members sang in the choir; they left it since.
		const leftChoir: [string, Readonly<{ email?: null }>][] = [
			['1', {}],
			['2', { email: null }],
			['3', {}],
		];
		for (const [n, values] of leftChoir) {
			// oxlint-disable-next-line no-await-in-loop -- one member after another
			const contactId = await insertMember(c.db, n, { ...named(n), ...values });
			// oxlint-disable-next-line no-await-in-loop -- see above
			await log(c, n, contactId, planned);
		}
		// Suppressed since: the outbox will skip the mail, so it does not come.
		await c.db.insert(contactSuppressions).values({ contactKey: 'nr:3', kind: 'member' });
		// The birth date was corrected to a day after the range: the logbook keeps the years.
		const corrected = await insertMember(c.db, '4', {
			...named('4'),
			birthDate: '1990-05-01',
			groups: ['Chor'],
		});
		await log(c, '4', corrected, planned);
		// Still in the choir: the rule finds the member, listed once.
		const singer = await insertMember(c.db, '5', { ...named('5'), groups: ['Chor'] });
		await log(c, '5', singer, planned);
		// Only a planned mail: a sent one of a member who left is not listed.
		const sent = await insertMember(c.db, '6', named('6'));
		await log(c, '6', sent, { entry: 'sent', state: 'mail' });
		const details = listOf(await upcomingDetails(c.db, c.membersAreaId, RANGE));

		expect(
			details.map(
				({ contactKey, day, name, reason, state, year, years }) =>
					`${day} ${contactKey} ${name} ${state} ${String(reason)} ${year} ${years}`,
			),
		).toStrictEqual([
			`${DAY} nr:1 Mitglied 1 coming null 2026 40`,
			`${DAY} nr:2 Mitglied 2 noAddress noEmail 2026 40`,
			`${DAY} nr:4 Mitglied 4 coming null 2026 40`,
			`${DAY} nr:5 Mitglied 5 coming null 2026 40`,
		]);
		await expect(
			upcomingMails(c.db, c.reader, c.membersAreaId, RANGE).then(lines),
		).resolves.toStrictEqual([
			`${DAY} Geburtstage Mitglied 1 coming`,
			`${DAY} Geburtstage Mitglied 2 noAddress`,
			`${DAY} Geburtstage Mitglied 4 coming`,
			`${DAY} Geburtstage Mitglied 5 coming`,
		]);

		// Behind the field gate like every other mail.
		await hideBirthDate(c);

		await expect(upcomingDetails(c.db, c.membersAreaId, RANGE)).resolves.toStrictEqual({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			problem: 'field',
		});
	});

	it('lists one occasion of the area, also while it is switched off', async () => {
		const c = await setUpDateRuleClub({ activeSince: null });
		await insertMember(c.db, '1', { birthDate: BORN, firstName: 'Erika' });

		await expect(upcomingForArea(c.db, c.membersAreaId, RANGE)).resolves.toStrictEqual(NOTHING);

		const one = upcomingForArea(c.db, c.membersAreaId, RANGE, c.occasion.id);

		await expect(one.then(lines)).resolves.toStrictEqual([`${DAY} Geburtstage Erika coming`]);

		// Not in another area, not a manual occasion, not an archived one.
		const elsewhere = upcomingForArea(c.db, c.partnersAreaId, RANGE, c.occasion.id);

		await expect(elsewhere).resolves.toStrictEqual(NOTHING);

		const manualId = await insertOccasion(c.db, c.admin, c.membersAreaId);
		const manual = upcomingForArea(c.db, c.membersAreaId, RANGE, manualId);

		await expect(manual).resolves.toStrictEqual(NOTHING);

		await c.db
			.update(occasions)
			.set({ archivedAt: new Date() })
			.where(eq(occasions.id, c.occasion.id));
		const archived = upcomingForArea(c.db, c.membersAreaId, RANGE, c.occasion.id);

		await expect(archived).resolves.toStrictEqual(NOTHING);
	});

	it('gives nothing for an empty range', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN });
		const empty = upcomingForArea(c.db, c.membersAreaId, { days: 0, from: DAY });

		await expect(empty).resolves.toStrictEqual(NOTHING);

		const one = upcomingForArea(c.db, c.membersAreaId, { days: 1, from: DAY });

		await expect(one.then(lines)).resolves.toHaveLength(1);
	});

	it('names the field problem when the area sees the field of none of its occasions', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN });
		await hideBirthDate(c);
		const problem = { hidden: [{ id: c.occasion.id, name: 'Geburtstage' }], problem: 'field' };

		await expect(upcomingForArea(c.db, c.membersAreaId, RANGE)).resolves.toStrictEqual(problem);

		const one = upcomingForArea(c.db, c.membersAreaId, RANGE, c.occasion.id);

		await expect(one).resolves.toStrictEqual(problem);
	});

	it('lists the mails of the occasions whose field the area sees and names the others (ruling R25)', async () => {
		const c = await setUpDateRuleClub();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		const erika = await insertMember(c.db, '1', {
			birthDate: BORN,
			entryDate: '2001-03-12',
			firstName: 'Erika',
		});
		// A mail of the birthdays the logbook planned: behind the field gate as well (ruling R16).
		await logPlanned(c, '2');
		await hideBirthDate(c);
		const upcoming = await upcomingForArea(c.db, c.membersAreaId, RANGE);

		expect(upcoming).toStrictEqual<Upcoming<UpcomingMail>>({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			mails: [
				{
					contactId: erika,
					day: DAY,
					name: 'Erika',
					occasionId: entries.id,
					occasionName: 'Eintritte',
					state: 'coming',
					year: 2026,
					years: 25,
				},
			],
		});

		// Each occasion on its own: the hidden one names the problem, the other lists its mails.
		const hidden = upcomingForArea(c.db, c.membersAreaId, RANGE, c.occasion.id);

		await expect(hidden).resolves.toStrictEqual({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			problem: 'field',
		});

		const seen = upcomingForArea(c.db, c.membersAreaId, RANGE, entries.id);

		await expect(seen.then(lines)).resolves.toStrictEqual([`${DAY} Eintritte Erika coming`]);

		// The details as well, for the Sunday preview and the dashboard.
		const details = await upcomingDetails(c.db, c.membersAreaId, RANGE);

		expect(details).toMatchObject({ hidden: [{ id: c.occasion.id, name: 'Geburtstage' }] });
		expect(listOf(details).map(({ contactKey }) => contactKey)).toStrictEqual(['nr:1']);
	});
});

describe(upcomingDetails, () => {
	it('gives the server the contact key and why a member is a case without address', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', named('1'));
		await insertMember(c.db, '2', { ...named('2'), email: null });
		await insertMember(c.db, '3', named('3'));
		await c.db.insert(contactBounces).values({
			contactKey: 'nr:3',
			email: 'mitglied-3@example.org',
			kind: 'member',
			source: 'graph',
		});
		const rows: [string, Logged][] = [
			['4', { code: 'graph.recipient', entry: 'failed', state: 'mail' }],
			['5', { code: 'invalidEmail', entry: 'skipped', state: 'mail' }],
			['6', { state: 'noAddress' }],
			['7', { state: 'stopped' }],
		];
		await Promise.all(
			rows.map(async ([n, row]) => {
				const contactId = await insertMember(c.db, n, named(n));
				await log(c, n, contactId, row);
			}),
		);
		// The row keeps the reason of the day, also when the address is good again.
		await c.db
			.update(dateRuleMails)
			.set({ reason: 'invalidEmail' })
			.where(eq(dateRuleMails.contactKey, 'nr:6'));
		const details = listOf(await upcomingDetails(c.db, c.membersAreaId, RANGE));

		expect(
			details.map(({ contactKey, name, reason, state }) => ({ contactKey, name, reason, state })),
		).toStrictEqual<Pick<UpcomingDetail, 'contactKey' | 'name' | 'reason' | 'state'>[]>([
			{ contactKey: 'nr:1', name: 'Mitglied 1', reason: null, state: 'coming' },
			{ contactKey: 'nr:2', name: 'Mitglied 2', reason: 'noEmail', state: 'noAddress' },
			{ contactKey: 'nr:3', name: 'Mitglied 3', reason: 'invalidEmail', state: 'noAddress' },
			{ contactKey: 'nr:4', name: 'Mitglied 4', reason: 'rejected', state: 'noAddress' },
			{ contactKey: 'nr:5', name: 'Mitglied 5', reason: 'invalidEmail', state: 'noAddress' },
			{ contactKey: 'nr:6', name: 'Mitglied 6', reason: 'invalidEmail', state: 'noAddress' },
			{ contactKey: 'nr:7', name: 'Mitglied 7', reason: null, state: 'stopped' },
		]);
	});

	it('keeps the key and the reason from what the pages get', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', named('1'));
		await insertMember(c.db, '2', { ...named('2'), email: null });
		const forArea = listOf(await upcomingForArea(c.db, c.membersAreaId, RANGE));
		const forReader = listOf(await upcomingMails(c.db, c.reader, c.membersAreaId, RANGE));
		for (const mails of [forArea, forReader]) {
			expect(mails.map((mail) => Object.keys(mail).toSorted())).toStrictEqual(
				Array.from({ length: 2 }, () => [
					'contactId',
					'day',
					'name',
					'occasionId',
					'occasionName',
					'state',
					'year',
					'years',
				]),
			);
		}
	});

	it('names the field problem when the area no longer sees the field', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN });
		await hideBirthDate(c);

		await expect(upcomingDetails(c.db, c.membersAreaId, RANGE)).resolves.toStrictEqual({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			problem: 'field',
		});
	});
});

describe(upcomingMails, () => {
	it('needs read in the area', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN, firstName: 'Erika' });
		const stranger = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		const admin = await userWith(c.db, {}, { isAdmin: true });

		await expect(upcomingMails(c.db, stranger, c.membersAreaId, RANGE)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(upcomingMails(c.db, admin, c.membersAreaId, RANGE)).rejects.toThrow(
			ForbiddenError,
		);

		const own = upcomingMails(c.db, c.reader, c.membersAreaId, RANGE, c.occasion.id);

		await expect(own.then(lines)).resolves.toStrictEqual([`${DAY} Geburtstage Erika coming`]);
	});

	it('names the field problem to a reader', async () => {
		const c = await setUpDateRuleClub();
		await hideBirthDate(c);

		await expect(upcomingMails(c.db, c.reader, c.membersAreaId, RANGE)).resolves.toStrictEqual({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			problem: 'field',
		});
	});
});

describe(comingDays, () => {
	it('covers the club day of the instant and the seven days after it', () => {
		// 00:30 on 2026-03-10 in Berlin, still 2026-03-09 in UTC.
		expect(comingDays(new Date('2026-03-09T23:30:00.000Z'))).toStrictEqual({
			days: 8,
			from: '2026-03-10',
		});
	});
});
