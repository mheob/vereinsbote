import { readFile } from 'node:fs/promises';

import { today } from '@internationalized/date';
import type { Download, Locator, Page } from '@playwright/test';

import { windows1252 } from './fixtures/partner-export';
import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext } from './helpers/admin-session';
import { openPage } from './helpers/open-page';
import { expect, test } from './helpers/test';

/*
 * The privacy functions as the admin sees them. The privacy page (sub-plan 7, PR 1): the retention
 * periods with their defaults, a refusal at the field, a saved change that survives a reload, and
 * the defaults again at the end because later tests count on them; below them the templates
 * (PR 7) with this instance's values (Graph, so Microsoft; Node with an own PostgreSQL, so a gap
 * for its provider) and a print without frame, navigation and form. The orphaned entries (PR 4):
 * the members of `contacts` that `automatic`'s import removed left their suppression and opt-out
 * behind; the contact list links them, one is deleted, then all shown. Last, a member of
 * `automatic` gets a suppression and an import without that member leaves it orphaned; it stays
 * for later tests. The contact export (PR 5): the admin downloads the file of a member of
 * `automatic` who got the birthday mail, while the entry date belongs to „Veranstaltungen“ only,
 * which the admin does not read; then the admin asks the dialog of the contact list about that
 * removed member, a member of the stock and an unknown number. Runs after the project `invoices`.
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
	await openPage(admin, '/admin');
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

const PROCESSORS_TITLE = 'Auftragsverarbeiter (Art. 28 DSGVO)';
const PROCESSORS_TABLE = 'Dienste und Anbieter';
const PRINT = 'Vorlagen drucken';

/**
 * The row of the own database in the processors table: the E2E server runs on Node with a
 * PostgreSQL of its own.
 *
 * @param page The privacy page.
 * @returns The row.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
function ownDatabaseRow(page: Page): Locator {
	return page
		.getByRole('table', { name: PROCESSORS_TABLE })
		.getByRole('row')
		.filter({ has: page.getByRole('cell', { exact: true, name: 'Datenbank (PostgreSQL)' }) });
}

test('the privacy page shows the templates with the values of this instance', async () => {
	await expect(
		admin.getByRole('heading', { level: 2, name: 'Vorlagen zur Dokumentation' }),
	).toBeVisible();
	await expect(
		admin.getByRole('heading', { level: 3, name: /^Verzeichnis von Verarbeitungstätigkeiten/u }),
	).toBeVisible();
	await expect(admin.getByRole('heading', { level: 3, name: PROCESSORS_TITLE })).toBeVisible();
	await expect(
		admin.getByRole('heading', { level: 3, name: 'Bekannte Grenzen des Vereinsboten' }),
	).toBeVisible();
	const processors = admin.getByRole('table', { name: PROCESSORS_TABLE });
	// The instance sends through Graph, so Microsoft is a processor.
	await expect(processors.getByRole('cell', { name: /^Microsoft – /u })).toBeVisible();
	// Node with a PostgreSQL of its own: the club names its provider, a marked gap; no Neon.
	await expect(ownDatabaseRow(admin).locator('mark').first()).toHaveText(
		'Lücke: Anbieter der Datenbank mit Sitz eintragen oder „eigener Server“',
	);
	await expect(processors.getByRole('cell', { name: 'Datenbank (Neon)' })).toHaveCount(0);
	// The instance reports errors to Sentry (the fake of the e2e run), so Sentry is a processor.
	await expect(processors.getByRole('cell', { name: /^Sentry – /u })).toBeVisible();
	await expectNoA11yViolations(admin);
});

test('the print button opens the browser’s print', async () => {
	// The browser's print dialog is replaced; the button must call it.
	await admin.evaluate(() => {
		globalThis.print = (): void => {
			document.body.dataset.printed = 'true';
		};
	});
	await admin.getByRole('button', { name: PRINT }).click();
	await expect(admin.locator('body')).toHaveAttribute('data-printed', 'true');
});

test('the print holds the templates and their gaps only', async () => {
	await admin.emulateMedia({ media: 'print' });
	await expect(admin.getByRole('heading', { level: 3, name: PROCESSORS_TITLE })).toBeVisible();
	await expect(ownDatabaseRow(admin).locator('mark').first()).toBeVisible();
	await expect(admin.getByRole('navigation', { name: 'Hauptnavigation' })).toBeHidden();
	await expect(admin.getByRole('navigation', { name: 'Verwaltung' })).toBeHidden();
	await expect(admin.getByRole('heading', { level: 1, name: 'Datenschutz' })).toBeHidden();
	await expect(admin.getByLabel(SEND_LOG)).toBeHidden();
	await expect(admin.getByRole('button', { name: PRINT })).toBeHidden();
	await admin.emulateMedia({ media: null });
	await expect(admin.getByRole('button', { name: PRINT })).toBeVisible();
});

/** The size of Playwright's „Desktop Chrome“, which the project uses. */
const DESKTOP = { height: 720, width: 1280 };
/** About the width of an A4 page without its margins (96 px per inch). */
const PRINT_WIDTH = 700;

