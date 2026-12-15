/*
 * The entry for the record of processing activities (Art. 30 GDPR): controller, name and purposes,
 * legal bases to check, data subjects, categories of data, recipients, transfers to third
 * countries, retention periods and the technical and organisational measures.
 *
 * Provider facts come from the processors list only (`processors.ts`): the recipients are its rows,
 * and the transfers copy their location and transfer cells, so both documents say the same for a
 * profile. Storage in the EU is stated only where a fact says so (the R2 jurisdiction); a region the
 * club chooses stays a gap there, and the measures name only the Vereinsbote's recommendation.
 *
 * Every text is written once per language, side by side.
 */

import type { Paragraph, PrivacyDocument, Section } from './document';
import { gap } from './document';
import type { ProcessorRow, Purpose, Use } from './processors';
import {
	AS_OF,
	hasUnknownService,
	processorRows,
	providerSeat,
	PROVIDERS,
	usesOf,
} from './processors';
import type { Localized, PrivacyLocale, PrivacyProfile } from './profile';

type Retention = NonNullable<PrivacyProfile['retention']>;

/**
 * The periods a new instance starts with (`DEFAULT_RETENTION` in the app's `retention-limits.ts`;
 * a test of the app compares them).
 */
const DEFAULT_RETENTION: Retention = { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 };

/**
 * The periods of the short-lived sign-in data the record names. They mirror the app: the login
 * link's `LOGIN_LINK_TTL_SECONDS`, `SESSION_TTL_SECONDS` and `SESSION_REFRESH_AGE_SECONDS` in
 * `auth.ts`, `LOGIN_LINK_WINDOW_SECONDS` in `sign-in-limits.ts` and `STALE_RATE_LIMIT_MS` in
 * `prune.ts`; a test of the app compares them. `oauthStateMinutes` mirrors the fixed validity of
 * the record Better Auth writes when a Microsoft sign-in starts (`generateState`: `expiresAt` is
 * now plus 600 000 ms); a test of the app reads that record and compares it.
 */
const SIGN_IN_PERIODS = {
	loginLinkMinutes: 15,
	loginLinkWindowSeconds: 60,
	oauthStateMinutes: 10,
	rateLimitIdleSeconds: 120,
	sessionDays: 7,
	sessionRefreshDays: 1,
} as const;

const UNITS = {
	day: { de: ['Tag', 'Tage'], en: ['day', 'days'] },
	minute: { de: ['Minute', 'Minuten'], en: ['minute', 'minutes'] },
	second: { de: ['Sekunde', 'Sekunden'], en: ['second', 'seconds'] },
} as const;

/**
 * A count with its unit in both languages, "1 day" against "7 days".
 *
 * @param count The count.
 * @param unit The unit.
 * @returns The text in each language.
 */
function quantity(count: number, unit: keyof typeof UNITS): Localized {
	const [germanOne, germanMany] = UNITS[unit].de;
	const [englishOne, englishMany] = UNITS[unit].en;
	return {
		de: `${count} ${count === 1 ? germanOne : germanMany}`,
		en: `${count} ${count === 1 ? englishOne : englishMany}`,
	};
}

const LINK_MINUTES = quantity(SIGN_IN_PERIODS.loginLinkMinutes, 'minute');
const WINDOW_SECONDS = quantity(SIGN_IN_PERIODS.loginLinkWindowSeconds, 'second');
const STATE_MINUTES = quantity(SIGN_IN_PERIODS.oauthStateMinutes, 'minute');
const IDLE_SECONDS = quantity(SIGN_IN_PERIODS.rateLimitIdleSeconds, 'second');
const SESSION_DAYS = quantity(SIGN_IN_PERIODS.sessionDays, 'day');
const REFRESH_DAYS = quantity(SIGN_IN_PERIODS.sessionRefreshDays, 'day');

const TITLE: Localized = {
	de: 'Verzeichnis von Verarbeitungstätigkeiten: E-Mails mit dem Vereinsboten (Art. 30 DSGVO)',
	en: 'Record of processing activities: e-mails with the Vereinsbote (Art. 30 GDPR)',
};

const INTRO: Localized<readonly string[]> = {
	de: [
		'Diese Vorlage ist keine Rechtsberatung. Der Verein prüft sie, füllt die markierten Lücken und hält sie aktuell.',
		'Sie ist ein Eintrag für das Verzeichnis von Verarbeitungstätigkeiten des Vereins: die Verarbeitung personenbezogener Daten mit dem Vereinsboten. Was „zum Prüfen“ markiert ist, ist ein Vorschlag, den der Verein selbst bewertet. Die Angaben zu den Anbietern übernimmt sie aus der Liste der Auftragsverarbeiter, zum Stand dieser Vorlage.',
	],
	en: [
		'This template is not legal advice. The club checks it, fills in the marked gaps and keeps it up to date.',
		'It is an entry for the record of processing activities of the club: the processing of personal data with the Vereinsbote. What is marked "to check" is a suggestion the club assesses itself. It takes the facts about the providers from the list of processors, as of the date of this template.',
	],
};

const IF_USED_NOTE: Localized = {
	de: 'Ein Dienst mit „falls genutzt“ gilt nur, wenn der Verein ihn nutzt; sonst entfällt er.',
	en: 'A service marked "if used" applies only when the club uses it; otherwise it is dropped.',
};

