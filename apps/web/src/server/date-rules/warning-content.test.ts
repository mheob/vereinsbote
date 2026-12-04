import { describe, expect, it } from 'vite-plus/test';

import { addressWarningMail, missedWarningMail, problemWarningMail } from './warning-content';

const LINK = 'https://bote.example.org/';

describe(problemWarningMail, () => {
	it('names the occasion, the day and the reason, with a button to the start page', () => {
		const mail = problemWarningMail({
			areaName: 'Mitglieder',
			day: '2026-12-03',
			link: LINK,
			locale: 'de',
			name: 'Eva',
			occasionName: 'Geburtstage',
			problem: 'compile',
		});

		expect(mail).toStrictEqual({
			content: {
				button: { label: 'Zur Startseite', url: LINK },
				heading: 'Ein Anlass konnte nicht verschickt werden',
				paragraphs: [
					'Hallo Eva,',
					'der Anlass „Geburtstage“ im Bereich „Mitglieder“ konnte seine Mails vom 03.12.2026 nicht verschicken: Die Vorlage lässt sich nicht zusammensetzen. Bitte prüfe sie im Editor.',
					'Sobald das behoben ist, holt die Zeitsteuerung den Tag nach – bis zu 3 Tage später.',
				],
			},
			subject: 'Der Anlass „Geburtstage“ konnte nicht verschickt werden',
		});
	});

	it.each([
		['field', 'Kontakt-Einstellungen'],
		['missingBrand', 'Seite „CD“'],
		['senderNotReleased', 'nicht mehr freigegeben'],
		['somethingNew', 'unbekannter Fehler'],
	])('explains %s', (problem, text) => {
		const mail = problemWarningMail({
			areaName: 'Mitglieder',
			day: '2026-12-03',
			link: LINK,
			locale: 'de',
			name: '',
			occasionName: 'Geburtstage',
			problem,
		});

		expect(mail.content.paragraphs[0]).toBe('Hallo,');
		expect(mail.content.paragraphs[1]).toContain(text);
	});

	it('speaks English', () => {
		const mail = problemWarningMail({
			areaName: 'Mitglieder',
			day: '2026-12-03',
			link: LINK,
			locale: 'en',
			name: 'Zoe',
			occasionName: 'Geburtstage',
			problem: 'missingBrand',
		});

		expect(mail.subject).toBe('The occasion “Geburtstage” could not be sent');
		expect(mail.content.paragraphs.slice(0, 2)).toStrictEqual([
			'Hello Zoe,',
			'the occasion “Geburtstage” in the area “Mitglieder” could not send its mails of Dec 3, 2026: the brand lacks a required value the template needs. An admin can enter it on the “Brand” page.',
		]);
	});
});

describe(missedWarningMail, () => {
	it('names one missed day and the members it concerns', () => {
		const mail = missedWarningMail({
			areaName: 'Mitglieder',
			days: ['2026-11-25'],
			link: LINK,
			locale: 'de',
			members: 2,
			name: 'Eva',
			occasionName: 'Geburtstage',
		});

		expect(mail).toStrictEqual({
			content: {
				button: { label: 'Zur Startseite', url: LINK },
				heading: 'Automatische Mails verpasst',
				paragraphs: [
					'Hallo Eva,',
					'der Anlass „Geburtstage“ im Bereich „Mitglieder“ hat seine Mails vom 25.11.2026 nicht verschickt, und die Zeit zum Nachholen ist vorbei.',
					'2 Mitglieder haben deshalb keine Mail bekommen. Die Startseite zeigt, wen es betrifft.',
				],
			},
			subject: 'Automatische Mails von „Geburtstage“ verpasst',
		});
	});

	it('names several days by their number, the first and the last', () => {
		const mail = missedWarningMail({
			areaName: 'Mitglieder',
			days: ['2026-11-20', '2026-11-22', '2026-11-25'],
			link: LINK,
			locale: 'de',
			members: 1,
			name: 'Eva',
			occasionName: 'Geburtstage',
		});

		expect(mail.content.paragraphs.slice(1)).toStrictEqual([
			'der Anlass „Geburtstage“ im Bereich „Mitglieder“ hat seine Mails an 3 Tagen zwischen dem 20.11.2026 und dem 25.11.2026 nicht verschickt, und die Zeit zum Nachholen ist vorbei.',
			'1 Mitglied hat deshalb keine Mail bekommen. Die Startseite zeigt, wen es betrifft.',
		]);
	});

	it('gives no number when the area no longer sees the field', () => {
		const mail = missedWarningMail({
			areaName: 'Mitglieder',
			days: ['2026-11-25'],
			link: LINK,
			locale: 'de',
			members: null,
			name: 'Eva',
			occasionName: 'Geburtstage',
		});

		expect(mail.content.paragraphs[2]).toBe(
			'Der Bereich sieht das Datumsfeld des Anlasses nicht mehr; deshalb nennt diese Mail keine Zahl.',
		);
	});

	it('speaks English', () => {
		const mail = missedWarningMail({
			areaName: 'Mitglieder',
			days: ['2026-11-20', '2026-11-25'],
			link: LINK,
			locale: 'en',
			members: 3,
			name: 'Zoe',
			occasionName: 'Geburtstage',
		});

		expect(mail.subject).toBe('Automatic mails of “Geburtstage” missed');
		expect(mail.content.paragraphs.slice(1)).toStrictEqual([
			'the occasion “Geburtstage” in the area “Mitglieder” did not send its mails on 2 days between Nov 20, 2026 and Nov 25, 2026, and the time to catch them up has passed.',
			'3 members got no mail because of this. The start page shows whom it concerns.',
		]);
	});
});

