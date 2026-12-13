import { describe, expect, it } from 'vite-plus/test';

import type { Paragraph, PrivacyDocument, PrivacyProfile } from './index';
import { GENERIC_PROFILE, privacyDocuments } from './index';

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

const PROFILES: readonly PrivacyProfile[] = [
	GENERIC_PROFILE,
	VERCEL,
	CLOUDFLARE,
	NODE,
	{
		...VERCEL,
		errorMonitoring: true,
		heartbeat: true,
		mail: ['graph', 'resend'],
		microsoftLogin: true,
	},
	{ ...NODE, microsoftLogin: null, storage: null },
	{ ...NODE, fields: { member: [], partner: [] }, storage: 'none' },
];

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

function introOf(document: PrivacyDocument): string {
	return document.intro
		.map((paragraph) =>
			paragraph.map((inline) => (typeof inline === 'string' ? inline : '')).join(''),
		)
		.join(' ');
}

describe('the privacy documents', () => {
	it('are the record of processing, the processors and the known limits, in this order', () => {
		expect(privacyDocuments(GENERIC_PROFILE, 'de').map(({ id }) => id)).toStrictEqual([
			'recordOfProcessing',
			'processors',
			'knownLimits',
		]);
	});

	it('say in every introduction that they are no legal advice', () => {
		for (const profile of PROFILES) {
			expect(privacyDocuments(profile, 'de').map((document) => introOf(document))).toStrictEqual([
				expect.stringContaining('keine Rechtsberatung'),
				expect.stringContaining('keine Rechtsberatung'),
				expect.stringContaining('keine Rechtsberatung'),
			]);
			expect(privacyDocuments(profile, 'en').map((document) => introOf(document))).toStrictEqual([
				expect.stringContaining('not legal advice'),
				expect.stringContaining('not legal advice'),
				expect.stringContaining('not legal advice'),
			]);
		}
	});

	it('have the same structure in German and English', () => {
		for (const profile of PROFILES) {
			const german = privacyDocuments(profile, 'de');
			const english = privacyDocuments(profile, 'en');

			expect(english.map((document) => shapeOf(document))).toStrictEqual(
				german.map((document) => shapeOf(document)),
			);
			expect(english.map(({ title }, index) => title === german[index]?.title)).toStrictEqual([
				false,
				false,
				false,
			]);
		}
	});
});
