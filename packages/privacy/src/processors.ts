/*
 * The list of processors (Art. 28 GDPR): one row per provider the profile uses, with its purposes,
 * the data, the location, the agreement and the basis of a third-country transfer.
 *
 * The facts live in `PROVIDERS` only: those about a provider from its own page on `AS_OF`, those
 * about the Vereinsbote's own setup (the R2 jurisdiction, the Blob and Neon regions it recommends)
 * from the repository, each listed in `sources.md`; the German and English texts quote them. What a
 * page does not state, and what only the club knows (a region it chose, its own hosting), is a gap.
 */

import type { Inline, Paragraph, PrivacyDocument } from './document';
import { gap } from './document';
import type { Localized, PrivacyLocale, PrivacyProfile } from './profile';

/** The day the provider facts were checked on the providers' pages. */
const AS_OF = '2026-12-12';

/** The Standard Contractual Clauses every agreement below refers to. */
const SCC_DECISION = '2021/914';

/** The facts about the providers and the Vereinsbote's setup, with their sources in `sources.md`. */
const PROVIDERS = {
	cloudflare: {
		address: '101 Townsend Street, San Francisco, CA 94107, USA',
		dpa: {
			date: '2026-04-03',
			url: 'https://www.cloudflare.com/cloudflare-customer-dpa/',
			version: '6.4',
		},
		name: 'Cloudflare, Inc.',
		/** The R2 jurisdiction of the app's binding (`apps/web/wrangler.jsonc`). */
		r2Jurisdiction: 'eu',
	},
	microsoft: {
		address: 'One Microsoft Way, Redmond, Washington 98052, USA',
		dpa: {
			date: '2026-11-01',
			url: 'https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA',
		},
		name: 'Microsoft Corporation',
		/** The data protection representative for the EEA and Switzerland, in Ireland. */
		representative: {
			address: 'One Microsoft Place, South County Business Park, Leopardstown, Dublin 18, D18 P521',
			name: 'Microsoft Ireland Operations Limited',
		},
	},
	neon: {
		address: '1 Sansome St., Suite 2900, San Francisco, CA 94104, USA',
		dpa: { date: '2023-07-21', url: 'https://www.databricks.com/legal/dpa', version: '3' },
		name: 'Databricks, Inc.',
		/** The region the master spec recommends for the Vereinsbote's database. */
		recommendedRegion: 'AWS Europe (Frankfurt), aws-eu-central-1',
		/** Neon's own terms, which amend the Databricks agreement and DPA. */
		schedule: { date: '2026-10-14', url: 'https://neon.com/dpa' },
		subsidiary: 'Neon, LLC',
	},
	resend: {
		address: '2261 Market Street #5039, San Francisco, CA 94114, USA',
		dpa: { date: '2025-12-31', url: 'https://resend.com/legal/dpa' },
		euRegion: 'eu-west-1',
		name: 'Plus Five Five, Inc.',
	},
	sentry: {
		address: '45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA',
		/** The version list of the agreement names 5.1.0 as the latest, effective on acceptance. */
		dpa: { date: '2024-05-29', url: 'https://sentry.io/legal/dpa/', version: '5.1.0' },
		/** The data region the app accepts only (Frankfurt, fixed once the organization exists). */
		euRegion: 'Frankfurt',
		name: 'Functional Software, Inc. d/b/a Sentry',
	},
	vercel: {
		address: '440 N Barranca Ave #4133, Covina, CA 91723, USA',
		/** The region the installation guide (install/media-storage) tells a club to create the Blob store in. */
		blobRegion: 'fra1',
		/** The region Vercel Functions run in for a new project. */
		defaultFunctionRegion: 'iad1',
		/** The DPA covers customers on these plans only (its section 1). */
		dpa: { date: '2026-03-31', plans: ['Pro', 'Enterprise'], url: 'https://vercel.com/legal/dpa' },
		name: 'Vercel Inc.',
	},
} as const;

/** What a provider row is used for. */
type Purpose =
	| 'blob'
	| 'graph'
	| 'heartbeat'
	| 'microsoftLogin'
	| 'neon'
	| 'errorMonitoring'
	| 'ownDatabase'
	| 'ownHosting'
	| 'r2'
	| 'resend'
	| 's3'
	| 'vercelHosting'
	| 'workers';

type RowId =
	| 'cloudflare'
	| 'heartbeat'
	| 'microsoft'
	| 'neon'
	| 'ownDatabase'
	| 'ownHosting'
	| 'resend'
	| 's3'
	| 'sentry'
	| 'vercel';

