import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Locale } from '@/i18n/locale';
import { setAreaNoticeEmail } from '@/server/areas/areas';
import { setFieldAreas } from '@/server/contacts/settings';
import type { Db } from '@/server/db/client';
import {
	areaMemberships,
	auditLog,
	contactSuppressions,
	dateRuleDays,
	dateRuleMails,
	occasions,
} from '@/server/db/schema';
import type { SystemMail } from '@/server/mail/system-mailer';
import { CapturingMailer } from '@/server/mail/testing';
import { testEnv } from '@/server/sending/testing';
import type { TickContext } from '@/server/tick/tick';
import { insertUser } from '@/server/users/repo';

import { warnBlockedDays, warnMissedDays } from './day-warnings';
import type { DateRuleClub } from './testing';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';

/** 06:00 on Thursday, 2026-12-03, in Berlin. */
const NOW = new Date('2026-12-03T05:00:00Z');
const MINUTE_MS = 60_000;
const LINK = 'https://bote.example.org/';

/** How a day of an occasion stands. */
type DayRow = Readonly<{
	day: string;
	status: (typeof dateRuleDays.$inferSelect)['status'];
	problem?: string;
	warnedAt?: Date;
}>;

/**
 * The context of a tick at an instant, with a minute of time budget.
 *
 * @param db The database.
 * @param at The instant.
 * @returns The context.
 */
function tickAt(db: Db, at: Date): TickContext {
	return {
		db,
		deadline: at.getTime() + MINUTE_MS,
		env: testEnv(),
		now: () => at,
		storage: null,
		subrequests: null,
	};
}

/**
 * An instant some minutes after another.
 *
 * @param at The instant.
 * @param minutes The minutes.
 * @returns The later instant.
 */
function minutesAfter(at: Date, minutes: number): Date {
	return new Date(at.getTime() + minutes * MINUTE_MS);
}

/**
 * An active user with `send` in an area.
 *
 * @param db The database.
 * @param areaId The area.
 * @param user The user's name, address and language, and whether it is an admin.
 */
async function responsible(
	db: Db,
	areaId: string,
	user: Readonly<{ name: string; email: string; locale: Locale; isAdmin?: boolean }>,
): Promise<void> {
	const { id } = await insertUser(db, { ...user, status: 'active' });
	await db.insert(areaMemberships).values({ areaId, level: 'send', userId: id });
}

/**
 * The club of the tests with Eva (German) as the responsible of "Mitglieder" and the area's notice
 * address.
 *
 * @returns The club.
 */
async function setUpResponsibles(): Promise<DateRuleClub> {
	const c = await setUpDateRuleClub();
	await responsible(c.db, c.membersAreaId, { email: 'eva@example.org', locale: 'de', name: 'Eva' });
	await setAreaNoticeEmail(c.db, c.admin, c.membersAreaId, 'hinweise@example.org');
	return c;
}

/**
 * Writes days of an occasion.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param days The days.
 */
async function writeDays(db: Db, occasionId: string, days: readonly DayRow[]): Promise<void> {
	await db.insert(dateRuleDays).values(
		days.map(({ day, problem, status, warnedAt }) => ({
			day,
			occasionId,
			problem: problem ?? null,
			status,
			warnedAt: warnedAt ?? null,
		})),
	);
}

/**
 * When the days of an occasion were warned about.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns The day and the instant, by day.
 */
async function warned(db: Db, occasionId: string): Promise<string[]> {
	const rows = await db
		.select({ day: dateRuleDays.day, warnedAt: dateRuleDays.warnedAt })
		.from(dateRuleDays)
		.where(eq(dateRuleDays.occasionId, occasionId))
		.orderBy(dateRuleDays.day);
	return rows.map(({ day, warnedAt }) => `${day} ${warnedAt?.toISOString() ?? '-'}`);
}

/**
 * The activity log entries of an action.
 *
 * @param db The database.
 * @param action The action.
 * @returns The entries.
 */
