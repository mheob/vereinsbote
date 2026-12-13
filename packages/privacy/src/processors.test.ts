import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

import type { Paragraph, PrivacyDocument, PrivacyLocale, PrivacyProfile } from './index';
import { GENERIC_PROFILE, privacyDocuments } from './index';

/** A row of the table as text, each gap written as `⟦…⟧`. */
interface Row {
	readonly provider: string;
	readonly purpose: string;
	readonly data: string;
	readonly location: string;
	readonly contract: string;
	readonly transfer: string;
}

/** A Vercel instance with Neon, Vercel Blob and a Graph connection, nothing else. */
const VERCEL: PrivacyProfile = {
	database: 'neon',
	errorMonitoring: false,
	fields: { member: ['Vorname', 'Geburtsdatum'], partner: ['Firma'] },
	heartbeat: false,
	mail: ['graph'],
	microsoftLogin: false,
	platform: 'vercel',
	retention: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
	storage: 'vercelBlob',
};

const CLOUDFLARE: PrivacyProfile = {
	...VERCEL,
	mail: ['resend'],
	platform: 'cloudflare',
	storage: 'r2',
};

const NODE: PrivacyProfile = {
	...VERCEL,
	database: 'postgres',
	mail: [],
	platform: 'node',
	storage: 's3',
};

const GAP = '⟦';

function processorsDocument(
	profile: PrivacyProfile,
	locale: PrivacyLocale = 'de',
): PrivacyDocument {
	const document = privacyDocuments(profile, locale).find(({ id }) => id === 'processors');
	if (document === undefined) throw new Error('No processors document');
	return document;
}

function text(paragraph: Paragraph): string {
	return paragraph
		.map((inline) => (typeof inline === 'string' ? inline : `${GAP}${inline.gap}⟧`))
		.join('');
}

/**
 * Reads a row of the table.
 *
 * @param cells The cells of the row.
 * @returns The texts of its six cells.
 */
function rowOf(cells: readonly Paragraph[]): Row {
	const [provider, purpose, data, location, contract, transfer, ...rest] = cells.map((cell) =>
		text(cell),
	);
	if (
		provider === undefined ||
		purpose === undefined ||
		data === undefined ||
		location === undefined ||
		contract === undefined ||
		transfer === undefined ||
		rest.length > 0
	) {
		throw new Error('A row without six cells');
	}
	return { contract, data, location, provider, purpose, transfer };
}

function rowsOf(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): Row[] {
	const table = processorsDocument(profile, locale).sections.find(
		(section) => section.table !== undefined,
	)?.table;
	if (table === undefined) throw new Error('No table');
	return table.rows.map((cells) => rowOf(cells));
}

function purposesOf(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): string[] {
	return rowsOf(profile, locale).map(({ purpose }) => purpose);
}

/**
 * Joins the texts of a table but the data, which names no provider.
 *
 * @param rows The rows.
 * @returns Their texts.
 */
function tableText(rows: readonly Row[]): string {
	return rows
		.map(({ contract, location, provider, purpose, transfer }) =>
			[provider, purpose, location, contract, transfer].join(' '),
		)
		.join('\n');
}

/**
 * The Sentry row of an instance that has error monitoring.
 *
 * @param locale The language.
 * @returns The row.
 */
function sentryRow(locale: PrivacyLocale): Row {
	const row = rowsOf({ ...VERCEL, errorMonitoring: true }, locale).find(({ provider }) =>
		provider.startsWith('Sentry'),
	);
	if (row === undefined) throw new Error('No Sentry row');
	return row;
}

function introText(locale: PrivacyLocale): string {
	return processorsDocument(GENERIC_PROFILE, locale)
		.intro.map((paragraph) => text(paragraph))
		.join(' ');
}