/** The rows of the table in their order, each with the purposes it may have. */
const ROWS: readonly (readonly [RowId, readonly Purpose[]])[] = [
	['vercel', ['vercelHosting', 'blob']],
	['cloudflare', ['workers', 'r2']],
	['ownHosting', ['ownHosting']],
	['neon', ['neon']],
	['ownDatabase', ['ownDatabase']],
	['s3', ['s3']],
	['microsoft', ['graph', 'microsoftLogin']],
	['resend', ['resend']],
	['heartbeat', ['heartbeat']],
	['sentry', ['errorMonitoring']],
];

/** Whether the instance uses a purpose; `ifUsed` when the profile does not know. */
type Use = 'ifUsed' | 'unused' | 'used';

/** What a purpose processes, its label in the purpose column and where it processes. */
interface PurposeTexts {
	readonly data: Localized;
	readonly label: Localized;
	readonly location: Localized<Paragraph>;
}

/** A provider row's provider, agreement and basis of a third-country transfer. */
interface RowTexts {
	readonly contract: Localized<Paragraph>;
	readonly provider: Localized<Paragraph>;
	readonly transfer: Localized<Paragraph>;
}

/**
 * A first word that English writes in lowercase after `; `: a capital, then small letters only, as
 * in "File" or "Sign-in". Acronyms and mixed case ("EU", "S3", "PostgreSQL") keep their case. A name
 * such as "Microsoft" would not, so no joined text starts with one.
 */
const ENGLISH_COMMON_START = /^\p{Lu}\p{Ll}*(?![\p{L}\p{N}])/u;

const ENGLISH_MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December',
] as const;

/**
 * Writes a day as the document's language does.
 *
 * @param isoDate The day, `YYYY-MM-DD`.
 * @param locale The language.
 * @returns `31.03.2026` in German, `31 March 2026` in English.
 */
function formatDate(isoDate: string, locale: PrivacyLocale): string {
	const [year = '', month = '', day = ''] = isoDate.split('-');
	if (locale === 'de') return `${day}.${month}.${year}`;
	return `${Number(day)} ${ENGLISH_MONTHS[Number(month) - 1] ?? month} ${year}`;
}

const { cloudflare, microsoft, neon, resend, sentry, vercel } = PROVIDERS;

/**
 * A text both languages write alike, such as a company's name and address.
 *
 * @param value The text.
 * @returns The text in both languages.
 */
function same<T>(value: T): Localized<T> {
	return { de: value, en: value };
}

const APP: Localized = {
	de: 'Alle Daten, die die App verarbeitet (Kontakte, Mails, Benutzer, Protokolle), und die technischen Daten der Aufrufe wie IP-Adressen',
	en: 'All data the app processes (contacts, mails, users, logs) and the technical data of requests such as IP addresses',
};

const DATABASE: Localized = {
	de: 'Alle gespeicherten Daten der App: Kontakte mit ihren Feldern, Sperren, Widersprüche, Rückläufer, Versand- und Aktivitätsprotokoll, Benutzer und Sitzungen',
	en: 'All data the app stores: contacts with their fields, suppressions, opt-outs, bounces, the send log and the activity log, users and sessions',
};

const FILES: Localized = {
	de: 'Bilder der Mails (Logos, Bildersammlung) und Anhänge der Mails, z. B. Rechnungen',
	en: 'Images of the mails (logos, image library) and attachments of the mails, e.g. invoices',
};

const MAILS: Localized = {
	de: 'Mails mit Empfängeradressen, Inhalt und Anhängen',
	en: 'Mails with recipient addresses, content and attachments',
};

const MICROSOFT_LOCATION: Localized<Paragraph> = {
	de: [
		'Exchange Online und Microsoft Entra ID gehören zur EU-Datengrenze (EU Data Boundary): Für Kunden in ihrem Geltungsbereich speichert und verarbeitet Microsoft die Daten in der EU und der EFTA, mit den von Microsoft genannten Ausnahmen. Bei Microsoft 365 entscheidet das Land, in dem der Mandant angemeldet ist: ',
		gap('Land des Mandanten im Microsoft 365 Admin Center prüfen'),
	],
	en: [
		'Exchange Online and Microsoft Entra ID are part of the EU Data Boundary: for customers in its scope, Microsoft stores and processes the data in the EU and EFTA, with the exceptions Microsoft names. For Microsoft 365, the country the tenant signed up in decides: ',
		gap("check the tenant's country in the Microsoft 365 admin center"),
	],
};

const SCCS: Localized = {
	de: `Standardvertragsklauseln der EU (Durchführungsbeschluss (EU) ${SCC_DECISION})`,
	en: `EU Standard Contractual Clauses (Implementing Decision (EU) ${SCC_DECISION})`,
};

