/*
 * The known limits of the Vereinsbote in data protection: what it does not do, or only in part, so
 * that the club knows it and handles it itself where needed. A limit that cannot occur for the
 * profile is left out (the logos without a file storage, a mail provider the instance does not use).
 *
 * Every text is written once per language, side by side.
 */

import type { Paragraph, PrivacyDocument, Section } from './document';
import { usesOf } from './processors';
import type { Localized, PrivacyLocale, PrivacyProfile } from './profile';

/** A limit: its heading and its paragraphs. */
interface Limit {
	readonly heading: Localized;
	readonly paragraphs: readonly Localized[];
}

/** The day these limits were checked against the app. */
const AS_OF = '2026-12-12';

const TITLE: Localized = {
	de: 'Bekannte Grenzen des Vereinsboten',
	en: 'Known limits of the Vereinsbote',
};

const INTRO: readonly Localized[] = [
	{
		de: 'Diese Vorlage ist keine Rechtsberatung. Der Verein prüft sie und ergänzt sie, wo nötig.',
		en: 'This template is not legal advice. The club checks it and adds to it where needed.',
	},
	{
		de: 'Sie nennt, wo der Vereinsbote beim Datenschutz an Grenzen stößt, damit der Verein sie kennt und, wo nötig, selbst regelt.',
		en: 'It names where the Vereinsbote reaches its limits in data protection, so that the club knows them and, where needed, handles them itself.',
	},
];

const IMPORT_PREVIEW: Limit = {
	heading: { de: 'Import-Vorschau', en: 'Import preview' },
	paragraphs: [
		{
			de: 'Vor einem Import zeigt die Vorschau, wie viele Kontakte neu sind, sich ändern oder wegfallen. Wer importiert, aber ein geschütztes Feld wie das Geburtsdatum nicht sehen darf, kann daran erkennen, ob ein geratener Wert in der Datei dem gespeicherten gleicht: Dann zählt der Kontakt nicht als geändert.',
			en: 'Before an import, the preview shows how many contacts are new, change or go. Someone who imports but may not see a protected field such as the date of birth can tell from it whether a guessed value in the file equals the stored one: then the contact does not count as changed.',
		},
		{
			de: 'Die Zahlen sind richtig, und wer importiert, darf diese Werte ohnehin überschreiben. Die App verhindert das deshalb nicht.',
			en: 'The numbers are correct, and whoever imports may overwrite these values anyway. The app therefore does not prevent it.',
		},
	],
};

const MAILBOXES = {
	graph: {
		de: 'Beim Versand über Microsoft 365 (Graph) liegt eine Kopie jeder Mail im Ordner „Gesendete Elemente“ des Absenderpostfachs; Systemmails wie Anmeldelinks legt die App dort nicht ab. Rückläufer-Berichte (Unzustellbarkeitsberichte) kommen im Posteingang oder, wenn Exchange sie als Spam wertet, im Ordner „Junk-E-Mail“ des Absenderpostfachs an; die App liest sie dort nur und verschiebt oder löscht sie nicht. Sie enthalten in der Regel die Adresse des Empfängers und die ursprüngliche Mail. Wie lange Kopien und Berichte dort bleiben, regelt der Verein in Microsoft 365.',
		en: 'When sending through Microsoft 365 (Graph), a copy of each mail stays in the "Sent Items" folder of the mailbox of the sender; the app does not file system mails such as sign-in links there. Bounce reports (non-delivery reports) arrive in the inbox of the mailbox of the sender or, when Exchange rates them as spam, in its "Junk Email" folder; the app only reads them there and neither moves nor deletes them. They usually contain the address of the recipient and the original mail. The club decides in Microsoft 365 how long copies and reports stay there.',
	},
	heading: { de: 'Kopien verschickter Mails', en: 'Copies of sent mails' },
	recipients: {
		de: 'Verschickte Mails liegen in den Postfächern der Empfänger. Diese Kopien löscht die App nicht; die Löschfristen der App gelten nur für das, was sie selbst speichert.',
		en: 'Sent mails stay in the mailboxes of the recipients. The app does not delete these copies; its retention periods cover only what it stores itself.',
	},
	resend: {
		de: 'Beim Versand über Resend geht eine Blindkopie jeder Mail an ein Archivpostfach, wenn der Absender eines hat (nie bei Systemmails). Wie lange sie dort bleibt, regelt der Verein in diesem Postfach.',
		en: 'When sending through Resend, a blind copy of each mail goes to an archive mailbox if the sender has one (never for system mails). The club decides in that mailbox how long it stays there.',
	},
} as const;

