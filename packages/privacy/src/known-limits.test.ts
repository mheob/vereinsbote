import { describe, expect, it } from 'vite-plus/test';

import type { Paragraph, PrivacyDocument, PrivacyLocale, PrivacyProfile } from './index';
import { GENERIC_PROFILE, privacyDocuments } from './index';

/** A Vercel instance with Neon, Vercel Blob and a Graph connection, nothing else. */
const VERCEL: PrivacyProfile = {
	database: 'neon',
	fields: { member: ['Vorname'], partner: ['Firma'] },
	heartbeat: false,
	mail: ['graph'],
	microsoftLogin: false,
	platform: 'vercel',
	retention: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
	storage: 'vercelBlob',
};

const IMPORT = 'Import-Vorschau';
const MAILBOXES = 'Kopien verschickter Mails';
const LOGOS = 'Logos und Bilder in älteren Mails';
const EXPORT = 'Auskunft nach den Rechten der Person';

function knownLimits(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): PrivacyDocument {
	const document = privacyDocuments(profile, locale).find(({ id }) => id === 'knownLimits');
	if (document === undefined) throw new Error('No known limits document');
	return document;
}

function text(paragraph: Paragraph): string {
	return paragraph
		.map((inline) => (typeof inline === 'string' ? inline : `⟦${inline.gap}⟧`))
		.join('');
}

function headingsOf(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): string[] {
	return knownLimits(profile, locale).sections.map(({ heading }) => heading);
}

/**
 * The text of a section: its paragraphs, one per line.
 *
 * @param profile The profile.
 * @param heading The section's heading.
 * @returns The text.
 */
function sectionText(profile: PrivacyProfile, heading: string): string {
	const section = knownLimits(profile).sections.find((candidate) => candidate.heading === heading);
	if (section === undefined) throw new Error(`No section ${heading}`);
	return section.paragraphs.map((paragraph) => text(paragraph)).join('\n');
}

describe('the known limits', () => {
	it('names the import preview, the copies of sent mails, the logos and the export', () => {
		expect(headingsOf(VERCEL)).toStrictEqual([IMPORT, MAILBOXES, LOGOS, EXPORT]);
		expect(headingsOf(VERCEL, 'en')).toStrictEqual([
			'Import preview',
			'Copies of sent mails',
			'Logos and images in older mails',
			'Export by the rights of the person',
		]);
	});

	it('says that the import preview may confirm a guessed protected value', () => {
		expect(sectionText(GENERIC_PROFILE, IMPORT)).toMatch(
			/geschütztes Feld.*geratene[nr]? Wert.*ohnehin überschreiben/su,
		);
	});

	it('names the Sent Items folder for Graph and the archive copy for Resend', () => {
		const graph = sectionText(VERCEL, MAILBOXES);
		const resend = sectionText({ ...VERCEL, mail: ['resend'] }, MAILBOXES);

		expect([graph, resend]).toStrictEqual([
			expect.stringContaining('„Gesendete Elemente“'),
			expect.stringContaining('Archivpostfach'),
		]);
		expect(graph).not.toContain('Resend');
		expect(resend).not.toContain('Gesendete Elemente');
		expect(sectionText(GENERIC_PROFILE, MAILBOXES)).toMatch(/Gesendete Elemente.*Archivpostfach/su);
	});

	it('names the mailboxes of the recipients even without a connection', () => {
		const none = sectionText({ ...VERCEL, mail: [] }, MAILBOXES);

		expect(none).toContain('Postfächern der Empfänger');
		expect(none).not.toMatch(/Gesendete Elemente|Archivpostfach/u);
	});

	it('says that logos of older mails go with the send log', () => {
		expect(sectionText(VERCEL, LOGOS)).toMatch(/Frist des Versandprotokolls.*fehlendes Bild/su);
	});

	it('has no limit about logos without a file storage', () => {
		expect(headingsOf({ ...VERCEL, storage: 'none' })).toStrictEqual([IMPORT, MAILBOXES, EXPORT]);
		expect(headingsOf({ ...VERCEL, storage: null })).toContain(LOGOS);
	});

	it('states the limits of the export that the file names itself', () => {
		expect(sectionText(GENERIC_PROFILE, EXPORT)).toMatch(
			/nur, was die Person sehen darf.*„Nicht enthalten“.*vor einer Änderung der Mitglieds- oder Kundennummer oder der Adresse.*neu vergebene Mitgliedsnummer/su,
		);
	});
});