const SCCS_AND_DPF: Localized<Paragraph> = {
	de: [
		`${SCCS.de} und Zertifizierung nach dem EU-U.S. Data Privacy Framework, beides im Vertrag genannt`,
	],
	en: [
		`${SCCS.en} and certification under the EU-U.S. Data Privacy Framework, both named in the agreement`,
	],
};

const SCCS_IN_AGREEMENT: Localized<Paragraph> = {
	de: [`${SCCS.de}, im Vertrag vereinbart`],
	en: [`${SCCS.en}, set out in the agreement`],
};

const OWN_TRANSFER: Localized<Paragraph> = {
	de: [gap('Grundlage eintragen, falls Daten in ein Drittland gehen')],
	en: [gap('enter the basis if data goes to a third country')],
};

/** The texts of the document around its table. */
const DOCUMENT: Readonly<{
	columns: Localized<readonly string[]>;
	continued: Localized<(text: string) => string>;
	heading: Localized;
	ifUsed: Localized<(label: string) => string>;
	ifUsedNote: Localized<Paragraph>;
	intro: readonly Localized<Paragraph>[];
	title: Localized;
}> = {
	columns: {
		de: ['Anbieter', 'Zweck', 'Daten', 'Ort bzw. Region', 'Vertrag', 'Drittlandübermittlung'],
		en: [
			'Provider',
			'Purpose',
			'Data',
			'Location or region',
			'Agreement',
			'Third-country transfer',
		],
	},
	/** Starts a text that follows another one in a cell after `; `; German nouns keep their capital. */
	continued: {
		de: (text: string) => text,
		en: (text: string) =>
			ENGLISH_COMMON_START.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text,
	},
	heading: { de: 'Dienste und Anbieter', en: 'Services and providers' },
	/** Marks a purpose the profile does not know as one that applies only if used. */
	ifUsed: {
		de: (label: string) => `${label}, falls genutzt`,
		en: (label: string) => `${label}, if used`,
	},
	ifUsedNote: {
		de: [
			'Ein Zweck mit „falls genutzt“ gilt nur, wenn der Verein den Dienst nutzt; sonst entfällt er.',
		],
		en: [
			'A purpose marked "if used" applies only when the club uses the service; otherwise it is dropped.',
		],
	},
	intro: [
		{
			de: [
				'Diese Vorlage ist keine Rechtsberatung. Der Verein prüft sie, füllt die markierten Lücken und hält sie aktuell.',
			],
			en: [
				'This template is not legal advice. The club checks it, fills in the marked gaps and keeps it up to date.',
			],
		},
		{
			de: [
				'Sie nennt die Dienste, die beim Betrieb des Vereinsboten personenbezogene Daten im Auftrag des Vereins verarbeiten. Die Angaben zu Anbietern, Verträgen und Drittlandübermittlungen stammen von den Seiten der Anbieter zum Stand dieser Vorlage; Anbieter ändern sie, deshalb vor der Verwendung die Links prüfen.',
			],
			en: [
				"It names the services that process personal data on behalf of the club when it runs the Vereinsbote. The facts about providers, agreements and third-country transfers come from the providers' own pages as of the date of this template; providers change them, so check the links before using it.",
			],
		},
		{
			de: [
				'Der Verein prüft bei jedem Anbieter, ob der Vertrag zur Auftragsverarbeitung für seinen Tarif gilt und abgeschlossen ist.',
			],
			en: [
				'For each provider, the club checks that the data processing agreement covers its plan and has been concluded.',
			],
		},
	],
	title: { de: 'Auftragsverarbeiter (Art. 28 DSGVO)', en: 'Processors (Art. 28 GDPR)' },
};

