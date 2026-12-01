import { eq, like, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Locale } from '@/i18n/locale';
import { setAreaNoticeEmail } from '@/server/areas/areas';
import { recordConfirmedImport } from '@/server/contacts/import-state';
import { setFieldAreas } from '@/server/contacts/settings';
import { tickMailer } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import {
	areaMemberships,
	auditLog,
	contactBounces,
	dateRuleMails,
	systemState,
} from '@/server/db/schema';
import type { SystemMail } from '@/server/mail/system-mailer';
import { CapturingMailer } from '@/server/mail/testing';
import { testEnv } from '@/server/sending/testing';
import { getState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';
import { insertUser } from '@/server/users/repo';

import { previewMail, previewMarkerKey, sendSundayPreviews } from './preview-mail';
import type { PreviewItem, PreviewMarker } from './preview-mail';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';
import type { DateRuleClub } from './testing';

/** 08:05 on Sunday, 2026-11-29, in Berlin. */
const SUNDAY = new Date('2026-11-29T07:05:00Z');
/** The Sunday of `SUNDAY` on the club's clock. */
const SUNDAY_DAY = '2026-11-29';
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
/** The week the preview of `SUNDAY` lists: Monday to Sunday. */
const WEEK = { days: 7, from: '2026-11-30' } as const;
const LINK = 'https://bote.example.org/';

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
 * The club of the tests: Eva (German) and Zoe (English) with `send` in "Mitglieder", the area's
 * notice address, and members whose birthdays fall in and around the week of `SUNDAY`.
 *
 * @returns The club.
 */
async function setUpWeek(): Promise<DateRuleClub> {
	const c = await setUpDateRuleClub();
	await responsible(c.db, c.membersAreaId, { email: 'eva@example.org', locale: 'de', name: 'Eva' });
	await responsible(c.db, c.membersAreaId, { email: 'zoe@example.org', locale: 'en', name: 'Zoe' });
	await setAreaNoticeEmail(c.db, c.admin, c.membersAreaId, 'hinweise@example.org');
	await insertMember(c.db, '1', {
		birthDate: '1986-11-30',
		firstName: 'Erika',
		lastName: 'Muster',
	});
	await insertMember(c.db, '2', {
		birthDate: '1996-11-30',
		firstName: 'Anna',
		lastName: 'Beispiel',
	});
	const clara = await insertMember(c.db, '3', {
		birthDate: '1976-12-02',
		firstName: 'Clara',
		lastName: 'Test',
	});
	await c.db.insert(dateRuleMails).values({
		contactId: clara,
		contactKey: 'nr:3',
		occasionDate: '2026-12-02',
		occasionId: c.occasion.id,
		state: 'stopped',
		year: 2026,
		years: 50,
	});
	await insertMember(c.db, '4', {
		birthDate: '1986-12-03',
		email: null,
		firstName: 'Dora',
		lastName: 'Beispiel',
	});
	await insertMember(c.db, '5', { birthDate: '1986-12-06', firstName: 'Emil', lastName: 'Probe' });
	await c.db.insert(contactBounces).values({
		contactKey: 'nr:5',
		email: 'mitglied-5@example.org',
		kind: 'member',
		source: 'graph',
	});
	await insertMember(c.db, '6', { birthDate: '1986-12-06', firstName: 'Bernd', lastName: 'Probe' });
	// Today, the Monday after the week, and an anniversary the rule does not name.
	await insertMember(c.db, '7', { birthDate: '1986-11-29', firstName: 'Heute' });
	await insertMember(c.db, '8', { birthDate: '1986-12-07', firstName: 'Danach' });
	await insertMember(c.db, '9', { birthDate: '1987-12-01', firstName: 'Ohne' });
	return c;
}

/**
 * The activity log entries of the previews.
 *
 * @param db The database.
 * @returns The entries.
 */
async function previewEntries(db: Db): Promise<(typeof auditLog.$inferSelect)[]> {
	return db.select().from(auditLog).where(eq(auditLog.action, 'date_rules.preview_sent'));
}

/**
 * The keys of the preview markers.
 *
 * @param db The database.
 * @returns The keys, in order.
 */
async function markerKeys(db: Db): Promise<string[]> {
	const rows = await db
		.select({ key: systemState.key })
		.from(systemState)
		.where(like(systemState.key, 'date_rule_preview:%'))
		.orderBy(systemState.key);
	return rows.map(({ key }) => key);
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

/**
 * A coming mail of the preview.
 *
 * @param day The day.
 * @param name The member's name.
 * @param more The years, and what differs from a coming birthday.
 * @returns The mail.
 */
function item(day: string, name: string, more: Partial<PreviewItem> = {}): PreviewItem {
	return {
		day,
		name,
		occasionName: 'Geburtstage',
		reason: null,
		state: 'coming',
		years: 40,
		...more,
	};
}

/** The paragraphs of Eva's preview of the club of `setUpWeek`. */
const EVA_PARAGRAPHS = [
	'Hallo Eva,',
	'im Bereich „Mitglieder“ gehen in der kommenden Woche (30.11.2026 bis 06.12.2026) diese automatischen Mails raus:',
	'Montag, 30. November 2026\nAnna Beispiel – Geburtstage, 30 Jahre\nErika Muster – Geburtstage, 40 Jahre',
	'Mittwoch, 2. Dezember 2026\nClara Test – Geburtstage, 50 Jahre (gestoppt)',
	'Sonntag, 6. Dezember 2026\nBernd Probe – Geburtstage, 40 Jahre',
	[
		'Bitte anders gratulieren – diese Mitglieder bekommen keine Mail, weil ihre E-Mail-Adresse fehlt oder nicht funktioniert:',
		'Dora Beispiel – Geburtstage am 03.12.2026, 40 Jahre: keine E-Mail-Adresse',
		'Emil Probe – Geburtstage am 06.12.2026, 40 Jahre: E-Mail-Adresse als ungültig markiert',
	].join('\n'),
];

describe(previewMail, () => {
	it('lists the mails by day, marks the stopped ones and names the cases without address', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			link: LINK,
			locale: 'de',
			mails: [
				item('2026-11-30', 'Anna Beispiel', { occasionName: 'Eintritte', years: 1 }),
				item('2026-11-30', 'Erika Muster'),
				item('2026-12-01', 'Emil Probe', { reason: 'invalidEmail', state: 'noAddress' }),
				item('2026-12-02', 'Clara Test', { state: 'stopped', years: 50 }),
				item('2026-12-03', 'Dora Beispiel', { reason: 'noEmail', state: 'noAddress' }),
				item('2026-12-04', 'Fritz Probe', { reason: 'rejected', state: 'noAddress' }),
			],
			name: 'Eva',
			stale: false,
			week: WEEK,
		});
		expect(mail).toStrictEqual({
			content: {
				button: { label: 'Zur Startseite', url: LINK },
				heading: 'Die automatischen Mails der kommenden Woche',
				paragraphs: [
					'Hallo Eva,',
					'im Bereich „Mitglieder“ gehen in der kommenden Woche (30.11.2026 bis 06.12.2026) diese automatischen Mails raus:',
					'Montag, 30. November 2026\nAnna Beispiel – Eintritte, 1 Jahr\nErika Muster – Geburtstage, 40 Jahre',
					'Mittwoch, 2. Dezember 2026\nClara Test – Geburtstage, 50 Jahre (gestoppt)',
					[
						'Bitte anders gratulieren – diese Mitglieder bekommen keine Mail, weil ihre E-Mail-Adresse fehlt oder nicht funktioniert:',
						'Emil Probe – Geburtstage am 01.12.2026, 40 Jahre: E-Mail-Adresse als ungültig markiert',
						'Dora Beispiel – Geburtstage am 03.12.2026, 40 Jahre: keine E-Mail-Adresse',
						'Fritz Probe – Geburtstage am 04.12.2026, 40 Jahre: E-Mail-Adresse vom Anbieter abgelehnt',
					].join('\n'),
				],
			},
			subject: 'Vorschau: automatische Mails der kommenden Woche in „Mitglieder“',
		});
	});

	it('speaks English to an English recipient and greets the notice address without a name', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			link: LINK,
			locale: 'en',
			mails: [
				item('2026-11-30', 'Erika Muster', { state: 'sent', years: 1 }),
				item('2026-12-02', 'Clara Test', { state: 'notSent' }),
				item('2026-12-03', 'Dora Beispiel', { reason: 'noEmail', state: 'noAddress' }),
			],
			name: '',
			stale: true,
			week: WEEK,
		});
		expect(mail).toStrictEqual({
			content: {
				button: { label: 'Open the start page', url: LINK },
				heading: 'The coming week’s automatic mails',
				paragraphs: [
					'Hello,',
					'these automatic mails go out in the area “Mitglieder” in the coming week (Nov 30, 2026 to Dec 6, 2026):',
					'Note: the last member import is older than the set period. The list may be out of date; please upload a current export.',
					'Monday, November 30, 2026\nErika Muster – Geburtstage, 1 year (already sent)',
					'Wednesday, December 2, 2026\nClara Test – Geburtstage, 40 years (not sent)',
					[
						'Please congratulate another way – these members get no mail because their e-mail address is missing or does not work:',
						'Dora Beispiel – Geburtstage on Dec 3, 2026, 40 years: no e-mail address',
					].join('\n'),
				],
			},
			subject: 'Preview: the coming week’s automatic mails in “Mitglieder”',
		});
	});

	it('says so when only cases without address are coming', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			link: LINK,
			locale: 'de',
			mails: [item('2026-12-03', 'Dora Beispiel', { reason: 'noEmail', state: 'noAddress' })],
			name: 'Eva',
			stale: false,
			week: WEEK,
		});
		expect(mail.content.paragraphs.slice(1, 2)).toStrictEqual([
			'im Bereich „Mitglieder“ geht in der kommenden Woche (30.11.2026 bis 06.12.2026) keine automatische Mail raus.',
		]);
		expect(mail.content.paragraphs).toHaveLength(3);
	});

	it('names the field problem instead of a list, without years', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			link: LINK,
			locale: 'de',
			mails: { problem: 'field' },
			name: 'Eva',
			stale: false,
			week: WEEK,
		});
		expect(mail.content.paragraphs).toStrictEqual([
			'Hallo Eva,',
			'der Bereich „Mitglieder“ sieht das Datumsfeld seiner Datumsregeln nicht mehr. Bis ein Admin das ändert, gehen dort keine automatischen Mails raus, und diese Vorschau kann keine nennen.',
		]);
	});
});