async function entriesOf(
	db: Db,
	action: 'date_rules.missed_warned' | 'date_rules.problem_warned',
): Promise<(typeof auditLog.$inferSelect)[]> {
	return db.select().from(auditLog).where(eq(auditLog.action, action)).orderBy(auditLog.id);
}

/**
 * Who got which mail.
 *
 * @param sent The mails.
 * @returns The address and the subject of each.
 */
function addressees(sent: readonly Readonly<SystemMail>[]): string[] {
	return sent.map(({ subject, to }) => `${to} ${subject}`);
}

/**
 * Members of the club's birthdays around the missed days 2026-11-20 and 2026-11-22: three who
 * got no mail (one of them without address), one suppressed, one with a row in the logbook, one
 * the rule does not name and one of a day that was done.
 *
 * @param c The club.
 */
async function insertMembers(c: DateRuleClub): Promise<void> {
	await insertMember(c.db, '1', { birthDate: '1986-11-20', firstName: 'Anna' });
	await insertMember(c.db, '2', { birthDate: '1996-11-22', firstName: 'Bernd' });
	await insertMember(c.db, '3', { birthDate: '1986-11-22', firstName: 'Clara' });
	await c.db.insert(contactSuppressions).values({ contactKey: 'nr:3', kind: 'member' });
	await insertMember(c.db, '4', { birthDate: '1986-11-20', email: null, firstName: 'Dora' });
	const emil = await insertMember(c.db, '5', { birthDate: '1986-11-22', firstName: 'Emil' });
	// Emil's day was done before it was blocked and aged out: his mail was handled.
	await c.db.insert(dateRuleMails).values({
		contactId: emil,
		contactKey: 'nr:5',
		occasionDate: '2026-11-22',
		occasionId: c.occasion.id,
		state: 'stopped',
		year: 2026,
		years: 40,
	});
	await insertMember(c.db, '6', { birthDate: '1987-11-20', firstName: 'Frida' });
	await insertMember(c.db, '7', { birthDate: '1986-11-21', firstName: 'Gerd' });
}

/**
 * The club with Eva, and two blocked days of its birthdays for a template that does not compile.
 *
 * @returns The club.
 */
async function setUpBlockedDays(): Promise<DateRuleClub> {
	const c = await setUpResponsibles();
	await writeDays(c.db, c.occasion.id, [
		{ day: '2026-12-02', problem: 'compile', status: 'blocked' },
		{ day: '2026-12-03', problem: 'compile', status: 'blocked' },
	]);
	return c;
}

/**
 * The club with Eva, the members of `insertMembers`, and the missed days of its birthdays: 2026-11-20
 * and 2026-11-22 (the second blocked before it aged out) around a done day, and 2026-11-23, when
 * nobody missed a mail.
 *
 * @returns The club.
 */
async function setUpMissedDays(): Promise<DateRuleClub> {
	const c = await setUpResponsibles();
	await insertMembers(c);
	await writeDays(c.db, c.occasion.id, [
		{ day: '2026-11-20', status: 'missed' },
		{ day: '2026-11-21', status: 'done' },
		// A blocked day that aged out keeps its problem.
		{ day: '2026-11-22', problem: 'compile', status: 'missed' },
		{ day: '2026-11-23', status: 'missed' },
	]);
	return c;
}

