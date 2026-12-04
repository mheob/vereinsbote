import { eq, inArray, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Locale } from '@/i18n/locale';
import { setAreaNoticeEmail } from '@/server/areas/areas';
import { setFieldAreas } from '@/server/contacts/settings';
import type { Db } from '@/server/db/client';
import {
	areaMemberships,
	auditLog,
	contacts,
	dateRuleMails,
	occasions,
	outboxEntries,
} from '@/server/db/schema';
import type { SystemMail } from '@/server/mail/system-mailer';
import { CapturingMailer } from '@/server/mail/testing';
import { testEnv } from '@/server/sending/testing';
import { setState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';
import { insertUser } from '@/server/users/repo';
import { insertWave } from '@/server/waves/testing';

import type { AddressCase, AddressCaseReason } from './address-cases';
import { addressCases, addressReasonOf, warnAddressCases } from './address-cases';
import { previewMarkerKey } from './preview-marker';
import { createDateRulesStep } from './step';
import type { DateRuleClub } from './testing';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';

/** Thursday, 2026-12-03: the day of the tests' cases. */
const DAY = '2026-12-03';
/** 06:00 on `DAY` in Berlin. */
const ON_THE_DAY = new Date('2026-12-03T05:00:00Z');
/** 00:30 on `DAY` in Berlin: the first run of the date rules that day. */
const NIGHT = new Date('2026-12-02T23:30:00Z');
/** The Sunday whose preview listed `DAY`. */
const SUNDAY = '2026-11-29';
const MINUTE_MS = 60_000;
const LINK = 'https://bote.example.org/';

/** What the logbook holds about a member: a row without entry, or a mail with its entry. */
type Logged =
	| Readonly<{ state: 'mail'; entry: (typeof outboxEntries.$inferSelect)['status']; code?: string }>
	| Readonly<{ state: 'noAddress'; reason: 'invalidEmail' | 'noEmail' }>
	| Readonly<{ state: 'stopped' }>;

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
 * @param user The user's name, address and language.
 */
async function responsible(
	db: Db,
	areaId: string,
	user: Readonly<{ name: string; email: string; locale: Locale }>,
): Promise<void> {
	const { id } = await insertUser(db, { ...user, status: 'active' });
	await db.insert(areaMemberships).values({ areaId, level: 'send', userId: id });
}

/**
 * The club of the tests: Eva (German) and Zoe (English) with `send` in "Mitglieder", and the
 * area's notice address.
 *
 * @returns The club.
 */
async function setUpResponsibles(): Promise<DateRuleClub> {
	const c = await setUpDateRuleClub();
	await responsible(c.db, c.membersAreaId, { email: 'eva@example.org', locale: 'de', name: 'Eva' });
	await responsible(c.db, c.membersAreaId, { email: 'zoe@example.org', locale: 'en', name: 'Zoe' });
	await setAreaNoticeEmail(c.db, c.admin, c.membersAreaId, 'hinweise@example.org');
	return c;
}

/**
 * A member and its row in the logbook of an occasion on a day, with an outbox entry for a mail.
 *
 * @param c The club.
 * @param member The member's number, first name and row.
 * @param member.number The member number; its contact key is `nr:<number>`.
 * @param member.firstName The first name, with the last name „Beispiel“; without it the member has
 *   no name.
 * @param member.logged The row, and for a mail the status and code of its entry.
 * @param at The occasion (the club's birthdays by default) and the day (`DAY` by default).
 * @param at.occasionId The occasion.
 * @param at.day The day.
 * @returns The ids of the member and the logbook row.
 */
async function logCase(
	c: DateRuleClub,
	member: Readonly<{ number: string; firstName?: string; logged: Logged }>,
	at: Readonly<{ occasionId?: string; day?: string }> = {},
): Promise<{ contactId: string; rowId: string }> {
	const { logged } = member;
	const occasionId = at.occasionId ?? c.occasion.id;
	const day = at.day ?? DAY;
	const contactId = await insertMember(c.db, member.number, {
		birthDate: '1986-12-03',
		...(member.firstName === undefined
			? {}
			: { firstName: member.firstName, lastName: 'Beispiel' }),
	});
	let entryId: string | null = null;
	if (logged.state === 'mail') {
		const waveId = await insertWave(c.db, occasionId);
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
	const [row] = await c.db
		.insert(dateRuleMails)
		.values({
			contactId,
			contactKey: `nr:${member.number}`,
			entryId,
			occasionDate: day,
			occasionId,
			reason: logged.state === 'noAddress' ? logged.reason : null,
			state: logged.state,
			year: Number(day.slice(0, 4)),
			years: 40,
		})
		.returning({ id: dateRuleMails.id });
	if (row === undefined) throw new Error('The logbook row was not written.');
	return { contactId, rowId: row.id };
}

/**
 * Marks the mail of a logbook row as a hard bounce.
 *
 * @param db The database.
 * @param rowId The logbook row.
 */
async function bounce(db: Db, rowId: string): Promise<void> {
	const entry = db
		.select({ id: dateRuleMails.entryId })
		.from(dateRuleMails)
		.where(eq(dateRuleMails.id, rowId));
	await db
		.update(outboxEntries)
		.set({ lastErrorCode: 'bounce.hard', status: 'bounced' })
		.where(inArray(outboxEntries.id, entry));
}

/**
 * Takes the members' birth date away from "Mitglieder": only "Partner" sees it now.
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
 * The club of the tests with a second occasion („Jubiläen“, by entry date), a bounce of its
 * birthdays (Frida) and a refused recipient of the entry anniversaries (Emil).
 *
 * @returns The club and the logbook rows of Frida and Emil.
 */
async function setUpTwoFields(): Promise<{ c: DateRuleClub; frida: string; emil: string }> {
	const c = await setUpResponsibles();
	const jubilee = await dateRuleOccasion(c, 'Jubiläen', { rule: { field: 'entryDate' } });
	const frida = await logCase(c, {
		firstName: 'Frida',
		logged: { code: 'bounce.hard', entry: 'bounced', state: 'mail' },
		number: '1',
	});
	const emil = await logCase(
		c,
		{
			firstName: 'Emil',
			logged: { code: 'graph.recipient', entry: 'failed', state: 'mail' },
			number: '2',
		},
		{ occasionId: jubilee.id },
	);
	return { c, emil: emil.rowId, frida: frida.rowId };
}

/**
 * When the logbook rows were reported.
 *
 * @param db The database.
 * @param rowIds The rows.
 * @returns The instant of each, in the order of the ids.
 */
async function reportedAt(db: Db, rowIds: readonly string[]): Promise<(Date | null)[]> {
	const rows = await db
		.select({ id: dateRuleMails.id, reportedAt: dateRuleMails.reportedAt })
		.from(dateRuleMails)
		.where(inArray(dateRuleMails.id, [...rowIds]));
	const byId = new Map(rows.map(({ id, reportedAt: at }) => [id, at]));
	return rowIds.map((id) => byId.get(id) ?? null);
}

/**
 * The activity log entries of the address warnings.
 *
 * @param db The database.
 * @returns The entries.
 */
async function warningEntries(db: Db): Promise<(typeof auditLog.$inferSelect)[]> {
	return db.select().from(auditLog).where(eq(auditLog.action, 'date_rules.address_warned'));
}

/**
 * The lines of the cases in each mail: the third paragraph.
 *
 * @param sent The mails.
 * @returns The lines of each mail.
 */
function caseLines(sent: readonly Readonly<SystemMail>[]): string[][] {
	return sent.map(({ content }) => (content.paragraphs[2] ?? '').split('\n'));
}

/**
 * Who got which mail, in which language.
 *
 * @param sent The mails.
 * @returns The address, the language and the subject of each.
 */
function addressees(sent: readonly Readonly<SystemMail>[]): string[] {
	return sent.map(({ locale, subject, to }) => `${to} ${locale} ${subject}`);
}

/** Members whose logbook row is a case, by first name, with the row and the reason. */
const CASES: readonly (readonly [string, Logged, AddressCaseReason])[] = [
	['Anna', { reason: 'noEmail', state: 'noAddress' }, 'noEmail'],
	['Bernd', { reason: 'invalidEmail', state: 'noAddress' }, 'invalidEmail'],
	['Clara', { code: 'noEmail', entry: 'skipped', state: 'mail' }, 'noEmail'],
	['Dora', { code: 'invalidEmail', entry: 'skipped', state: 'mail' }, 'invalidEmail'],
	['Emil', { code: 'graph.recipient', entry: 'failed', state: 'mail' }, 'rejected'],
	['Frida', { code: 'bounce.hard', entry: 'bounced', state: 'mail' }, 'bounced'],
];

/** Members whose logbook row is no case: other failures, mails on their way or sent, a stop. */
const NO_CASES: readonly (readonly [string, Logged])[] = [
	['Gerd', { code: 'missing:contact.firstName', entry: 'failed', state: 'mail' }],
	['Hans', { entry: 'sent', state: 'mail' }],
	['Ida', { entry: 'planned', state: 'mail' }],
	['Jan', { code: 'addressChanged', entry: 'skipped', state: 'mail' }],
	['Kai', { code: 'outbox.interrupted', entry: 'uncertain', state: 'mail' }],
	['Lea', { state: 'stopped' }],
];

describe(addressReasonOf, () => {
	it.each([
		['skipped', 'noEmail', 'noEmail'],
		['skipped', 'invalidEmail', 'invalidEmail'],
		['failed', 'graph.recipient', 'rejected'],
		['failed', 'mime.address', 'rejected'],
		['failed', 'resend.rejected', 'rejected'],
	])('names %s with %s as %s', (status, code, reason) => {
		expect(addressReasonOf(status, code)).toBe(reason);
	});

	it.each([
		['skipped', 'addressChanged'],
		['skipped', 'exited'],
		['failed', 'missing:contact.firstName'],
		['failed', 'graph.rejected'],
		['failed', null],
		['bounced', null],
		['uncertain', 'outbox.interrupted'],
		['cancelled', null],
		// A skip code is no failure code, and the other way round.
		['failed', 'noEmail'],
		['skipped', 'graph.recipient'],
	])('names no reason for %s with %s', (status, code) => {
		expect(addressReasonOf(status, code)).toBeNull();
	});
});

describe(addressCases, () => {
	it('finds the members without a usable address before and after their wave, with the reason', async () => {
		const c = await setUpDateRuleClub();
		const found: AddressCase[] = [];
		for (const [index, [firstName, logged, reason]] of CASES.entries()) {
			// oxlint-disable-next-line no-await-in-loop -- one member after another
			const { contactId, rowId } = await logCase(c, { firstName, logged, number: String(index) });
			found.push({
				areaId: c.membersAreaId,
				contactId,
				day: DAY,
				name: `${firstName} Beispiel`,
				occasionId: c.occasion.id,
				occasionName: 'Geburtstage',
				reason,
				reportedAt: null,
				rowId,
			});
		}
		for (const [index, [firstName, logged]] of NO_CASES.entries()) {
			// oxlint-disable-next-line no-await-in-loop -- one member after another
			await logCase(c, { firstName, logged, number: String(20 + index) });
		}

		await expect(addressCases(c.db, {})).resolves.toStrictEqual(found);
	});

	it('filters by area, by day and by what no warning named', async () => {
		const c = await setUpDateRuleClub();
		const noAddress = { reason: 'noEmail', state: 'noAddress' } as const;
		const old = await logCase(
			c,
			{ firstName: 'Anna', logged: noAddress, number: '1' },
			{ day: '2026-11-20' },
		);
		const told = await logCase(c, { firstName: 'Bernd', logged: noAddress, number: '2' });
		const fresh = await logCase(c, { firstName: 'Clara', logged: noAddress, number: '3' });
		await c.db
			.update(dateRuleMails)
			.set({ reportedAt: ON_THE_DAY })
			.where(eq(dateRuleMails.id, told.rowId));
		const ids = async (where: Parameters<typeof addressCases>[1]): Promise<string[]> => {
			const cases = await addressCases(c.db, where);
			return cases.map(({ rowId }) => rowId);
		};

		await expect(ids({ areaId: c.partnersAreaId })).resolves.toStrictEqual([]);
		await expect(ids({ areaId: c.membersAreaId, since: DAY })).resolves.toStrictEqual([
			told.rowId,
			fresh.rowId,
		]);
		await expect(ids({ unreported: true })).resolves.toStrictEqual([old.rowId, fresh.rowId]);
	});

	it('leaves out the cases of an occasion whose area no longer sees the field of its rule', async () => {
		const { c, emil, frida } = await setUpTwoFields();
		const before = await addressCases(c.db, {});
		await hideBirthDate(c);
		const after = await addressCases(c.db, {});

		expect({
			after: after.map(({ rowId }) => rowId),
			before: before.map(({ rowId }) => rowId),
		}).toStrictEqual({ after: [emil], before: [frida, emil] });
	});

	it('names a member that is gone neither by name nor by id', async () => {
		const c = await setUpDateRuleClub();
		const { contactId } = await logCase(c, {
			firstName: 'Anna',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		await c.db.delete(contacts).where(eq(contacts.id, contactId));

		await expect(addressCases(c.db, {})).resolves.toMatchObject([{ contactId: null, name: '' }]);
	});
});

describe(warnAddressCases, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('warns the responsibles once about the members the Sunday did not name, in their language', async () => {
		const c = await setUpResponsibles();
		const jubilee = await dateRuleOccasion(c, 'Jubiläen');
		const dora = await logCase(c, {
			firstName: 'Dora',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		const emil = await logCase(
			c,
			{
				firstName: 'Emil',
				logged: { code: 'graph.recipient', entry: 'failed', state: 'mail' },
				number: '2',
			},
			{ occasionId: jubilee.id },
		);
		const mailer = new CapturingMailer();
		const first = await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
		await warnAddressCases(tickAt(c.db, minutesAfter(ON_THE_DAY, 15)), mailer);
		const subject = 'Bitte anders gratulieren: Mitglieder in „Mitglieder“ ohne Mail';

		expect({ first, sent: addressees(mailer.sent) }).toStrictEqual({
			first: { moreWork: false },
			sent: [
				`eva@example.org de ${subject}`,
				'zoe@example.org en Please congratulate another way: members in “Mitglieder” without a mail',
				`hinweise@example.org de ${subject}`,
			],
		});
		expect(mailer.sent[0]?.content).toStrictEqual({
			button: { label: 'Zur Startseite', url: LINK },
			heading: 'Bitte anders gratulieren',
			paragraphs: [
				'Hallo Eva,',
				'im Bereich „Mitglieder“ haben diese Mitglieder ihre automatische Mail nicht bekommen, weil ihre E-Mail-Adresse fehlt oder nicht funktioniert. Bitte gratuliere ihnen auf anderem Weg:',
				[
					'Dora Beispiel – Geburtstage am 03.12.2026: keine E-Mail-Adresse',
					'Emil Beispiel – Jubiläen am 03.12.2026: E-Mail-Adresse vom Anbieter abgelehnt',
				].join('\n'),
			],
		});
		await expect(reportedAt(c.db, [dora.rowId, emil.rowId])).resolves.toStrictEqual([
			ON_THE_DAY,
			ON_THE_DAY,
		]);

		const entries = await warningEntries(c.db);

		expect(entries).toMatchObject([
			{
				actorUserId: null,
				details: { cases: 2, failed: 0, sent: 3 },
				target: `area:${c.membersAreaId}`,
			},
		]);
		expect(JSON.stringify(entries.map(({ details, target }) => [details, target]))).not.toMatch(
			/Dora|Emil|Beispiel|@|2026-12-03/u,
		);
	});

	it('names a member without a name by the member number, never by the address (ruling R27)', async () => {
		const c = await setUpResponsibles();
		await logCase(c, {
			logged: { code: 'graph.recipient', entry: 'failed', state: 'mail' },
			number: '7',
		});
		await logCase(c, { logged: { reason: 'noEmail', state: 'noAddress' }, number: '8' });
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);

		expect(caseLines(mailer.sent)).toStrictEqual([
			[
				'Mitglied 7 – Geburtstage am 03.12.2026: E-Mail-Adresse vom Anbieter abgelehnt',
				'Mitglied 8 – Geburtstage am 03.12.2026: keine E-Mail-Adresse',
			],
			[
				'Member 7 – Geburtstage on Dec 3, 2026: e-mail address refused by the provider',
				'Member 8 – Geburtstage on Dec 3, 2026: no e-mail address',
			],
			[
				'Mitglied 7 – Geburtstage am 03.12.2026: E-Mail-Adresse vom Anbieter abgelehnt',
				'Mitglied 8 – Geburtstage am 03.12.2026: keine E-Mail-Adresse',
			],
		]);
		expect(JSON.stringify(mailer.sent.map(({ content }) => content))).not.toContain('@');
	});

	it.each([
		[
			'refused',
			{ lastErrorCode: 'graph.recipient', status: 'failed' },
			'E-Mail-Adresse vom Anbieter abgelehnt',
		],
		[
			'bounced',
			{ lastErrorCode: 'bounce.hard', status: 'bounced' },
			'Mail kam als unzustellbar zurück',
		],
	] as const)(
		'warns once more about a case that got its mail the same day and was then %s (ruling R26)',
		async (_ending, ended, reason) => {
			const c = await setUpDateRuleClub({ activeSince: DAY });
			await responsible(c.db, c.membersAreaId, {
				email: 'eva@example.org',
				locale: 'de',
				name: 'Eva',
			});
			const id = await insertMember(c.db, '1', {
				birthDate: '1986-12-03',
				email: null,
				firstName: 'Dora',
				lastName: 'Beispiel',
			});
			const runDays = async (at: Date): Promise<unknown> =>
				createDateRulesStep({ now: () => at }).run(tickAt(c.db, at));
			const mailer = new CapturingMailer();
			// At night the member has no address: a case, warned about in the morning.
			await runDays(NIGHT);
			await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
			// The address comes the same morning: the next run gives the member its mail.
			await c.db.update(contacts).set({ email: 'dora@example.org' }).where(eq(contacts.id, id));
			await runDays(minutesAfter(ON_THE_DAY, 60));
			// While the mail waits in the outbox, nobody is warned.
			await warnAddressCases(tickAt(c.db, minutesAfter(ON_THE_DAY, 75)), mailer);
			const whileWaiting = mailer.sent.length;
			const entry = c.db
				.select({ id: dateRuleMails.entryId })
				.from(dateRuleMails)
				.where(eq(dateRuleMails.contactKey, 'nr:1'));
			await c.db.update(outboxEntries).set(ended).where(inArray(outboxEntries.id, entry));
			await warnAddressCases(tickAt(c.db, minutesAfter(ON_THE_DAY, 120)), mailer);
			await warnAddressCases(tickAt(c.db, minutesAfter(ON_THE_DAY, 180)), mailer);

			expect({ lines: caseLines(mailer.sent), whileWaiting }).toStrictEqual({
				lines: [
					['Dora Beispiel – Geburtstage am 03.12.2026: keine E-Mail-Adresse'],
					[`Dora Beispiel – Geburtstage am 03.12.2026: ${reason}`],
				],
				whileWaiting: 1,
			});
		},
	);

	it('marks a member the Sunday preview named without warning again', async () => {
		const c = await setUpResponsibles();
		const dora = await logCase(c, {
			firstName: 'Dora',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		await setState(c.db, previewMarkerKey(c.membersAreaId, SUNDAY), {
			named: [`${c.occasion.id}|nr:1|2026`],
		});
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(reportedAt(c.db, [dora.rowId])).resolves.toStrictEqual([ON_THE_DAY]);
		await expect(warningEntries(c.db)).resolves.toStrictEqual([]);
	});

	it('warns about a refused recipient, later about a bounce, and about each case once', async () => {
		const c = await setUpResponsibles();
		await logCase(c, {
			firstName: 'Emil',
			logged: { code: 'graph.recipient', entry: 'failed', state: 'mail' },
			number: '1',
		});
		await logCase(c, {
			firstName: 'Gerd',
			logged: { code: 'missing:contact.firstName', entry: 'failed', state: 'mail' },
			number: '2',
		});
		const frida = await logCase(c, {
			firstName: 'Frida',
			logged: { entry: 'sent', state: 'mail' },
			number: '3',
		});
		// Frida was named on Sunday for a missing address, which she had again by her day.
		await setState(c.db, previewMarkerKey(c.membersAreaId, SUNDAY), {
			named: [`${c.occasion.id}|nr:3|2026`],
		});
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
		// Two days after the day, Frida's mail comes back.
		await bounce(c.db, frida.rowId);
		const later = minutesAfter(ON_THE_DAY, 2 * 24 * 60);
		await warnAddressCases(tickAt(c.db, later), mailer);
		await warnAddressCases(tickAt(c.db, minutesAfter(later, 15)), mailer);
		const eva = mailer.sent.filter(({ to }) => to === 'eva@example.org');

		expect(caseLines(eva)).toStrictEqual([
			['Emil Beispiel – Geburtstage am 03.12.2026: E-Mail-Adresse vom Anbieter abgelehnt'],
			['Frida Beispiel – Geburtstage am 03.12.2026: Mail kam als unzustellbar zurück'],
		]);
		await expect(warningEntries(c.db)).resolves.toHaveLength(2);
	});

	it('sends nothing without responsibles and keeps the cases until somebody can be told', async () => {
		const c = await setUpDateRuleClub();
		const dora = await logCase(c, {
			firstName: 'Dora',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
		const nobody = { reported: await reportedAt(c.db, [dora.rowId]), sent: mailer.sent.length };
		await responsible(c.db, c.membersAreaId, {
			email: 'eva@example.org',
			locale: 'de',
			name: 'Eva',
		});
		await warnAddressCases(tickAt(c.db, minutesAfter(ON_THE_DAY, 30)), mailer);
		const withinTheHour = mailer.sent.length;
		const anHourLater = minutesAfter(ON_THE_DAY, 60);
		await warnAddressCases(tickAt(c.db, anHourLater), mailer);

		expect({ nobody, withinTheHour }).toStrictEqual({
			nobody: { reported: [null], sent: 0 },
			withinTheHour: 0,
		});
		expect(mailer.sent.map(({ to }) => to)).toStrictEqual(['eva@example.org']);
		await expect(reportedAt(c.db, [dora.rowId])).resolves.toStrictEqual([anHourLater]);
	});

	it('gives the cases back when the activity log fails, logging codes only', async () => {
		const c = await setUpResponsibles();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const dora = await logCase(c, {
			firstName: 'Dora',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		const breaking = new CapturingMailer();
		breaking.send = async () => {
			await c.db.execute(sql`alter table if exists audit_log rename to audit_log_gone`);
		};

		await expect(warnAddressCases(tickAt(c.db, ON_THE_DAY), breaking)).rejects.toThrow(
			AggregateError,
		);

		await c.db.execute(sql`alter table audit_log_gone rename to audit_log`);

		await expect(reportedAt(c.db, [dora.rowId])).resolves.toStrictEqual([null]);
		expect(errors.mock.calls).toStrictEqual([
			['date rule address warning failed', c.membersAreaId, 'Error (cause: 42P01)'],
		]);
	});

	it('stamps a case of a field the area no longer sees without a warning or a log entry', async () => {
		const c = await setUpResponsibles();
		const frida = await logCase(c, {
			firstName: 'Frida',
			logged: { code: 'bounce.hard', entry: 'bounced', state: 'mail' },
			number: '1',
		});
		await hideBirthDate(c);
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);

		expect(mailer.sent).toStrictEqual([]);
		await expect(reportedAt(c.db, [frida.rowId])).resolves.toStrictEqual([ON_THE_DAY]);
		await expect(warningEntries(c.db)).resolves.toStrictEqual([]);
	});

	it('still warns in the same run about a case whose field the area sees', async () => {
		const { c, emil, frida } = await setUpTwoFields();
		await hideBirthDate(c);
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
		const eva = mailer.sent.filter(({ to }) => to === 'eva@example.org');

		expect(caseLines(eva)).toStrictEqual([
			['Emil Beispiel – Jubiläen am 03.12.2026: E-Mail-Adresse vom Anbieter abgelehnt'],
		]);
		await expect(reportedAt(c.db, [frida, emil])).resolves.toStrictEqual([ON_THE_DAY, ON_THE_DAY]);
		await expect(warningEntries(c.db)).resolves.toMatchObject([{ details: { cases: 1, sent: 3 } }]);
	});

	it('still warns about a case of an archived occasion', async () => {
		const c = await setUpResponsibles();
		const archived = await dateRuleOccasion(c, 'Archiviert');
		await logCase(
			c,
			{ firstName: 'Dora', logged: { reason: 'noEmail', state: 'noAddress' }, number: '1' },
			{ occasionId: archived.id },
		);
		await c.db
			.update(occasions)
			.set({ archivedAt: ON_THE_DAY })
			.where(eq(occasions.id, archived.id));
		const mailer = new CapturingMailer();
		await warnAddressCases(tickAt(c.db, ON_THE_DAY), mailer);
		const eva = mailer.sent.filter(({ to }) => to === 'eva@example.org');

		expect(caseLines(eva)).toStrictEqual([
			['Dora Beispiel – Archiviert am 03.12.2026: keine E-Mail-Adresse'],
		]);
	});

	it('starts no warning past the deadline and asks for more work', async () => {
		const c = await setUpResponsibles();
		const dora = await logCase(c, {
			firstName: 'Dora',
			logged: { reason: 'noEmail', state: 'noAddress' },
			number: '1',
		});
		const mailer = new CapturingMailer();
		const ctx = { ...tickAt(c.db, ON_THE_DAY), deadline: ON_THE_DAY.getTime() };

		await expect(warnAddressCases(ctx, mailer)).resolves.toStrictEqual({ moreWork: true });
		expect(mailer.sent).toStrictEqual([]);
		await expect(reportedAt(c.db, [dora.rowId])).resolves.toStrictEqual([null]);
	});
});
