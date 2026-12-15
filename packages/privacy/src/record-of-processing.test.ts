import { describe, expect, it } from 'vite-plus/test';

import type {
	Paragraph,
	PrivacyDocument,
	PrivacyDocumentId,
	PrivacyLocale,
	PrivacyProfile,
	Section,
} from './index';
import { GENERIC_PROFILE, privacyDocuments, SIGN_IN_PERIODS } from './index';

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

/** A Node instance on its own server, own PostgreSQL and S3, without any named provider. */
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
	{ ...NODE, storage: null },
];

const HEADINGS = [
	'Verantwortlicher',
	'Bezeichnung und Zweck',
	'Rechtsgrundlagen (Vorschlag zum Prüfen)',
	'Betroffene Personen',
	'Datenkategorien',
	'Empfänger',
	'Übermittlung in Drittländer',
	'Löschfristen',
	'Technische und organisatorische Maßnahmen',
] as const;

type Heading = (typeof HEADINGS)[number];

function documentOf(
	id: PrivacyDocumentId,
	profile: PrivacyProfile,
	locale: PrivacyLocale = 'de',
): PrivacyDocument {
	const document = privacyDocuments(profile, locale).find((candidate) => candidate.id === id);
	if (document === undefined) throw new Error(`No ${id} document`);
	return document;
}

/**
 * Reads a paragraph as text, each gap written as `⟦…⟧`.
 *
 * @param paragraph The paragraph.
 * @returns Its text.
 */
function text(paragraph: Paragraph): string {
	return paragraph
		.map((inline) => (typeof inline === 'string' ? inline : `⟦${inline.gap}⟧`))
		.join('');
}

/**
 * The measure on error monitoring, the last of the measures but the club's own.
 *
 * @param profile The profile.
 * @param locale The language.
 * @returns Its text, or undefined without the measure.
 */
function measureOf(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): string | undefined {
	const measures = documentOf('recordOfProcessing', profile, locale).sections.at(-1)?.list ?? [];
	return measures
		.map((item) => text(item))
		.find((item) => /^(?:Fehlerüberwachung|Error monitoring)/u.test(item));
}

/**
 * A cell of the Sentry row of the processors table.
 *
 * @param rows The rows.
 * @param column The index of the column.
 * @returns The cell's text.
 */
function sentryCell(rows: readonly (readonly string[])[], column: number): string | undefined {
	return rows.find((cells) => cells[1] === 'Fehlerüberwachung (Sentry)')?.[column];
}

function sectionOf(profile: PrivacyProfile, heading: Heading): Section {
	const section = documentOf('recordOfProcessing', profile).sections.find(
		(candidate) => candidate.heading === heading,
	);
	if (section === undefined) throw new Error(`No section ${heading}`);
	return section;
}

function listOf(profile: PrivacyProfile, heading: Heading): string[] {
	return (sectionOf(profile, heading).list ?? []).map((item) => text(item));
}

function paragraphsOf(profile: PrivacyProfile, heading: Heading): string[] {
	return sectionOf(profile, heading).paragraphs.map((paragraph) => text(paragraph));
}

/**
 * Reads the table of a section.
 *
 * @param profile The profile.
 * @param heading The section's heading.
 * @returns The rows, each cell as text.
 */
function tableOf(profile: PrivacyProfile, heading: Heading): string[][] {
	return (sectionOf(profile, heading).table?.rows ?? []).map((cells) =>
		cells.map((cell) => text(cell)),
	);
}

/**
 * Reads the table of the processors list.
 *
 * @param profile The profile.
 * @param locale The language.
 * @returns The rows, each cell as text.
 */
function processorRowsOf(profile: PrivacyProfile, locale: PrivacyLocale = 'de'): string[][] {
	const table = documentOf('processors', profile, locale).sections[0]?.table;
	if (table === undefined) throw new Error('No processors table');
	return table.rows.map((cells) => cells.map((cell) => text(cell)));
}

function storageMeasure(profile: PrivacyProfile): string {
	const measure = listOf(profile, 'Technische und organisatorische Maßnahmen').find((item) =>
		item.startsWith('Speicherort:'),
	);
	if (measure === undefined) throw new Error('No storage measure');
	return measure;
}

/**
 * Tells text from gaps in the paragraphs of a section.
 *
 * @param section The section.
 * @returns Per paragraph, `text` or `gap` for each of its parts.
 */
function shapesOf(section: Section): string[][] {
	return section.paragraphs.map((paragraph) =>
		paragraph.map((inline) => (typeof inline === 'string' ? 'text' : 'gap')),
	);
}

