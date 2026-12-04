import { describe, expect, it } from 'vite-plus/test';

import type { PreviewItem } from './preview-content';
import { previewMail } from './preview-content';

/** The week a preview of Sunday 2026-11-29 lists: Monday to Sunday. */
const WEEK = { days: 7, from: '2026-11-30' } as const;
const LINK = 'https://bote.example.org/';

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
		noticeName: { name },
		occasionName: 'Geburtstage',
		reason: null,
		state: 'coming',
		years: 40,
		...more,
	};
}

describe(previewMail, () => {
	it('lists the mails by day, marks the stopped ones and names the cases without address', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			hidden: [],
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
			hidden: [],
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

	it('names a member without a name by the member number, never by the address (ruling R27)', () => {
		const nameless = { noticeName: { memberNumber: '7' } } as const;
		const input = {
			areaName: 'Mitglieder',
			hidden: [],
			link: LINK,
			mails: [
				item('2026-11-30', '', nameless),
				item('2026-12-03', '', { ...nameless, reason: 'noEmail', state: 'noAddress' }),
			],
			name: 'Eva',
			stale: false,
			week: WEEK,
		} as const;

		expect(previewMail({ ...input, locale: 'de' }).content.paragraphs.slice(2)).toStrictEqual([
			'Montag, 30. November 2026\nMitglied 7 – Geburtstage, 40 Jahre',
			[
				'Bitte anders gratulieren – diese Mitglieder bekommen keine Mail, weil ihre E-Mail-Adresse fehlt oder nicht funktioniert:',
				'Mitglied 7 – Geburtstage am 03.12.2026, 40 Jahre: keine E-Mail-Adresse',
			].join('\n'),
		]);
		expect(previewMail({ ...input, locale: 'en' }).content.paragraphs[2]).toBe(
			'Monday, November 30, 2026\nMember 7 – Geburtstage, 40 years',
		);
	});

	it('says so when only cases without address are coming', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			hidden: [],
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

	it('names the occasions whose field the area no longer sees and lists the others (ruling R25)', () => {
		const mail = previewMail({
			areaName: 'Mitglieder',
			hidden: ['Geburtstage', 'Jubiläen'],
			link: LINK,
			locale: 'de',
			mails: [item('2026-11-30', 'Anna Beispiel', { occasionName: 'Eintritte', years: 25 })],
			name: 'Eva',
			stale: false,
			week: WEEK,
		});

		expect(mail.content.paragraphs).toStrictEqual([
			'Hallo Eva,',
			'im Bereich „Mitglieder“ gehen in der kommenden Woche (30.11.2026 bis 06.12.2026) diese automatischen Mails raus:',
			'Montag, 30. November 2026\nAnna Beispiel – Eintritte, 25 Jahre',
			'Die Mails von „Geburtstage“, „Jubiläen“ nennt diese Vorschau nicht, weil der Bereich das Datumsfeld ihrer Regel nicht mehr sieht. Ein Admin kann das in den Kontakt-Einstellungen ändern.',
		]);
	});

	it('claims no week without mails while it cannot list an occasion, in either language', () => {
		const input = {
			areaName: 'Mitglieder',
			hidden: ['Geburtstage'],
			link: LINK,
			mails: [],
			name: 'Eva',
			stale: false,
			week: WEEK,
		} as const;

		expect(previewMail({ ...input, locale: 'de' }).content.paragraphs).toStrictEqual([
			'Hallo Eva,',
			'im Bereich „Mitglieder“ nennt diese Vorschau für die kommende Woche (30.11.2026 bis 06.12.2026) keine automatische Mail.',
			'Die Mails von „Geburtstage“ nennt diese Vorschau nicht, weil der Bereich das Datumsfeld ihrer Regel nicht mehr sieht. Ein Admin kann das in den Kontakt-Einstellungen ändern.',
		]);
		expect(previewMail({ ...input, locale: 'en' }).content.paragraphs).toStrictEqual([
			'Hello Eva,',
			'this preview lists no automatic mail of the area “Mitglieder” for the coming week (Nov 30, 2026 to Dec 6, 2026).',
			'This preview does not list the mails of “Geburtstage” because the area no longer sees the date field of their rule. An admin can change that in the contact settings.',
		]);
	});
});