describe(warnBlockedDays, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('warns the responsibles once per occasion and day, with the reason', async () => {
		const c = await setUpBlockedDays();
		const mailer = new CapturingMailer();
		const first = await warnBlockedDays(tickAt(c.db, NOW), mailer);
		await warnBlockedDays(tickAt(c.db, minutesAfter(NOW, 15)), mailer);
		const subject = 'Der Anlass „Geburtstage“ konnte nicht verschickt werden';

		expect({ first, sent: addressees(mailer.sent) }).toStrictEqual({
			first: { moreWork: false },
			sent: [
				`eva@example.org ${subject}`,
				`hinweise@example.org ${subject}`,
				`eva@example.org ${subject}`,
				`hinweise@example.org ${subject}`,
			],
		});
		expect(mailer.sent[0]).toStrictEqual({
			content: {
				button: { label: 'Zur Startseite', url: LINK },
				heading: 'Ein Anlass konnte nicht verschickt werden',
				paragraphs: [
					'Hallo Eva,',
					'der Anlass „Geburtstage“ im Bereich „Mitglieder“ konnte seine Mails vom 02.12.2026 nicht verschicken: Die Vorlage lässt sich nicht zusammensetzen. Bitte prüfe sie im Editor.',
					'Sobald das behoben ist, holt die Zeitsteuerung den Tag nach – bis zu 3 Tage später.',
				],
			},
			locale: 'de',
			subject,
			to: 'eva@example.org',
		});
		expect(mailer.sent[2]?.content.paragraphs[1]).toContain('vom 03.12.2026');
	});

	it('marks each blocked day warned and logs the problem without names or days', async () => {
		const c = await setUpBlockedDays();
		await warnBlockedDays(tickAt(c.db, NOW), new CapturingMailer());

		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual([
			`2026-12-02 ${NOW.toISOString()}`,
			`2026-12-03 ${NOW.toISOString()}`,
		]);

		const entries = await entriesOf(c.db, 'date_rules.problem_warned');

		expect(entries).toMatchObject([
			{
				actorUserId: null,
				details: { failed: 0, problem: 'compile', sent: 2 },
				target: `occasion:${c.occasion.id}`,
			},
			{ details: { failed: 0, problem: 'compile', sent: 2 } },
		]);
		expect(JSON.stringify(entries.map(({ details, target }) => [details, target]))).not.toMatch(
			/@|2026-12-0/u,
		);
	});

	it('also warns the admins about a missing brand value, each address once', async () => {
		const c = await setUpDateRuleClub();
		await responsible(c.db, c.membersAreaId, {
			email: 'eva@example.org',
			locale: 'de',
			name: 'Eva',
		});
		await responsible(c.db, c.membersAreaId, {
			email: 'ada@example.org',
			isAdmin: true,
			locale: 'en',
			name: 'Ada',
		});
		const other = await dateRuleOccasion(c, 'Jubiläen');
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-12-03', problem: 'missingBrand', status: 'blocked' },
		]);
		await writeDays(c.db, other.id, [{ day: '2026-12-03', problem: 'field', status: 'blocked' }]);
		const mailer = new CapturingMailer();
		await warnBlockedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent.map(({ locale, to }) => `${to} ${locale}`)).toStrictEqual([
			'ada@example.org en',
			'eva@example.org de',
			'admin@example.org de',
			'ada@example.org en',
			'eva@example.org de',
		]);
		expect(mailer.sent[2]?.content.paragraphs[1]).toContain(
			'Ein Admin kann ihn auf der Seite „CD“',
		);
		expect(mailer.sent[4]?.content.paragraphs[1]).toContain('„Jubiläen“');
	});

	it('keeps quiet about days warned, done or missed', async () => {
		const c = await setUpResponsibles();
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-11-20', status: 'missed' },
			{ day: '2026-12-01', status: 'done' },
			{ day: '2026-12-02', problem: 'compile', status: 'blocked', warnedAt: NOW },
		]);
		const mailer = new CapturingMailer();
		await warnBlockedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent).toStrictEqual([]);
	});

	it('warns about no blocked day of an archived occasion', async () => {
		const c = await setUpResponsibles();
		const archived = await dateRuleOccasion(c, 'Archiviert');
		await writeDays(c.db, archived.id, [
			{ day: '2026-12-03', problem: 'compile', status: 'blocked' },
		]);
		await c.db.update(occasions).set({ archivedAt: NOW }).where(eq(occasions.id, archived.id));
		const mailer = new CapturingMailer();
		await warnBlockedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(warned(c.db, archived.id)).resolves.toStrictEqual(['2026-12-03 -']);
	});

	it('sends nothing without responsibles and keeps the day until somebody can be told', async () => {
		const c = await setUpDateRuleClub();
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-12-03', problem: 'compile', status: 'blocked' },
		]);
		const mailer = new CapturingMailer();
		await warnBlockedDays(tickAt(c.db, NOW), mailer);
		const nobody = { sent: mailer.sent.length, warned: await warned(c.db, c.occasion.id) };
		await responsible(c.db, c.membersAreaId, {
			email: 'eva@example.org',
			locale: 'de',
			name: 'Eva',
		});
		await warnBlockedDays(tickAt(c.db, minutesAfter(NOW, 30)), mailer);
		const withinTheHour = mailer.sent.length;
		const anHourLater = minutesAfter(NOW, 60);
		await warnBlockedDays(tickAt(c.db, anHourLater), mailer);

		expect({ nobody, withinTheHour }).toStrictEqual({
			nobody: { sent: 0, warned: ['2026-12-03 -'] },
			withinTheHour: 0,
		});
		expect(mailer.sent.map(({ to }) => to)).toStrictEqual(['eva@example.org']);
		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual([
			`2026-12-03 ${anHourLater.toISOString()}`,
		]);
	});

	it('gives the day back when the activity log fails, logging codes only', async () => {
		const c = await setUpResponsibles();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-12-03', problem: 'compile', status: 'blocked' },
		]);
		const breaking = new CapturingMailer();
		breaking.send = async () => {
			await c.db.execute(sql`alter table if exists audit_log rename to audit_log_gone`);
		};

		await expect(warnBlockedDays(tickAt(c.db, NOW), breaking)).rejects.toThrow(AggregateError);

		await c.db.execute(sql`alter table audit_log_gone rename to audit_log`);

		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual(['2026-12-03 -']);
		expect(errors.mock.calls).toStrictEqual([
			['date rule problem warning failed', c.occasion.id, 'Error (cause: 42P01)'],
		]);
	});

	it('starts no warning past the deadline and asks for more work', async () => {
		const c = await setUpResponsibles();
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-12-03', problem: 'compile', status: 'blocked' },
		]);
		const mailer = new CapturingMailer();
		const ctx = { ...tickAt(c.db, NOW), deadline: NOW.getTime() };

		await expect(warnBlockedDays(ctx, mailer)).resolves.toStrictEqual({ moreWork: true });
		expect(mailer.sent).toStrictEqual([]);
	});
});

