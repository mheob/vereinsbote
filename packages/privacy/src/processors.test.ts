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

function introText(locale: PrivacyLocale): string {
	return processorsDocument(GENERIC_PROFILE, locale)
		.intro.map((paragraph) => text(paragraph))
		.join(' ');
}

function shapeOfParagraph(paragraph: Paragraph): readonly boolean[] {
	return paragraph.map((inline) => typeof inline === 'string');
}

/**
 * The structure of a document without its words: ids, counts and the places of the gaps.
 *
 * @param document The document.
 * @returns Its structure.
 */
function shapeOf(document: PrivacyDocument): unknown {
	return {
		asOf: document.asOf,
		id: document.id,
		intro: document.intro.map((paragraph) => shapeOfParagraph(paragraph)),
		sections: document.sections.map(({ list, paragraphs, table }) => ({
			list: list?.map((paragraph) => shapeOfParagraph(paragraph)),
			paragraphs: paragraphs.map((paragraph) => shapeOfParagraph(paragraph)),
			table: table && {
				columns: table.columns.length,
				rows: table.rows.map((cells) => cells.map((cell) => shapeOfParagraph(cell))),
			},
		})),
	};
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
			'(global network); EU: the bucket is in the R2 jurisdiction "eu"',
		);
		expect(cells.join('\n')).not.toMatch(
			/; (?:\p{Ll}[\p{Lu}\d]|cloudflare|microsoft|neon|postgre|resend|vercel)/u,
		);
	});

	it('says in its introduction that it is no legal advice', () => {
		expect(introText('de')).toContain('keine Rechtsberatung');
		expect(introText('en')).toContain('not legal advice');
	});

	it('has the same structure in German and English', () => {
		for (const profile of [
			GENERIC_PROFILE,
			VERCEL,
			CLOUDFLARE,
			NODE,
			{ ...VERCEL, heartbeat: true, mail: ['graph', 'resend'], microsoftLogin: true },
			{ ...NODE, storage: null },
		] satisfies readonly PrivacyProfile[]) {
			const german = privacyDocuments(profile, 'de');
			const english = privacyDocuments(profile, 'en');

			expect(english.map((document) => shapeOf(document))).toStrictEqual(
				german.map((document) => shapeOf(document)),
			);
			expect(english.map(({ title }) => title)).not.toStrictEqual(german.map(({ title }) => title));
		}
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
		expect(urls).toHaveLength(12);
		expect(urls?.filter((url) => !sources.includes(`<${url}>`))).toStrictEqual([]);
	});
});
