import type { Locator, Page } from '@playwright/test';

import {
	buildZugferdPdf,
	ciiInvoiceXml,
	ublCreditNoteXml,
	ublInvoiceXml,
} from '@/components/invoices/read/testing';

import { E2E_SERVER_ENV, E2E_URL } from './env';
import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext, newUserContext } from './helpers/admin-session';
import type { ListedMessage } from './helpers/mailpit';
import { messageDetails, messagesTo } from './helpers/mailpit';
import { openPage } from './helpers/open-page';
import { expect, test } from './helpers/test';
import { runTick } from './helpers/tick';

/*
 * Invoices and credit notes (sub-plan 6a), as the admin sees them: Alex Admin edits „Finanzen“, the
 * partners area, since the project `contacts`; the first test lets him send there, saves templates
 * from the starters „Rechnung“ and „Gutschrift“, creates the occasions „Rechnungen“ and
 * „Gutschriften“ with the Graph sender of the project `sending` (released to „Finanzen“ there) and
 * gives a partner of the project `contacts` an invoice e-mail. The invoices are built in the test
 * (a ZUGFeRD PDF with a compressed XML, XRechnung in UBL and CII); their PDF is read in the browser
 * by the lazily loaded PDF library, under the real Content Security Policy. Eva edits „Finanzen“
 * without sending there, which the not-found test uses. The tests build on each other and share the
 * admin's page. Runs after the project `automatic`.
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

/** Where the tick endpoint of the app is. */
const APP = { cronSecret: E2E_SERVER_ENV.CRON_SECRET, url: E2E_URL };
const FINANCE = 'Finanzen';
const ADMIN_ADDRESS = 'admin@verein.test';
/** The Graph sender of the project `sending`. */
const SENDER_ADDRESS = 'verein@verein.test';
const SENDER_LABEL = `Sportverein Beispiel <${SENDER_ADDRESS}>`;
const INVOICES = 'Rechnungen';
const CREDIT_NOTES = 'Gutschriften';
/** The names the starters give a new template. */
const INVOICE_TEMPLATE = 'Rechnung';
const CREDIT_NOTE_TEMPLATE = 'Gutschrift';
/** Partners of the project `contacts` (`fixtures/partner-export.ts`). */
const BAKERY = {
	address: 'info@baeckerei-koerner.example',
	name: 'Bäckerei Körner GmbH',
	nr: '100001',
};
const DRINKS = {
	address: 'bestellung@getraenke-weiss.example',
	name: 'Getränke Weiß KG',
	nr: '100002',
};
const LENA = { address: 'lena.mueller@example.org', name: 'Lena Müller', nr: '100005' };
const JONAS = { address: 'jonas.brandt@example.org', name: 'Jonas Brandt', nr: '100006' };
/** The invoice e-mail the first test gives the bakery. */
const INVOICE_ADDRESS = 'buchhaltung@partner.example';
/** The address the invoice of the drinks merchant names, which becomes its invoice e-mail. */
const DRINKS_INVOICE_ADDRESS = 'rechnungen@getraenke-weiss.example';
/** A buyer no partner matches: the flow creates it. */
const NEW_PARTNER = { address: 'einkauf@neuer-partner.example', name: 'Neuer Partner GmbH' };
const NOTE = 'Vielen Dank für eure Unterstützung beim Sommerfest!';
const PREVIEW_FRAME = 'iframe[title="Vorschau der Mail"]';
const NOT_FOUND = 'Seite nicht gefunden';
const CHOOSE_FILES = 'Dateien auswählen';
const CHANGE_PARTNER = 'Anderen Partner wählen';
const OCCASION_PAGE = /\/occasions\/(?<id>[\w-]{36})$/u;
const MAIL_TIMEOUT_MS = 15_000;
const FLOW_TIMEOUT_MS = 90_000;

/** A file the test hands to the file chooser. */
type UploadFile = Readonly<{ name: string; mimeType: string; buffer: Buffer }>;

/** What the serial tests hand on. */
const shared = { creditNotesId: '', invoicesId: '' };

/**
 * A PDF file of the test.
 *
 * @param name The file name.
 * @param bytes The PDF.
 * @returns The file.
 */
function pdfFile(name: string, bytes: Uint8Array): UploadFile {
	return { buffer: Buffer.from(bytes), mimeType: 'application/pdf', name };
}

/**
 * An XML file of the test.
 *
 * @param name The file name.
 * @param xml The XML.
 * @returns The file.
 */
function xmlFile(name: string, xml: string): UploadFile {
	return { buffer: Buffer.from(xml, 'utf8'), mimeType: 'application/xml', name };
}

/**
 * Chooses an option of a React Aria select by its label (the select's button is named by its label
 * and its value).
 *
 * @param page The page.
 * @param choice The label of the select and the option.
 */
async function choose(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
	page: Page,
	choice: Readonly<{ label: string; option: string }>,
): Promise<void> {
	const { label, option } = choice;
	await page.getByRole('button', { name: new RegExp(`\\b${label}\\b`, 'u') }).click();
	await page.getByRole('option', { exact: true, name: option }).click();
}