const CONTROLLER = {
	heading: { de: 'Verantwortlicher', en: 'Controller' },
	paragraphs: [
		{
			de: ['Verein: ', gap('Name, Anschrift und Kontakt des Vereins eintragen')],
			en: ['Club: ', gap('enter the name, address and contact details of the club')],
		},
		{
			de: ['Vertreten durch: ', gap('vertretungsberechtigten Vorstand eintragen')],
			en: ['Represented by: ', gap('enter the board members who represent the club')],
		},
		{
			de: ['Datenschutzbeauftragter: ', gap('Name und Kontakt eintragen, oder „nicht benannt“')],
			en: ['Data protection officer: ', gap('enter name and contact details, or "none appointed"')],
		},
	],
} as const satisfies Readonly<{ heading: Localized; paragraphs: readonly Localized<Paragraph>[] }>;

const PURPOSES = {
	heading: { de: 'Bezeichnung und Zweck', en: 'Name and purposes' },
	intro: {
		de: 'Bezeichnung: E-Mails des Vereins an Mitglieder und Partner mit dem Vereinsboten. Zwecke:',
		en: 'Name: e-mails of the club to members and partners with the Vereinsbote. Purposes:',
	},
	list: [
		{
			de: 'Glückwünsche zu Geburtstagen und Jubiläen, automatisch nach Datumsregeln',
			en: 'Congratulations on birthdays and anniversaries, sent automatically by date rules',
		},
		{
			de: 'Einladungen zu Veranstaltungen, auf Wunsch mit Termin für den Kalender',
			en: 'Invitations to events, optionally with a calendar entry',
		},
		{ de: 'Rundschreiben an Mitglieder und Partner', en: 'Circulars to members and partners' },
		{ de: 'Rechnungen und Gutschriften an Partner', en: 'Invoices and credit notes to partners' },
		{
			de: 'Sperren, Widersprüche und unzustellbare Adressen beachten, damit nur Mails bekommt, wer sie bekommen soll',
			en: 'Honouring suppressions, opt-outs and undeliverable addresses, so that only those who should get mails get them',
		},
		{
			de: 'Anmeldung der Benutzer der App und ihre Rechte',
			en: 'Sign-in of the users of the app and their rights',
		},
		{
			de: 'Nachweis von Versand und Änderungen (Versand- und Aktivitätsprotokoll)',
			en: 'Evidence of sending and changes (send log and activity log)',
		},
	],
} as const satisfies Readonly<{ heading: Localized; intro: Localized; list: readonly Localized[] }>;

const LEGAL_BASES = {
	heading: {
		de: 'Rechtsgrundlagen (Vorschlag zum Prüfen)',
		en: 'Legal bases (suggestion to check)',
	},
	intro: {
		de: [
			'Ein Vorschlag, keine Bewertung. Welche Rechtsgrundlage trägt, hängt von der Satzung, den Beschlüssen und der Praxis des Vereins ab; er prüft die Vorschläge und trägt das Ergebnis ein: ',
			gap('geprüfte Rechtsgrundlagen eintragen'),
		],
		en: [
			'A suggestion, not an assessment. Which legal basis applies depends on the statutes, resolutions and practice of the club; it checks the suggestions and enters the result: ',
			gap('enter the legal bases checked'),
		],
	},
	list: [
		{
			de: 'Einladungen und Rundschreiben an Mitglieder: Art. 6 Abs. 1 lit. b DSGVO (Mitgliedschaft nach der Satzung)',
			en: 'Invitations and circulars to members: Art. 6(1)(b) GDPR (membership under the statutes)',
		},
		{
			de: 'Glückwünsche zu Geburtstagen und Jubiläen: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Pflege der Mitgliedschaft) oder eine Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO; einen Widerspruch gegen einen Anlass trägt die App ein',
			en: 'Congratulations on birthdays and anniversaries: Art. 6(1)(f) GDPR (legitimate interest in caring for the membership) or consent under Art. 6(1)(a) GDPR; the app records an opt-out of an occasion',
		},
		{
			de: 'Mails, Rechnungen und Gutschriften an Partner: Art. 6 Abs. 1 lit. b DSGVO (Vertrag mit dem Partner) oder lit. f (berechtigtes Interesse)',
			en: 'Mails, invoices and credit notes to partners: Art. 6(1)(b) GDPR (contract with the partner) or (f) (legitimate interest)',
		},
		{
			de: 'Benutzer der App: Art. 6 Abs. 1 lit. b oder f DSGVO (ihre Aufgabe im Verein)',
			en: 'Users of the app: Art. 6(1)(b) or (f) GDPR (their role in the club)',
		},
		{
			de: 'Sperren, Widersprüche und Protokolle: Art. 6 Abs. 1 lit. c DSGVO (Widersprüche beachten) und lit. f (Versand und Änderungen nachweisen)',
			en: 'Suppressions, opt-outs and logs: Art. 6(1)(c) GDPR (honouring objections) and (f) (evidence of sending and changes)',
		},
	],
} as const satisfies Readonly<{
	heading: Localized;
	intro: Localized<Paragraph>;
	list: readonly Localized[];
}>;

const DATA_SUBJECTS = {
	heading: { de: 'Betroffene Personen', en: 'Data subjects' },
	list: [
		{
			de: 'Mitglieder des Vereins, aus dem Import der Mitgliederverwaltung',
			en: 'Members of the club, from the import of the membership management',
		},
		{
			de: 'Partner des Vereins, z. B. Firmen, Sponsoren und ihre Ansprechpersonen, aus dem Partner-Import oder von Benutzern in der App angelegt',
			en: 'Partners of the club, e.g. companies, sponsors and their contact persons, from the partner import or added by users in the app',
		},
		{
			de: 'Frühere Mitglieder und Partner, solange zu ihnen noch Einträge gespeichert sind (Versandprotokoll, Sperren, Widersprüche, Merkbuch, Aktivitätsprotokoll)',
			en: 'Former members and partners, as long as entries about them are still stored (send log, suppressions, opt-outs, logbook, activity log)',
		},
		{
			de: 'Benutzer der App, die ein Admin einlädt',
			en: 'Users of the app, whom an admin invites',
		},
		{
			de: 'Personen, die auf der Anmeldeseite eine E-Mail-Adresse eingeben, auch ohne eingeladen zu sein',
			en: 'People who enter an e-mail address on the sign-in page, even without being invited',
		},
	],
} as const satisfies Readonly<{ heading: Localized; list: readonly Localized[] }>;