describe(sendSundayPreviews, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('mails the week to each responsible of the area on Sunday from 08:00, in their language', async () => {
		const c = await setUpWeek();
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, SUNDAY), mailer);
		const subject = 'Vorschau: automatische Mails der kommenden Woche in „Mitglieder“';
		expect(addressees(mailer.sent)).toStrictEqual([
			`eva@example.org de ${subject}`,
			'zoe@example.org en Preview: the coming week’s automatic mails in “Mitglieder”',
			`hinweise@example.org de ${subject}`,
		]);
		const [eva, zoe, notice] = mailer.sent;
		expect(eva?.content).toStrictEqual({
			button: { label: 'Zur Startseite', url: LINK },
			heading: 'Die automatischen Mails der kommenden Woche',
			paragraphs: EVA_PARAGRAPHS,
		});
		expect(zoe?.content.paragraphs[2]).toBe(
			'Monday, November 30, 2026\nAnna Beispiel – Geburtstage, 30 years\nErika Muster – Geburtstage, 40 years',
		);
		expect(notice?.content.paragraphs).toStrictEqual(['Hallo,', ...EVA_PARAGRAPHS.slice(1)]);
	});

	it('marks the Sunday with the cases it named and logs the numbers only', async () => {
		const c = await setUpWeek();
		// A switched-off occasion and an area without occasions get no preview.
		await dateRuleOccasion(c, 'Ausgeschaltet', { activeSince: null });
		await sendSundayPreviews(tickAt(c.db, SUNDAY), new CapturingMailer());
		const key = previewMarkerKey(c.membersAreaId, SUNDAY_DAY);
		await expect(markerKeys(c.db)).resolves.toStrictEqual([key]);
		await expect(getState<PreviewMarker>(c.db, key)).resolves.toStrictEqual({
			named: [`${c.occasion.id}|nr:4|2026`, `${c.occasion.id}|nr:5|2026`],
		});
		const entries = await previewEntries(c.db);
		expect(entries).toMatchObject([
			{
				actorUserId: null,
				details: { failed: 0, mails: 4, otherwise: 2, sent: 3 },
				target: `area:${c.membersAreaId}`,
			},
		]);
		expect(JSON.stringify(entries)).not.toMatch(/Erika|Dora|Emil|Clara|Beispiel|@/u);
	});

	it('sends the preview once a Sunday', async () => {
		const c = await setUpWeek();
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, SUNDAY), mailer);
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, 7 * 60)), mailer);
		expect(mailer.sent).toHaveLength(3);
		await expect(previewEntries(c.db)).resolves.toHaveLength(1);
	});

	it('sends nothing before 08:00 and nothing on Monday', async () => {
		const c = await setUpWeek();
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, -15)), mailer);
		// The Sunday passed without a tick: no catching up on Monday.
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, 24 * 60)), mailer);
		expect(mailer.sent).toStrictEqual([]);
		await expect(markerKeys(c.db)).resolves.toStrictEqual([]);
	});

	it('marks a week without mails and sends nothing', async () => {
		const c = await setUpDateRuleClub();
		await responsible(c.db, c.membersAreaId, {
			email: 'eva@example.org',
			locale: 'de',
			name: 'Eva',
		});
		await insertMember(c.db, '1', { birthDate: '1987-12-01' });
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, SUNDAY), mailer);
		expect(mailer.sent).toStrictEqual([]);
		const key = previewMarkerKey(c.membersAreaId, SUNDAY_DAY);
		await expect(getState<PreviewMarker>(c.db, key)).resolves.toStrictEqual({ named: [] });
		await expect(previewEntries(c.db)).resolves.toStrictEqual([]);
	});

	it('warns about old member data', async () => {
		const c = await setUpWeek();
		await recordConfirmedImport(c.db, 'member', {
			at: new Date(SUNDAY.getTime() - 10 * 7 * 24 * HOUR_MS),
			mapping: null,
		});
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, SUNDAY), mailer);
		expect(mailer.sent[0]?.content.paragraphs.slice(1, 3)).toStrictEqual([
			EVA_PARAGRAPHS[1],
			'Achtung: Der letzte Mitglieder-Import ist älter als die eingestellte Frist. Die Liste kann veraltet sein; bitte lade einen aktuellen Export hoch.',
		]);
	});

	it('gives the marker back without a system sender and tries again an hour later', async () => {
		const c = await setUpWeek();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const ctx = tickAt(c.db, SUNDAY);
		// The real mailer: no system sender and no SMTP in the tests.
		await sendSundayPreviews(ctx, tickMailer(ctx));
		// Logged by code, never with an address.
		expect(errors.mock.calls).toStrictEqual(
			Array.from({ length: 3 }, () => [
				'date rule preview mail failed',
				'MailerNotConfiguredError',
			]),
		);
		const givenBack = { entries: await previewEntries(c.db), markers: await markerKeys(c.db) };
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, 30)), mailer);
		const withinTheHour = mailer.sent.length;
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, 60)), mailer);
		expect({ givenBack, withinTheHour }).toStrictEqual({
			givenBack: { entries: [], markers: [] },
			withinTheHour: 0,
		});
		const entries = await previewEntries(c.db);
		const markers = await markerKeys(c.db);
		expect({
			entries: entries.length,
			markers: markers.length,
			sent: mailer.sent.length,
		}).toStrictEqual({ entries: 1, markers: 1, sent: 3 });
	});

	it('gives the marker back when the activity log fails', async () => {
		const c = await setUpWeek();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const breaking = new CapturingMailer();
		breaking.send = async () => {
			// The log is gone by the time the preview is written.
			await c.db.execute(sql`alter table if exists audit_log rename to audit_log_gone`);
		};
		await expect(sendSundayPreviews(tickAt(c.db, SUNDAY), breaking)).rejects.toThrow(
			AggregateError,
		);
		await expect(markerKeys(c.db)).resolves.toStrictEqual([]);
		// Logged by the area's id and the codes only (42P01: the table is gone).
		expect(errors.mock.calls).toStrictEqual([
			['date rule preview failed', c.membersAreaId, 'Error (cause: 42P01)'],
		]);
		await c.db.execute(sql`alter table audit_log_gone rename to audit_log`);
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, minutesAfter(SUNDAY, 5)), mailer);
		const entries = await previewEntries(c.db);
		expect({ entries: entries.length, sent: mailer.sent.length }).toStrictEqual({
			entries: 1,
			sent: 3,
		});
	});

	it('names the field problem instead of the years when the area no longer sees the field', async () => {
		const c = await setUpWeek();
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		const mailer = new CapturingMailer();
		await sendSundayPreviews(tickAt(c.db, SUNDAY), mailer);
		expect(mailer.sent).toHaveLength(3);
		const text = JSON.stringify(mailer.sent.map(({ content }) => content));
		expect(text).not.toMatch(/Jahre|years|Erika|Dora/u);
		expect(mailer.sent[0]?.content.paragraphs[1]).toContain('sieht das Datumsfeld');
		const key = previewMarkerKey(c.membersAreaId, SUNDAY_DAY);
		await expect(getState<PreviewMarker>(c.db, key)).resolves.toStrictEqual({ named: [] });
		await expect(previewEntries(c.db)).resolves.toMatchObject([
			{ details: { mails: 0, otherwise: 0, problem: 'field', sent: 3 } },
		]);
	});
});