/** What each purpose processes, its label in the purpose column and where it processes. */
const PURPOSE_TEXTS: Readonly<Record<Purpose, PurposeTexts>> = {
	blob: {
		data: FILES,
		label: { de: 'Dateispeicher (Vercel Blob)', en: 'File storage (Vercel Blob)' },
		location: {
			de: [
				'Region des Blob-Stores, beim Anlegen gewählt und nicht änderbar: ',
				gap(`Region eintragen (laut Anleitung ${vercel.blobRegion}, Frankfurt)`),
			],
			en: [
				'Region of the Blob store, chosen when it was created and fixed: ',
				gap(`enter the region (${vercel.blobRegion}, Frankfurt, as the setup guide says)`),
			],
		},
	},
	errorMonitoring: {
		data: {
			de: 'Fehlerberichte ohne Kontakt- und Benutzerdaten: Fehlerart, Fehlercode, Stelle im Code (Datei, Funktion, Zeile), Routenmuster, Plattform, Version und Umgebung; die IP-Adresse des Servers. Meldungen aus dem Browser laufen über den Server, Sentry erhält keine IP-Adresse eines Benutzers oder Empfängers.',
			en: 'Error reports without data of contacts and users: kind of error, error code, place in the code (file, function, line), route pattern, platform, version and environment; the IP address of the server. Reports from the browser go through the server, so Sentry receives no IP address of a user or recipient.',
		},
		label: { de: 'Fehlerüberwachung (Sentry)', en: 'Error monitoring (Sentry)' },
		location: {
			de: [
				`EU-Datenregion ${sentry.euRegion} (Deutschland), beim Anlegen der Organisation gewählt und nicht änderbar; die App nimmt nur DSNs dieser Region an. Laut Sentry liegen Benutzerkonten, Organisationseinstellungen, Projekt-Metadaten und DSN-Schlüssel unabhängig davon in den USA, und Sentry darf Daten in den USA verarbeiten`,
			],
			en: [
				`EU data region ${sentry.euRegion} (Germany), chosen when the organization was created and fixed; the app accepts only DSNs of this region. According to Sentry, user accounts, organization settings, project metadata and DSN keys are stored in the United States regardless, and Sentry may process data in the United States`,
			],
		},
	},
	graph: {
		data: {
			de: `${MAILS.de}; Rückläufer-Berichte im Postfach des Absenders`,
			en: `${MAILS.en}; bounce reports in the sender's mailbox`,
		},
		label: {
			de: 'Versand der Mails über Microsoft Graph (Exchange Online)',
			en: 'Sending the mails through Microsoft Graph (Exchange Online)',
		},
		location: MICROSOFT_LOCATION,
	},
	heartbeat: {
		data: {
			de: 'Nur der Aufruf der URL bei jedem Lauf der Zeitsteuerung (Zeitpunkt, IP-Adresse des Servers), keine Kontakt- oder Benutzerdaten',
			en: 'Only the request of the URL at each run of the scheduler (time, IP address of the server), no data of contacts or users',
		},
		label: {
			de: 'Überwachung der Zeitsteuerung (Heartbeat-URL)',
			en: 'Monitoring the scheduler (heartbeat URL)',
		},
		location: {
			de: [gap('Standort des Dienstes eintragen')],
			en: [gap('enter the location of the service')],
		},
	},
	microsoftLogin: {
		data: {
			de: 'Anmeldungen der Benutzer mit ihrem Konto im Microsoft-Mandanten des Vereins (Name, E-Mail-Adresse)',
			en: "Sign-ins of the users with their account in the club's Microsoft tenant (name, e-mail address)",
		},
		label: {
			de: 'Anmeldung der Benutzer über Microsoft Entra ID',
			en: 'Sign-in of the users through Microsoft Entra ID',
		},
		location: MICROSOFT_LOCATION,
	},
	neon: {
		data: DATABASE,
		label: { de: 'Datenbank (Neon)', en: 'Database (Neon)' },
		location: {
			de: [
				'AWS-Region des Neon-Projekts, beim Anlegen gewählt und nicht änderbar: ',
				gap(`Region eintragen (empfohlen: ${neon.recommendedRegion})`),
			],
			en: [
				'AWS region of the Neon project, chosen when it was created and fixed: ',
				gap(`enter the region (recommended: ${neon.recommendedRegion})`),
			],
		},
	},
	ownDatabase: {
		data: DATABASE,
		label: { de: 'Datenbank (PostgreSQL)', en: 'Database (PostgreSQL)' },
		location: {
			de: [gap('Standort der Datenbank eintragen')],
			en: [gap('enter the location of the database')],
		},
	},
	ownHosting: {
		data: APP,
		label: { de: 'Hosting der App (Node/Docker)', en: 'Hosting the app (Node/Docker)' },
		location: {
			de: [gap('Standort des Servers eintragen')],
			en: [gap('enter the location of the server')],
		},
	},
	r2: {
		data: FILES,
		label: { de: 'Dateispeicher (Cloudflare R2)', en: 'File storage (Cloudflare R2)' },
		location: {
			de: [
				`EU: Der Bucket liegt in der R2-Gerichtsbarkeit „${cloudflare.r2Jurisdiction}“, die das Binding der App festlegt`,
			],
			en: [
				`EU: the bucket is in the R2 jurisdiction "${cloudflare.r2Jurisdiction}", which the app's binding sets`,
			],
		},
	},
	resend: {
		data: {
			de: `${MAILS.de}; Metadaten und Logs des Versands, Rückläufer`,
			en: `${MAILS.en}; metadata and logs of the sending, bounces`,
		},
		label: { de: 'Versand der Mails über Resend', en: 'Sending the mails through Resend' },
		location: {
			de: [
				`Versand aus der Region der Domain bei Resend (z. B. ${resend.euRegion}, Irland): `,
				gap('Region eintragen'),
				'. Die Kontodaten mit Metadaten und Logs der Mails liegen laut Resend unabhängig davon in den USA',
			],
			en: [
				`Sent from the region of the domain at Resend (e.g. ${resend.euRegion}, Ireland): `,
				gap('enter the region'),
				'. According to Resend, the account data with the metadata and logs of the mails is stored in the United States regardless',
			],
		},
	},
	s3: {
		data: FILES,
		label: { de: 'Dateispeicher (S3)', en: 'File storage (S3)' },
		location: {
			de: [gap('Ort bzw. Region des S3-Speichers eintragen')],
			en: [gap('enter the location or region of the S3 storage')],
		},
	},
	vercelHosting: {
		data: APP,
		label: { de: 'Hosting der App (Vercel Functions)', en: 'Hosting the app (Vercel Functions)' },
		location: {
			de: [
				'Region der Vercel Functions: ',
				gap(
					`Region eintragen (Standard für neue Projekte: ${vercel.defaultFunctionRegion}, Washington, D.C., USA)`,
				),
				'. Laut Vertrag liegen die Hauptverarbeitungsstandorte von Vercel in den USA',
			],
			en: [
				'Region of the Vercel Functions: ',
				gap(
					`enter the region (default for new projects: ${vercel.defaultFunctionRegion}, Washington, D.C., USA)`,
				),
				". According to the agreement, Vercel's primary processing facilities are in the United States",
			],
		},
	},
	workers: {
		data: APP,
		label: {
			de: 'Hosting der App (Cloudflare Workers)',
			en: 'Hosting the app (Cloudflare Workers)',
		},
		location: {
			de: [
				'Für Aufrufe das Rechenzentrum von Cloudflare, das der Anfrage am nächsten ist (weltweites Netz). Die Zeitsteuerung (Cron Trigger), die unter anderem die Mails der Wellen verschickt, läuft laut Cloudflare auf wenig ausgelasteten Rechnern des Netzes; ihr Standort ist nicht festgelegt',
			],
			en: [
				'For requests, the Cloudflare data center closest to the request (global network). According to Cloudflare, the scheduler (Cron Trigger), which among other things sends the mails of the waves, runs on underutilized machines of the network; its location is not fixed',
			],
		},
	},
};