const DATA = {
	files: {
		de: 'Bilder und Anhänge der Mails (Logos, Bildersammlung, Rechnungen)',
		en: 'Images and attachments of the mails (logos, image library, invoices)',
	},
	filesIfUsed: {
		de: ', falls ein Dateispeicher eingerichtet ist',
		en: ', if a file storage is set up',
	},
	/** The built-in fields of each kind, for a profile that does not know the instance's fields. */
	generic: {
		member: {
			de: 'Mitgliedsnummer, Firma, Vor- und Nachname, E-Mail-Adresse, Geschlecht, Geburtsdatum, Eintritts- und Austrittsdatum, Anschrift; Zusatzfelder, falls angelegt',
			en: 'member number, organization, first and last name, e-mail address, gender, date of birth, entry and exit date, address; custom fields, if any',
		},
		partner: {
			de: 'Kundennummer, Firma, Vor- und Nachname, E-Mail-Adresse, Rechnungs-E-Mail, Geschlecht, Geburtsdatum, Anschrift; Zusatzfelder, falls angelegt',
			en: 'customer number, organization, first and last name, e-mail address, invoice e-mail, gender, date of birth, address; custom fields, if any',
		},
	},
	heading: { de: 'Datenkategorien', en: 'Categories of data' },
	master: {
		member: { de: 'Stammdaten der Mitglieder: ', en: 'Master data of members: ' },
		partner: { de: 'Stammdaten der Partner: ', en: 'Master data of partners: ' },
	},
	microsoft: {
		de: (ifSetUp: boolean) =>
			`Anmeldung über Microsoft Entra ID${ifSetUp ? ' (falls eingerichtet)' : ''}: die Kennung des Kontos bei Microsoft und der Umfang der Anmeldung je Benutzer; die App speichert keine Token von Microsoft. Wer die Anmeldung über Microsoft startet, auch ohne eingeladen zu sein, legt kurz einen Datensatz mit Rücksprungadresse und Prüfwerten des Ablaufs an, ohne E-Mail-Adresse`,
		en: (ifSetUp: boolean) =>
			`Sign-in through Microsoft Entra ID${ifSetUp ? ' (if set up)' : ''}: the identifier of the account at Microsoft and the scope of the sign-in per user; the app stores no tokens from Microsoft. Whoever starts the sign-in through Microsoft, even without being invited, briefly creates a record with the return address and check values of the flow, without an e-mail address`,
	},
	noFields: { de: 'keine', en: 'none' },
	others: [
		{
			de: 'Gruppen der Mitglieder und Schlagworte der Partner',
			en: 'Groups of members and tags of partners',
		},
		{
			de: 'Sperren, Widersprüche gegen die Mails eines Bereichs oder Anlasses und Markierungen unzustellbarer Adressen',
			en: 'Suppressions, opt-outs of the mails of an area or an occasion, and marks of undeliverable addresses',
		},
		{
			de: 'Protokoll der Schlüsselwechsel: frühere Kundennummern und Adressen eines Partners, damit ein Abmeldelink aus einer älteren Mail weiter wirkt',
			en: 'Log of key changes: former customer numbers and addresses of a partner, so that an unsubscribe link in an older mail still works',
		},
		{
			de: 'Versandprotokoll: verschickte Mails mit Empfängeradresse, Betreff, Inhalt, Anhängen, Zeitpunkt und Stand des Versands; bei Rechnungen Nummer, Datum, Fälligkeit und Betrag, bei Einladungen der Termin',
			en: 'Send log: sent mails with the address of the recipient, subject, content, attachments, time and state of sending; for invoices the number, date, due date and amount, for invitations the event',
		},
		{
			de: 'Merkbuch der automatischen Mails: zu welchem Anlass ein Kontakt in welchem Jahr eine Mail bekommen hat oder warum nicht',
			en: 'Logbook of the automatic mails: for which occasion a contact got a mail in which year, or why not',
		},
		{
			de: 'Benutzer: Name, E-Mail-Adresse, Sprache, Rolle und Rechte pro Bereich; Sitzungen mit IP-Adresse und Browserkennung',
			en: 'Users: name, e-mail address, language, role and rights per area; sessions with IP address and user agent',
		},
		{
			de: 'Technische Daten der Anmeldung und des Missbrauchsschutzes (kurzlebig): Datensätze der Anmelde-Links mit der E-Mail-Adresse, die jemand auf der Anmeldeseite eingegeben hat, auch ohne Einladung; je Adresse ein Zeitfenster und ein Tageszähler der Anmelde-Links, nur als HMAC der Adresse gespeichert, nicht im Klartext; Zähler des Ratenbegrenzers mit IP-Adresse und Pfad der Anfrage',
			en: 'Technical data of sign-in and abuse protection (short-lived): records of the login links with the e-mail address someone entered on the sign-in page, even without an invitation; per address a time window and a daily count of the login links, stored only as an HMAC of the address, not in plain text; counters of the rate limiter with the IP address and the path of the request',
		},
		{
			de: 'Aktivitätsprotokoll: wer wann was in der App getan hat; Kontakte nennt es nur mit Nummer oder ID',
			en: 'Activity log: who did what in the app and when; it names contacts only by number or ID',
		},
	],
} as const;

