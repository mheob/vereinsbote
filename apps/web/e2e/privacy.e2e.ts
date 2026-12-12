import type { Locator, Page } from '@playwright/test';

import { windows1252 } from './fixtures/partner-export';
import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext } from './helpers/admin-session';
import { expect, test } from './helpers/test';

/*
 * The privacy functions as the admin sees them. The privacy page (sub-plan 7, PR 1): the retention
 * periods with their defaults, a refusal at the field, a saved change that survives a reload, and
 * the defaults again at the end because later tests count on them. The orphaned entries (PR 4):
 * the members of `contacts` that `automatic`'s import removed left their suppression and opt-out
 * behind; the contact list links them, one is deleted, then all shown. Last, a member of
 * `automatic` gets a suppression and an import without that member leaves it orphaned; it stays
 * for later tests. Runs after the project `invoices`.
 */
test.describe.configure({ mode: 'serial' });

// oxlint-disable-next-line init-declarations -- signed in once in `beforeAll`, shared by the serial tests
let admin: Page;

test.beforeAll(async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	admin = await context.newPage();
});

test.afterAll(async () => {
	await admin.context().close();
});

const SEND_LOG = 'Versandprotokoll (Monate)';
const AUDIT_LOG = 'Aktivitätsprotokoll (Monate)';
const ORPHAN = 'Verwaiste Sperren, Widersprüche und Rückläufer (Monate)';

test('the privacy page shows the default periods', async () => {
	await admin.goto('/admin');
	await admin.getByRole('link', { name: 'Datenschutz' }).click();
	await expect(admin.getByRole('heading', { level: 1, name: 'Datenschutz' })).toBeVisible();
	await expect(admin.getByLabel(SEND_LOG)).toHaveValue('6');
	await expect(admin.getByLabel(AUDIT_LOG)).toHaveValue('12');
	await expect(admin.getByLabel(ORPHAN)).toHaveValue('12');
	await expectNoA11yViolations(admin);
});

test('a period out of range is refused at the field and nothing is saved', async () => {
	await admin.getByLabel(SEND_LOG).fill('25');
	await admin.getByRole('button', { name: 'Speichern' }).click();
	await expect(admin.getByText('Bitte gib 1 bis 24 Monate ein.')).toBeVisible();
	await expectNoA11yViolations(admin);
	await admin.reload();
	await expect(admin.getByLabel(SEND_LOG)).toHaveValue('6');
});

test('a saved period is announced and survives a reload', async () => {
	await admin.getByLabel(SEND_LOG).fill('3');
	await admin.getByRole('button', { name: 'Speichern' }).click();
	await expect(admin.getByRole('status')).toHaveText('Die Fristen sind gespeichert.');
	await admin.reload();
	await expect(admin.getByLabel(SEND_LOG)).toHaveValue('3');
});

test('the default period is restored for the later tests', async () => {
	await admin.getByLabel(SEND_LOG).fill('6');
	await admin.getByRole('button', { name: 'Speichern' }).click();
	await expect(admin.getByRole('status')).toHaveText('Die Fristen sind gespeichert.');
	await admin.reload();
	await expect(admin.getByLabel(SEND_LOG)).toHaveValue('6');
});

const ORPHANS_TITLE = 'Verwaiste Einträge der Mitglieder';
/** The first member of `contacts`, suppressed and opted out of „Finanzen“ there. */
const FIRST_MEMBER = '1001';
/** Today in the club's zone, as the page of orphaned entries shows a day. */
const TODAY_SHOWN = new Intl.DateTimeFormat('de-DE', {
	dateStyle: 'medium',
	timeZone: 'Europe/Berlin',
}).format(new Date());

/**
 * The members of `automatic` but D, with the headers of its export, so the remembered mapping
 * applies. The other values may differ from `automatic`'s; only the numbers matter here.
 *
 * @returns The bytes of the CSV file.
 */
function membersWithoutD(): Buffer {
	const header =
		'Nr.;Vorname;Nachname;Geburtstag;E-Mail;Typ;Status;Mitglied seit;Mitglied bis;Abteilungen;Geschlecht';
	const lines = [
		['7001', 'Anton', 'Achterberg', 'anton.achterberg@example.org'],
		['7002', 'Berta', 'Brinkmann', '-'],
		['7003', 'Carlo', 'Claasen', 'carlo.claasen@example.org'],
	].map(([nr, firstName, lastName, email]) =>
		[
			nr,
			firstName,
			lastName,
			'01.01.1980',
			email,
			'Mitglied',
			'Aktiv',
			'01.04.2010',
			'',
			'-',
			'keine Angabe',
		].join(';'),
	);
	return windows1252(`${[header, ...lines].join('\r\n')}\r\n`);
}

