import { describe, expect, it } from 'vite-plus/test';

import { formatClubDateTime } from '@/components/sending/schedule';

import {
	ageText,
	areaSendingLines,
	importLines,
	lastRunText,
	outboxLines,
	problemText,
	reasonText,
	tickDisturbanceText,
} from './dashboard-texts';

const NOW = new Date('2026-12-01T10:00:00Z');
const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_MINUTES = 1440;

/**
 * An instant before `NOW`, or after it for a negative number.
 *
 * @param minutes How many minutes before.
 * @returns The instant.
 */
function minutesAgo(minutes: number): Date {
	return new Date(NOW.getTime() - minutes * MINUTE_MS);
}

/**
 * The imports with a member freshness and no partner import.
 *
 * @param members The freshness of the member data.
 * @returns The imports.
 */
function importsOf(
	members: Readonly<{ lastImportAt: Date | null; stale: boolean; weeks: number }>,
): Parameters<typeof importLines>[0] {
	return { members, partners: { lastImportAt: null } };
}

describe(ageText, () => {
	it('says never without a time, and for a time it cannot read', () => {
		expect(ageText(null, NOW, 'de')).toBe('noch nie');
		expect(ageText(null, NOW, 'en')).toBe('never');
		expect(ageText(new Date('not a date'), NOW, 'de')).toBe('noch nie');
	});

	it('says just now within the first minute, and for a time ahead', () => {
		const before = minutesAgo(0.5);
		const ahead = minutesAgo(-0.5);

		expect(ageText(before, NOW, 'de')).toBe('gerade eben');
		expect(ageText(ahead, NOW, 'en')).toBe('just now');
	});

	it('counts minutes, hours and days in German', () => {
		const ages = [
			1,
			5,
			HOUR_MINUTES - 1,
			HOUR_MINUTES,
			DAY_MINUTES - 1,
			DAY_MINUTES,
			3 * DAY_MINUTES + HOUR_MINUTES,
		];

		expect(ages.map((minutes) => ageText(minutesAgo(minutes), NOW, 'de'))).toStrictEqual([
			'vor 1 Minute',
			'vor 5 Minuten',
			'vor 59 Minuten',
			'vor 1 Stunde',
			'vor 23 Stunden',
			'vor 1 Tag',
			'vor 3 Tagen',
		]);
	});

	it('counts minutes, hours and days in English', () => {
		const ages = [1, 5, HOUR_MINUTES, 2 * HOUR_MINUTES, DAY_MINUTES, 3 * DAY_MINUTES];

		expect(ages.map((minutes) => ageText(minutesAgo(minutes), NOW, 'en'))).toStrictEqual([
			'1 minute ago',
			'5 minutes ago',
			'1 hour ago',
			'2 hours ago',
			'1 day ago',
			'3 days ago',
		]);
	});
});

describe(lastRunText, () => {
	it('names the age and the instant of the last run', () => {
		const at = minutesAgo(5);
		const lastTick = { at: at.toISOString(), failedSteps: [], stale: false };

		expect(lastRunText(lastTick, NOW, 'de')).toBe(
			`Letzter Lauf: vor 5 Minuten (${formatClubDateTime(at, 'de')})`,
		);
		expect(lastRunText(lastTick, NOW, 'en')).toBe(
			`Last run: 5 minutes ago (${formatClubDateTime(at, 'en')})`,
		);
	});

	it('says never before the first run', () => {
		const lastTick = { at: null, failedSteps: [], stale: true };

		expect(lastRunText(lastTick, NOW, 'de')).toBe('Letzter Lauf: noch nie');
		expect(lastRunText(lastTick, NOW, 'en')).toBe('Last run: never');
	});
});

describe(tickDisturbanceText, () => {
	it('says nothing while the runs come', () => {
		const lastTick = { at: minutesAgo(5).toISOString(), failedSteps: [], stale: false };

		expect(tickDisturbanceText(lastTick, 'de')).toBeNull();
	});

	it('calls an old last run a disturbance', () => {
		const lastTick = {
			at: minutesAgo(2 * HOUR_MINUTES).toISOString(),
			failedSteps: [],
			stale: true,
		};

		expect(tickDisturbanceText(lastTick, 'de')).toBe(
			'Störung: Der letzte Lauf ist länger als eine Stunde her. Automatische Mails und der Postausgang warten, bis die Zeitsteuerung wieder läuft.',
		);
		expect(tickDisturbanceText(lastTick, 'en')).toBe(
			'Disturbance: the last run is more than an hour ago. Automatic mails and the outbox wait until the scheduler runs again.',
		);
	});

	it('calls a scheduler that never ran a disturbance', () => {
		const lastTick = { at: null, failedSteps: [], stale: true };

		expect(tickDisturbanceText(lastTick, 'de')).toBe(
			'Störung: Die Zeitsteuerung ist noch nie gelaufen. Automatische Mails und der Postausgang warten, bis sie läuft.',
		);
		expect(tickDisturbanceText(lastTick, 'en')).toBe(
			'Disturbance: the scheduler has never run. Automatic mails and the outbox wait until it runs.',
		);
	});
});