const RECIPIENTS = {
	heading: { de: 'Empfänger', en: 'Recipients' },
	paragraphs: [
		{
			de: [
				'Im Verein: die Benutzer der App, jeweils nur mit den Daten, die ihre Rechte pro Bereich und Feld freigeben.',
			],
			en: [
				'Within the club: the users of the app, each only with the data their rights per area and field release.',
			],
		},
		{
			de: [
				'Weitere Empfänger, an die der Verein Daten aus der App weitergibt: ',
				gap('eintragen, oder „keine“'),
			],
			en: [
				'Other recipients the club passes data from the app on to: ',
				gap('enter them, or "none"'),
			],
		},
		{
			de: [
				'Auftragsverarbeiter, mit Anbieter, Sitz und Vertrag in der Liste der Auftragsverarbeiter:',
			],
			en: ['Processors, with provider, seat and agreement in the list of processors:'],
		},
	],
} as const satisfies Readonly<{ heading: Localized; paragraphs: readonly Localized<Paragraph>[] }>;

const TRANSFERS = {
	agreements: {
		de: 'Die Grundlage in der Spalte „Drittlandübermittlung“ steht in den Verträgen zur Auftragsverarbeitung dieser Anbieter. Sie gilt nur, soweit der Verein den Vertrag abgeschlossen hat und der Vertrag für seinen Tarif gilt; die Verträge nennt die Liste der Auftragsverarbeiter (zum Prüfen).',
		en: 'The basis in the column "Third-country transfer" is set out in the data processing agreements of these providers. It applies only where the club has concluded the agreement and the agreement covers its plan; the list of processors names the agreements (to check).',
	},
	columns: {
		de: ['Dienst', 'Ort bzw. Region', 'Drittlandübermittlung'],
		en: ['Service', 'Location or region', 'Third-country transfer'],
	},
	heading: { de: 'Übermittlung in Drittländer', en: 'Transfers to third countries' },
	source: {
		de: 'Ob Daten in ein Drittland gehen, hängt vom Dienst und von der gewählten Region ab. Die Tabelle übernimmt Ort bzw. Region und die Grundlage der Übermittlung aus der Liste der Auftragsverarbeiter.',
		en: 'Whether data goes to a third country depends on the service and the region chosen. The table takes the location or region and the basis of the transfer from the list of processors.',
	},
	toCheck: {
		de: 'Ob diese Grundlagen genügen, bewertet der Verein (zum Prüfen).',
		en: 'Whether these bases suffice is for the club to assess (to check).',
	},
	usa: {
		de: (providers: string) => `Anbieter mit Sitz in den USA, einem Drittland: ${providers}.`,
		en: (providers: string) =>
			`Providers with their seat in the USA, a third country: ${providers}.`,
	},
	vercelPlans: {
		de: `Laut Vercel gilt sein Vertrag zur Auftragsverarbeitung für Kunden in den Tarifen ${PROVIDERS.vercel.dpa.plans.join(' und ')}; ob der Tarif des Vereins dazugehört, prüft der Verein (zum Prüfen).`,
		en: `According to Vercel, its data processing agreement applies to customers on the ${PROVIDERS.vercel.dpa.plans.join(' and ')} plans; the club checks whether its plan is one of them (to check).`,
	},
} as const;

