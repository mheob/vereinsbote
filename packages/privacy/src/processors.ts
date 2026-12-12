/*
 * The list of processors (Art. 28 GDPR): one row per provider the profile uses, with its purposes,
 * the data, the location, the agreement and the basis of a third-country transfer.
 *
 * The provider facts live in `PROVIDERS` only, each taken from the provider's own page on
 * `AS_OF` (see `sources.md`); the German and English texts quote them. What a provider's page does
 * not state, and what only the club knows (a region it chose, its own hosting), is a gap.
 */

import type { Inline, Paragraph, PrivacyDocument } from './document';
import { gap } from './document';
import type { PrivacyLocale, PrivacyProfile } from './profile';

/** The day the provider facts were checked on the providers' pages. */
const AS_OF = '2026-12-12';

/** The Standard Contractual Clauses every agreement below refers to. */
const SCC_DECISION = '2021/914';

/** The facts about the providers, as their own pages state them (`sources.md`). */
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
		/** The region the master spec intends for the Vereinsbote's database. */
		intendedRegion: 'AWS Europe (Frankfurt), aws-eu-central-1',
		name: 'Databricks, Inc.',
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
	vercel: {
		address: '440 N Barranca Ave #4133, Covina, CA 91723, USA',
		/** The region the README tells a club to create the Blob store in. */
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
];

/** Whether the instance uses a purpose; `ifUsed` when the profile does not know. */
type Use = 'ifUsed' | 'unused' | 'used';

interface PurposeTexts {
	readonly data: string;
	readonly label: string;
	readonly location: Paragraph;
}

interface RowTexts {
	readonly contract: Paragraph;
	readonly provider: Paragraph;
	readonly transfer: Paragraph;
}