/**
 * Tells whether a table sticks out of the page sideways, or a cell's content out of its cell.
 *
 * @param table The table.
 * @returns True when the table or a cell overflows.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Playwright locator
async function overflowsSideways(table: Locator): Promise<boolean> {
	return table.evaluate((element) => {
		const page = element.ownerDocument.documentElement;
		const cells = [...element.querySelectorAll('th, td')];
		return (
			page.scrollWidth > page.clientWidth ||
			element.getBoundingClientRect().right > page.clientWidth ||
			cells.some((cell) => cell.scrollWidth > cell.clientWidth)
		);
	});
}

test('the print fits the processors table to the page', async () => {
	await admin.setViewportSize({ height: 1000, width: PRINT_WIDTH });
	await admin.emulateMedia({ media: 'print' });
	const table = admin.getByRole('table', { name: PROCESSORS_TABLE });
	await expect(table).toBeVisible();
	expect(await overflowsSideways(table)).toBe(false);
	await admin.emulateMedia({ media: null });
	await admin.setViewportSize(DESKTOP);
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
	await openPage(admin, '/contacts');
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
	await openPage(admin, '/contacts');
	const search = admin.getByRole('button', { name: 'Suchen' });
	await expect(search).toBeEnabled();
	await admin.getByLabel('Suche', { exact: true }).fill('Dammann');
	await search.click();
	await expect(admin.getByRole('status')).toHaveText('1 Kontakt gefunden.');
	await admin.getByRole('link', { name: 'Doro Dammann' }).click();
	await admin.getByRole('button', { name: 'Keine Mails mehr' }).click();
	await expect(admin.getByRole('status')).toHaveText('Der Kontakt bekommt keine Mails mehr.');

	// The next export lacks her row: one of four members goes, which needs the confirmation.
	await openPage(admin, '/contacts/import/members');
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
	await openPage(admin, '/contacts');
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

/** The club's today as a file name has it (`todayInClubZone`). */
const TODAY_ISO = today('Europe/Berlin').toString();
const MEMBER_FILE = `auskunft-mitglied-${TODAY_ISO}.html`;
/** The member of `automatic` who got the birthday mail, still in the stock. */
const ANTON = 'Anton Achterberg';
/** The subject of the birthday mail as the wave stored it, the placeholder by its name. */
const BIRTHDAY_SUBJECT = 'Alles Gute zum {{occasion.years}}. Geburtstag';
/** Anton's entry date („Mitglied seit“ of the import), as the file writes a date. */
const ANTON_ENTRY_DATE = '01.04.2010';
const ENTRY_FOR_EVENTS = 'Eintrittsdatum (Mitglieder) für Veranstaltungen';
const ENTRY_FOR_MEMBERS = 'Eintrittsdatum (Mitglieder) für Mitglieder';
const ENTRY_IN_BOTH = 'Eintrittsdatum (Mitglieder): Mitglieder, Veranstaltungen';
const FORMER_DIALOG = 'Auskunft zu einem früheren Kontakt';
const NOTHING_KNOWN = 'Zu dieser Angabe liegen keine Daten vor.';