const RETENTION = {
	auditLog: {
		de: (months: string) => `Aktivitätsprotokoll: ${months}`,
		en: (months: string) => `Activity log: ${months}`,
	},
	configured: {
		de: 'Die einstellbaren Fristen (Versandprotokoll, Aktivitätsprotokoll, verwaiste Einträge) sind auf der Seite „Datenschutz“ eingestellt; ein täglicher Lauf der Zeitsteuerung löscht, was abgelaufen ist. Sitzungen und die kurzlebigen Anmelde-Daten löscht die Zeitsteuerung dagegen bei jedem Lauf.',
		en: 'The adjustable periods (send log, activity log, orphaned entries) are set on the "Privacy" page; a daily run of the scheduler deletes what has expired. The scheduler deletes sessions and the short-lived sign-in data at every run instead.',
	},
	defaults: {
		de: 'Ein Admin stellt die einstellbaren Fristen (Versandprotokoll, Aktivitätsprotokoll, verwaiste Einträge) auf der Seite „Datenschutz“ ein; ein täglicher Lauf der Zeitsteuerung löscht, was abgelaufen ist. Sitzungen und die kurzlebigen Anmelde-Daten löscht die Zeitsteuerung dagegen bei jedem Lauf.',
		en: 'An admin sets the adjustable periods (send log, activity log, orphaned entries) on the "Privacy" page; a daily run of the scheduler deletes what has expired. The scheduler deletes sessions and the short-lived sign-in data at every run instead.',
	},
	fixed: [
		{
			de: 'Kontakte: Mitglieder beim nächsten Import, wenn die Datei sie nicht mehr enthält oder ihr Austrittsdatum erreicht ist; Partner, wenn ein Benutzer sie löscht',
			en: 'Contacts: members at the next import once the file no longer contains them or their exit date is reached; partners when a user deletes them',
		},
		{
			de: 'Benutzer der App: keine Frist; die App löscht sie nicht. Ein Admin kann sie sperren; dann enden ihre Sitzungen, und ihr Eintrag bleibt gespeichert',
			en: 'Users of the app: no period; the app does not delete them. An admin can disable them; their sessions then end, and their entry stays stored',
		},
		{
			de: `Sitzungen der Benutzer (mit IP-Adresse und Browserkennung): ${SESSION_DAYS.de} nach der Anmeldung oder ihrer letzten Erneuerung (eine Sitzung erneuert sich, wenn sie nach mehr als ${REFRESH_DAYS.de} benutzt wird); abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
			en: `Sessions of the users (with IP address and user agent): ${SESSION_DAYS.en} after sign-in or their last renewal (a session renews when it is used after more than ${REFRESH_DAYS.en}); the scheduler deletes expired ones at its next run`,
		},
		{
			de: `Datensätze der Anmelde-Links (mit der E-Mail-Adresse, die jemand eingegeben hat): ${LINK_MINUTES.de} gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
			en: `Records of the login links (with the e-mail address someone entered): valid for ${LINK_MINUTES.en}; the scheduler deletes expired ones at its next run`,
		},
		{
			de: `Zeitfenster der Anmelde-Links (nur als HMAC der Adresse): ${WINDOW_SECONDS.de}; danach löscht die Zeitsteuerung sie bei ihrem nächsten Lauf`,
			en: `Time windows of the login links (only as an HMAC of the address): ${WINDOW_SECONDS.en}; the scheduler then deletes them at its next run`,
		},
		{
			de: 'Tageszähler der Anmelde-Links (nur als HMAC der Adresse): nur der Zähler des heutigen Vereinstags zählt; die der früheren Tage löscht die Zeitsteuerung bei ihrem nächsten Lauf',
			en: 'Daily counts of the login links (only as an HMAC of the address): only the count of the current club day matters; the scheduler deletes those of earlier days at its next run',
		},
		{
			de: `Zähler des Ratenbegrenzers (mit IP-Adresse und Pfad der Anfrage): ${IDLE_SECONDS.de} ohne weitere Anfrage; dann löscht die Zeitsteuerung sie bei ihrem nächsten Lauf`,
			en: `Counters of the rate limiter (with the IP address and the path of the request): ${IDLE_SECONDS.en} without another request; the scheduler then deletes them at its next run`,
		},
		{
			de: 'Rechnungen: Die App ist kein Archiv; sie löscht Rechnungen mit dem Versandprotokoll und deckt Aufbewahrungspflichten nicht ab',
			en: 'Invoices: the app is no archive; it deletes invoices with the send log and does not cover retention obligations',
		},
	],
	heading: { de: 'Löschfristen', en: 'Retention periods' },
	images: {
		de: 'Bilder: Logos, sobald weder die CD noch ein Layout noch eine gespeicherte Welle sie zeigt, frühestens einen Tag nach dem Hochladen; Bilder der Bildersammlung, wenn ein Benutzer sie löscht',
		en: 'Images: logos once neither the brand, a layout nor a stored wave shows them, one day after the upload at the earliest; images of the image library when a user deletes them',
	},
	keyChanges: {
		de: 'Protokoll der Schlüsselwechsel (frühere Kundennummern und Adressen eines Partners, damit ein Abmeldelink aus einer älteren Mail weiter wirkt): so lange wie der Kontakt; sie werden mit ihm gelöscht',
		en: 'Log of key changes (former customer numbers and addresses of a partner, so that an unsubscribe link in an older mail still works): as long as the contact; they are deleted with it',
	},
	logbook: {
		de: 'Merkbuch der automatischen Mails: frühestens ein Jahr nach dem Tag des Anlasses und nach Ablauf der Frist des Versandprotokolls',
		en: 'Logbook of the automatic mails: one year after the day of the occasion at the earliest, and once the period of the send log has passed',
	},
	microsoftLink: {
		de: (ifSetUp: boolean) =>
			`Verknüpfung mit dem Microsoft-Konto${ifSetUp ? ' (falls eingerichtet)' : ''}: keine eigene Frist; sie bleibt, solange der Benutzer gespeichert ist (siehe „Benutzer der App“)`,
		en: (ifSetUp: boolean) =>
			`Link to the Microsoft account${ifSetUp ? ' (if set up)' : ''}: no period of its own; it stays as long as the user is stored (see "Users of the app")`,
	},
	microsoftState: {
		de: (ifSetUp: boolean) =>
			`Datensätze des Anmeldevorgangs bei Microsoft${ifSetUp ? ' (falls eingerichtet)' : ''} (Rücksprungadresse, Prüfwerte, ohne E-Mail-Adresse): ${STATE_MINUTES.de} gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`,
		en: (ifSetUp: boolean) =>
			`Records of the sign-in flow at Microsoft${ifSetUp ? ' (if set up)' : ''} (return address, check values, without an e-mail address): valid for ${STATE_MINUTES.en}; the scheduler deletes expired ones at its next run`,
	},
	months: {
		de: (months: number, isDefault: boolean) =>
			`${months} Monate${isDefault ? ' (Standard, einstellbar)' : ''}`,
		en: (months: number, isDefault: boolean) =>
			`${months} months${isDefault ? ' (default, adjustable)' : ''}`,
	},
	orphans: {
		de: (months: string) =>
			`Verwaiste Sperren, Widersprüche und Markierungen „E-Mail ungültig“ (ihr Kontakt ist nicht mehr im Bestand; bei einer Markierung auch, wenn er die markierte Adresse nicht mehr hat): ${months}, nachdem sie verwaist sind`,
		en: (months: string) =>
			`Orphaned suppressions, opt-outs and "invalid e-mail" marks (their contact has left the stock; for a mark also when the contact no longer has the marked address): ${months} after they became orphaned`,
	},
	sendLog: {
		de: (months: string) =>
			`Versandprotokoll (Mails mit Empfängern, Anhängen, Rechnungswerten und Terminen): ${months} nach dem letzten Versand der Welle oder ihrem Stopp`,
		en: (months: string) =>
			`Send log (mails with recipients, attachments, invoice values and events): ${months} after the last mail of the wave or its stop`,
	},
} as const;

