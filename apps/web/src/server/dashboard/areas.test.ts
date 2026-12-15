import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setFieldAreas } from '@/server/contacts/settings';
import { insertContact, userWith } from '@/server/contacts/testing';
import type { DateRuleClub, MemberValues } from '@/server/date-rules/testing';
import {
	dateRuleOccasion,
	insertMember,
	setUpDateRuleClub,
	setUpDateRuleClubOn,
} from '@/server/date-rules/testing';
import {
	contactBounces,
	contactSuppressions,
	dateRuleDays,
	dateRuleMails,
	occasions,
	outboxEntries,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import { insertWave } from '@/server/waves/testing';

import type { AreaDashboard } from './areas';
import { areaDashboards } from './areas';

/** 10:00 on Thursday, 2026-03-12, in Berlin. */
const NOW = new Date('2026-03-12T09:00:00.000Z');
/** The club day of `NOW`. */
const TODAY = '2026-03-12';

/** What the logbook holds about a member: a mail with its entry, a stop, or a case without address. */
type Logged =
	| Readonly<{ state: 'mail'; entry: (typeof outboxEntries.$inferSelect)['status']; code?: string }>
	| Readonly<{ state: 'noAddress'; reason: 'invalidEmail' | 'noEmail' }>
	| Readonly<{ state: 'stopped' }>;

/** A member of the tests: its number and the columns besides. */
type TestMember = Readonly<{ number: string } & MemberValues>;

/**
 * A member with a row in the logbook of an occasion on a day, and an outbox entry for a mail.
 *
 * @param c The club.
 * @param member The member's number and columns.
 * @param row The day, the row, and the occasion (the club's birthdays by default).
 * @param row.day The occasion's date of the mail.
 * @param row.logged The row, and for a mail the status and code of its entry.
 * @param row.occasion The occasion.
 * @returns The id of the member.
 */
async function logged(
	c: DateRuleClub,
	member: TestMember,
	row: Readonly<{ day: string; logged: Logged; occasion?: Readonly<OccasionRecord> }>,
): Promise<string> {
	const occasion = row.occasion ?? c.occasion;
	const { number, ...values } = member;
	const contactId = await insertMember(c.db, number, values);
	let entryId: string | null = null;
	if (row.logged.state === 'mail') {
		const waveId = await insertWave(c.db, occasion.id);
		const [entry] = await c.db
			.insert(outboxEntries)
			.values({
				lastErrorCode: row.logged.code ?? null,
				priority: 'personal',
				senderId: occasion.senderId,
				source: 'wave',
				sourceId: waveId,
				status: row.logged.entry,
				waveId,
			})
			.returning({ id: outboxEntries.id });
		entryId = entry?.id ?? null;
	}
	const year = Number(row.day.slice(0, 4));
	await c.db.insert(dateRuleMails).values({
		contactId,
		contactKey: `nr:${number}`,
		entryId,
		occasionDate: row.day,
		occasionId: occasion.id,
		reason: row.logged.state === 'noAddress' ? row.logged.reason : null,
		state: row.logged.state,
		year,
		years: 40,
	});
	return contactId;
}

/**
 * The birth date of a member who turns 40 on a day of 2026.
 *
 * @param day The day, `2026-MM-DD`.
 * @returns The birth date.
 */
function born(day: string): string {
	return `1986-${day.slice('2026-'.length)}`;
}

/**
 * Writes days of an occasion.
 *
 * @param c The club.
 * @param occasionId The occasion.
 * @param days The days with their status and, for a blocked one, its problem.
 */
async function writeDays(
	c: DateRuleClub,
	occasionId: string,
	days: readonly Readonly<{
		day: string;
		status: (typeof dateRuleDays.$inferSelect)['status'];
		problem?: string;
	}>[],
): Promise<void> {
	await c.db
		.insert(dateRuleDays)
		.values(days.map((day) => ({ ...day, occasionId, problem: day.problem ?? null })));
}

/**
 * The dashboard of the members area as a user sees it.
 *
 * @param c The club.
 * @param actor Who looks; the club's reader by default.
 * @returns The section of "Mitglieder".
 * @throws {Error} When the user gets no such section.
 */
async function membersDashboard(c: DateRuleClub, actor = c.reader): Promise<AreaDashboard> {
	const dashboards = await areaDashboards(c.db, actor, NOW);
	const found = dashboards.find(({ areaId }) => areaId === c.membersAreaId);
	if (found === undefined) throw new Error('The user has no section of "Mitglieder".');
	return found;
}

/**
 * The automatic part of the members area's dashboard.
 *
 * @param c The club.
 * @returns The part.
 * @throws {Error} When the area has none.
 */
async function automaticOf(c: DateRuleClub): Promise<NonNullable<AreaDashboard['automatic']>> {
	const { automatic } = await membersDashboard(c);
	if (automatic === null) throw new Error('"Mitglieder" has no automatic part.');
	return automatic;
}

/**
 * The coming mails of a dashboard as the tests compare them: the day, the name and the state.
 *
 * @param upcoming The coming mails.
 * @returns One line per mail.
 * @throws {Error} When the list names a problem instead.
 */
function linesOf(upcoming: NonNullable<AreaDashboard['automatic']>['upcoming']): string[] {
	if ('problem' in upcoming) throw new Error('The coming mails have a problem.');
	return upcoming.mails.map(({ day, name, state }) => `${day} ${name} ${state}`);
}

/**
 * A wave of an occasion with one entry per status.
 *
 * @param c The club.
 * @param occasionId The occasion.
 * @param statuses The statuses of the entries.
 * @param occasionDay The day of the occasion, which makes the wave an automatic one.
 * @throws {Error} When the occasion does not exist.
 */
// oxlint-disable-next-line max-params -- the club, the occasion, the entries and the day
async function waveWith(
	c: DateRuleClub,
	occasionId: string,
	statuses: readonly (typeof outboxEntries.$inferSelect)['status'][],
	occasionDay?: string,
): Promise<void> {
	const [occasion] = await c.db
		.select({ senderId: occasions.senderId })
		.from(occasions)
		.where(eq(occasions.id, occasionId));
	if (occasion === undefined) throw new Error('The occasion of the test wave does not exist.');
	const waveId = await insertWave(
		c.db,
		occasionId,
		occasionDay === undefined ? {} : { occasionDay },
	);
	await c.db.insert(outboxEntries).values(
		statuses.map((status) => ({
			priority: 'group' as const,
			senderId: occasion.senderId,
			source: 'wave' as const,
			sourceId: waveId,
			status,
			waveId,
		})),
	);
}

describe(areaDashboards, () => {
	it('gives a section per area the user reads, by name, with the right to send', async () => {
		const c = await setUpDateRuleClub();
		await insertOccasion(c.db, c.admin, c.partnersAreaId, 'Rundschreiben');
		const sender = await userWith(c.db, { [c.membersAreaId]: 'send', [c.partnersAreaId]: 'read' });
		const dashboards = await areaDashboards(c.db, sender, NOW);

		expect(
			dashboards.map(({ areaId, automatic, canSend, name }) => ({
				areaId,
				automatic: automatic !== null,
				canSend,
				name,
			})),
		).toStrictEqual([
			// "Finanzen" has no occasion with a date rule: it shows the sending part only.
			{ areaId: c.partnersAreaId, automatic: false, canSend: false, name: 'Finanzen' },
			{ areaId: c.membersAreaId, automatic: true, canSend: true, name: 'Mitglieder' },
		]);
		// The setup gave the admin `edit` in "Mitglieder".
		await expect(areaDashboards(c.db, c.admin, NOW)).resolves.toMatchObject([
			{ areaId: c.membersAreaId, canSend: false },
		]);

		// The admin role alone gives no area, and a user without an area gets nothing.
		const adminWithoutArea = await userWith(c.db, {}, { isAdmin: true });

		await expect(areaDashboards(c.db, adminWithoutArea, NOW)).resolves.toStrictEqual([]);

		const nobody = await userWith(c.db, {});

		await expect(areaDashboards(c.db, nobody, NOW)).resolves.toStrictEqual([]);
	});

	it('has no automatic part once the only occasion with a date rule is archived', async () => {
		const c = await setUpDateRuleClub();
		await c.db.update(occasions).set({ archivedAt: NOW }).where(eq(occasions.id, c.occasion.id));

		await expect(membersDashboard(c)).resolves.toMatchObject({ automatic: null });
	});

	it('lists the coming mails, and „bitte anders gratulieren“ of the coming and the last seven days', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: '1986-03-14', firstName: 'Anna' });
		await insertMember(c.db, '2', { birthDate: '1986-03-15', email: null, firstName: 'Bernd' });
		const cases: [TestMember, string, Logged][] = [
			[
				{ firstName: 'Clara', number: '3' },
				'2026-03-08',
				{ reason: 'invalidEmail', state: 'noAddress' },
			],
			[{ firstName: 'Dora', number: '4' }, '2026-03-10', { entry: 'bounced', state: 'mail' }],
			// Eight days ago: no longer listed.
			[{ firstName: 'Emil', number: '5' }, '2026-03-04', { reason: 'noEmail', state: 'noAddress' }],
			// Today: a coming mail and a case at once, listed once.
			[
				{ email: null, firstName: 'Frieda', number: '6' },
				TODAY,
				{ reason: 'noEmail', state: 'noAddress' },
			],
			[
				{ firstName: 'Gustav', number: '7' },
				'2026-03-05',
				{ code: 'graph.recipient', entry: 'failed', state: 'mail' },
			],
		];
		for (const [member, day, row] of cases) {
			// oxlint-disable-next-line no-await-in-loop -- one member after another
			await logged(c, { ...member, birthDate: born(day) }, { day, logged: row });
		}
		const { otherwise, upcoming } = await automaticOf(c);

		expect(linesOf(upcoming)).toStrictEqual([
			`${TODAY} Frieda noAddress`,
			'2026-03-14 Anna coming',
			'2026-03-15 Bernd noAddress',
		]);
		expect(otherwise.map(({ day, name, reason }) => `${day} ${name} ${reason}`)).toStrictEqual([
			'2026-03-05 Gustav rejected',
			'2026-03-08 Clara invalidEmail',
			'2026-03-10 Dora bounced',
			`${TODAY} Frieda noEmail`,
			'2026-03-15 Bernd noEmail',
		]);
		// No contact key and nothing else of the logbook reaches the page.
		expect(otherwise.map((one) => Object.keys(one).toSorted())).toStrictEqual(
			Array.from({ length: 5 }, () => [
				'contactId',
				'day',
				'name',
				'occasionId',
				'occasionName',
				'reason',
			]),
		);
	});

	it('lists the members of the missed days of the last 30 days who have no row in the logbook (ruling R11)', async () => {
		const c = await setUpDateRuleClub();
		await writeDays(c, c.occasion.id, [
			{ day: '2026-02-09', status: 'missed' },
			{ day: '2026-02-10', status: 'missed' },
			{ day: '2026-03-05', status: 'missed' },
			{ day: '2026-03-06', status: 'done' },
		]);
		await insertMember(c.db, '1', { birthDate: '1986-02-09', firstName: 'Ida' });
		await insertMember(c.db, '2', { birthDate: '1986-02-10', firstName: 'Hans' });
		await insertMember(c.db, '3', { birthDate: '1986-03-05', email: null, firstName: 'Jana' });
		await insertMember(c.db, '4', { birthDate: '1986-03-05', firstName: 'Karl' });
		await c.db.insert(contactSuppressions).values({ contactKey: 'nr:4', kind: 'member' });
		await logged(
			c,
			{ birthDate: '1986-03-05', firstName: 'Lena', number: '5' },
			{ day: '2026-03-05', logged: { state: 'stopped' } },
		);
		await insertMember(c.db, '6', { birthDate: '1986-03-05', firstName: 'Mia' });
		// The rule does not name 35 years.
		await insertMember(c.db, '7', { birthDate: '1991-03-05', firstName: 'Nils' });
		await insertMember(c.db, '8', { birthDate: '1986-03-06', firstName: 'Olaf' });
		const { missed } = await automaticOf(c);

		expect(missed).toStrictEqual([
			{ day: '2026-02-10', name: 'Hans', occasionName: 'Geburtstage', years: 40 },
			{ day: '2026-03-05', name: 'Jana', occasionName: 'Geburtstage', years: 40 },
			{ day: '2026-03-05', name: 'Mia', occasionName: 'Geburtstage', years: 40 },
		]);
	});

	it('names the problems of the days the switched-on occasions can still make', async () => {
		const c = await setUpDateRuleClub();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			activeSince: null,
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await writeDays(c, c.occasion.id, [
			// Older than the catch-up window: the next run marks it missed.
			{ day: '2026-03-08', problem: 'compile', status: 'blocked' },
			{ day: '2026-03-10', problem: 'senderNotReleased', status: 'blocked' },
			{ day: '2026-03-11', status: 'done' },
			{ day: TODAY, problem: 'missingBrand', status: 'blocked' },
		]);
		// Switched off: its days are not made any more.
		await writeDays(c, entries.id, [{ day: TODAY, problem: 'compile', status: 'blocked' }]);
		const { problems } = await automaticOf(c);

		expect(problems).toStrictEqual([
			{ day: '2026-03-10', occasionName: 'Geburtstage', problem: 'senderNotReleased' },
			{ day: TODAY, occasionName: 'Geburtstage', problem: 'missingBrand' },
		]);
	});

	it('tells no years and no days of a field the area no longer sees, and names its occasion (ruling R25)', async () => {
		const c = await setUpDateRuleClub();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await insertMember(c.db, '1', { birthDate: '1986-03-14', firstName: 'Anna' });
		await insertMember(c.db, '5', { entryDate: '2001-03-13', firstName: 'Paul' });
		await writeDays(c, c.occasion.id, [
			{ day: '2026-03-05', status: 'missed' },
			{ day: TODAY, problem: 'field', status: 'blocked' },
		]);
		await insertMember(c.db, '2', { birthDate: '1986-03-05', firstName: 'Mia' });
		await logged(
			c,
			{ birthDate: '1986-03-08', firstName: 'Clara', number: '3' },
			{ day: '2026-03-08', logged: { reason: 'noEmail', state: 'noAddress' } },
		);
		await logged(
			c,
			{ entryDate: '2001-03-09', firstName: 'Otto', number: '4' },
			{ day: '2026-03-09', logged: { reason: 'noEmail', state: 'noAddress' }, occasion: entries },
		);
		// Only "Finanzen" sees the birth date now.
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		const automatic = await automaticOf(c);

		expect(automatic).toMatchObject({
			missed: [],
			problems: [{ day: TODAY, occasionName: 'Geburtstage', problem: 'field' }],
			upcoming: { hidden: [{ id: c.occasion.id, name: 'Geburtstage' }] },
		});
		// The occasion on the entry date, which the area still sees, keeps its coming mails.
		expect(linesOf(automatic.upcoming)).toStrictEqual(['2026-03-13 Paul coming']);
		// The occasion on the entry date, which the area still sees, keeps its case.
		expect(automatic.otherwise.map(({ day, name }) => `${day} ${name}`)).toStrictEqual([
			'2026-03-09 Otto',
		]);

		const json = JSON.stringify(automatic);
		for (const hidden of ['Anna', 'Mia', 'Clara', '2026-03-05', '2026-03-08', '2026-03-14']) {
			expect(json).not.toContain(hidden);
		}
	});

	it('names the field problem when the area sees the field of none of its occasions', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: '1986-03-14', firstName: 'Anna' });
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		const { upcoming } = await automaticOf(c);

		expect(upcoming).toStrictEqual({
			hidden: [{ id: c.occasion.id, name: 'Geburtstage' }],
			problem: 'field',
		});
	});

	it('counts the uncertain and failed entries and the bounce marks of the area', async () => {
		const c = await setUpDateRuleClub();
		const finance = await insertOccasion(c.db, c.admin, c.partnersAreaId, 'Rundschreiben');
		await waveWith(c, c.occasion.id, [
			'uncertain',
			'failed',
			'failed',
			'sent',
			'planned',
			'bounced',
		]);
		await waveWith(c, finance, ['failed']);
		await insertMember(c.db, '1', { email: 'paula@example.org', firstName: 'Paula' });
		await insertMember(c.db, '2', { email: 'quentin@example.org', firstName: 'Quentin' });
		await insertContact(c.db, {
			customerNumber: 'K-1',
			email: 'firma@example.org',
			kind: 'partner',
		});
		await c.db.insert(contactBounces).values([
			{ contactKey: 'nr:1', email: 'paula@example.org', kind: 'member', source: 'graph' },
			// The member's address changed since: the mark no longer applies.
			{ contactKey: 'nr:2', email: 'quentin.alt@example.org', kind: 'member', source: 'graph' },
			{ contactKey: 'nr:K-1', email: 'firma@example.org', kind: 'partner', source: 'resend' },
		]);
		const reader = await userWith(c.db, { [c.membersAreaId]: 'read', [c.partnersAreaId]: 'read' });
		const dashboards = await areaDashboards(c.db, reader, NOW);

		expect(dashboards.map(({ name, sending }) => ({ name, sending }))).toStrictEqual([
			{ name: 'Finanzen', sending: { bounces: 1, failed: 1, uncertain: 0 } },
			{ name: 'Mitglieder', sending: { bounces: 1, failed: 2, uncertain: 1 } },
		]);
	});

	it('leaves the entries of the automatic waves of a field the area no longer sees out of its numbers', async () => {
		const c = await setUpDateRuleClub();
		const entries = await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await waveWith(c, c.occasion.id, ['failed', 'uncertain'], '2026-03-14');
		await waveWith(c, entries.id, ['failed'], '2026-03-14');
		await waveWith(c, entries.id, ['uncertain']);

		const before = await membersDashboard(c);

		expect(before.sending).toStrictEqual({ bounces: 0, failed: 2, uncertain: 2 });

		// Only "Finanzen" sees the birth date now: the sending overview no longer lists those waves.
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		const after = await membersDashboard(c);

		expect(after.sending).toStrictEqual({ bounces: 0, failed: 1, uncertain: 1 });
	});

	it('reads which areas see the fields once for the dashboard, however many fields its occasions use', async () => {
		const queries: string[] = [];
		const db = await createTestDb({
			logQuery(query) {
				queries.push(query);
			},
		});
		const c = await setUpDateRuleClubOn(db);
		await dateRuleOccasion(c, 'Eintritte', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await insertMember(c.db, '5', { entryDate: '2001-03-13', firstName: 'Paul' });
		await writeDays(c, c.occasion.id, [{ day: '2026-03-05', status: 'missed' }]);
		queries.length = 0;
		await areaDashboards(c.db, c.reader, NOW);
		const reads = queries.filter((query) => query.includes('from "protected_field_areas"'));

		// The access reads the areas of the protected fields of both kinds in one statement; the dashboard asks for the members' once.
		expect(reads).toHaveLength(2);
	});
});