/**
 * The row of an entry in the table of orphaned entries.
 *
 * @param page The page.
 * @param key The number in the row header.
 * @param entry The text of the entry.
 * @returns The row.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
function orphanRow(page: Page, key: string, entry: string): Locator {
	return page
		.getByRole('table', { name: ORPHANS_TITLE })
		.getByRole('row')
		.filter({ has: page.getByRole('rowheader', { exact: true, name: key }) })
		.filter({ has: page.getByRole('cell', { exact: true, name: entry }) });
}

test('the contact list links the entries that members removed by an import left behind', async () => {
	await admin.goto('/contacts');
	const link = admin.getByRole('link', { name: /^Verwaiste Einträge \(\d+\)$/u });
	await expect(link).toBeVisible();
	await link.click();
	await expect(admin).toHaveTitle(`${ORPHANS_TITLE} – Vereinsbote`);
	await expect(admin.getByRole('heading', { level: 1, name: ORPHANS_TITLE })).toBeVisible();
	await expect(orphanRow(admin, FIRST_MEMBER, 'Sperre')).toBeVisible();
	await expect(orphanRow(admin, FIRST_MEMBER, 'Widerspruch für Finanzen')).toBeVisible();
	await expectNoA11yViolations(admin);
});

test('deletes one entry after a confirmation', async () => {
	await orphanRow(admin, FIRST_MEMBER, 'Sperre').getByRole('button', { name: 'Löschen' }).click();
	const dialog = admin.getByRole('dialog', { name: `Sperre zu Nr. ${FIRST_MEMBER} löschen?` });
	await expect(dialog).toBeVisible();
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Ja, löschen' }).click();
	await expect(admin.getByRole('status')).toHaveText('1 Eintrag gelöscht.');
	await expect(admin.getByRole('heading', { level: 1, name: ORPHANS_TITLE })).toBeFocused();
	await expect(orphanRow(admin, FIRST_MEMBER, 'Sperre')).toHaveCount(0);
	await expect(orphanRow(admin, FIRST_MEMBER, 'Widerspruch für Finanzen')).toBeVisible();
});

// oxlint-disable-next-line max-statements -- one flow, step by step, as the admin sees it
test('deletes all shown entries after a confirmation, and the link goes', async () => {
	await admin.getByRole('button', { name: 'Alle angezeigten löschen' }).click();
	const dialog = admin.getByRole('dialog', { name: 'Alle angezeigten Einträge löschen?' });
	await expect(dialog).toBeVisible();
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Ja, löschen' }).click();
	await expect(admin.getByRole('status')).toHaveText(/^(?:1 Eintrag|\d+ Einträge) gelöscht\.$/u);
	await expect(admin.getByRole('heading', { level: 1, name: ORPHANS_TITLE })).toBeFocused();
	await expect(admin.getByText('Keine verwaisten Einträge.')).toBeVisible();
	await expect(admin.getByRole('button', { name: 'Alle angezeigten löschen' })).toHaveCount(0);
	await expectNoA11yViolations(admin);
	await admin.getByRole('link', { name: 'Zurück zur Kontaktliste' }).click();
	await expect(admin.getByRole('heading', { level: 1, name: 'Kontakte' })).toBeVisible();
	await expect(admin.getByRole('link', { name: /^Verwaiste Einträge/u })).toHaveCount(0);
});

// oxlint-disable-next-line max-statements -- one flow, step by step, as the admin sees it
test('a suppressed member that an import removes shows up as an orphaned entry', async () => {
	// Doro Dammann (7004, from `automatic`) gets a suppression.
	await admin.goto('/contacts');
	const search = admin.getByRole('button', { name: 'Suchen' });
	await expect(search).toBeEnabled();
	await admin.getByLabel('Suche', { exact: true }).fill('Dammann');
	await search.click();
	await expect(admin.getByRole('status')).toHaveText('1 Kontakt gefunden.');
	await admin.getByRole('link', { name: 'Doro Dammann' }).click();
	await admin.getByRole('button', { name: 'Keine Mails mehr' }).click();
	await expect(admin.getByRole('status')).toHaveText('Der Kontakt bekommt keine Mails mehr.');

	// The next export lacks her row: one of four members goes, which needs the confirmation.
	await admin.goto('/contacts/import/members');
	const choose = admin.getByRole('button', { name: 'Datei auswählen' });
	await expect(choose).toBeEnabled();
	const chooser = admin.waitForEvent('filechooser');
	await choose.click();
	const fileChooser = await chooser;
	await fileChooser.setFiles({
		buffer: membersWithoutD(),
		mimeType: 'text/csv',
		name: 'mitglieder.csv',
	});
	await expect(admin.getByText('Die Zuordnung vom letzten Import wurde übernommen.')).toBeVisible();
	await admin.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
	await expect(admin.getByRole('heading', { name: 'Schritt 3 von 4: Vorschau' })).toBeFocused();
	await admin.getByRole('button', { name: 'Import bestätigen' }).click();
	const confirmation = 'Ich bestätige, dass 1 Mitglied gelöscht wird.';
	await expect(admin.getByRole('checkbox', { name: confirmation })).toBeFocused();
	await admin.getByText(confirmation, { exact: true }).click();
	await admin.getByRole('button', { name: 'Import bestätigen' }).click();
	await expect(admin.getByRole('status')).toHaveText(
		/^Import abgeschlossen: 0 neu, \d+ geändert, 1 gelöscht\.$/u,
	);

	// Her suppression is orphaned now; the daily run has not recorded it yet.
	await admin.goto('/contacts');
	await admin.getByRole('link', { name: 'Verwaiste Einträge (1)' }).click();
	await expect(admin.getByRole('heading', { level: 1, name: ORPHANS_TITLE })).toBeVisible();
	await expect(orphanRow(admin, '7004', 'Sperre').getByRole('cell')).toHaveText([
		'Sperre',
		TODAY_SHOWN,
		'noch nicht erfasst',
		'steht noch nicht fest',
		'Löschen',
	]);
	await expectNoA11yViolations(admin);
});