const MEASURES = {
	activityLog: {
		de: 'Aktivitätsprotokoll: Die App hält fest, wer wann was geändert, verschickt oder gelöscht hat; Kontakte nennt es nur mit Nummer oder ID, nie mit Namen oder Adresse.',
		en: 'Activity log: the app records who changed, sent or deleted what and when; it names contacts only by number or ID, never by name or address.',
	},
	encryption: {
		de: 'Die Zugangsdaten der Anbindungen (Client-Secret, API-Schlüssel, Webhook-Secret) speichert die App verschlüsselt (AES-GCM).',
		en: 'The app stores the credentials of the mail connections (client secret, API key, webhook secret) encrypted (AES-GCM).',
	},
	errorMonitoring: {
		de: (ifUsed: boolean) =>
			`Fehlerüberwachung ohne personenbezogene Daten${ifUsed ? ' (falls genutzt)' : ''}: Fehlerberichte entstehen aus einer Positivliste, enthalten keine Meldungstexte, Meldungen aus dem Browser laufen über den Server, und die App nimmt nur die EU-Region von Sentry an.`,
		en: (ifUsed: boolean) =>
			`Error monitoring without personal data${ifUsed ? ' (if used)' : ''}: error reports are built from a positive list, carry no message texts, reports from the browser go through the server, and the app accepts only Sentry's EU region.`,
	},
	further: {
		de: [
			'Weitere Maßnahmen des Vereins: ',
			gap(
				'z. B. Schulung der Benutzer, ihre Verpflichtung auf Vertraulichkeit und der Umgang mit Auskunftsdateien',
			),
		],
		en: [
			'Further measures of the club: ',
			gap(
				'e.g. training of the users, their obligation to confidentiality and the handling of export files',
			),
		],
	},
	heading: {
		de: 'Technische und organisatorische Maßnahmen',
		en: 'Technical and organisational measures',
	},
	retention: {
		de: 'Löschfristen: Ein täglicher Lauf löscht abgelaufene Daten; Sitzungen und die kurzlebigen Anmelde-Daten löscht die Zeitsteuerung bei jedem Lauf (siehe „Löschfristen“).',
		en: 'Retention: a daily run deletes expired data; the scheduler deletes sessions and the short-lived sign-in data at every run (see "Retention periods").',
	},
	rights: {
		de: 'Rechte pro Bereich und Feld: Benutzer sehen Kontakte, Anlässe und Mails nur mit Rechten im jeweiligen Bereich (lesen, bearbeiten, versenden), geschützte Felder wie Geburtsdatum oder Anschrift nur in den Bereichen, denen das Feld zugeordnet ist. Die Rolle Admin allein gibt keinen Zugriff auf diese Daten.',
		en: 'Rights per area and field: users see contacts, occasions and mails only with rights in the area (read, edit, send), protected fields such as the date of birth or the address only in the areas the field is assigned to. The admin role alone gives no access to these data.',
	},
	signIn: {
		de: (microsoft: string) =>
			`Anmeldung ohne Passwort: mit einem Link an die E-Mail-Adresse des Benutzers${microsoft}. Ein Admin lädt die Benutzer ein; es gibt keine Selbstregistrierung.`,
		en: (microsoft: string) =>
			`Sign-in without a password: with a link to the e-mail address of the user${microsoft}. An admin invites users; there is no self-registration.`,
	},
	signInMicrosoft: {
		ifUsed: {
			de: ' oder, falls eingerichtet, über Microsoft Entra ID',
			en: ' or, if set up, through Microsoft Entra ID',
		},
		used: { de: ' oder über Microsoft Entra ID', en: ' or through Microsoft Entra ID' },
	},
} as const;

/** The parts of the measure on where the data is stored; see `storageMeasure`. */
const STORAGE = {
	ifUsed: { de: ', falls genutzt', en: ', if used' },
	label: { de: 'Speicherort: ', en: 'Storage location: ' },
	pointer: {
		de: (rest: boolean) =>
			`Wo die ${rest ? 'übrigen ' : ''}Daten liegen und welche Dienste Daten in Drittländer übermitteln, steht pro Dienst im Abschnitt „Übermittlung in Drittländer“`,
		en: (rest: boolean) =>
			`Where the ${rest ? 'remaining ' : ''}data is stored and which services transfer data to third countries is stated per service in the section "Transfers to third countries"`,
	},
	r2: {
		de: (subject: string) =>
			`${subject} in der EU: Der Bucket liegt in der R2-Gerichtsbarkeit „${PROVIDERS.cloudflare.r2Jurisdiction}“, die das Binding der App festlegt. `,
		en: (subject: string) =>
			`${subject} stored in the EU: the bucket is in the R2 jurisdiction "${PROVIDERS.cloudflare.r2Jurisdiction}", which the binding of the app sets. `,
	},
	/** Who lies in the EU with R2: the files, or the files with R2 when the profile may use it. */
	r2Subject: {
		de: (ifUsed: string) =>
			ifUsed === ''
				? 'Bilder und Anhänge liegen'
				: `Mit Cloudflare R2${ifUsed}, liegen Bilder und Anhänge`,
		en: (ifUsed: string) =>
			ifUsed === ''
				? 'Images and attachments are'
				: `With Cloudflare R2${ifUsed}, images and attachments are`,
	},
	recommended: {
		blob: {
			de: (ifUsed: string) =>
				`für den Dateispeicher (Vercel Blob${ifUsed}) ${PROVIDERS.vercel.blobRegion}, Frankfurt`,
			en: (ifUsed: string) =>
				`for the file storage (Vercel Blob${ifUsed}) ${PROVIDERS.vercel.blobRegion}, Frankfurt`,
		},
		neon: {
			de: (ifUsed: string) =>
				`für die Datenbank (Neon${ifUsed}) ${PROVIDERS.neon.recommendedRegion}`,
			en: (ifUsed: string) =>
				`for the database (Neon${ifUsed}) ${PROVIDERS.neon.recommendedRegion}`,
		},
		none: { de: (): string => '', en: (): string => '' },
		one: {
			de: (region: string) => `Der Vereinsbote empfiehlt eine Region in der EU: ${region}. `,
			en: (region: string) => `The Vereinsbote recommends a region in the EU: ${region}. `,
		},
		several: {
			de: (regions: string) => `Der Vereinsbote empfiehlt Regionen in der EU: ${regions}. `,
			en: (regions: string) => `The Vereinsbote recommends regions in the EU: ${regions}. `,
		},
	},
	regions: {
		none: { de: '.', en: '.' },
		one: {
			de: '; dort trägt der Verein die tatsächlich gewählte Region ein (zum Prüfen).',
			en: '; there the club enters the region it actually chose (to check).',
		},
		several: {
			de: '; dort trägt der Verein die tatsächlich gewählten Regionen ein (zum Prüfen).',
			en: '; there the club enters the regions it actually chose (to check).',
		},
	},
	/** Starts the text after the label: German keeps a sentence's capital, English writes lowercase. */
	start: {
		de: (text: string) => text,
		en: (text: string) => text.charAt(0).toLowerCase() + text.slice(1),
	},
} as const;