/** Each provider row's provider, agreement and basis of a third-country transfer. */
const ROW_TEXTS: Readonly<Record<RowId, RowTexts>> = {
	cloudflare: {
		contract: {
			de: [
				`Data Processing Addendum von Cloudflare, Version ${cloudflare.dpa.version}, gültig ab ${formatDate(cloudflare.dpa.date, 'de')}: ${cloudflare.dpa.url}`,
			],
			en: [
				`Cloudflare's Data Processing Addendum, version ${cloudflare.dpa.version}, effective ${formatDate(cloudflare.dpa.date, 'en')}: ${cloudflare.dpa.url}`,
			],
		},
		provider: same([`Cloudflare – ${cloudflare.name}, ${cloudflare.address}`]),
		transfer: {
			de: [
				`Zertifizierung nach dem EU-U.S. Data Privacy Framework; für Übermittlungen, die nicht darunter fallen, ${SCCS.de}; beides im Vertrag geregelt`,
			],
			en: [
				`Certification under the EU-U.S. Data Privacy Framework; for transfers it does not cover, ${SCCS.en}; both set out in the agreement`,
			],
		},
	},
	heartbeat: {
		contract: {
			de: [gap('Vertrag eintragen, falls der Dienst personenbezogene Daten erhält')],
			en: [gap('enter the agreement if the service receives personal data')],
		},
		provider: {
			de: [gap('Dienst hinter der Heartbeat-URL mit Sitz eintragen')],
			en: [gap('enter the service behind the heartbeat URL and its seat')],
		},
		transfer: OWN_TRANSFER,
	},
	microsoft: {
		contract: {
			de: [
				`Microsoft Products and Services Data Protection Addendum (DPA), Stand ${formatDate(microsoft.dpa.date, 'de')}: ${microsoft.dpa.url}`,
			],
			en: [
				`Microsoft Products and Services Data Protection Addendum (DPA), as of ${formatDate(microsoft.dpa.date, 'en')}: ${microsoft.dpa.url}`,
			],
		},
		provider: {
			de: [
				`Microsoft – ${microsoft.name}, ${microsoft.address}; Datenschutzvertreter für den EWR und die Schweiz: ${microsoft.representative.name}, ${microsoft.representative.address}, Irland`,
			],
			en: [
				`Microsoft – ${microsoft.name}, ${microsoft.address}; data protection representative for the EEA and Switzerland: ${microsoft.representative.name}, ${microsoft.representative.address}, Ireland`,
			],
		},
		transfer: SCCS_AND_DPF,
	},
	neon: {
		contract: {
			de: [
				`Data Processing Addendum von Databricks, Version ${neon.dpa.version} vom ${formatDate(neon.dpa.date, 'de')}, über das Master Cloud Services Agreement einbezogen: ${neon.dpa.url}; für Neon ergänzt durch den Product Specific Schedule (Neon), Stand ${formatDate(neon.schedule.date, 'de')}: ${neon.schedule.url}`,
			],
			en: [
				`Databricks' Data Processing Addendum, version ${neon.dpa.version} of ${formatDate(neon.dpa.date, 'en')}, incorporated through the Master Cloud Services Agreement: ${neon.dpa.url}; for Neon amended by the Product Specific Schedule (Neon), as of ${formatDate(neon.schedule.date, 'en')}: ${neon.schedule.url}`,
			],
		},
		provider: {
			de: [`Neon – ${neon.name} (Muttergesellschaft der ${neon.subsidiary}), ${neon.address}`],
			en: [`Neon – ${neon.name} (parent company of ${neon.subsidiary}), ${neon.address}`],
		},
		transfer: SCCS_IN_AGREEMENT,
	},
	ownDatabase: {
		contract: {
			de: [
				gap(
					'Vertrag zur Auftragsverarbeitung eintragen; entfällt, wenn der Verein die Datenbank selbst betreibt',
				),
			],
			en: [
				gap(
					'enter the data processing agreement; none is needed if the club runs the database itself',
				),
			],
		},
		provider: {
			de: [gap('Anbieter der Datenbank mit Sitz eintragen oder „eigener Server“')],
			en: [gap('enter the provider of the database and its seat, or "own server"')],
		},
		transfer: OWN_TRANSFER,
	},
	ownHosting: {
		contract: {
			de: [
				gap(
					'Vertrag zur Auftragsverarbeitung eintragen; entfällt, wenn der Verein den Server selbst betreibt',
				),
			],
			en: [
				gap(
					'enter the data processing agreement; none is needed if the club runs the server itself',
				),
			],
		},
		provider: {
			de: [gap('Hosting-Anbieter mit Sitz eintragen oder „eigener Server“')],
			en: [gap('enter the hosting provider and its seat, or "own server"')],
		},
		transfer: OWN_TRANSFER,
	},
	resend: {
		contract: {
			de: [
				`Data Processing Addendum von Resend, Stand ${formatDate(resend.dpa.date, 'de')}, Teil der Nutzungsbedingungen: ${resend.dpa.url}`,
			],
			en: [
				`Resend's Data Processing Addendum, as of ${formatDate(resend.dpa.date, 'en')}, part of the terms of service: ${resend.dpa.url}`,
			],
		},
		provider: same([`Resend – ${resend.name}, ${resend.address}`]),
		transfer: SCCS_AND_DPF,
	},
	s3: {
		contract: {
			de: [gap('Vertrag zur Auftragsverarbeitung mit dem S3-Anbieter eintragen')],
			en: [gap('enter the data processing agreement with the S3 provider')],
		},
		provider: {
			de: [gap('S3-Anbieter mit Sitz eintragen')],
			en: [gap('enter the S3 provider and its seat')],
		},
		transfer: OWN_TRANSFER,
	},
	sentry: {
		contract: {
			de: [
				`Data Processing Addendum von Sentry, Version ${sentry.dpa.version} vom ${formatDate(sentry.dpa.date, 'de')}, gilt ab der elektronischen Annahme; anzunehmen in den Organisationseinstellungen unter „Legal & Compliance“ von einem Mitglied mit der Rolle Owner oder Billing, laut Sentry für alle Tarife: ${sentry.dpa.url}`,
			],
			en: [
				`Sentry's Data Processing Addendum, version ${sentry.dpa.version} of ${formatDate(sentry.dpa.date, 'en')}, effective from the electronic acceptance; to be accepted in the organization settings under "Legal & Compliance" by a member with the role Owner or Billing, for all plans according to Sentry: ${sentry.dpa.url}`,
			],
		},
		provider: same([`Sentry – ${sentry.name}, ${sentry.address}`]),
		transfer: {
			de: [
				`Zertifizierung nach dem EU-U.S. Data Privacy Framework (im Vertrag genannt); für Übermittlungen, die nicht darunter fallen, ${SCCS.de}, Module 2 und 3, im Vertrag geregelt`,
			],
			en: [
				`Certification under the EU-U.S. Data Privacy Framework (named in the agreement); for transfers it does not cover, ${SCCS.en}, Modules 2 and 3, set out in the agreement`,
			],
		},
	},
	vercel: {
		contract: {
			de: [
				`Data Processing Addendum von Vercel, gültig ab ${formatDate(vercel.dpa.date, 'de')}: ${vercel.dpa.url}. Laut Vercel gilt er für Kunden in den Tarifen ${vercel.dpa.plans.join(' und ')}`,
			],
			en: [
				`Vercel's Data Processing Addendum, effective ${formatDate(vercel.dpa.date, 'en')}: ${vercel.dpa.url}. According to Vercel, it applies to customers on the ${vercel.dpa.plans.join(' and ')} plans`,
			],
		},
		provider: same([`Vercel – ${vercel.name}, ${vercel.address}`]),
		transfer: SCCS_IN_AGREEMENT,
	},
};