interface ProcessorTexts {
	readonly columns: readonly string[];
	/** Starts a text that follows another one in a cell after `; `. */
	readonly continued: (text: string) => string;
	readonly heading: string;
	/** Marks a purpose the profile does not know as one that applies only if used. */
	readonly ifUsed: (label: string) => string;
	readonly ifUsedNote: Paragraph;
	readonly intro: readonly Paragraph[];
	readonly purposes: Readonly<Record<Purpose, PurposeTexts>>;
	readonly rows: Readonly<Record<RowId, RowTexts>>;
	readonly title: string;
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

const { cloudflare, microsoft, neon, resend, vercel } = PROVIDERS;

function germanTexts(): ProcessorTexts {
	const app =
		'Alle Daten, die die App verarbeitet (Kontakte, Mails, Benutzer, Protokolle), und die technischen Daten der Aufrufe wie IP-Adressen';
	const database =
		'Alle gespeicherten Daten der App: Kontakte mit ihren Feldern, Sperren, Widersprüche, Rückläufer, Versand- und Aktivitätsprotokoll, Benutzer und Sitzungen';
	const files = 'Bilder der Mails (Logos, Bildersammlung) und Anhänge der Mails, z. B. Rechnungen';
	const mails = 'Mails mit Empfängeradressen, Inhalt und Anhängen';
	const microsoftLocation: Paragraph = [
		'Exchange Online und Microsoft Entra ID gehören zur EU-Datengrenze (EU Data Boundary): Für Kunden in ihrem Geltungsbereich speichert und verarbeitet Microsoft die Daten in der EU und der EFTA, mit den von Microsoft genannten Ausnahmen. Bei Microsoft 365 entscheidet das Land, in dem der Mandant angemeldet ist: ',
		gap('Land des Mandanten im Microsoft 365 Admin Center prüfen'),
	];
	const sccs = `Standardvertragsklauseln der EU (Durchführungsbeschluss (EU) ${SCC_DECISION})`;
	const sccsAndDpf = `${sccs} und Zertifizierung nach dem EU-U.S. Data Privacy Framework, beides im Vertrag genannt`;
	const ownTransfer = [gap('Grundlage eintragen, falls Daten in ein Drittland gehen')];

	return {
		columns: ['Anbieter', 'Zweck', 'Daten', 'Ort bzw. Region', 'Vertrag', 'Drittlandübermittlung'],
		// German nouns keep their capital letter.
		continued: (text) => text,
		heading: 'Dienste und Anbieter',
		ifUsed: (label) => `${label}, falls genutzt`,
		ifUsedNote: [
			'Ein Zweck mit „falls genutzt“ gilt nur, wenn der Verein den Dienst nutzt; sonst entfällt er.',
		],
		intro: [
			[
				'Diese Vorlage ist keine Rechtsberatung. Der Verein prüft sie, füllt die markierten Lücken und hält sie aktuell.',
			],
			[
				'Sie nennt die Dienste, die beim Betrieb des Vereinsboten personenbezogene Daten im Auftrag des Vereins verarbeiten. Die Angaben zu Anbietern, Verträgen und Drittlandübermittlungen stammen von den Seiten der Anbieter zum Stand dieser Vorlage; Anbieter ändern sie, deshalb vor der Verwendung die Links prüfen.',
			],
			[
				'Der Verein prüft bei jedem Anbieter, ob der Vertrag zur Auftragsverarbeitung für seinen Tarif gilt und abgeschlossen ist.',
			],
		],
		purposes: {
			blob: {
				data: files,
				label: 'Dateispeicher (Vercel Blob)',
				location: [
					'Region des Blob-Stores, beim Anlegen gewählt und nicht änderbar: ',
					gap(`Region eintragen (laut Anleitung ${vercel.blobRegion}, Frankfurt)`),
				],
			},
			graph: {
				data: `${mails}; Rückläufer-Berichte im Postfach des Absenders`,
				label: 'Versand der Mails über Microsoft Graph (Exchange Online)',
				location: microsoftLocation,
			},
			heartbeat: {
				data: 'Nur der Aufruf der URL bei jedem Lauf der Zeitsteuerung (Zeitpunkt, IP-Adresse des Servers), keine Kontakt- oder Benutzerdaten',
				label: 'Überwachung der Zeitsteuerung (Heartbeat-URL)',
				location: [gap('Standort des Dienstes eintragen')],
			},
			microsoftLogin: {
				data: 'Anmeldungen der Benutzer mit ihrem Konto im Microsoft-Mandanten des Vereins (Name, E-Mail-Adresse)',
				label: 'Anmeldung der Benutzer über Microsoft Entra ID',
				location: microsoftLocation,
			},
			neon: {
				data: database,
				label: 'Datenbank (Neon)',
				location: [
					'AWS-Region des Neon-Projekts, beim Anlegen gewählt und nicht änderbar: ',
					gap(`Region eintragen (vorgesehen: ${neon.intendedRegion})`),
				],
			},
			ownDatabase: {
				data: database,
				label: 'Datenbank (PostgreSQL)',
				location: [gap('Standort der Datenbank eintragen')],
			},
			ownHosting: {
				data: app,
				label: 'Hosting der App (Node/Docker)',
				location: [gap('Standort des Servers eintragen')],
			},
			r2: {
				data: files,
				label: 'Dateispeicher (Cloudflare R2)',
				location: [
					`EU: Der Bucket liegt in der R2-Gerichtsbarkeit „${cloudflare.r2Jurisdiction}“, die das Binding der App festlegt`,
				],
			},
			resend: {
				data: `${mails}; Metadaten und Logs des Versands, Rückläufer`,
				label: 'Versand der Mails über Resend',
				location: [
					`Versand aus der Region der Domain bei Resend (z. B. ${resend.euRegion}, Irland): `,
					gap('Region eintragen'),
					'. Die Kontodaten mit Metadaten und Logs der Mails liegen laut Resend unabhängig davon in den USA',
				],
			},
			s3: {
				data: files,
				label: 'Dateispeicher (S3)',
				location: [gap('Ort bzw. Region des S3-Speichers eintragen')],
			},
			vercelHosting: {
				data: app,
				label: 'Hosting der App (Vercel Functions)',
				location: [
					'Region der Vercel Functions: ',
					gap(
						`Region eintragen (Standard für neue Projekte: ${vercel.defaultFunctionRegion}, Washington, D.C., USA)`,
					),
					'. Laut Vertrag liegen die Hauptverarbeitungsstandorte von Vercel in den USA',
				],
			},
			workers: {
				data: app,
				label: 'Hosting der App (Cloudflare Workers)',
				location: [
					'Das Rechenzentrum von Cloudflare, das der Anfrage am nächsten ist (weltweites Netz)',
				],
			},
		},
		rows: {
			cloudflare: {
				contract: [
					`Data Processing Addendum von Cloudflare, Version ${cloudflare.dpa.version}, gültig ab ${formatDate(cloudflare.dpa.date, 'de')}: ${cloudflare.dpa.url}`,
				],
				provider: [`Cloudflare – ${cloudflare.name}, ${cloudflare.address}`],
				transfer: [
					`Zertifizierung nach dem EU-U.S. Data Privacy Framework; für Übermittlungen, die nicht darunter fallen, ${sccs}; beides im Vertrag geregelt`,
				],
			},
			heartbeat: {
				contract: [gap('Vertrag eintragen, falls der Dienst personenbezogene Daten erhält')],
				provider: [gap('Dienst hinter der Heartbeat-URL mit Sitz eintragen')],
				transfer: ownTransfer,
			},
			microsoft: {
				contract: [
					`Microsoft Products and Services Data Protection Addendum (DPA), Stand ${formatDate(microsoft.dpa.date, 'de')}: ${microsoft.dpa.url}`,
				],
				provider: [
					`Microsoft – ${microsoft.name}, ${microsoft.address}; Datenschutzvertreter für den EWR und die Schweiz: ${microsoft.representative.name}, ${microsoft.representative.address}, Irland`,
				],
				transfer: [sccsAndDpf],
			},
			neon: {
				contract: [
					`Data Processing Addendum von Databricks, Version ${neon.dpa.version} vom ${formatDate(neon.dpa.date, 'de')}, über das Master Cloud Services Agreement einbezogen: ${neon.dpa.url}; für Neon ergänzt durch den Product Specific Schedule (Neon), Stand ${formatDate(neon.schedule.date, 'de')}: ${neon.schedule.url}`,
				],
				provider: [
					`Neon – ${neon.name} (Muttergesellschaft der ${neon.subsidiary}), ${neon.address}`,
				],
				transfer: [`${sccs}, im Vertrag vereinbart`],
			},
			ownDatabase: {
				contract: [
					gap(
						'Vertrag zur Auftragsverarbeitung eintragen; entfällt, wenn der Verein die Datenbank selbst betreibt',
					),
				],
				provider: [gap('Anbieter der Datenbank mit Sitz eintragen oder „eigener Server“')],
				transfer: ownTransfer,
			},
			ownHosting: {
				contract: [
					gap(
						'Vertrag zur Auftragsverarbeitung eintragen; entfällt, wenn der Verein den Server selbst betreibt',
					),
				],
				provider: [gap('Hosting-Anbieter mit Sitz eintragen oder „eigener Server“')],
				transfer: ownTransfer,
			},
			resend: {
				contract: [
					`Data Processing Addendum von Resend, Stand ${formatDate(resend.dpa.date, 'de')}, Teil der Nutzungsbedingungen: ${resend.dpa.url}`,
				],
				provider: [`Resend – ${resend.name}, ${resend.address}`],
				transfer: [sccsAndDpf],
			},
			s3: {
				contract: [gap('Vertrag zur Auftragsverarbeitung mit dem S3-Anbieter eintragen')],
				provider: [gap('S3-Anbieter mit Sitz eintragen')],
				transfer: ownTransfer,
			},
			vercel: {
				contract: [
					`Data Processing Addendum von Vercel, gültig ab ${formatDate(vercel.dpa.date, 'de')}: ${vercel.dpa.url}. Laut Vercel gilt er für Kunden in den Tarifen ${vercel.dpa.plans.join(' und ')}`,
				],
				provider: [`Vercel – ${vercel.name}, ${vercel.address}`],
				transfer: [`${sccs}, im Vertrag vereinbart`],
			},
		},
		title: 'Auftragsverarbeiter (Art. 28 DSGVO)',
	};
}

function englishTexts(): ProcessorTexts {
	const app =
		'All data the app processes (contacts, mails, users, logs) and the technical data of requests such as IP addresses';
	const database =
		'All data the app stores: contacts with their fields, suppressions, opt-outs, bounces, the send log and the activity log, users and sessions';
	const files =
		'Images of the mails (logos, image library) and attachments of the mails, e.g. invoices';
	const mails = 'Mails with recipient addresses, content and attachments';
	const microsoftLocation: Paragraph = [
		'Exchange Online and Microsoft Entra ID are part of the EU Data Boundary: for customers in its scope, Microsoft stores and processes the data in the EU and EFTA, with the exceptions Microsoft names. For Microsoft 365, the country the tenant signed up in decides: ',
		gap("check the tenant's country in the Microsoft 365 admin center"),
	];
	const sccs = `EU Standard Contractual Clauses (Implementing Decision (EU) ${SCC_DECISION})`;
	const sccsAndDpf = `${sccs} and certification under the EU-U.S. Data Privacy Framework, both named in the agreement`;
	const ownTransfer = [gap('enter the basis if data goes to a third country')];

	return {
		columns: [
			'Provider',
			'Purpose',
			'Data',
			'Location or region',
			'Agreement',
			'Third-country transfer',
		],
		continued: (text) =>
			ENGLISH_COMMON_START.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text,
		heading: 'Services and providers',
		ifUsed: (label) => `${label}, if used`,
		ifUsedNote: [
			'A purpose marked "if used" applies only when the club uses the service; otherwise it is dropped.',
		],
		intro: [
			[
				'This template is not legal advice. The club checks it, fills in the marked gaps and keeps it up to date.',
			],
			[
				"It names the services that process personal data on behalf of the club when it runs the Vereinsbote. The facts about providers, agreements and third-country transfers come from the providers' own pages as of the date of this template; providers change them, so check the links before using it.",
			],
			[
				'For each provider, the club checks that the data processing agreement covers its plan and has been concluded.',
			],
		],
		purposes: {
			blob: {
				data: files,
				label: 'File storage (Vercel Blob)',
				location: [
					'Region of the Blob store, chosen when it was created and fixed: ',
					gap(`enter the region (${vercel.blobRegion}, Frankfurt, as the setup guide says)`),
				],
			},
			graph: {
				data: `${mails}; bounce reports in the sender's mailbox`,
				label: 'Sending the mails through Microsoft Graph (Exchange Online)',
				location: microsoftLocation,
			},
			heartbeat: {
				data: 'Only the request of the URL at each run of the scheduler (time, IP address of the server), no data of contacts or users',
				label: 'Monitoring the scheduler (heartbeat URL)',
				location: [gap('enter the location of the service')],
			},
			microsoftLogin: {
				data: "Sign-ins of the users with their account in the club's Microsoft tenant (name, e-mail address)",
				label: 'Sign-in of the users through Microsoft Entra ID',
				location: microsoftLocation,
			},
			neon: {
				data: database,
				label: 'Database (Neon)',
				location: [
					'AWS region of the Neon project, chosen when it was created and fixed: ',
					gap(`enter the region (intended: ${neon.intendedRegion})`),
				],
			},
			ownDatabase: {
				data: database,
				label: 'Database (PostgreSQL)',
				location: [gap('enter the location of the database')],
			},
			ownHosting: {
				data: app,
				label: 'Hosting the app (Node/Docker)',
				location: [gap('enter the location of the server')],
			},
			r2: {
				data: files,
				label: 'File storage (Cloudflare R2)',
				location: [
					`EU: the bucket is in the R2 jurisdiction "${cloudflare.r2Jurisdiction}", which the app's binding sets`,
				],
			},
			resend: {
				data: `${mails}; metadata and logs of the sending, bounces`,
				label: 'Sending the mails through Resend',
				location: [
					`Sent from the region of the domain at Resend (e.g. ${resend.euRegion}, Ireland): `,
					gap('enter the region'),
					'. According to Resend, the account data with the metadata and logs of the mails is stored in the United States regardless',
				],
			},
			s3: {
				data: files,
				label: 'File storage (S3)',
				location: [gap('enter the location or region of the S3 storage')],
			},
			vercelHosting: {
				data: app,
				label: 'Hosting the app (Vercel Functions)',
				location: [
					'Region of the Vercel Functions: ',
					gap(
						`enter the region (default for new projects: ${vercel.defaultFunctionRegion}, Washington, D.C., USA)`,
					),
					". According to the agreement, Vercel's primary processing facilities are in the United States",
				],
			},
			workers: {
				data: app,
				label: 'Hosting the app (Cloudflare Workers)',
				location: ['The Cloudflare data center closest to the request (global network)'],
			},
		},
		rows: {
			cloudflare: {
				contract: [
					`Cloudflare's Data Processing Addendum, version ${cloudflare.dpa.version}, effective ${formatDate(cloudflare.dpa.date, 'en')}: ${cloudflare.dpa.url}`,
				],
				provider: [`Cloudflare – ${cloudflare.name}, ${cloudflare.address}`],
				transfer: [
					`Certification under the EU-U.S. Data Privacy Framework; for transfers it does not cover, ${sccs}; both set out in the agreement`,
				],
			},
			heartbeat: {
				contract: [gap('enter the agreement if the service receives personal data')],
				provider: [gap('enter the service behind the heartbeat URL and its seat')],
				transfer: ownTransfer,
			},
			microsoft: {
				contract: [
					`Microsoft Products and Services Data Protection Addendum (DPA), as of ${formatDate(microsoft.dpa.date, 'en')}: ${microsoft.dpa.url}`,
				],
				provider: [
					`Microsoft – ${microsoft.name}, ${microsoft.address}; data protection representative for the EEA and Switzerland: ${microsoft.representative.name}, ${microsoft.representative.address}, Ireland`,
				],
				transfer: [sccsAndDpf],
			},
			neon: {
				contract: [
					`Databricks' Data Processing Addendum, version ${neon.dpa.version} of ${formatDate(neon.dpa.date, 'en')}, incorporated through the Master Cloud Services Agreement: ${neon.dpa.url}; for Neon amended by the Product Specific Schedule (Neon), as of ${formatDate(neon.schedule.date, 'en')}: ${neon.schedule.url}`,
				],
				provider: [`Neon – ${neon.name} (parent company of ${neon.subsidiary}), ${neon.address}`],
				transfer: [`${sccs}, agreed in the agreement`],
			},
			ownDatabase: {
				contract: [
					gap(
						'enter the data processing agreement; none is needed if the club runs the database itself',
					),
				],
				provider: [gap('enter the provider of the database and its seat, or "own server"')],
				transfer: ownTransfer,
			},
			ownHosting: {
				contract: [
					gap(
						'enter the data processing agreement; none is needed if the club runs the server itself',
					),
				],
				provider: [gap('enter the hosting provider and its seat, or "own server"')],
				transfer: ownTransfer,
			},
			resend: {
				contract: [
					`Resend's Data Processing Addendum, as of ${formatDate(resend.dpa.date, 'en')}, part of the terms of service: ${resend.dpa.url}`,
				],
				provider: [`Resend – ${resend.name}, ${resend.address}`],
				transfer: [sccsAndDpf],
			},
			s3: {
				contract: [gap('enter the data processing agreement with the S3 provider')],
				provider: [gap('enter the S3 provider and its seat')],
				transfer: ownTransfer,
			},
			vercel: {
				contract: [
					`Vercel's Data Processing Addendum, effective ${formatDate(vercel.dpa.date, 'en')}: ${vercel.dpa.url}. According to Vercel, it applies to customers on the ${vercel.dpa.plans.join(' and ')} plans`,
				],
				provider: [`Vercel – ${vercel.name}, ${vercel.address}`],
				transfer: [`${sccs}, agreed in the agreement`],
			},
		},
		title: 'Processors (Art. 28 GDPR)',
	};
}

const TEXTS: Readonly<Record<PrivacyLocale, ProcessorTexts>> = {
	de: germanTexts(),
	en: englishTexts(),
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
	const { database, heartbeat, mail, microsoftLogin, platform, storage } = profile;
	return {
		blob: useOf(storage, storage === 'vercelBlob'),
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
 * @param texts The texts of the document's language.
 * @param part The paragraph.
 * @returns The separator and the paragraph.
 */
function continuedPart(texts: ProcessorTexts, part: Paragraph): Paragraph {
	const [first, ...rest] = part;
	return typeof first === 'string' ? ['; ', texts.continued(first), ...rest] : ['; ', ...part];
}

/**
 * Puts the texts of a row's purposes into one cell, separated by `; `, each distinct text once
 * (the purposes of a row may share one).
 *
 * @param texts The texts of the document's language.
 * @param parts The paragraphs, one per purpose.
 * @returns One paragraph.
 */
function joinParts(texts: ProcessorTexts, parts: readonly Paragraph[]): Paragraph {
	const keys = parts.map((part) => paragraphKey(part));
	const distinct = parts.filter((part, index) => keys.indexOf(paragraphKey(part)) === index);
	return mergeTexts(
		distinct.flatMap((part, index) => (index === 0 ? part : continuedPart(texts, part))),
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

/** A row of the processors table: which provider row it is, and its cells. */
interface ProcessorRow {
	readonly id: RowId;
	readonly cells: ProcessorCells;
}

function rowCells(
	texts: ProcessorTexts,
	row: RowId,
	purposes: readonly (readonly [Purpose, Use])[],
): ProcessorCells {
	const purposeTexts = purposes.map(([purpose]) => texts.purposes[purpose]);
	const labels = purposes.map(([purpose, use]): Paragraph => {
		const { label } = texts.purposes[purpose];
		return [use === 'ifUsed' ? texts.ifUsed(label) : label];
	});
	const { contract, provider, transfer } = texts.rows[row];
	return {
		contract,
		data: joinParts(
			texts,
			purposeTexts.map(({ data }) => [data]),
		),
		location: joinParts(
			texts,
			purposeTexts.map(({ location }) => location),
		),
		provider,
		purpose: joinParts(texts, labels),
		transfer,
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
	const texts = TEXTS[locale];
	const uses = usesOf(profile);
	return ROWS.flatMap(([id, purposes]) => {
		const used = purposes
			.map((purpose): readonly [Purpose, Use] => [purpose, uses[purpose]])
			.filter(([, use]) => use !== 'unused');
		return used.length === 0 ? [] : [{ cells: rowCells(texts, id, used), id }];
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
	const texts = TEXTS[locale];
	const rows = processorRows(profile, locale).map(({ cells }) => [
		cells.provider,
		cells.purpose,
		cells.data,
		cells.location,
		cells.contract,
		cells.transfer,
	]);
	return {
		asOf: AS_OF,
		id: 'processors',
		intro: hasUnknownService(profile) ? [...texts.intro, texts.ifUsedNote] : texts.intro,
		sections: [{ heading: texts.heading, paragraphs: [], table: { columns: texts.columns, rows } }],
		title: texts.title,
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