/**
 * Ticks or unticks a checkbox of the field protection by its box, as a user does, and waits for
 * the saved state.
 *
 * @param page The page of the contact settings.
 * @param name The label of the checkbox.
 * @param saved The announcement of the saved areas.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function toggleFieldArea(page: Page, name: string, saved: string): Promise<void> {
	await page
		.locator('label')
		.filter({ has: page.getByRole('checkbox', { exact: true, name }) })
		.click();
	await expect(page.getByRole('status')).toHaveText(saved);
}

/**
 * Opens a contact's page through a search of the contact list.
 *
 * @param page The page.
 * @param name The contact's name, which the search finds once.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see toggleFieldArea
async function openContact(page: Page, name: string): Promise<void> {
	await openPage(page, '/contacts');
	const search = page.getByRole('button', { name: 'Suchen' });
	await expect(search).toBeEnabled();
	await page.getByLabel('Suche', { exact: true }).fill(name);
	await search.click();
	await expect(page.getByRole('status')).toHaveText('1 Kontakt gefunden.');
	await page.getByRole('link', { name }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/**
 * Presses a button that saves a file and reads the file.
 *
 * @param page The page.
 * @param button The button.
 * @returns The download and the text of the file.
 */
async function download(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see toggleFieldArea
	page: Page,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Playwright locator
	button: Locator,
): Promise<Readonly<{ file: Download; html: string }>> {
	const downloading = page.waitForEvent('download');
	await button.click();
	const file = await downloading;
	return { file, html: await readFile(await file.path(), 'utf8') };
}

// oxlint-disable-next-line max-statements -- one flow, step by step, as the admin sees it
test('the export of a member leaves out the fields the user does not see', async () => {
	// The entry date goes to „Veranstaltungen“ only, which the admin does not read.
	await admin.goto('/admin/contact-settings');
	await toggleFieldArea(admin, ENTRY_FOR_EVENTS, ENTRY_IN_BOTH);
	await toggleFieldArea(admin, ENTRY_FOR_MEMBERS, 'Eintrittsdatum (Mitglieder): Veranstaltungen');

	await openContact(admin, ANTON);
	await expect(admin.getByRole('heading', { level: 2, name: 'Auskunft' })).toBeVisible();
	await expectNoA11yViolations(admin);
	const { file, html } = await download(
		admin,
		admin.getByRole('button', { name: 'Auskunft herunterladen' }),
	);
	expect(file.suggestedFilename()).toBe(MEMBER_FILE);
	await expect(admin.getByRole('status')).toHaveText(
		`Die Auskunft ist heruntergeladen: ${MEMBER_FILE}`,
	);
	expect(html).toContain('<td>Anton</td>');
	expect(html).toContain('<td>Achterberg</td>');
	expect(html).toContain(BIRTHDAY_SUBJECT);
	// The entry date is left out and named among the gaps, with the area that sees it.
	expect(html).not.toContain(ANTON_ENTRY_DATE);
	expect(html).toContain('Eintrittsdatum (Veranstaltungen)');
	expect(html).not.toContain('<script');

	// The entry date goes back to „Mitglieder“ for later tests.
	await admin.goto('/admin/contact-settings');
	await toggleFieldArea(admin, ENTRY_FOR_MEMBERS, ENTRY_IN_BOTH);
	await toggleFieldArea(admin, ENTRY_FOR_EVENTS, 'Eintrittsdatum (Mitglieder): Mitglieder');
});