/**
 * Tells whether the instance uses something.
 *
 * @param known The profile's value; `null` when the profile does not know it.
 * @param chosen Whether the value names it.
 * @returns `ifUsed` when unknown, else `used` or `unused`.
 */
function useOf(known: unknown, chosen: boolean): Use {
	if (known === null) return 'ifUsed';
	return chosen ? 'used' : 'unused';
}

/**
 * Tells for every purpose whether the instance uses it.
 *
 * @param profile The instance's profile.
 * @returns The use of each purpose; `ifUsed` where the profile does not know.
 */
function usesOf(profile: PrivacyProfile): Readonly<Record<Purpose, Use>> {
	const { database, errorMonitoring, heartbeat, mail, microsoftLogin, platform, storage } = profile;
	return {
		blob: useOf(storage, storage === 'vercelBlob'),
		errorMonitoring: useOf(errorMonitoring, errorMonitoring === true),
		graph: useOf(mail, mail?.includes('graph') === true),
		heartbeat: useOf(heartbeat, heartbeat === true),
		microsoftLogin: useOf(microsoftLogin, microsoftLogin === true),
		neon: useOf(database, database === 'neon'),
		ownDatabase: useOf(database, database === 'postgres'),
		ownHosting: useOf(platform, platform === 'node'),
		r2: useOf(storage, storage === 'r2'),
		resend: useOf(mail, mail?.includes('resend') === true),
		s3: useOf(storage, storage === 's3'),
		vercelHosting: useOf(platform, platform === 'vercel'),
		workers: useOf(platform, platform === 'cloudflare'),
	};
}