describe(addressWarningMail, () => {
	it('lists each member with the occasion, the day and the reason', () => {
		const mail = addressWarningMail({
			areaName: 'Mitglieder',
			cases: [
				{
					day: '2026-12-03',
					noticeName: { name: 'Dora Beispiel' },
					occasionName: 'Geburtstage',
					reason: 'noEmail',
				},
				{
					day: '2026-12-03',
					noticeName: { name: 'Emil Probe' },
					occasionName: 'Geburtstage',
					reason: 'invalidEmail',
				},
				{
					day: '2026-12-04',
					noticeName: { name: 'Frida Muster' },
					occasionName: 'Jubiläen',
					reason: 'rejected',
				},
				// Without a name the member number, never the address (ruling R27).
				{
					day: '2026-12-04',
					noticeName: { memberNumber: '7' },
					occasionName: 'Jubiläen',
					reason: 'rejected',
				},
				{ day: '2026-12-04', noticeName: null, occasionName: 'Jubiläen', reason: 'bounced' },
			],
			link: LINK,
			locale: 'de',
			name: 'Eva',
		});

		expect(mail).toStrictEqual({
			content: {
				button: { label: 'Zur Startseite', url: LINK },
				heading: 'Bitte anders gratulieren',
				paragraphs: [
					'Hallo Eva,',
					'im Bereich „Mitglieder“ haben diese Mitglieder ihre automatische Mail nicht bekommen, weil ihre E-Mail-Adresse fehlt oder nicht funktioniert. Bitte gratuliere ihnen auf anderem Weg:',
					[
						'Dora Beispiel – Geburtstage am 03.12.2026: keine E-Mail-Adresse',
						'Emil Probe – Geburtstage am 03.12.2026: E-Mail-Adresse als ungültig markiert',
						'Frida Muster – Jubiläen am 04.12.2026: E-Mail-Adresse vom Anbieter abgelehnt',
						'Mitglied 7 – Jubiläen am 04.12.2026: E-Mail-Adresse vom Anbieter abgelehnt',
						'Gelöschtes Mitglied – Jubiläen am 04.12.2026: Mail kam als unzustellbar zurück',
					].join('\n'),
				],
			},
			subject: 'Bitte anders gratulieren: Mitglieder in „Mitglieder“ ohne Mail',
		});
	});

	it('speaks English', () => {
		const mail = addressWarningMail({
			areaName: 'Mitglieder',
			cases: [
				{
					day: '2026-12-03',
					noticeName: { name: 'Dora Beispiel' },
					occasionName: 'Geburtstage',
					reason: 'bounced',
				},
				{
					day: '2026-12-03',
					noticeName: { memberNumber: '7' },
					occasionName: 'Geburtstage',
					reason: 'noEmail',
				},
			],
			link: LINK,
			locale: 'en',
			name: '',
		});

		expect(mail.subject).toBe(
			'Please congratulate another way: members in “Mitglieder” without a mail',
		);
		expect(mail.content.paragraphs.slice(0, 1)).toStrictEqual(['Hello,']);
		expect(mail.content.paragraphs[2]).toBe(
			[
				'Dora Beispiel – Geburtstage on Dec 3, 2026: the mail came back as undeliverable',
				'Member 7 – Geburtstage on Dec 3, 2026: no e-mail address',
			].join('\n'),
		);
	});
});