/**
 * Reads a section of the English record as one text: its paragraphs, then its list.
 *
 * @param profile The profile.
 * @param heading The section's English heading.
 * @returns The text, one line per paragraph or item.
 */
function englishTextOf(profile: PrivacyProfile, heading: string): string {
	const section = documentOf('recordOfProcessing', profile, 'en').sections.find(
		(candidate) => candidate.heading === heading,
	);
	if (section === undefined) throw new Error(`No section ${heading}`);
	return [...section.paragraphs, ...(section.list ?? [])].map((part) => text(part)).join('\n');
}

function signInMeasure(profile: PrivacyProfile): string | undefined {
	return listOf(profile, 'Technische und organisatorische Maßnahmen').find((item) =>
		item.includes('ohne Passwort'),
	);
}

describe('the record of processing', () => {
	it('has the sections of Art. 30 GDPR in order', () => {
		expect(
			documentOf('recordOfProcessing', VERCEL).sections.map(({ heading }) => heading),
		).toStrictEqual(HEADINGS);
		expect(
			documentOf('recordOfProcessing', VERCEL, 'en').sections.map(({ heading }) => heading),
		).toStrictEqual([
			'Controller',
			'Name and purposes',
			'Legal bases (suggestion to check)',
			'Data subjects',
			'Categories of data',
			'Recipients',
			'Transfers to third countries',
			'Retention periods',
			'Technical and organisational measures',
		]);
	});

	it('leaves the controller and its data protection officer to the club as gaps', () => {
		const section = sectionOf(GENERIC_PROFILE, 'Verantwortlicher');

		expect(
			section.paragraphs.map((paragraph) => paragraph.some((inline) => typeof inline !== 'string')),
		).toStrictEqual([true, true, true]);
		expect(paragraphsOf(GENERIC_PROFILE, 'Verantwortlicher').join('\n')).toContain(
			'Datenschutzbeauftragter',
		);
	});

	it('names the mails to members and partners and the sign-in of users as the purposes', () => {
		expect(listOf(VERCEL, 'Bezeichnung und Zweck')).toStrictEqual([
			expect.stringContaining('Glückwünsche'),
			expect.stringContaining('Einladungen'),
			expect.stringContaining('Rundschreiben'),
			expect.stringContaining('Rechnungen'),
			expect.stringContaining('Sperren, Widersprüche'),
			expect.stringContaining('Anmeldung der Benutzer'),
			expect.stringContaining('Aktivitätsprotokoll'),
		]);
	});

	it('suggests legal bases only to check, with a gap for the result of the check', () => {
		const section = sectionOf(GENERIC_PROFILE, 'Rechtsgrundlagen (Vorschlag zum Prüfen)');

		expect(shapesOf(section)).toStrictEqual([['text', 'gap']]);
		expect(paragraphsOf(GENERIC_PROFILE, 'Rechtsgrundlagen (Vorschlag zum Prüfen)')).toStrictEqual([
			expect.stringMatching(/^Ein Vorschlag, keine Bewertung\./u),
		]);
		expect(section.list?.length).toBeGreaterThan(0);
		expect(
			listOf(GENERIC_PROFILE, 'Rechtsgrundlagen (Vorschlag zum Prüfen)').every((item) =>
				item.includes('Art. 6 Abs. 1 lit.'),
			),
		).toBe(true);
	});

	it('names members, partners, former contacts, users and sign-in visitors as data subjects', () => {
		expect(listOf(GENERIC_PROFILE, 'Betroffene Personen')).toStrictEqual([
			expect.stringMatching(/^Mitglieder/u),
			expect.stringMatching(/^Partner/u),
			expect.stringMatching(/^Frühere Mitglieder und Partner/u),
			expect.stringMatching(/^Benutzer/u),
			expect.stringMatching(/^Personen, die auf der Anmeldeseite/u),
		]);
	});

	it('takes the data categories from the fields of the profile', () => {
		expect(listOf(VERCEL, 'Datenkategorien').slice(0, 2)).toStrictEqual([
			'Stammdaten der Mitglieder: Vorname, Geburtsdatum',
			'Stammdaten der Partner: Firma',
		]);
		expect(listOf(GENERIC_PROFILE, 'Datenkategorien').slice(0, 2)).toStrictEqual([
			expect.stringMatching(
				/^Stammdaten der Mitglieder: Mitgliedsnummer, .*Geburtsdatum.*Zusatzfelder, falls angelegt$/u,
			),
			expect.stringMatching(
				/^Stammdaten der Partner: Kundennummer, .*Rechnungs-E-Mail.*Zusatzfelder, falls angelegt$/u,
			),
		]);
		expect(listOf(VERCEL, 'Datenkategorien').join('\n')).toMatch(
			/Versandprotokoll.*Merkbuch.*Benutzer.*Aktivitätsprotokoll.*Bilder und Anhänge/su,
		);
	});

	it('names images and attachments only when the instance may store files', () => {
		expect(listOf({ ...NODE, storage: 'none' }, 'Datenkategorien').join('\n')).not.toContain(
			'Bilder',
		);
		expect(listOf({ ...NODE, storage: null }, 'Datenkategorien')).toContainEqual(
			expect.stringMatching(/^Bilder und Anhänge.*, falls ein Dateispeicher eingerichtet ist$/u),
		);
	});

	it('names the services of the processors list as recipients', () => {
		for (const profile of PROFILES) {
			expect(listOf(profile, 'Empfänger')).toStrictEqual(
				processorRowsOf(profile).map(([, purpose]) => purpose),
			);
		}

		expect(shapesOf(sectionOf(VERCEL, 'Empfänger'))).toStrictEqual([
			['text'],
			['text', 'gap'],
			['text'],
		]);
		expect(paragraphsOf(VERCEL, 'Empfänger')).toStrictEqual([
			expect.stringMatching(/^Im Verein: die Benutzer der App/u),
			expect.stringMatching(/^Weitere Empfänger/u),
			expect.stringMatching(/Liste der Auftragsverarbeiter:$/u),
		]);
	});

	it('takes the third-country transfers from the processors list', () => {
		for (const profile of PROFILES) {
			expect(tableOf(profile, 'Übermittlung in Drittländer')).toStrictEqual(
				processorRowsOf(profile).map(([, purpose, , location, , transfer]) => [
					purpose,
					location,
					transfer,
				]),
			);
		}

		expect(sectionOf(VERCEL, 'Übermittlung in Drittländer').table?.columns).toStrictEqual([
			'Dienst',
			'Ort bzw. Region',
			'Drittlandübermittlung',
		]);
	});

	it('marks the providers in the USA as if used where the profile does not know them', () => {
		expect(paragraphsOf(GENERIC_PROFILE, 'Übermittlung in Drittländer').join('\n')).toContain(
			'Sitz in den USA, einem Drittland: Vercel (Vercel Inc., falls genutzt), Cloudflare (Cloudflare, Inc., falls genutzt), Neon (Databricks, Inc., falls genutzt), Microsoft (Microsoft Corporation, falls genutzt), Resend (Plus Five Five, Inc., falls genutzt), Sentry (Functional Software, Inc. d/b/a Sentry, falls genutzt).',
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Transfers to third countries')).toContain(
			'Vercel (Vercel Inc., if used), Cloudflare (Cloudflare, Inc., if used)',
		);
		expect(
			paragraphsOf({ ...VERCEL, mail: null }, 'Übermittlung in Drittländer').join('\n'),
		).toContain(
			'Vercel (Vercel Inc.), Neon (Databricks, Inc.), Microsoft (Microsoft Corporation, falls genutzt), Resend (Plus Five Five, Inc., falls genutzt).',
		);
	});

	it('names the providers with their seat in the USA that the profile uses', () => {
		const vercel = paragraphsOf(
			{ ...VERCEL, microsoftLogin: true },
			'Übermittlung in Drittländer',
		).join('\n');

		expect(vercel).toContain(
			'Sitz in den USA, einem Drittland: Vercel (Vercel Inc.), Neon (Databricks, Inc.), Microsoft (Microsoft Corporation).',
		);
		expect(vercel).not.toMatch(/Cloudflare|Resend/u);
		expect(paragraphsOf(CLOUDFLARE, 'Übermittlung in Drittländer').join('\n')).toContain(
			'Cloudflare (Cloudflare, Inc.), Neon (Databricks, Inc.), Resend (Plus Five Five, Inc.).',
		);
		expect(paragraphsOf(NODE, 'Übermittlung in Drittländer').join('\n')).not.toContain('USA');
		expect(paragraphsOf(GENERIC_PROFILE, 'Übermittlung in Drittländer').join('\n')).toContain(
			'zum Prüfen',
		);
	});

	it('holds the transfer bases of Vercel to the agreement the club concluded for its plan', () => {
		const vercel = paragraphsOf(VERCEL, 'Übermittlung in Drittländer').join('\n');
		const english = englishTextOf(VERCEL, 'Transfers to third countries');

		expect([vercel, english].join('\n')).not.toMatch(
			/Ihre Verträge regeln|Their agreements govern/u,
		);
		expect(vercel).toContain(
			'Sie gilt nur, soweit der Verein den Vertrag abgeschlossen hat und der Vertrag für seinen Tarif gilt; die Verträge nennt die Liste der Auftragsverarbeiter (zum Prüfen).',
		);
		expect(vercel).toContain(
			'Laut Vercel gilt sein Vertrag zur Auftragsverarbeitung für Kunden in den Tarifen Pro und Enterprise; ob der Tarif des Vereins dazugehört, prüft der Verein (zum Prüfen).',
		);
		expect(english).toContain(
			'It applies only where the club has concluded the agreement and the agreement covers its plan; the list of processors names the agreements (to check).',
		);
		expect(english).toContain(
			'According to Vercel, its data processing agreement applies to customers on the Pro and Enterprise plans; the club checks whether its plan is one of them (to check).',
		);
	});

	it('names the plans of the Vercel agreement only where Vercel may be used', () => {
		const cloudflare = paragraphsOf(CLOUDFLARE, 'Übermittlung in Drittländer').join('\n');

		expect(cloudflare).toContain('soweit der Verein den Vertrag abgeschlossen hat');
		expect(cloudflare).not.toContain('Pro und Enterprise');
		expect(paragraphsOf(GENERIC_PROFILE, 'Übermittlung in Drittländer').join('\n')).toContain(
			'Tarifen Pro und Enterprise',
		);
		expect(paragraphsOf(NODE, 'Übermittlung in Drittländer').join('\n')).not.toMatch(
			/Tarif|Vertrag/u,
		);
	});

	it('states the retention periods of the profile', () => {
		expect(
			listOf(
				{ ...VERCEL, retention: { auditLogMonths: 18, orphanMonths: 24, sendLogMonths: 3 } },
				'Löschfristen',
			).slice(0, 3),
		).toStrictEqual([
			expect.stringMatching(/^Versandprotokoll .*: 3 Monate nach /u),
			'Aktivitätsprotokoll: 18 Monate',
			expect.stringMatching(/^Verwaiste Sperren, .*: 24 Monate, nachdem /u),
		]);
	});

	it('states the default retention periods as adjustable without a profile', () => {
		expect(listOf(GENERIC_PROFILE, 'Löschfristen').slice(0, 3)).toStrictEqual([
			expect.stringMatching(/^Versandprotokoll .*: 6 Monate \(Standard, einstellbar\) nach /u),
			'Aktivitätsprotokoll: 12 Monate (Standard, einstellbar)',
			expect.stringMatching(
				/^Verwaiste Sperren, .*: 12 Monate \(Standard, einstellbar\), nachdem /u,
			),
		]);
		expect(listOf(GENERIC_PROFILE, 'Löschfristen').join('\n')).toMatch(
			/Merkbuch.*Logos.*Mitglieder.*Partner.*Benutzer.*Sitzungen.*Rechnungen/su,
		);
	});

	it('dates the orphaned entries from the day they became orphaned', () => {
		expect(listOf(GENERIC_PROFILE, 'Löschfristen')).toContainEqual(
			'Verwaiste Sperren, Widersprüche und Markierungen „E-Mail ungültig“ (ihr Kontakt ist nicht mehr im Bestand; bei einer Markierung auch, wenn er die markierte Adresse nicht mehr hat): 12 Monate (Standard, einstellbar), nachdem sie verwaist sind',
		);
		expect(englishTextOf(VERCEL, 'Retention periods')).toContain(
			'Orphaned suppressions, opt-outs and "invalid e-mail" marks (their contact has left the stock; for a mark also when the contact no longer has the marked address): 12 months after they became orphaned',
		);
	});

	it('names the partner import as a source of partners', () => {
		expect(listOf(GENERIC_PROFILE, 'Betroffene Personen')).toContainEqual(
			'Partner des Vereins, z. B. Firmen, Sponsoren und ihre Ansprechpersonen, aus dem Partner-Import oder von Benutzern in der App angelegt',
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Data subjects')).toContain(
			'Partners of the club, e.g. companies, sponsors and their contact persons, from the partner import or added by users in the app',
		);
	});

	it('keeps the users, since the app can only disable them', () => {
		expect(
			listOf(GENERIC_PROFILE, 'Löschfristen').find((item) => item.startsWith('Benutzer der App')),
		).toBe(
			'Benutzer der App: keine Frist; die App löscht sie nicht. Ein Admin kann sie sperren; dann enden ihre Sitzungen, und ihr Eintrag bleibt gespeichert',
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Retention periods')).toContain(
			'Users of the app: no period; the app does not delete them. An admin can disable them; their sessions then end, and their entry stays stored',
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Retention periods')).not.toContain(
			'until an admin deletes',
		);
	});

	it('lists the technical and organisational measures', () => {
		expect(listOf(VERCEL, 'Technische und organisatorische Maßnahmen')).toStrictEqual([
			expect.stringContaining('verschlüsselt'),
			expect.stringContaining('Rechte pro Bereich und Feld'),
			expect.stringContaining('ohne Passwort'),
			expect.stringMatching(/^Speicherort:/u),
			expect.stringMatching(/^Aktivitätsprotokoll:/u),
			expect.stringMatching(/^Löschfristen:/u),
			expect.stringMatching(/^Weitere Maßnahmen des Vereins: ⟦/u),
		]);
	});

	it('names Sentry among the recipients only when error monitoring is set up', () => {
		expect(listOf({ ...VERCEL, errorMonitoring: true }, 'Empfänger')).toContain(
			'Fehlerüberwachung (Sentry)',
		);
		expect(listOf(VERCEL, 'Empfänger').join('\n')).not.toContain('Sentry');
	});

	it('names Sentry among the providers with a seat in the USA', () => {
		const heading = 'Übermittlung in Drittländer';

		expect(paragraphsOf({ ...VERCEL, errorMonitoring: true }, heading).join('\n')).toContain(
			'Neon (Databricks, Inc.), Microsoft (Microsoft Corporation), Sentry (Functional Software, Inc. d/b/a Sentry).',
		);
		expect(paragraphsOf(VERCEL, heading).join('\n')).not.toContain('Sentry');
		expect(paragraphsOf(GENERIC_PROFILE, heading).join('\n')).toContain(
			'Sentry (Functional Software, Inc. d/b/a Sentry, falls genutzt)',
		);
	});

	it('takes the Sentry location and transfer from the processors list', () => {
		const heading = 'Übermittlung in Drittländer';
		const profile = { ...VERCEL, errorMonitoring: true };
		const row = tableOf(profile, heading).find(
			(cells) => cells[0] === 'Fehlerüberwachung (Sentry)',
		);

		expect(row?.[1]).toBe(sentryCell(processorRowsOf(profile), 3));
		expect(row?.[2]).toBe(sentryCell(processorRowsOf(profile), 5));
		expect(row?.[1]).toContain('Frankfurt');
	});

	it('lists the measure on error monitoring without personal data', () => {
		expect(measureOf({ ...VERCEL, errorMonitoring: true })).toMatch(
			/^Fehlerüberwachung ohne personenbezogene Daten: .*Positivliste.*Meldungstexte.*Browser.*Server.*EU-Region/u,
		);
		expect(measureOf(VERCEL)).toBeUndefined();
	});

	it('marks the measure on error monitoring as if used when the profile does not know', () => {
		expect(measureOf({ ...VERCEL, errorMonitoring: null })).toMatch(
			/^Fehlerüberwachung ohne personenbezogene Daten \(falls genutzt\): /u,
		);
		expect(measureOf({ ...VERCEL, errorMonitoring: null }, 'en')).toMatch(
			/^Error monitoring without personal data \(if used\): /u,
		);
	});

	it('names the sign-in through Microsoft only when it is set up or unknown', () => {
		expect(signInMeasure({ ...VERCEL, microsoftLogin: true })).toContain(
			'oder über Microsoft Entra ID',
		);
		expect(signInMeasure(VERCEL)).not.toContain('Microsoft');
		expect(signInMeasure(GENERIC_PROFILE)).toContain(
			'oder, falls eingerichtet, über Microsoft Entra ID',
		);
	});

	it('claims storage in the EU only where the facts support it', () => {
		expect(storageMeasure(VERCEL)).toBe(
			'Speicherort: Der Vereinsbote empfiehlt Regionen in der EU: für die Datenbank (Neon) AWS Europe (Frankfurt), aws-eu-central-1; für den Dateispeicher (Vercel Blob) fra1, Frankfurt. Wo die Daten liegen und welche Dienste Daten in Drittländer übermitteln, steht pro Dienst im Abschnitt „Übermittlung in Drittländer“; dort trägt der Verein die tatsächlich gewählten Regionen ein (zum Prüfen).',
		);
		expect(storageMeasure(CLOUDFLARE)).toMatch(
			/^Speicherort: Bilder und Anhänge liegen in der EU: Der Bucket liegt in der R2-Gerichtsbarkeit „eu“, die das Binding der App festlegt\. Der Vereinsbote empfiehlt eine Region in der EU: für die Datenbank \(Neon\) .*tatsächlich gewählte Region ein \(zum Prüfen\)\.$/u,
		);
		expect(storageMeasure(NODE)).not.toContain('EU');
		expect(
			PROFILES.map((profile) => JSON.stringify(documentOf('recordOfProcessing', profile))),
		).not.toContainEqual(
			expect.stringMatching(/Daten (?:liegen|werden) in der EU|in der EU gespeichert|Vorgesehen/u),
		);
	});

	it('claims storage in the EU in English only where the facts support it', () => {
		expect(englishTextOf(VERCEL, 'Technical and organisational measures')).toContain(
			'Storage location: the Vereinsbote recommends regions in the EU: for the database (Neon) AWS Europe (Frankfurt), aws-eu-central-1; for the file storage (Vercel Blob) fra1, Frankfurt. Where the data is stored and which services transfer data to third countries is stated per service in the section "Transfers to third countries"; there the club enters the regions it actually chose (to check).',
		);
		expect(englishTextOf(NODE, 'Technical and organisational measures')).not.toContain('EU');
		expect(
			PROFILES.map((profile) => JSON.stringify(documentOf('recordOfProcessing', profile, 'en'))),
		).not.toContainEqual(
			expect.stringMatching(/data (?:is|are) (?:stored|kept) in the EU|intended region/iu),
		);
	});

	it('marks the services of an unknown profile as if used', () => {
		expect(
			documentOf('recordOfProcessing', GENERIC_PROFILE).intro.map((paragraph) => text(paragraph)),
		).toContainEqual(expect.stringContaining('„falls genutzt“'));
		expect(JSON.stringify(documentOf('recordOfProcessing', VERCEL))).not.toMatch(
			/falls (?:genutzt|angelegt|eingerichtet)/u,
		);
	});
});