/**
 * A key of a paragraph with its texts and gaps, to compare paragraphs.
 *
 * @param paragraph The paragraph.
 * @returns Its texts and gaps in one string.
 */
function paragraphKey(paragraph: Paragraph): string {
	return JSON.stringify(paragraph);
}

/**
 * Merges adjacent texts of a paragraph into one.
 *
 * @param inlines The texts and gaps.
 * @returns The paragraph.
 */
function mergeTexts(inlines: readonly Inline[]): Paragraph {
	const merged: Inline[] = [];
	for (const inline of inlines) {
		const lastIndex = merged.length - 1;
		const last = merged[lastIndex];
		if (typeof inline === 'string' && typeof last === 'string') merged[lastIndex] = last + inline;
		else merged.push(inline);
	}
	return merged;
}

/**
 * A paragraph that follows another one in a cell: the separator, then the paragraph with the
 * start its language writes there.
 *
 * @param locale The document's language.
 * @param part The paragraph.
 * @returns The separator and the paragraph.
 */
function continuedPart(locale: PrivacyLocale, part: Paragraph): Paragraph {
	const [first, ...rest] = part;
	return typeof first === 'string'
		? ['; ', DOCUMENT.continued[locale](first), ...rest]
		: ['; ', ...part];
}

/**
 * Puts the texts of a row's purposes into one cell, separated by `; `, each distinct text once
 * (the purposes of a row may share one).
 *
 * @param locale The document's language.
 * @param parts The paragraphs, one per purpose.
 * @returns One paragraph.
 */
function joinParts(locale: PrivacyLocale, parts: readonly Paragraph[]): Paragraph {
	const keys = parts.map((part) => paragraphKey(part));
	const distinct = parts.filter((part, index) => keys.indexOf(paragraphKey(part)) === index);
	return mergeTexts(
		distinct.flatMap((part, index) => (index === 0 ? part : continuedPart(locale, part))),
	);
}

/** The cells of a row of the processors table. */
interface ProcessorCells {
	readonly provider: Paragraph;
	readonly purpose: Paragraph;
	readonly data: Paragraph;
	readonly location: Paragraph;
	readonly contract: Paragraph;
	readonly transfer: Paragraph;
}