describe(warnMissedDays, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('warns once per occasion with the number of members who got no mail, without the days nobody missed', async () => {
		const c = await setUpMissedDays();
		const mailer = new CapturingMailer();
		const first = await warnMissedDays(tickAt(c.db, NOW), mailer);
		await warnMissedDays(tickAt(c.db, minutesAfter(NOW, 15)), mailer);

		expect({ first, sent: addressees(mailer.sent) }).toStrictEqual({
			first: { moreWork: false },
			sent: [
				'eva@example.org Automatische Mails von „Geburtstage“ verpasst',
				'hinweise@example.org Automatische Mails von „Geburtstage“ verpasst',
			],
		});
		expect(mailer.sent[0]?.content).toStrictEqual({
			button: { label: 'Zur Startseite', url: LINK },
			heading: 'Automatische Mails verpasst',
			paragraphs: [
				'Hallo Eva,',
				'der Anlass „Geburtstage“ im Bereich „Mitglieder“ hat seine Mails an 2 Tagen zwischen dem 20.11.2026 und dem 22.11.2026 nicht verschickt, und die Zeit zum Nachholen ist vorbei.',
				'3 Mitglieder haben deshalb keine Mail bekommen. Die Startseite zeigt, wen es betrifft.',
			],
		});
	});

	it('marks the missed days warned and logs the numbers without names or days', async () => {
		const c = await setUpMissedDays();
		await warnMissedDays(tickAt(c.db, NOW), new CapturingMailer());

		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual([
			`2026-11-20 ${NOW.toISOString()}`,
			'2026-11-21 -',
			`2026-11-22 ${NOW.toISOString()}`,
			`2026-11-23 ${NOW.toISOString()}`,
		]);

		const entries = await entriesOf(c.db, 'date_rules.missed_warned');

		expect(entries).toMatchObject([
			{
				actorUserId: null,
				details: { days: 2, failed: 0, members: 3, sent: 2 },
				target: `occasion:${c.occasion.id}`,
			},
		]);
		expect(JSON.stringify(entries.map(({ details, target }) => [details, target]))).not.toMatch(
			/Anna|Bernd|Dora|@|2026-11/u,
		);
	});

	it('sends nothing for missed days nobody missed a mail on, marks them warned and logs nothing', async () => {
		const c = await setUpResponsibles();
		const emil = await insertMember(c.db, '1', { birthDate: '1986-11-24', firstName: 'Emil' });
		// Emil was handled: his row of the year is in the logbook.
		await c.db.insert(dateRuleMails).values({
			contactId: emil,
			contactKey: 'nr:1',
			occasionDate: '2026-11-24',
			occasionId: c.occasion.id,
			state: 'stopped',
			year: 2026,
			years: 40,
		});
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-11-23', status: 'missed' },
			{ day: '2026-11-24', status: 'missed' },
		]);
		const mailer = new CapturingMailer();
		await warnMissedDays(tickAt(c.db, NOW), mailer);
		await warnMissedDays(tickAt(c.db, minutesAfter(NOW, 15)), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual([
			`2026-11-23 ${NOW.toISOString()}`,
			`2026-11-24 ${NOW.toISOString()}`,
		]);
		await expect(entriesOf(c.db, 'date_rules.missed_warned')).resolves.toStrictEqual([]);
	});

	it('gives no number when the area no longer sees the field of the rule', async () => {
		const c = await setUpResponsibles();
		await insertMembers(c);
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		await writeDays(c.db, c.occasion.id, [{ day: '2026-11-20', status: 'missed' }]);
		const mailer = new CapturingMailer();
		await warnMissedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent[0]?.content.paragraphs[2]).toBe(
			'Der Bereich sieht das Datumsfeld des Anlasses nicht mehr; deshalb nennt diese Mail keine Zahl.',
		);
		await expect(entriesOf(c.db, 'date_rules.missed_warned')).resolves.toMatchObject([
			{ details: { days: 1, problem: 'field' } },
		]);
	});

	it('keeps quiet about days warned and days not missed', async () => {
		const c = await setUpResponsibles();
		await insertMembers(c);
		await writeDays(c.db, c.occasion.id, [
			{ day: '2026-11-20', status: 'missed', warnedAt: NOW },
			{ day: '2026-11-22', problem: 'compile', status: 'blocked' },
		]);
		const mailer = new CapturingMailer();
		await warnMissedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent).toStrictEqual([]);
	});

	it('warns about no missed day of an archived occasion', async () => {
		const c = await setUpResponsibles();
		await insertMember(c.db, '1', { birthDate: '1986-11-20', firstName: 'Anna' });
		const archived = await dateRuleOccasion(c, 'Archiviert');
		await writeDays(c.db, archived.id, [{ day: '2026-11-20', status: 'missed' }]);
		await c.db.update(occasions).set({ archivedAt: NOW }).where(eq(occasions.id, archived.id));
		const mailer = new CapturingMailer();
		await warnMissedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(warned(c.db, archived.id)).resolves.toStrictEqual(['2026-11-20 -']);
	});

	it('sends nothing without responsibles and keeps the days', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: '1986-11-20', firstName: 'Anna' });
		await writeDays(c.db, c.occasion.id, [{ day: '2026-11-20', status: 'missed' }]);
		const mailer = new CapturingMailer();
		await warnMissedDays(tickAt(c.db, NOW), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(warned(c.db, c.occasion.id)).resolves.toStrictEqual(['2026-11-20 -']);
	});

	it('starts no warning past the deadline and asks for more work', async () => {
		const c = await setUpResponsibles();
		await writeDays(c.db, c.occasion.id, [{ day: '2026-11-20', status: 'missed' }]);
		const mailer = new CapturingMailer();
		const ctx = { ...tickAt(c.db, NOW), deadline: NOW.getTime() };

		await expect(warnMissedDays(ctx, mailer)).resolves.toStrictEqual({ moreWork: true });
		expect(mailer.sent).toStrictEqual([]);
	});
});