/**
 * Creates a template in an area („Finanzen“ by default) from a starter and waits for the editor.
 *
 * @param page The page of a user who edits the area.
 * @param starter The starter, whose name the template keeps.
 * @param area The area.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function createTemplate(page: Page, starter: string, area: string = FINANCE): Promise<void> {
	await openPage(page, '/templates/new');
	const create = page.getByRole('button', { name: 'Vorlage anlegen' });
	await expect(create).toBeEnabled();
	await choose(page, { label: 'Bereich', option: area });
	await page.getByText(starter, { exact: true }).click();
	await expect(page.getByRole('radio', { name: starter })).toBeChecked();
	await expect(page.getByLabel('Name', { exact: true })).toHaveValue(starter);
	await create.click();
	await expect(page.getByRole('heading', { exact: true, level: 1, name: starter })).toBeVisible();
}

/** What a new invoice occasion needs: its name, the trigger (the document type), the template and, if not „Finanzen“, the area. */
type OccasionForm = Readonly<{ area?: string; name: string; template: string; trigger: string }>;

/**
 * Fills the form of a new invoice occasion in „Finanzen“ (or the area given) and checks that it is
 * personal and sends no unsubscribe link.
 *
 * @param page The page on the form of a new occasion.
 * @param occasion The occasion.
 */