/** A row of the processors table: which provider row it is, its cells and whether it is used. */
interface ProcessorRow {
	readonly id: RowId;
	readonly cells: ProcessorCells;
	/** `used` when the instance uses one of the row's purposes, `ifUsed` when it may. */
	readonly use: Exclude<Use, 'unused'>;
}

function rowCells(
	locale: PrivacyLocale,
	row: RowId,
	purposes: readonly (readonly [Purpose, Use])[],
): ProcessorCells {
	const purposeTexts = purposes.map(([purpose]) => PURPOSE_TEXTS[purpose]);
	const labels = purposes.map(([purpose, use]): Paragraph => {
		const label = PURPOSE_TEXTS[purpose].label[locale];
		return [use === 'ifUsed' ? DOCUMENT.ifUsed[locale](label) : label];
	});
	const { contract, provider, transfer } = ROW_TEXTS[row];
	return {
		contract: contract[locale],
		data: joinParts(
			locale,
			purposeTexts.map(({ data }) => [data[locale]]),
		),
		location: joinParts(
			locale,
			purposeTexts.map(({ location }) => location[locale]),
		),
		provider: provider[locale],
		purpose: joinParts(locale, labels),
		transfer: transfer[locale],
	};
}

/**
 * Builds the rows of the processors table of an instance: a row per provider it uses, every
 * unknown one marked as "if used". The record of processing takes its recipients and transfers
 * from them, so both documents state the same facts.
 *
 * @param profile The instance's profile.
 * @param locale The language of the texts.
 * @returns The rows in the table's order.
 */
function processorRows(profile: PrivacyProfile, locale: PrivacyLocale): readonly ProcessorRow[] {
	const uses = usesOf(profile);
	return ROWS.flatMap(([id, purposes]) => {
		const used = purposes
			.map((purpose): readonly [Purpose, Use] => [purpose, uses[purpose]])
			.filter(([, use]) => use !== 'unused');
		if (used.length === 0) return [];
		const use = used.some(([, purposeUse]) => purposeUse === 'used') ? 'used' : 'ifUsed';
		return [{ cells: rowCells(locale, id, used), id, use }];
	});
}

/**
 * Tells whether the profile leaves a service unknown, so a document marks it as "if used".
 *
 * @param profile The instance's profile.
 * @returns Whether any service is unknown.
 */
function hasUnknownService(profile: PrivacyProfile): boolean {
	return Object.values(usesOf(profile)).includes('ifUsed');
}

/** The rows whose provider the facts name; the club fills in the others. */
type NamedRowId = keyof typeof PROVIDERS;

/** The name a provider is known by, before its company. */
const BRANDS: Readonly<Record<NamedRowId, string>> = {
	cloudflare: 'Cloudflare',
	microsoft: 'Microsoft',
	neon: 'Neon',
	resend: 'Resend',
	sentry: 'Sentry',
	vercel: 'Vercel',
};

function isNamedRow(id: RowId): id is NamedRowId {
	return Object.hasOwn(PROVIDERS, id);
}

/**
 * The provider of a row as the facts name it, with the country of its seat (the last part of its
 * address).
 *
 * @param id The row.
 * @returns Brand, company and country, or null for a row the club fills in.
 */
function providerSeat(
	id: RowId,
): Readonly<{ brand: string; company: string; country: string }> | null {
	if (!isNamedRow(id)) return null;
	const { address, name } = PROVIDERS[id];
	return { brand: BRANDS[id], company: name, country: address.split(', ').pop() ?? address };
}

/**
 * Builds the list of processors of an instance: a row per provider it uses, every unknown one
 * marked as "if used".
 *
 * @param profile The instance's profile.
 * @param locale The language of the document.
 * @returns The document.
 */
function processorsDocument(profile: PrivacyProfile, locale: PrivacyLocale): PrivacyDocument {
	const rows = processorRows(profile, locale).map(({ cells }) => [
		cells.provider,
		cells.purpose,
		cells.data,
		cells.location,
		cells.contract,
		cells.transfer,
	]);
	const intro = DOCUMENT.intro.map((paragraph) => paragraph[locale]);
	return {
		asOf: AS_OF,
		id: 'processors',
		intro: hasUnknownService(profile) ? [...intro, DOCUMENT.ifUsedNote[locale]] : intro,
		sections: [
			{
				heading: DOCUMENT.heading[locale],
				paragraphs: [],
				table: { columns: DOCUMENT.columns[locale], rows },
			},
		],
		title: DOCUMENT.title[locale],
	};
}

export {
	AS_OF,
	hasUnknownService,
	processorRows,
	processorsDocument,
	providerSeat,
	PROVIDERS,
	usesOf,
};
export type { ProcessorRow, Purpose, Use };