const LOGOS: Limit = {
	heading: { de: 'Logos und Bilder in älteren Mails', en: 'Logos and images in older mails' },
	paragraphs: [
		{
			de: 'Mails enthalten Logos und Bilder nicht selbst: Das Mailprogramm lädt sie beim Öffnen vom Vereinsboten.',
			en: 'Mails do not contain their logos and images: the mail program loads them from the Vereinsbote when the mail is opened.',
		},
		{
			de: 'Ein Logo, das die CD und die Layouts nicht mehr nutzen, löscht die App mit der letzten gespeicherten Welle, die es zeigt, also nach der Frist des Versandprotokolls. Ein Bild der Bildersammlung verschwindet, wenn ein Benutzer es löscht. Ältere Mails in den Postfächern zeigen danach an dieser Stelle ein fehlendes Bild.',
			en: 'A logo the brand and the layouts no longer use is deleted by the app with the last stored wave that shows it, that is after the period of the send log. An image of the image library goes when a user deletes it. Older mails in the mailboxes then show a missing image in its place.',
		},
	],
};

const EXPORT: Limit = {
	heading: { de: 'Auskunft nach den Rechten der Person', en: 'Export by the rights of the person' },
	paragraphs: [
		{
			de: 'Die Auskunft (die Datei mit den Daten eines Kontakts nach Art. 15 DSGVO) enthält nur, was die Person sehen darf, die sie erstellt. Was deshalb fehlt, nennt die Datei unter „Nicht enthalten“; den Rest kann ein Benutzer mit Rechten in den übrigen Bereichen liefern.',
			en: 'The export (the file with the data of a contact under Art. 15 GDPR) contains only what the person who creates it may see. The file names what is missing for that reason under "Nicht enthalten" (not included); a user with rights in the other areas can supply the rest.',
		},
		{
			de: 'Mails und Protokolleinträge aus der Zeit vor einer Änderung der Mitglieds- oder Kundennummer oder der Adresse können fehlen. Eine Nummer oder Adresse, die vorher jemand anderes hatte (z. B. eine neu vergebene Mitgliedsnummer), gilt als dieselbe; dann können auch Einträge dieser Person in der Datei stehen. Der Verein prüft die Datei deshalb, bevor er sie weitergibt.',
			en: 'Mails and log entries from before a change of the member or customer number or of the address may be missing. A number or address that someone else had before (for example a reused member number) counts as the same one; then the entries of that person can appear in the file too. The club therefore checks the file before it passes it on.',
		},
		{
			de: 'Die frühere Kundennummer und Adresse eines Partners, die die App nach einer Änderung speichert, damit ein Abmeldelink aus einer älteren Mail weiter wirkt, listet die Datei nicht. Sie bleiben so lange gespeichert wie der Kontakt und werden mit ihm gelöscht.',
			en: 'The former customer numbers and addresses of a partner, which the app stores after a change so that an unsubscribe link in an older mail still works, are not listed in the file. They stay stored as long as the contact and are deleted with it.',
		},
	],
};

const USERS: Limit = {
	heading: { de: 'Ehemalige Benutzer', en: 'Former users' },
	paragraphs: [
		{
			de: 'Die App löscht keine Benutzer; ein Admin kann sie nur sperren. Dann enden ihre Sitzungen, aber Name, E-Mail-Adresse und Rechte bleiben gespeichert.',
			en: 'The app deletes no users; an admin can only disable them. Their sessions then end, but their name, e-mail address and rights stay stored.',
		},
		{
			de: 'Verlangt ein ehemaliger Benutzer, dass seine Daten gelöscht werden, kann der Verein das in der App nicht umsetzen.',
			en: 'If a former user asks for their data to be erased, the club cannot do that in the app.',
		},
	],
};

function sectionOf(limit: Limit, locale: PrivacyLocale): Section {
	return {
		heading: limit.heading[locale],
		paragraphs: limit.paragraphs.map((paragraph): Paragraph => [paragraph[locale]]),
	};
}

/**
 * The limit on the copies of sent mails: the recipients' mailboxes always, the Sent Items folder
 * for Graph and the archive copy for Resend when the instance may use them.
 *
 * @param profile The instance's profile.
 * @returns The limit.
 */
function mailboxesLimit(profile: PrivacyProfile): Limit {
	const uses = usesOf(profile);
	return {
		heading: MAILBOXES.heading,
		paragraphs: [
			MAILBOXES.recipients,
			...(uses.graph === 'unused' ? [] : [MAILBOXES.graph]),
			...(uses.resend === 'unused' ? [] : [MAILBOXES.resend]),
		],
	};
}

/**
 * Builds the known limits of an instance.
 *
 * @param profile The instance's profile.
 * @param locale The language of the document.
 * @returns The document.
 */
function knownLimitsDocument(profile: PrivacyProfile, locale: PrivacyLocale): PrivacyDocument {
	const logos = profile.storage === 'none' ? [] : [LOGOS];
	return {
		asOf: AS_OF,
		id: 'knownLimits',
		intro: INTRO.map((paragraph) => [paragraph[locale]]),
		sections: [IMPORT_PREVIEW, mailboxesLimit(profile), ...logos, EXPORT, USERS].map((limit) =>
			sectionOf(limit, locale),
		),
		title: TITLE[locale],
	};
}

export { knownLimitsDocument };