/**
 * Picks the texts of a language from a list of texts in both.
 *
 * @param texts The texts.
 * @param locale The language.
 * @returns The texts in that language.
 */
function pick<T>(texts: readonly Localized<T>[], locale: PrivacyLocale): T[] {
	return texts.map((localized) => localized[locale]);
}

/**
 * The text for "if used" after a service, empty when the instance uses it.
 *
 * @param use Whether the instance uses the service.
 * @param locale The language.
 * @returns The text.
 */
function ifUsedText(use: Use, locale: PrivacyLocale): string {
	return use === 'ifUsed' ? STORAGE.ifUsed[locale] : '';
}

function controllerSection(locale: PrivacyLocale): Section {
	return {
		heading: CONTROLLER.heading[locale],
		paragraphs: pick<Paragraph>(CONTROLLER.paragraphs, locale),
	};
}

function purposesSection(locale: PrivacyLocale): Section {
	return {
		heading: PURPOSES.heading[locale],
		list: pick(PURPOSES.list, locale).map((purpose) => [purpose]),
		paragraphs: [[PURPOSES.intro[locale]]],
	};
}

function legalBasesSection(locale: PrivacyLocale): Section {
	return {
		heading: LEGAL_BASES.heading[locale],
		list: pick(LEGAL_BASES.list, locale).map((basis) => [basis]),
		paragraphs: [LEGAL_BASES.intro[locale]],
	};
}

function dataSubjectsSection(locale: PrivacyLocale): Section {
	return {
		heading: DATA_SUBJECTS.heading[locale],
		list: pick(DATA_SUBJECTS.list, locale).map((subjects) => [subjects]),
		paragraphs: [],
	};
}

/**
 * The master data of a kind of contact: the fields the profile names, or the built-in ones.
 *
 * @param profile The instance's profile.
 * @param kind The kind of contact.
 * @param locale The language.
 * @returns The item of the list.
 */
function masterData(
	profile: PrivacyProfile,
	kind: 'member' | 'partner',
	locale: PrivacyLocale,
): Paragraph {
	const fields = profile.fields?.[kind];
	let names: string = DATA.generic[kind][locale];
	if (fields !== undefined) names = fields.length === 0 ? DATA.noFields[locale] : fields.join(', ');
	return [DATA.master[kind][locale] + names];
}

function dataSection(profile: PrivacyProfile, locale: PrivacyLocale): Section {
	const files: Paragraph[] = [];
	if (profile.storage === null) files.push([DATA.files[locale] + DATA.filesIfUsed[locale]]);
	else if (profile.storage !== 'none') files.push([DATA.files[locale]]);
	const microsoft: Paragraph[] =
		profile.microsoftLogin === false
			? []
			: [[DATA.microsoft[locale](profile.microsoftLogin === null)]];
	return {
		heading: DATA.heading[locale],
		list: [
			masterData(profile, 'member', locale),
			masterData(profile, 'partner', locale),
			...pick(DATA.others, locale).map((data) => [data]),
			...microsoft,
			...files,
		],
		paragraphs: [],
	};
}

function recipientsSection(rows: readonly ProcessorRow[], locale: PrivacyLocale): Section {
	return {
		heading: RECIPIENTS.heading[locale],
		list: rows.map(({ cells }) => cells.purpose),
		paragraphs: pick<Paragraph>(RECIPIENTS.paragraphs, locale),
	};
}

/**
 * The providers of the rows with their seat in the USA, each marked "if used" when the profile
 * does not know whether the instance uses it.
 *
 * @param rows The processors rows.
 * @param locale The language.
 * @returns Brand and company of each provider.
 */
function providersInUsa(rows: readonly ProcessorRow[], locale: PrivacyLocale): string[] {
	return rows.flatMap(({ id, use }) => {
		const seat = providerSeat(id);
		if (seat?.country !== 'USA') return [];
		return [`${seat.brand} (${seat.company}${ifUsedText(use, locale)})`];
	});
}

function transfersSection(rows: readonly ProcessorRow[], locale: PrivacyLocale): Section {
	const usa = providersInUsa(rows, locale);
	const seats: Paragraph[] =
		usa.length === 0
			? []
			: [[TRANSFERS.usa[locale](usa.join(', '))], [TRANSFERS.agreements[locale]]];
	const plans: Paragraph[] = rows.some(({ id }) => id === 'vercel')
		? [[TRANSFERS.vercelPlans[locale]]]
		: [];
	return {
		heading: TRANSFERS.heading[locale],
		paragraphs: [[TRANSFERS.source[locale]], ...seats, ...plans, [TRANSFERS.toCheck[locale]]],
		table: {
			columns: TRANSFERS.columns[locale],
			rows: rows.map(({ cells }) => [cells.purpose, cells.location, cells.transfer]),
		},
	};
}