async function fillOccasion(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	occasion: OccasionForm,
): Promise<void> {
	await choose(page, { label: 'Bereich', option: occasion.area ?? FINANCE });
	await page.getByLabel('Name', { exact: true }).fill(occasion.name);
	await page
		.getByRole('radiogroup', { name: 'Auslöser' })
		.getByText(occasion.trigger, { exact: true })
		.click();
	await expect(page.getByRole('radio', { name: occasion.trigger })).toBeChecked();
	await expect(page.getByText('Persönlich, ohne Abmeldelink', { exact: true })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Abmeldelink in jeder Mail' })).toHaveCount(0);
	await choose(page, { label: 'Vorlage', option: occasion.template });
	await choose(page, { label: 'Absender', option: SENDER_LABEL });
}

/**
 * Creates an invoice occasion and waits for its page.
 *
 * @param page The page of a user who edits the area.
 * @param occasion The occasion.
 * @returns The occasion's id.
 */
async function createOccasion(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	occasion: OccasionForm,
): Promise<string> {
	await openPage(page, '/occasions/new');
	const create = page.getByRole('button', { name: 'Anlass anlegen' });
	await expect(create).toBeEnabled();
	await fillOccasion(page, occasion);
	await expectNoA11yViolations(page);
	await create.click();
	await expect(page).toHaveURL(OCCASION_PAGE);
	await expect(page.getByRole('heading', { level: 1, name: occasion.name })).toBeVisible();
	return OCCASION_PAGE.exec(page.url())?.groups?.id ?? '';
}

/**
 * Opens the invoice flow of an occasion from the occasion's page and waits until it is hydrated.
 *
 * @param page The admin's page.
 * @param occasion The occasion: its id, its name and its document type in the plural.
 */
async function openFlow(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	occasion: Readonly<{ id: string; name: string; documents: string }>,
): Promise<void> {
	await openPage(page, `/occasions/${occasion.id}`);
	await expect(page.getByRole('heading', { level: 1, name: occasion.name })).toBeVisible();
	await page
		.getByRole('link', { name: `${occasion.name}: ${occasion.documents} versenden` })
		.click();
	await expect(page).toHaveTitle(`${occasion.documents} versenden – Vereinsbote`);
	await expect(
		page.getByRole('heading', {
			level: 1,
			name: `„${occasion.name}“: ${occasion.documents} versenden`,
		}),
	).toBeVisible();
	await expect(page.getByRole('button', { name: CHOOSE_FILES })).toBeEnabled();
}

/**
 * Opens the flow of „Rechnungen“.
 *
 * @param page The admin's page.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function openInvoices(page: Page): Promise<void> {
	await openFlow(page, { documents: INVOICES, id: shared.invoicesId, name: INVOICES });
}

/**
 * Chooses files through the file chooser of „Dateien auswählen“, as a user does.
 *
 * @param page The page of the flow.
 * @param files The files.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function chooseFiles(page: Page, files: readonly UploadFile[]): Promise<void> {
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: CHOOSE_FILES }).click();
	const fileChooser = await chooser;
	await fileChooser.setFiles([...files]);
}

/**
 * The section of an invoice of the flow.
 *
 * @param page The page of the flow.
 * @param heading Its heading, e.g. „Rechnung 1“.
 * @returns The section.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
function card(page: Page, heading: string): Locator {
	return page.getByRole('region', { exact: true, name: heading });
}

/**
 * The live region of the flow that reads the counts after a pause.
 *
 * @param page The page of the flow.
 * @param text The counts it says.
 * @returns The region with that text.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
function summary(page: Page, text: string): Locator {
	return page.locator('output[aria-live="polite"]').getByText(text, { exact: true });
}

/**
 * Confirms the partner a file suggests and expects the focus on „Anderen Partner wählen“, since
 * the pressed button went with the suggestion.
 *
 * @param scope The section of the invoice.
 * @param name The partner's display name.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Playwright locator
async function confirmSuggestion(scope: Locator, name: string): Promise<void> {
	await scope.getByRole('button', { name: `${name} bestätigen` }).click();
	await expect(scope.getByRole('button', { name: CHANGE_PARTNER })).toBeFocused();
}

/**
 * Opens the confirmation dialog of the flow.
 *
 * @param page The page of the flow.
 * @param title The dialog's heading, e.g. „1 Rechnung an 1 Partner“.
 * @param documents The document type in the plural, as the button says it.
 * @returns The dialog.
 */
async function openConfirmation(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	title: string,
	documents: string = INVOICES,
): Promise<Locator> {
	await page.getByRole('button', { name: `${documents} bestätigen …` }).click();
	const dialog = page.getByRole('dialog', { name: title });
	await expect(dialog).toBeVisible();
	return dialog;
}

/**
 * Empties a date field. React Aria reports an empty value only once every segment is empty, so
 * each segment gets as many presses of Backspace as its longest content has characters.
 *
 * @param page The page of the flow.
 * @param field The date field's group.
 */
async function clearDate(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	field: Locator,
): Promise<void> {
	const segments = field.getByRole('spinbutton');
	for (let index = 0; index < 3; index += 1) {
		// oxlint-disable-next-line no-await-in-loop -- one key at a time
		await segments.nth(index).click();
		for (let press = 0; press < 4; press += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one key at a time
			await page.keyboard.press('Backspace');
		}
	}
}

/**
 * Confirms the run at once and expects the occasion's page to announce the wave once.
 *
 * @param page The page of the flow.
 * @param title The dialog's heading.
 * @param occasion The occasion's name.
 */
async function sendNow(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	title: string,
	occasion: string = INVOICES,
): Promise<void> {
	const dialog = await openConfirmation(page, title);
	await dialog.getByRole('button', { name: 'Jetzt versenden' }).click();
	await expect(page).toHaveURL(OCCASION_PAGE);
	await expect(page.getByRole('heading', { level: 1, name: occasion })).toBeFocused();
	await expect(
		page.getByText('Die Welle ist angelegt (Mails: 1); die ersten gehen gleich raus.'),
	).toBeVisible();
}

/**
 * The mails to an address with a subject.
 *
 * @param address The recipient.
 * @param subject The subject.
 * @returns The mails, oldest first.
 */
async function mailsWith(address: string, subject: string): Promise<ListedMessage[]> {
	const mails = await messagesTo(address);
	return mails.filter((mail) => mail.subject === subject);
}

/**
 * How many mails went to an address with a subject.
 *
 * @param address The recipient.
 * @param subject The subject.
 * @returns The number.
 */
async function countWith(address: string, subject: string): Promise<number> {
	const mails = await mailsWith(address, subject);
	return mails.length;
}

/**
 * Waits for exactly one mail to an address with a subject; a tick on top sends nothing twice.
 *
 * @param address The recipient.
 * @param subject The subject.
 * @returns The mail.
 */
async function onlyMail(address: string, subject: string): Promise<ListedMessage> {
	await expect
		.poll(async () => countWith(address, subject), {
			message: `one mail „${subject}“ to ${address}`,
			timeout: MAIL_TIMEOUT_MS,
		})
		.toBe(1);
	await runTick(APP);
	const mails = await messagesTo(address);
	expect(mails, `only one mail to ${address}`).toHaveLength(1);
	const [mail] = mails;
	if (mail === undefined) throw new Error(`No mail to ${address}.`);
	return mail;
}

/**
 * Sends the test mail of the chosen invoice and waits until it is in the admin's inbox.
 *
 * @param page The page of the flow.
 * @param subject The subject of the invoice mail, without „[Test] “.
 * @returns The test mail.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function sendTestMail(page: Page, subject: string): Promise<ListedMessage> {
	const before = await countWith(ADMIN_ADDRESS, `[Test] ${subject}`);
	await page.getByRole('button', { name: 'Testmail an mich senden' }).click();
	await expect(page.getByText(`Die Testmail ist unterwegs an ${ADMIN_ADDRESS}.`)).toBeVisible();
	await expect
		.poll(async () => countWith(ADMIN_ADDRESS, `[Test] ${subject}`), {
			message: 'the test mail',
			timeout: MAIL_TIMEOUT_MS,
		})
		.toBe(before + 1);
	const mails = await mailsWith(ADMIN_ADDRESS, `[Test] ${subject}`);
	const [mail] = mails.slice(before);
	if (mail === undefined) throw new Error('No test mail.');
	return mail;
}

// oxlint-disable-next-line max-statements -- one flow through the admin's pages, step by step
test('an admin prepares invoice and credit note occasions in „Finanzen“', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	// Alex edits „Finanzen“ since the project `contacts`; invoices need `send`.
	await openPage(admin, '/admin/users');
	await admin.getByLabel(`${FINANCE} für Alex Admin`).click();
	await admin.getByRole('option', { name: 'Versenden' }).click();
	await expect(admin.getByRole('status')).toHaveText(`${FINANCE} für Alex Admin: Versenden`);

	// The Graph sender of the project `sending` is released to „Finanzen“ since its creation.
	await openPage(admin, '/admin/sending');
	await admin.getByRole('link', { exact: true, name: SENDER_ADDRESS }).click();
	await expect(admin.getByRole('heading', { level: 1, name: SENDER_ADDRESS })).toBeVisible();
	await expect(
		admin.getByRole('group', { name: 'Freigegebene Bereiche' }).getByRole('checkbox', {
			name: FINANCE,
		}),
	).toBeChecked();

	await createTemplate(admin, INVOICE_TEMPLATE);
	await createTemplate(admin, CREDIT_NOTE_TEMPLATE);
	shared.invoicesId = await createOccasion(admin, {
		name: INVOICES,
		template: INVOICE_TEMPLATE,
		trigger: 'Rechnungen',
	});
	await expect(admin.getByText('Auslöser: Rechnungen', { exact: true })).toBeVisible();
	await expect(
		admin.getByRole('link', { name: `${INVOICES}: Rechnungen versenden` }),
	).toBeVisible();
	// An invoice occasion has no manual send flow.
	await expect(admin.getByRole('link', { exact: true, name: `${INVOICES} versenden` })).toHaveCount(
		0,
	);
	await expectNoA11yViolations(admin);
	shared.creditNotesId = await createOccasion(admin, {
		name: CREDIT_NOTES,
		template: CREDIT_NOTE_TEMPLATE,
		trigger: 'Gutschriften',
	});
	await expect(
		admin.getByRole('link', { name: `${CREDIT_NOTES}: Gutschriften versenden` }),
	).toBeVisible();
	await expectNoA11yViolations(admin);

	// The bakery gets an invoice e-mail: invoices go there, other mails to its e-mail.
	await openPage(admin, '/contacts?kind=partner');
	await admin.getByRole('link', { exact: true, name: BAKERY.name }).click();
	await expect(admin.getByRole('heading', { level: 1, name: BAKERY.name })).toBeVisible();
	await admin.getByRole('button', { name: 'Bearbeiten' }).click();
	await admin.getByLabel('Rechnungs-E-Mail (optional)').fill(INVOICE_ADDRESS);
	await admin.getByRole('button', { name: 'Speichern' }).click();
	await expect(admin.getByRole('status')).toHaveText('Gespeichert.');
	await expect(admin.getByText(INVOICE_ADDRESS, { exact: true })).toBeVisible();
	await expect(admin.getByText(BAKERY.address, { exact: true })).toBeVisible();
});

// oxlint-disable-next-line max-statements -- one flow, step by step, as the admin and Eva see it
test('the flow is not found for another trigger or without the right to send', async ({
	browser,
}, testInfo) => {
	// An invoice occasion has no manual send flow.
	await admin.goto(`/occasions/${shared.invoicesId}/send`);
	await expect(admin.getByRole('heading', { level: 1, name: NOT_FOUND })).toBeVisible();

	// Eva edits „Finanzen“ but may not send there: she sees the occasion, not its flow.
	const context = await newUserContext(browser, testInfo, 'eva');
	const eva = await context.newPage();
	await eva.goto(`/occasions/${shared.invoicesId}`);
	await expect(eva.getByRole('heading', { level: 1, name: INVOICES })).toBeVisible();
	await expect(eva.getByRole('button', { name: 'Speichern' })).toBeEnabled();
	await expect(eva.getByRole('link', { name: `${INVOICES}: Rechnungen versenden` })).toHaveCount(0);
	await eva.goto(`/occasions/${shared.invoicesId}/invoices`);
	await expect(eva.getByRole('heading', { level: 1, name: NOT_FOUND })).toBeVisible();

	// A manual occasion where she sends (project `sending`) has no invoice flow.
	await openPage(eva, '/occasions');
	await eva.getByRole('link', { exact: true, name: 'Sommerfest-Einladung' }).click();
	await expect(eva).toHaveURL(OCCASION_PAGE);
	const circularId = OCCASION_PAGE.exec(eva.url())?.groups?.id ?? '';
	await eva.goto(`/occasions/${circularId}/invoices`);
	await expect(eva.getByRole('heading', { level: 1, name: NOT_FOUND })).toBeVisible();
	await context.close();
});

// oxlint-disable-next-line max-statements -- one flow through the invoice flow, step by step
test('a ZUGFeRD invoice goes to the invoice e-mail of the confirmed partner', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	await openInvoices(admin);
	await expect(admin.getByText('Noch keine Rechnungen. Lege ihre Dateien oben ab.')).toBeVisible();
	await expectNoA11yViolations(admin);

	// The file chooser is reached by keyboard.
	const pdf = buildZugferdPdf(
		ciiInvoiceXml({
			buyerEmail: INVOICE_ADDRESS,
			buyerId: BAKERY.nr,
			buyerName: BAKERY.name,
			payable: '1234.56',
		}),
		{ compress: true },
	);
	const chooseButton = admin.getByRole('button', { name: CHOOSE_FILES });
	await chooseButton.focus();
	const chooser = admin.waitForEvent('filechooser');
	await admin.keyboard.press('Enter');
	const fileChooser = await chooser;
	await fileChooser.setFiles(pdfFile('rechnung-42.pdf', pdf));

	// The PDF library loaded lazily under the CSP and read the compressed XML in the PDF.
	const invoice = card(admin, 'Rechnung 1');
	await expect(invoice.getByText('Dateien: rechnung-42.pdf', { exact: true })).toBeVisible();
	await expect(
		invoice.getByText('Die Werte kommen aus der XRechnung in der PDF. Prüfe sie.'),
	).toBeVisible();
	await expect(invoice.getByLabel('Belegnummer')).toHaveValue('RE-2027-0042');
	await expect(invoice.getByLabel('Betrag')).toHaveValue('1234,56');
	await expect(invoice.getByLabel('Währung')).toHaveValue('EUR');
	await expect(
		invoice.getByText(`${BAKERY.name} (Kundennummer passt)`, { exact: true }),
	).toBeVisible();
	await expect(summary(admin, 'Rechnungen: 1, bereit: 0, Hinweise: 0.')).toBeVisible();
	await expectNoA11yViolations(admin);

	// A person confirms the partner, also the only one the file suggests.
	await confirmSuggestion(invoice, BAKERY.name);
	await expect(invoice.getByText(`Die Mail geht an: ${INVOICE_ADDRESS}`)).toBeVisible();
	await expect(invoice.getByText(`Kundennummer: ${BAKERY.nr}`)).toBeVisible();
	await invoice.getByLabel('Persönlicher Satz (optional)').fill(NOTE);
	await expect(summary(admin, 'Rechnungen: 1, bereit: 1, Hinweise: 0.')).toBeVisible();

	// The preview shows the invoice's values and the note.
	const preview = admin.frameLocator(PREVIEW_FRAME);
	await expect(
		preview.getByRole('heading', { level: 1, name: 'Rechnung RE-2027-0042' }),
	).toBeVisible();
	await expect(preview.getByText(/1\.234,56/u)).toBeVisible();
	await expect(preview.getByText(NOTE)).toBeVisible();
	await expect(admin.getByText('Anhänge: rechnung-42.pdf', { exact: true })).toBeVisible();
	await expectNoA11yViolations(admin, [PREVIEW_FRAME]);

	// The test mail goes to Alex with the PDF and without an unsubscribe link.
	const testMail = await sendTestMail(admin, 'Rechnung RE-2027-0042');
	const testDetails = await messageDetails(testMail.id);
	expect(testDetails.attachments).toStrictEqual([
		{ contentType: 'application/pdf', name: 'rechnung-42.pdf' },
	]);
	expect(testDetails.unsubscribeLinks).toStrictEqual([]);
	expect(testDetails.text).toContain(NOTE);

	// The dialog lists the invoice; closing it gives the focus back to its button.
	const dialog = await openConfirmation(admin, '1 Rechnung an 1 Partner');
	await expect(
		dialog.getByText(`Rechnung 1: ${BAKERY.name}, Nr. RE-2027-0042, an ${INVOICE_ADDRESS}`),
	).toBeVisible();
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(admin.getByRole('button', { name: 'Rechnungen bestätigen …' })).toBeFocused();
	await sendNow(admin, '1 Rechnung an 1 Partner');
	await expectNoA11yViolations(admin);
	// The notice shows once: a reload does not announce the wave again.
	await admin.reload();
	await expect(admin.getByRole('heading', { level: 1, name: INVOICES })).toBeVisible();
	await expect(admin.getByText('Die Welle ist angelegt')).toHaveCount(0);

	// Exactly one mail, to the invoice e-mail, with the PDF, the amount and the note.
	const mail = await onlyMail(INVOICE_ADDRESS, 'Rechnung RE-2027-0042');
	const details = await messageDetails(mail.id);
	expect(details.attachments).toStrictEqual([
		{ contentType: 'application/pdf', name: 'rechnung-42.pdf' },
	]);
	expect(details.unsubscribeLinks).toStrictEqual([]);
	expect(details.unsubscribePost).toBe('');
	expect(details.text).toMatch(/1\.234,56/u);
	expect(details.text).toContain(NOTE);
	expect(await messagesTo(BAKERY.address)).toHaveLength(0);

	// The sending overview names the invoice number of the entry, never the amount.
	await openPage(admin, '/sending');
	await expect(admin.getByRole('heading', { level: 1, name: 'Versand' })).toBeVisible();
	const waves = admin.getByRole('grid', { name: `Wellen in ${FINANCE}` });
	await waves.getByRole('link', { name: new RegExp(`^${INVOICES},`, 'u') }).click();
	await expect(admin.getByRole('heading', { level: 1, name: `Welle: ${INVOICES}` })).toBeVisible();
	const entries = admin.getByRole('grid', { name: 'Einträge der Welle' });
	await expect(entries.getByRole('columnheader', { name: 'Belegnummer' })).toBeVisible();
	const entry = entries.getByRole('row', { name: new RegExp(BAKERY.name, 'u') });
	await expect(entry).toContainText('RE-2027-0042');
	await expect(entry).toContainText(INVOICE_ADDRESS);
	await expect(async () => {
		await admin.reload();
		await expect(entry).toContainText('Gesendet', { timeout: 1000 });
	}).toPass({ timeout: MAIL_TIMEOUT_MS });
	await expect(entries).not.toContainText('1234');
	await expect(entries).not.toContainText('1.234,56');
	await expectNoA11yViolations(admin);

	// Another wave's entries have no invoice number and no such column.
	await openPage(admin, '/sending');
	await choose(admin, { label: 'Bereich', option: 'Mitglieder' });
	await admin
		.getByRole('grid', { name: 'Wellen in Mitglieder' })
		.getByRole('link', { name: /^Geburtstagsgruß,/u })
		.first()
		.click();
	await expect(
		admin.getByRole('heading', { level: 1, name: 'Welle: Geburtstagsgruß' }),
	).toBeVisible();
	await expect(admin.getByRole('grid', { name: 'Einträge der Welle' })).toBeVisible();
	await expect(admin.getByRole('columnheader', { name: 'Belegnummer' })).toHaveCount(0);
});

// oxlint-disable-next-line max-statements -- one flow through the invoice flow, step by step
test('a PDF and an XML of one name become one invoice with both attachments', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	await openInvoices(admin);
	await chooseFiles(admin, [
		xmlFile(
			'rechnung-8.xml',
			ublInvoiceXml({
				buyerEmail: LENA.address,
				buyerId: LENA.nr,
				buyerName: LENA.name,
				number: 'RE-2027-0008',
			}),
		),
		pdfFile('rechnung-7.pdf', buildZugferdPdf(null)),
		xmlFile(
			'rechnung-7.xml',
			ublInvoiceXml({
				buyerEmail: DRINKS_INVOICE_ADDRESS,
				buyerId: DRINKS.nr,
				buyerName: DRINKS.name,
				number: 'RE-2027-0007',
				payable: '89.90',
			}),
		),
	]);
	await expect(
		card(admin, 'Rechnung 1').getByText('Dateien: rechnung-8.xml', { exact: true }),
	).toBeVisible();
	await expect(
		card(admin, 'Rechnung 2').getByText('Dateien: rechnung-7.pdf, rechnung-7.xml', {
			exact: true,
		}),
	).toBeVisible();
	await expect(summary(admin, 'Rechnungen: 2, bereit: 0, Hinweise: 0.')).toBeVisible();

	// Removing the first invoice moves the focus to the next one, which is now the first.
	await card(admin, 'Rechnung 1').getByRole('button', { name: 'Rechnung entfernen' }).click();
	const invoice = card(admin, 'Rechnung 1');
	await expect(admin.getByRole('heading', { level: 3, name: 'Rechnung 1' })).toBeFocused();
	await expect(
		invoice.getByText('Dateien: rechnung-7.pdf, rechnung-7.xml', { exact: true }),
	).toBeVisible();
	await expect(admin.getByText('Rechnung entfernt. Rechnungen: 1.')).toBeVisible();
	await expect(card(admin, 'Rechnung 2')).toHaveCount(0);

	// The values come from the XML.
	await expect(invoice.getByText('Die Werte kommen aus der XRechnung. Prüfe sie.')).toBeVisible();
	await expect(invoice.getByLabel('Belegnummer')).toHaveValue('RE-2027-0007');
	await expect(invoice.getByLabel('Betrag')).toHaveValue('89,90');
	await confirmSuggestion(invoice, DRINKS.name);
	await expect(invoice.getByText(`Die Mail geht an: ${DRINKS.address}`)).toBeVisible();
	// The file names another address than the partner's: a warning, and the offer to keep it.
	const buyerWarning = invoice.getByText(
		'Die E-Mail des Käufers in der Datei ist keine Adresse dieses Partners.',
	);
	await expect(buyerWarning).toBeVisible();
	await invoice.getByRole('button', { name: 'Als Rechnungs-E-Mail eintragen' }).click();
	const dialog = admin.getByRole('dialog', { name: `${DRINKS.name} bearbeiten` });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByLabel('Rechnungs-E-Mail (optional)')).toHaveValue(
		DRINKS_INVOICE_ADDRESS,
	);
	await expect(dialog.getByLabel('Kundennummer')).toHaveValue(DRINKS.nr);
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Speichern' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(invoice.getByText(`Die Mail geht an: ${DRINKS_INVOICE_ADDRESS}`)).toBeVisible();
	await expect(invoice.getByRole('button', { name: CHANGE_PARTNER })).toBeFocused();
	await expect(buyerWarning).toHaveCount(0);
	await expect(summary(admin, 'Rechnungen: 1, bereit: 1, Hinweise: 0.')).toBeVisible();

	const testMail = await sendTestMail(admin, 'Rechnung RE-2027-0007');
	const testDetails = await messageDetails(testMail.id);
	expect(testDetails.attachments).toStrictEqual([
		{ contentType: 'application/pdf', name: 'rechnung-7.pdf' },
		{ contentType: 'application/xml', name: 'rechnung-7.xml' },
	]);

	await sendNow(admin, '1 Rechnung an 1 Partner');
	const mail = await onlyMail(DRINKS_INVOICE_ADDRESS, 'Rechnung RE-2027-0007');
	const details = await messageDetails(mail.id);
	expect(details.attachments).toStrictEqual([
		{ contentType: 'application/pdf', name: 'rechnung-7.pdf' },
		{ contentType: 'application/xml', name: 'rechnung-7.xml' },
	]);
	expect(details.text).toContain('89,90');
	expect(await messagesTo(DRINKS.address)).toHaveLength(0);
	expect(await messagesTo(LENA.address)).toHaveLength(0);
});

// oxlint-disable-next-line max-statements -- one flow through the invoice flow, step by step
test('the flow creates the partner when no partner matches the buyer', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	await openInvoices(admin);
	await chooseFiles(admin, [
		xmlFile(
			'rechnung-9.xml',
			ciiInvoiceXml({
				buyerEmail: NEW_PARTNER.address,
				buyerId: 'K-9999',
				buyerName: NEW_PARTNER.name,
				number: 'RE-2027-0009',
				payable: '250.00',
			}),
		),
	]);
	const invoice = card(admin, 'Rechnung 1');
	await expect(invoice.getByText('Die Werte kommen aus der XRechnung. Prüfe sie.')).toBeVisible();
	await expect(invoice.getByText('Kein Vorschlag aus der Datei.')).toBeVisible();
	await expect(invoice.getByText(`Käufer in der Datei: ${NEW_PARTNER.name}`)).toBeVisible();

	// The dialog starts with the buyer; cancelling gives the focus back to its button.
	const create = invoice.getByRole('button', { name: 'Partner anlegen' });
	await create.click();
	const dialog = admin.getByRole('dialog', { name: 'Partner anlegen' });
	await expect(dialog.getByLabel('Firma')).toHaveValue(NEW_PARTNER.name);
	await expect(dialog.getByLabel('E-Mail', { exact: true })).toHaveValue(NEW_PARTNER.address);
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(create).toBeFocused();

	await create.click();
	await expect(dialog.getByLabel('Firma')).toHaveValue(NEW_PARTNER.name);
	await dialog.getByRole('button', { name: 'Speichern' }).click();
	await expect(dialog).toHaveCount(0);
	// The saved partner is confirmed for the invoice.
	await expect(admin.getByText(`${NEW_PARTNER.name} ist bestätigt.`)).toBeVisible();
	await expect(invoice.getByRole('button', { name: CHANGE_PARTNER })).toBeFocused();
	await expect(invoice.getByText(`Die Mail geht an: ${NEW_PARTNER.address}`)).toBeVisible();
	await expect(summary(admin, 'Rechnungen: 1, bereit: 1, Hinweise: 0.')).toBeVisible();

	await sendNow(admin, '1 Rechnung an 1 Partner');
	const mail = await onlyMail(NEW_PARTNER.address, 'Rechnung RE-2027-0009');
	const details = await messageDetails(mail.id);
	expect(details.text).toContain('250,00');

	// The partner is stored like any other.
	await admin.goto('/contacts?kind=partner');
	await expect(admin.getByRole('link', { exact: true, name: NEW_PARTNER.name })).toBeVisible();
});

// oxlint-disable-next-line max-statements -- one flow through both flows, step by step
test('a credit note is refused among invoices and taken without a minus among credit notes', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	const creditNote = xmlFile(
		'gutschrift-3.xml',
		ublCreditNoteXml({
			buyerEmail: JONAS.address,
			buyerId: JONAS.nr,
			buyerName: JONAS.name,
			number: 'GS-2027-0003',
			payable: '-50.00',
		}),
	);
	await openInvoices(admin);
	await chooseFiles(admin, [creditNote]);
	const refused = card(admin, 'Rechnung 1');
	await expect(
		refused.getByText(
			'Das ist eine Gutschrift. Verschicke sie über einen Anlass für Gutschriften.',
		),
	).toBeVisible();
	await confirmSuggestion(refused, JONAS.name);
	// Even with its partner it cannot be confirmed.
	const dialog = await openConfirmation(admin, '1 Rechnung an 1 Partner');
	const blocked =
		'Noch nicht bereit: Jede Rechnung braucht einen bestätigten Partner und ihre Werte. Was fehlt, steht bei der Rechnung.';
	await expect(dialog.getByText(blocked)).toBeVisible();
	// The dialog names why, so a screen reader says it when the dialog opens.
	await expect(dialog).toHaveAccessibleDescription(blocked);
	await expect(dialog.getByRole('button', { name: 'Jetzt versenden' })).toHaveCount(0);
	await expectNoA11yViolations(admin);
	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(admin.getByRole('button', { name: 'Rechnungen bestätigen …' })).toBeFocused();
	// Removing the last invoice moves the focus to the file chooser.
	await refused.getByRole('button', { name: 'Rechnung entfernen' }).click();
	await expect(admin.getByRole('button', { name: CHOOSE_FILES })).toBeFocused();
	await expect(admin.getByText('Rechnung entfernt. Rechnungen: 0.')).toBeVisible();
	await expect(admin.getByText('Noch keine Rechnungen. Lege ihre Dateien oben ab.')).toBeVisible();

	await openFlow(admin, { documents: CREDIT_NOTES, id: shared.creditNotesId, name: CREDIT_NOTES });
	await chooseFiles(admin, [creditNote]);
	const taken = card(admin, 'Gutschrift 1');
	await expect(taken.getByText('Die Werte kommen aus der XRechnung. Prüfe sie.')).toBeVisible();
	await expect(taken.getByLabel('Belegnummer')).toHaveValue('GS-2027-0003');
	await expect(taken.getByLabel('Betrag')).toHaveValue('50,00');
	await expect(taken.getByText(/Das ist eine/u)).toHaveCount(0);
	await confirmSuggestion(taken, JONAS.name);
	await expect(summary(admin, 'Gutschriften: 1, bereit: 1, Hinweise: 0.')).toBeVisible();
	await expectNoA11yViolations(admin, [PREVIEW_FRAME]);
	// A due date read from the file and then cleared is a changed value the dialog names as empty
	// (the starter „Gutschrift“ does not need it), without trying to format it.
	await clearDate(admin, taken.getByRole('group', { name: 'Fälligkeit' }));
	await expect(summary(admin, 'Gutschriften: 1, bereit: 1, Hinweise: 1.')).toBeVisible();
	const emptied = await openConfirmation(admin, '1 Gutschrift an 1 Partner', CREDIT_NOTES);
	await expect(emptied.getByText('Fälligkeit: (leer) (in der Datei: 26.03.2027)')).toBeVisible();
	await emptied.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(emptied).toHaveCount(0);
	// „Alles verwerfen“ asks first; „Abbrechen“ keeps the files, the confirmation removes them and
	// the focus goes to the file chooser.
	await admin.getByRole('button', { name: 'Alles verwerfen' }).click();
	const asking = admin.getByRole('alertdialog', { name: 'Alles verwerfen?' });
	await expect(asking).toHaveAccessibleDescription(
		'Die Datei dieses Durchgangs wird entfernt. Der Beleg und seine Werte gehen verloren; das lässt sich nicht rückgängig machen.',
	);
	await expectNoA11yViolations(admin);
	await asking.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(asking).toHaveCount(0);
	await expect(summary(admin, 'Gutschriften: 1, bereit: 1, Hinweise: 1.')).toBeVisible();
	await admin.getByRole('button', { name: 'Alles verwerfen' }).click();
	await asking.getByRole('button', { name: 'Alles verwerfen' }).click();
	await expect(admin.getByRole('button', { name: CHOOSE_FILES })).toBeFocused();
	await expect(admin.getByText('Die Dateien dieses Durchgangs sind entfernt.')).toBeVisible();
	await expect(
		admin.getByText('Noch keine Gutschriften. Lege ihre Dateien oben ab.'),
	).toBeVisible();
});

/**
 * Sets Eva's level in „Finanzen“ on the admin's users page.
 *
 * @param level The option's name, e.g. „Lesen“.
 */
async function setEvaFinance(level: string): Promise<void> {
	await openPage(admin, '/admin/users');
	await admin.getByLabel(`${FINANCE} für Eva`).click();
	await admin.getByRole('option', { name: level }).click();
	await expect(admin.getByRole('status')).toHaveText(`${FINANCE} für Eva: ${level}`);
}

// oxlint-disable-next-line max-statements -- one flow, step by step, as Eva sees it
test('a user who sends but may not manage partners gets a notice instead of „Partner anlegen“', async ({
	browser,
}, testInfo) => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	const events = 'Veranstaltungen';
	const name = 'Veranstaltungsrechnungen';
	const context = await newUserContext(browser, testInfo, 'eva');
	const eva = await context.newPage();
	// Eva sends in „Veranstaltungen“, so she sets up an invoice occasion there ...
	await createTemplate(eva, INVOICE_TEMPLATE, events);
	const id = await createOccasion(eva, {
		area: events,
		name,
		template: INVOICE_TEMPLATE,
		trigger: 'Rechnungen',
	});
	// ... but „Finanzen“, the area of the partners, only lets her read. Whatever happens, she edits
	// it again at the end, as the other tests expect.
	try {
		await setEvaFinance('Lesen');
		await openFlow(eva, { documents: INVOICES, id, name });
		const xml = ciiInvoiceXml({ buyerId: BAKERY.nr, buyerName: BAKERY.name });
		await chooseFiles(eva, [pdfFile('rechnung-77.pdf', buildZugferdPdf(xml, { compress: true }))]);
		const invoice = card(eva, 'Rechnung 1');
		await expect(invoice.getByText('Dateien: rechnung-77.pdf', { exact: true })).toBeVisible();
		await expect(
			invoice.getByText(
				'Partner anlegen oder ändern dürfen nur Benutzer mit „Bearbeiten“ im Bereich der Partner.',
			),
		).toBeVisible();
		await expect(invoice.getByRole('button', { name: 'Partner anlegen' })).toHaveCount(0);
		// She still picks the partner the file suggests.
		await expect(invoice.getByRole('button', { name: `${BAKERY.name} bestätigen` })).toBeVisible();
		await expectNoA11yViolations(eva, [PREVIEW_FRAME]);
	} finally {
		await setEvaFinance('Bearbeiten');
		await context.close();
	}
});