describe('the short-lived sign-in data in the record', () => {
	const { loginLinkMinutes, loginLinkWindowSeconds, rateLimitIdleSeconds } = SIGN_IN_PERIODS;
	const { sessionDays, sessionRefreshDays } = SIGN_IN_PERIODS;

	it.each(PROFILES)('is named as a data category (profile %#)', (profile) => {
		const items = listOf(profile, 'Datenkategorien').filter((item) =>
			item.startsWith('Technische Daten der Anmeldung und des Missbrauchsschutzes (kurzlebig)'),
		);

		expect(items).toHaveLength(1);
		expect(items[0]).toMatch(
			/E-Mail-Adresse.*HMAC der Adresse.*nicht im Klartext.*IP-Adresse.*Pfad/su,
		);
		expect(items[0]).not.toMatch(/anonym/u);
		expect(englishTextOf(profile, 'Categories of data')).toMatch(
			/Technical data of sign-in and abuse protection \(short-lived\).*HMAC of the address, not in plain text.*IP address/su,
		);
	});

	it('names the people who enter an address on the sign-in page as data subjects', () => {
		expect(listOf(GENERIC_PROFILE, 'Betroffene Personen')).toContainEqual(
			'Personen, die auf der Anmeldeseite eine E-Mail-Adresse eingeben, auch ohne eingeladen zu sein',
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Data subjects')).toContain(
			'People who enter an e-mail address on the sign-in page, even without being invited',
		);
	});

	it.each(PROFILES)('states their periods in German (profile %#)', (profile) => {
		expect(listOf(profile, 'Löschfristen')).toStrictEqual(
			expect.arrayContaining([
				`Datensätze der Anmelde-Links (mit der E-Mail-Adresse, die jemand eingegeben hat): ${loginLinkMinutes} Minuten gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
				`Zeitfenster der Anmelde-Links (nur als HMAC der Adresse): ${loginLinkWindowSeconds} Sekunden; danach löscht die Zeitsteuerung sie bei ihrem nächsten Lauf`,
				'Tageszähler der Anmelde-Links (nur als HMAC der Adresse): nur der Zähler des heutigen Vereinstags zählt; die der früheren Tage löscht die Zeitsteuerung bei ihrem nächsten Lauf',
				`Zähler des Ratenbegrenzers (mit IP-Adresse und Pfad der Anfrage): ${rateLimitIdleSeconds} Sekunden ohne weitere Anfrage; dann löscht die Zeitsteuerung sie bei ihrem nächsten Lauf`,
			]),
		);
	});

	it('states their periods in English', () => {
		const english = englishTextOf(VERCEL, 'Retention periods');

		expect(english).toContain(
			`Records of the login links (with the e-mail address someone entered): valid for ${loginLinkMinutes} minutes; the scheduler deletes expired ones at its next run`,
		);
		expect(english).toContain(
			`Time windows of the login links (only as an HMAC of the address): ${loginLinkWindowSeconds} seconds; the scheduler then deletes them at its next run`,
		);
		expect(english).toContain(
			'Daily counts of the login links (only as an HMAC of the address): only the count of the current club day matters; the scheduler deletes those of earlier days at its next run',
		);
		expect(english).toContain(
			`Counters of the rate limiter (with the IP address and the path of the request): ${rateLimitIdleSeconds} seconds without another request; the scheduler then deletes them at its next run`,
		);
	});

	it('states the session period with its renewal, not only that sessions expire', () => {
		expect(listOf(GENERIC_PROFILE, 'Löschfristen')).toContainEqual(
			`Sitzungen der Benutzer (mit IP-Adresse und Browserkennung): ${sessionDays} Tage nach der Anmeldung oder ihrer letzten Erneuerung (eine Sitzung erneuert sich, wenn sie nach mehr als ${sessionRefreshDays} Tag benutzt wird); abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
		);
		expect(englishTextOf(GENERIC_PROFILE, 'Retention periods')).toContain(
			`Sessions of the users (with IP address and user agent): ${sessionDays} days after sign-in or their last renewal (a session renews when it is used after more than ${sessionRefreshDays} day); the scheduler deletes expired ones at its next run`,
		);
		expect(listOf(GENERIC_PROFILE, 'Löschfristen').join('\n')).not.toContain('wenn sie ablaufen');
	});

	it('does not call the run of these deletions daily', () => {
		const added = listOf(GENERIC_PROFILE, 'Löschfristen').filter((item) =>
			/^(?:Datensätze der Anmelde-Links|Zeitfenster|Tageszähler|Zähler des Ratenbegrenzers|Sitzungen der Benutzer)/u.test(
				item,
			),
		);

		expect(added).toHaveLength(5);
		expect(added.join('\n')).not.toContain('täglich');
	});

	it.each(PROFILES)('keeps the daily run to the adjustable periods (profile %#)', (profile) => {
		const [paragraph] = paragraphsOf(profile, 'Löschfristen');
		const measure = listOf(profile, 'Technische und organisatorische Maßnahmen').find((item) =>
			item.startsWith('Löschfristen:'),
		);

		expect(paragraph).toMatch(
			/einstellbaren Fristen \(Versandprotokoll, Aktivitätsprotokoll, verwaiste Einträge\)/u,
		);
		expect(paragraph).toMatch(
			/Sitzungen und die kurzlebigen Anmelde-Daten löscht die Zeitsteuerung dagegen bei jedem Lauf\.$/u,
		);
		expect(measure).toContain(
			'Sitzungen und die kurzlebigen Anmelde-Daten löscht die Zeitsteuerung bei jedem Lauf',
		);
		expect(englishTextOf(profile, 'Retention periods')).toContain(
			'The scheduler deletes sessions and the short-lived sign-in data at every run instead.',
		);
		expect(englishTextOf(profile, 'Technical and organisational measures')).toContain(
			'the scheduler deletes sessions and the short-lived sign-in data at every run',
		);
	});

	it('exports the periods the texts are built from', () => {
		expect(SIGN_IN_PERIODS).toStrictEqual({
			loginLinkMinutes: 15,
			loginLinkWindowSeconds: 60,
			oauthStateMinutes: 10,
			rateLimitIdleSeconds: 120,
			sessionDays: 7,
			sessionRefreshDays: 1,
		});
	});
});

/** An instance that signs in through Microsoft, as against `VERCEL` (off) and the generic profile (unknown). */
const WITH_MICROSOFT: PrivacyProfile = { ...VERCEL, microsoftLogin: true };

/**
 * The items of a section of the record that name Microsoft.
 *
 * @param profile The profile.
 * @param heading The German heading of the section.
 * @returns The items in German.
 */
function microsoftItems(profile: PrivacyProfile, heading: Heading): string[] {
	return listOf(profile, heading).filter((item) => item.includes('Microsoft'));
}

/**
 * The items of a section of the English record that name Microsoft.
 *
 * @param profile The profile.
 * @param heading The English heading of the section.
 * @returns The items in English.
 */
function englishMicrosoftItems(profile: PrivacyProfile, heading: string): string[] {
	return englishTextOf(profile, heading)
		.split('\n')
		.filter((item) => item.includes('Microsoft'));
}

describe('the Microsoft sign-in data in the record', () => {
	const { oauthStateMinutes } = SIGN_IN_PERIODS;

	it('names the Microsoft account link and the sign-in record as a data category', () => {
		const items = microsoftItems(WITH_MICROSOFT, 'Datenkategorien');

		expect(items).toHaveLength(1);
		expect(items[0]).toMatch(/^Anmeldung über Microsoft Entra ID: /u);
		expect(items[0]).toMatch(
			/Kennung des Kontos bei Microsoft.*speichert keine Token von Microsoft.*auch ohne eingeladen zu sein.*ohne E-Mail-Adresse/su,
		);
		// After the other data and before the files.
		expect(listOf(WITH_MICROSOFT, 'Datenkategorien').at(-2)).toBe(items[0]);
	});

	it('names the Microsoft account link and the sign-in record in English', () => {
		const items = englishMicrosoftItems(WITH_MICROSOFT, 'Categories of data');

		expect(items).toHaveLength(1);
		expect(items[0]).toMatch(/^Sign-in through Microsoft Entra ID: /u);
		expect(items[0]).toMatch(
			/identifier of the account at Microsoft.*stores no tokens from Microsoft.*even without being invited.*without an e-mail address/su,
		);
	});

	it('marks the data category as if set up when the profile does not know', () => {
		const german = microsoftItems(GENERIC_PROFILE, 'Datenkategorien');
		const english = englishMicrosoftItems(GENERIC_PROFILE, 'Categories of data');

		expect(german).toHaveLength(1);
		expect(german[0]).toMatch(/^Anmeldung über Microsoft Entra ID \(falls eingerichtet\): /u);
		expect(english).toHaveLength(1);
		expect(english[0]).toMatch(/^Sign-in through Microsoft Entra ID \(if set up\): /u);
	});

	it('states the periods of the Microsoft sign-in data after the fixed ones', () => {
		expect(listOf(WITH_MICROSOFT, 'Löschfristen').slice(-2)).toStrictEqual([
			'Verknüpfung mit dem Microsoft-Konto: keine eigene Frist; sie bleibt, solange der Benutzer gespeichert ist (siehe „Benutzer der App“)',
			`Datensätze des Anmeldevorgangs bei Microsoft (Rücksprungadresse, Prüfwerte, ohne E-Mail-Adresse): ${oauthStateMinutes} Minuten gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
		]);
		expect(englishMicrosoftItems(WITH_MICROSOFT, 'Retention periods')).toStrictEqual([
			'Link to the Microsoft account: no period of its own; it stays as long as the user is stored (see "Users of the app")',
			`Records of the sign-in flow at Microsoft (return address, check values, without an e-mail address): valid for ${oauthStateMinutes} minutes; the scheduler deletes expired ones at its next run`,
		]);
	});

	it('marks the periods as if set up inside the one parenthesis when the profile does not know', () => {
		expect(microsoftItems(GENERIC_PROFILE, 'Löschfristen')).toStrictEqual([
			'Verknüpfung mit dem Microsoft-Konto (falls eingerichtet): keine eigene Frist; sie bleibt, solange der Benutzer gespeichert ist (siehe „Benutzer der App“)',
			`Datensätze des Anmeldevorgangs bei Microsoft (falls eingerichtet; Rücksprungadresse, Prüfwerte, ohne E-Mail-Adresse): ${oauthStateMinutes} Minuten gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
		]);
		expect(englishMicrosoftItems(GENERIC_PROFILE, 'Retention periods')).toStrictEqual([
			'Link to the Microsoft account (if set up): no period of its own; it stays as long as the user is stored (see "Users of the app")',
			`Records of the sign-in flow at Microsoft (if set up; return address, check values, without an e-mail address): valid for ${oauthStateMinutes} minutes; the scheduler deletes expired ones at its next run`,
		]);
	});

	it('names no Microsoft data when the instance does not sign in through Microsoft', () => {
		expect(microsoftItems(VERCEL, 'Datenkategorien')).toStrictEqual([]);
		expect(microsoftItems(VERCEL, 'Löschfristen')).toStrictEqual([]);
		expect(englishMicrosoftItems(VERCEL, 'Categories of data')).toStrictEqual([]);
		expect(englishMicrosoftItems(VERCEL, 'Retention periods')).toStrictEqual([]);
	});

	it.each(PROFILES)('keeps the fixed periods in front of them (profile %#)', (profile) => {
		const [first] = listOf(profile, 'Löschfristen');

		expect(first).toMatch(/^Versandprotokoll /u);
		expect(listOf(profile, 'Löschfristen')).toContainEqual(
			expect.stringContaining('Benutzer der App: keine Frist'),
		);
	});
});