function retentionSection(profile: PrivacyProfile, locale: PrivacyLocale): Section {
	const isDefault = profile.retention === null;
	const retention = profile.retention ?? DEFAULT_RETENTION;
	const months = (count: number): string => RETENTION.months[locale](count, isDefault);
	const images: Paragraph[] = profile.storage === 'none' ? [] : [[RETENTION.images[locale]]];
	const ifSetUp = profile.microsoftLogin === null;
	const microsoft: Paragraph[] =
		profile.microsoftLogin === false
			? []
			: [[RETENTION.microsoftLink[locale](ifSetUp)], [RETENTION.microsoftState[locale](ifSetUp)]];
	return {
		heading: RETENTION.heading[locale],
		list: [
			[RETENTION.sendLog[locale](months(retention.sendLogMonths))],
			[RETENTION.auditLog[locale](months(retention.auditLogMonths))],
			[RETENTION.orphans[locale](months(retention.orphanMonths))],
			[RETENTION.keyChanges[locale]],
			[RETENTION.logbook[locale]],
			...images,
			...pick(RETENTION.fixed, locale).map((item) => [item]),
			...microsoft,
		],
		paragraphs: [[isDefault ? RETENTION.defaults[locale] : RETENTION.configured[locale]]],
	};
}

/**
 * The regions in the EU the Vereinsbote recommends for the database (Neon) and the Blob store, for
 * those the instance may use.
 *
 * @param uses The use of each purpose.
 * @param locale The language.
 * @returns The regions, each with its service.
 */
function recommendedRegions(uses: Readonly<Record<Purpose, Use>>, locale: PrivacyLocale): string[] {
	const regions: string[] = [];
	if (uses.neon !== 'unused') {
		regions.push(STORAGE.recommended.neon[locale](ifUsedText(uses.neon, locale)));
	}
	if (uses.blob !== 'unused') {
		regions.push(STORAGE.recommended.blob[locale](ifUsedText(uses.blob, locale)));
	}
	return regions;
}

/**
 * How many things a sentence names, for its singular or plural.
 *
 * @param count The number.
 * @returns `none`, `one` or `several`.
 */
function amountOf(count: number): 'none' | 'one' | 'several' {
	if (count === 0) return 'none';
	return count === 1 ? 'one' : 'several';
}

/**
 * The measure on where the data is stored. It states the EU only where a fact says so (the R2
 * jurisdiction the app's binding sets), names the regions for the database and the Blob store as
 * the Vereinsbote's recommendation, never as chosen, and points to the transfers for everything
 * else.
 *
 * @param profile The instance's profile.
 * @param locale The language.
 * @returns The item of the list.
 */
function storageMeasure(profile: PrivacyProfile, locale: PrivacyLocale): Paragraph {
	const uses = usesOf(profile);
	const eu =
		uses.r2 === 'unused'
			? ''
			: STORAGE.r2[locale](STORAGE.r2Subject[locale](ifUsedText(uses.r2, locale)));
	const recommended = recommendedRegions(uses, locale);
	const amount = amountOf(recommended.length);
	const text =
		eu +
		STORAGE.recommended[amount][locale](recommended.join('; ')) +
		STORAGE.pointer[locale](eu !== '') +
		STORAGE.regions[amount][locale];
	return [STORAGE.label[locale] + STORAGE.start[locale](text)];
}

function measuresSection(profile: PrivacyProfile, locale: PrivacyLocale): Section {
	let microsoft = '';
	if (profile.microsoftLogin === null) microsoft = MEASURES.signInMicrosoft.ifUsed[locale];
	else if (profile.microsoftLogin) microsoft = MEASURES.signInMicrosoft.used[locale];
	const { errorMonitoring } = usesOf(profile);
	const monitoring: Paragraph[] =
		errorMonitoring === 'unused'
			? []
			: [[MEASURES.errorMonitoring[locale](errorMonitoring === 'ifUsed')]];
	return {
		heading: MEASURES.heading[locale],
		list: [
			[MEASURES.encryption[locale]],
			[MEASURES.rights[locale]],
			[MEASURES.signIn[locale](microsoft)],
			storageMeasure(profile, locale),
			[MEASURES.activityLog[locale]],
			[MEASURES.retention[locale]],
			...monitoring,
			MEASURES.further[locale],
		],
		paragraphs: [],
	};
}

/**
 * Builds the entry for the record of processing activities of an instance.
 *
 * @param profile The instance's profile.
 * @param locale The language of the document.
 * @returns The document.
 */
function recordOfProcessingDocument(
	profile: PrivacyProfile,
	locale: PrivacyLocale,
): PrivacyDocument {
	const rows = processorRows(profile, locale);
	const intro: Paragraph[] = INTRO[locale].map((paragraph) => [paragraph]);
	if (hasUnknownService(profile)) intro.push([IF_USED_NOTE[locale]]);
	return {
		asOf: AS_OF,
		id: 'recordOfProcessing',
		intro,
		sections: [
			controllerSection(locale),
			purposesSection(locale),
			legalBasesSection(locale),
			dataSubjectsSection(locale),
			dataSection(profile, locale),
			recipientsSection(rows, locale),
			transfersSection(rows, locale),
			retentionSection(profile, locale),
			measuresSection(profile, locale),
		],
		title: TITLE[locale],
	};
}

export { DEFAULT_RETENTION, recordOfProcessingDocument, SIGN_IN_PERIODS };