// oxlint-disable-next-line max-statements -- one dialog, step by step, as the admin sees it
test('the dialog of a former contact shows its errors at the fields', async () => {
	await openPage(admin, '/contacts');
	const open = admin.getByRole('button', { name: FORMER_DIALOG });
	await expect(open).toBeEnabled();
	await open.click();
	const dialog = admin.getByRole('dialog', { name: FORMER_DIALOG });
	await expect(dialog).toBeVisible();
	await expectNoA11yViolations(admin);

	// The admin keeps both kinds: the dialog asks which; members first, by number only.
	await expect(dialog.getByRole('radio', { name: 'Mitglied' })).toBeChecked();
	await dialog.getByRole('button', { name: 'Auskunft herunterladen' }).click();
	await expect(dialog.getByText('Gib die Mitgliedsnummer ein.')).toBeVisible();
	await expect(dialog.getByLabel('Mitgliedsnummer')).toBeFocused();
	await expect(dialog.getByLabel('E-Mail-Adresse')).toHaveCount(0);

	// A partner by customer number or, without one, by address; never both.
	await dialog.getByText('Partner', { exact: true }).click();
	await dialog.getByLabel('Kundennummer').fill('200001');
	await dialog.getByLabel('E-Mail-Adresse').fill('familie.vogel@example.org');
	await dialog.getByRole('button', { name: 'Auskunft herunterladen' }).click();
	await expect(
		dialog.getByText('Gib entweder die Kundennummer oder die E-Mail-Adresse ein, nicht beides.'),
	).toBeVisible();
	await expect(dialog.getByLabel('E-Mail-Adresse')).toBeFocused();
	await dialog.getByLabel('Kundennummer').fill('');
	await dialog.getByLabel('E-Mail-Adresse').fill('kein-at');
	await dialog.getByRole('button', { name: 'Auskunft herunterladen' }).click();
	await expect(dialog.getByText('Gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
	await expectNoA11yViolations(admin);
	// A fixed field drops its stale message at once, not only at the next check.
	await dialog.getByLabel('E-Mail-Adresse').fill('familie.vogel@example.org');
	await expect(dialog.getByText('Gib eine gültige E-Mail-Adresse ein.')).toHaveCount(0);
	await expect(dialog.getByLabel('E-Mail-Adresse')).not.toHaveAttribute('aria-invalid', 'true');
	await dialog.getByText('Mitglied', { exact: true }).click();
	await expect(dialog.getByLabel('Mitgliedsnummer')).toBeVisible();
});

test('an unknown number is no data, in the areas the admin may read', async () => {
	const dialog = admin.getByRole('dialog', { name: FORMER_DIALOG });
	await dialog.getByLabel('Mitgliedsnummer').fill('999999');
	await dialog.getByRole('button', { name: 'Auskunft herunterladen' }).click();
	const result = dialog.getByRole('status');
	await expect(result.getByText(NOTHING_KNOWN, { exact: true })).toBeVisible();
	// The admin does not read „Veranstaltungen“: the answer says it does not cover it.
	await expect(result).toContainText('Veranstaltungen');
	await expect(result).toContainText('aus den Bereichen, die du nicht lesen darfst');
	await expectNoA11yViolations(admin);
});

test('the number of the removed member downloads her export with the suppression', async () => {
	const dialog = admin.getByRole('dialog', { name: FORMER_DIALOG });
	await dialog.getByLabel('Mitgliedsnummer').fill('7004');
	const { file, html } = await download(
		admin,
		dialog.getByRole('button', { name: 'Auskunft herunterladen' }),
	);
	expect(file.suggestedFilename()).toBe(MEMBER_FILE);
	await expect(dialog.getByRole('status')).toHaveText(
		`Die Auskunft ist heruntergeladen: ${MEMBER_FILE}`,
	);
	expect(html).toContain('Dieser Kontakt ist nicht mehr im Bestand.');
	expect(html).toMatch(/Gesperrt seit \d{2}\.\d{2}\.\d{4}\./u);
	expect(html).not.toContain('Dammann');
	expect(html).not.toContain('<script');
});

test('a number of the stock leads to the contact’s page', async () => {
	const dialog = admin.getByRole('dialog', { name: FORMER_DIALOG });
	await dialog.getByLabel('Mitgliedsnummer').fill('7001');
	await dialog.getByRole('button', { name: 'Auskunft herunterladen' }).click();
	await expect(dialog.getByRole('status')).toContainText(
		'Zu dieser Angabe gibt es einen Kontakt im Bestand.',
	);
	await expectNoA11yViolations(admin);
	await dialog.getByRole('link', { name: 'Zur Kontaktseite' }).click();
	await expect(admin.getByRole('heading', { level: 1, name: ANTON })).toBeVisible();
});