describe('the processors document', () => {
	it('lists Vercel, Neon and Microsoft for Vercel with Neon, Blob, Graph and Microsoft login', () => {
		const rows = rowsOf({ ...VERCEL, microsoftLogin: true });

		expect(rows.map(({ provider }) => provider)).toStrictEqual([
			expect.stringContaining('Vercel Inc.'),
			expect.stringContaining('Databricks, Inc.'),
			expect.stringContaining('Microsoft Corporation'),
		]);
		expect(rows.map(({ purpose }) => purpose)).toStrictEqual([
			'Hosting der App (Vercel Functions); Dateispeicher (Vercel Blob)',
			'Datenbank (Neon)',
			'Versand der Mails über Microsoft Graph (Exchange Online); Anmeldung der Benutzer über Microsoft Entra ID',
		]);
		expect(rows[2]?.location.match(/EU Data Boundary/gu)).toHaveLength(1);
		expect(tableText(rows)).not.toMatch(/Cloudflare|Resend/u);
	});

	it('lists Cloudflare for hosting and files, Neon and Resend for Cloudflare with R2 and Resend', () => {
		const rows = rowsOf(CLOUDFLARE);

		expect(rows.map(({ provider, purpose }) => [provider, purpose])).toStrictEqual([
			[
				expect.stringContaining('Cloudflare, Inc.'),
				'Hosting der App (Cloudflare Workers); Dateispeicher (Cloudflare R2)',
			],
			[expect.stringContaining('Databricks, Inc.'), 'Datenbank (Neon)'],
			[expect.stringContaining('Plus Five Five, Inc.'), 'Versand der Mails über Resend'],
		]);
		expect(rows[0]?.location).toContain('R2-Gerichtsbarkeit „eu“');
		expect(tableText(rows)).not.toMatch(/Vercel|Microsoft/u);
	});

	it('leaves hosting, database and the S3 provider as gaps on Node', () => {
		const rows = rowsOf(NODE);

		expect(rows.map(({ purpose }) => purpose)).toStrictEqual([
			'Hosting der App (Node/Docker)',
			'Datenbank (PostgreSQL)',
			'Dateispeicher (S3)',
		]);
		expect(
			rows.map(({ contract, location, provider, transfer }) =>
				[provider, location, contract, transfer].every((cell) => cell.startsWith(GAP)),
			),
		).toStrictEqual([true, true, true]);
		expect(tableText(rows)).not.toMatch(/Vercel|Cloudflare|Databricks|Microsoft|Resend/u);
	});

	it('has no row for a file storage without one', () => {
		expect(purposesOf({ ...NODE, storage: 'none' })).toStrictEqual([
			'Hosting der App (Node/Docker)',
			'Datenbank (PostgreSQL)',
		]);
	});

	it('names Microsoft for the sign-in alone when the mails go through Resend', () => {
		expect(purposesOf({ ...VERCEL, mail: ['resend'], microsoftLogin: true })).toStrictEqual([
			'Hosting der App (Vercel Functions); Dateispeicher (Vercel Blob)',
			'Datenbank (Neon)',
			'Anmeldung der Benutzer über Microsoft Entra ID',
			'Versand der Mails über Resend',
		]);
	});

	it('names Microsoft once with both purposes for Graph, Resend and Microsoft login', () => {
		expect(
			purposesOf({ ...VERCEL, mail: ['graph', 'resend'], microsoftLogin: true }).slice(2),
		).toStrictEqual([
			'Versand der Mails über Microsoft Graph (Exchange Online); Anmeldung der Benutzer über Microsoft Entra ID',
			'Versand der Mails über Resend',
		]);
	});

	it('names no Microsoft without Graph and without Microsoft login', () => {
		expect(tableText(rowsOf({ ...VERCEL, mail: [], microsoftLogin: false }))).not.toContain(
			'Microsoft',
		);
	});

	it('adds the heartbeat service as a gap only when a heartbeat URL is set', () => {
		const heartbeat = rowsOf({ ...VERCEL, heartbeat: true }).filter(({ purpose }) =>
			purpose.includes('Heartbeat'),
		);

		expect(
			heartbeat.map(({ contract, data, location, provider, purpose, transfer }) => [
				purpose,
				data,
				[provider, location, contract, transfer].every((cell) => cell.startsWith(GAP)),
			]),
		).toStrictEqual([
			[
				'Überwachung der Zeitsteuerung (Heartbeat-URL)',
				expect.stringContaining('keine Kontakt- oder Benutzerdaten'),
				true,
			],
		]);
		expect(purposesOf(VERCEL).join('\n')).not.toContain('Heartbeat');
	});

	it('adds the Sentry row after the heartbeat row only when error monitoring is set up', () => {
		const purposes = purposesOf({ ...VERCEL, errorMonitoring: true, heartbeat: true });

		expect(purposes.slice(-2)).toStrictEqual([
			'Überwachung der Zeitsteuerung (Heartbeat-URL)',
			'Fehlerüberwachung (Sentry)',
		]);
		expect(purposesOf({ ...VERCEL, errorMonitoring: true }).slice(-1)).toStrictEqual([
			'Fehlerüberwachung (Sentry)',
		]);
	});

	it('states the Sentry facts in German', () => {
		const row = sentryRow('de');

		expect(row.provider).toBe(
			'Sentry – Functional Software, Inc. d/b/a Sentry, 45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA',
		);
		expect(row.data).toBe(
			'Fehlerberichte ohne Kontakt- und Benutzerdaten: Fehlerart, Fehlercode, Stelle im Code (Datei, Funktion, Zeile), Routenmuster, Plattform, Version und Umgebung; die IP-Adresse des Servers. Meldungen aus dem Browser laufen über den Server, Sentry erhält keine IP-Adresse eines Benutzers oder Empfängers.',
		);
		expect(row.location).toBe(
			'EU-Datenregion Frankfurt (Deutschland), beim Anlegen der Organisation gewählt und nicht änderbar; die App nimmt nur DSNs dieser Region an. Laut Sentry liegen Benutzerkonten, Organisationseinstellungen, Projekt-Metadaten und DSN-Schlüssel unabhängig davon in den USA, und Sentry darf Daten in den USA verarbeiten',
		);
		expect(row.contract).toBe(
			'Data Processing Addendum von Sentry, Version 5.1.0 vom 29.05.2024, gilt ab der elektronischen Annahme; anzunehmen in den Organisationseinstellungen unter „Legal & Compliance“ von einem Mitglied mit der Rolle Owner oder Billing, laut Sentry für alle Tarife: https://sentry.io/legal/dpa/',
		);
		expect(row.transfer).toBe(
			'Zertifizierung nach dem EU-U.S. Data Privacy Framework (im Vertrag genannt); für Übermittlungen, die nicht darunter fallen, Standardvertragsklauseln der EU (Durchführungsbeschluss (EU) 2021/914), Module 2 und 3, im Vertrag geregelt',
		);
	});

	it('states the Sentry facts in English', () => {
		const row = sentryRow('en');

		expect(row.purpose).toBe('Error monitoring (Sentry)');
		expect(row.location).toBe(
			'EU data region Frankfurt (Germany), chosen when the organization was created and fixed; the app accepts only DSNs of this region. According to Sentry, user accounts, organization settings, project metadata and DSN keys are stored in the United States regardless, and Sentry may process data in the United States',
		);
		expect(row.contract).toBe(
			'Sentry\'s Data Processing Addendum, version 5.1.0 of 29 May 2024, effective from the electronic acceptance; to be accepted in the organization settings under "Legal & Compliance" by a member with the role Owner or Billing, for all plans according to Sentry: https://sentry.io/legal/dpa/',
		);
		expect(row.transfer).toBe(
			'Certification under the EU-U.S. Data Privacy Framework (named in the agreement); for transfers it does not cover, EU Standard Contractual Clauses (Implementing Decision (EU) 2021/914), Modules 2 and 3, set out in the agreement',
		);
		expect(row.provider).toBe(sentryRow('de').provider);
	});

	it('has no Sentry row without error monitoring and marks it as if used when unknown', () => {
		expect(purposesOf(VERCEL).join('\n')).not.toContain('Sentry');
		expect(purposesOf({ ...VERCEL, errorMonitoring: null })).toContain(
			'Fehlerüberwachung (Sentry), falls genutzt',
		);
		expect(purposesOf({ ...VERCEL, errorMonitoring: null }, 'en')).toContain(
			'Error monitoring (Sentry), if used',
		);
	});

	it('names every possible provider as if used in the generic profile', () => {
		const rows = rowsOf(GENERIC_PROFILE);

		expect(rows.map(({ provider }) => provider)).toStrictEqual([
			expect.stringContaining('Vercel Inc.'),
			expect.stringContaining('Cloudflare, Inc.'),
			expect.stringMatching(/^⟦/u),
			expect.stringContaining('Databricks, Inc.'),
			expect.stringMatching(/^⟦/u),
			expect.stringMatching(/^⟦/u),
			expect.stringContaining('Microsoft Corporation'),
			expect.stringContaining('Plus Five Five, Inc.'),
			expect.stringMatching(/^⟦/u),
			expect.stringContaining('Functional Software, Inc.'),
		]);
		expect(rows.map(({ purpose }) => purpose)).toStrictEqual([
			'Hosting der App (Vercel Functions), falls genutzt; Dateispeicher (Vercel Blob), falls genutzt',
			'Hosting der App (Cloudflare Workers), falls genutzt; Dateispeicher (Cloudflare R2), falls genutzt',
			'Hosting der App (Node/Docker), falls genutzt',
			'Datenbank (Neon), falls genutzt',
			'Datenbank (PostgreSQL), falls genutzt',
			'Dateispeicher (S3), falls genutzt',
			'Versand der Mails über Microsoft Graph (Exchange Online), falls genutzt; Anmeldung der Benutzer über Microsoft Entra ID, falls genutzt',
			'Versand der Mails über Resend, falls genutzt',
			'Überwachung der Zeitsteuerung (Heartbeat-URL), falls genutzt',
			'Fehlerüberwachung (Sentry), falls genutzt',
		]);
		expect(
			purposesOf(GENERIC_PROFILE, 'en').every((purpose) => purpose.endsWith(', if used')),
		).toBe(true);
		expect([introText('de'), introText('en')]).toStrictEqual([
			expect.stringContaining('„falls genutzt“'),
			expect.stringContaining('"if used"'),
		]);
	});

	it('marks only the unknown services as if used', () => {
		expect(purposesOf({ ...VERCEL, storage: null })).toStrictEqual([
			'Hosting der App (Vercel Functions); Dateispeicher (Vercel Blob), falls genutzt',
			'Dateispeicher (Cloudflare R2), falls genutzt',
			'Datenbank (Neon)',
			'Dateispeicher (S3), falls genutzt',
			'Versand der Mails über Microsoft Graph (Exchange Online)',
		]);
		expect(JSON.stringify(processorsDocument(VERCEL))).not.toContain('falls genutzt');
	});

	it('joins the purposes of a row in English with a lowercase start', () => {
		expect(purposesOf({ ...VERCEL, microsoftLogin: true }, 'en')).toStrictEqual([
			'Hosting the app (Vercel Functions); file storage (Vercel Blob)',
			'Database (Neon)',
			'Sending the mails through Microsoft Graph (Exchange Online); sign-in of the users through Microsoft Entra ID',
		]);
	});

	it('keeps acronyms and names at the start of a joined English text', () => {
		const cells = rowsOf(GENERIC_PROFILE, 'en').flatMap(
			({ contract, data, location, provider, purpose, transfer }) => [
				provider,
				purpose,
				data,
				location,
				contract,
				transfer,
			],
		);

		expect(rowsOf(CLOUDFLARE, 'en')[0]?.location).toContain(
			'its location is not fixed; EU: the bucket is in the R2 jurisdiction "eu"',
		);
		expect(cells.join('\n')).not.toMatch(
			/; (?:\p{Ll}[\p{Lu}\d]|cloudflare|microsoft|neon|postgre|resend|vercel)/u,
		);
	});

	it('says that the scheduled run on Cloudflare runs at no fixed location', async () => {
		const sources = await readFile(new URL('sources.md', import.meta.url), 'utf8');

		expect(rowsOf(CLOUDFLARE)[0]?.location).toMatch(
			/^Für Aufrufe das Rechenzentrum von Cloudflare, das der Anfrage am nächsten ist \(weltweites Netz\)\. Die Zeitsteuerung \(Cron Trigger\), die unter anderem die Mails der Wellen verschickt, läuft laut Cloudflare auf wenig ausgelasteten Rechnern des Netzes; ihr Standort ist nicht festgelegt; EU: /u,
		);
		expect(rowsOf(CLOUDFLARE, 'en')[0]?.location).toMatch(
			/^For requests, the Cloudflare data center closest to the request \(global network\)\. According to Cloudflare, the scheduler \(Cron Trigger\), which among other things sends the mails of the waves, runs on underutilized machines of the network; its location is not fixed; EU: /u,
		);
		expect(sources).toContain(
			'<https://developers.cloudflare.com/workers/configuration/cron-triggers/>',
		);
	});

	it('sets out the transfer clauses in the agreement and recommends the Neon region', () => {
		const english = tableText(rowsOf(GENERIC_PROFILE, 'en'));

		expect(english).not.toContain('agreed in the agreement');
		expect(english).toContain('(Implementing Decision (EU) 2021/914), set out in the agreement');
		expect(tableText(rowsOf(GENERIC_PROFILE))).toContain(
			'Region eintragen (empfohlen: AWS Europe (Frankfurt), aws-eu-central-1)',
		);
		expect(english).toContain(
			'enter the region (recommended: AWS Europe (Frankfurt), aws-eu-central-1)',
		);
	});

	it('says in its introduction that it is no legal advice', () => {
		expect(introText('de')).toContain('keine Rechtsberatung');
		expect(introText('en')).toContain('not legal advice');
	});

	it('states only facts whose sources are listed with the day they were checked', async () => {
		const sources = await readFile(new URL('sources.md', import.meta.url), 'utf8');
		const documents = (['de', 'en'] as const).map((locale) =>
			processorsDocument(GENERIC_PROFILE, locale),
		);
		const urls = documents
			.map((document) => JSON.stringify(document))
			.join(' ')
			.match(/https:\/\/[^\s"]*[^\s".,;)]/gu);

		expect(documents.map(({ asOf }) => asOf)).toStrictEqual(['2026-12-12', '2026-12-12']);
		expect(sources).toContain('retrieved on **2026-12-12**');
		expect(urls).toHaveLength(14);
		expect(urls?.filter((url) => !sources.includes(`<${url}>`))).toStrictEqual([]);
	});
});