describe(problemText, () => {
	const problems = ['field', 'compile', 'missingBrand', 'senderNotReleased'] as const;

	it('names every problem of a day in German', () => {
		expect(problems.map((problem) => problemText(problem, 'de'))).toStrictEqual([
			'Der Bereich sieht das Datumsfeld der Regel nicht mehr. Ein Admin kann das in den Kontakt-Einstellungen ändern.',
			'Die Vorlage lässt sich nicht zusammensetzen. Bitte prüfe sie im Editor.',
			'Im CD fehlt ein Pflichtwert, den die Vorlage braucht. Ein Admin kann ihn auf der Seite „CD“ eintragen.',
			'Der Absender ist für den Bereich nicht mehr freigegeben.',
		]);
	});

	it('names every problem of a day in English', () => {
		expect(problems.map((problem) => problemText(problem, 'en'))).toStrictEqual([
			'The area no longer sees the date field of the rule. An admin can change that in the contact settings.',
			'The template cannot be put together. Please check it in the editor.',
			'The brand lacks a required value the template needs. An admin can enter it on the “Brand” page.',
			'The sender is no longer released to the area.',
		]);
	});

	it('names a code it does not know', () => {
		expect(problemText('somethingNew', 'de')).toBe('Unbekanntes Problem (somethingNew).');
		expect(problemText('somethingNew', 'en')).toBe('Unknown problem (somethingNew).');
		expect(problemText('toString', 'en')).toBe('Unknown problem (toString).');
	});
});

describe(reasonText, () => {
	const reasons = ['noEmail', 'invalidEmail', 'rejected', 'bounced'] as const;

	it('names every reason in German', () => {
		expect(reasons.map((reason) => reasonText(reason, 'de'))).toStrictEqual([
			'Keine E-Mail-Adresse',
			'E-Mail-Adresse als ungültig markiert',
			'E-Mail-Adresse vom Anbieter abgelehnt',
			'Mail kam als unzustellbar zurück',
		]);
	});

	it('names every reason in English', () => {
		expect(reasons.map((reason) => reasonText(reason, 'en'))).toStrictEqual([
			'No e-mail address',
			'E-mail address marked invalid',
			'E-mail address refused by the provider',
			'The mail came back as undeliverable',
		]);
	});
});

describe(importLines, () => {
	it('says when nothing was imported yet', () => {
		const imports = importsOf({ lastImportAt: null, stale: false, weeks: 8 });

		expect(importLines(imports, NOW, 'de')).toStrictEqual([
			{ id: 'members', label: 'Mitglieder', value: 'Es wurden noch keine Mitglieder importiert.' },
			{ id: 'partners', label: 'Partner', value: 'noch nie' },
		]);
		expect(importLines(imports, NOW, 'en').map(({ value }) => value)).toStrictEqual([
			'No members have been imported yet.',
			'never',
		]);
	});

	it('names the age of the last member import and its limit', () => {
		const imports = importsOf({
			lastImportAt: minutesAgo(3 * DAY_MINUTES),
			stale: false,
			weeks: 8,
		});

		expect(importLines(imports, NOW, 'de')[0]?.value).toBe('vor 3 Tagen (Frist: 8 Wochen)');
		expect(importLines(imports, NOW, 'en')[0]?.value).toBe('3 days ago (limit: 8 weeks)');
	});

	it('says when the last member import is older than its limit', () => {
		const imports = importsOf({
			lastImportAt: minutesAgo(70 * DAY_MINUTES),
			stale: true,
			weeks: 8,
		});

		expect(importLines(imports, NOW, 'de')[0]?.value).toBe(
			'vor 70 Tagen – älter als die Frist von 8 Wochen',
		);
		expect(importLines(imports, NOW, 'en')[0]?.value).toBe(
			'70 days ago – older than the limit of 8 weeks',
		);
	});

	it('names the age of the last partner import', () => {
		const imports = {
			members: { lastImportAt: null, stale: false, weeks: 8 },
			partners: { lastImportAt: minutesAgo(2 * DAY_MINUTES).toISOString() },
		};

		expect(importLines(imports, NOW, 'de')[1]).toStrictEqual({
			id: 'partners',
			label: 'Partner',
			value: 'vor 2 Tagen',
		});
		expect(importLines(imports, NOW, 'en')[1]?.label).toBe('Partners');
		expect(importLines(imports, NOW, 'en')[1]?.value).toBe('2 days ago');
	});
});

describe(outboxLines, () => {
	const outbox = { bounced30d: 6, due: 2, failed: 5, planned: 3, sending: 1, uncertain: 4 };

	it('lists the numbers of the outbox in German', () => {
		expect(outboxLines(outbox, 'de')).toStrictEqual([
			{ id: 'planned', label: 'Geplant', value: '3, davon fällig: 2' },
			{ id: 'sending', label: 'In Versand', value: '1' },
			{ id: 'uncertain', label: 'Unklar', value: '4' },
			{ id: 'failed', label: 'Fehlgeschlagen', value: '5' },
			{ id: 'bounced', label: 'Zurückgewiesen (letzte 30 Tage)', value: '6' },
		]);
	});

	it('lists the numbers of the outbox in English', () => {
		expect(outboxLines(outbox, 'en').map(({ label, value }) => `${label}: ${value}`)).toStrictEqual(
			[
				'Planned: 3, of which due: 2',
				'Sending: 1',
				'Uncertain: 4',
				'Failed: 5',
				'Bounced (last 30 days): 6',
			],
		);
	});
});

describe(areaSendingLines, () => {
	it('lists the numbers of an area in both languages', () => {
		const sending = { bounces: 3, failed: 2, uncertain: 1 };

		expect(areaSendingLines(sending, 'de')).toStrictEqual([
			{ id: 'uncertain', label: 'Unklare Einträge', value: '1' },
			{ id: 'failed', label: 'Fehlgeschlagene Einträge', value: '2' },
			{ id: 'bounces', label: 'Rückläufer-Markierungen', value: '3' },
		]);
		expect(
			areaSendingLines(sending, 'en').map(({ label, value }) => `${label}: ${value}`),
		).toStrictEqual(['Uncertain entries: 1', 'Failed entries: 2', 'Bounce marks: 3']);
	});
});
