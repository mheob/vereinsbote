import { today } from '@internationalized/date';
import type { Locator, Page } from '@playwright/test';

import { E2E_SERVER_ENV, E2E_URL } from './env';
import { windows1252 } from './fixtures/partner-export';
import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext, newUserContext } from './helpers/admin-session';
import type { ListedMessage } from './helpers/mailpit';
import { deleteAllMessages, messageDetails, messagesTo } from './helpers/mailpit';
import { expect, test } from './helpers/test';
import { runTick } from './helpers/tick';

/*
 * Automatic occasions with a date rule (sub-plan 5a) and their notices and dashboard (sub-plan 5b),
 * as the admin and Eva see them: the admin imports invented members whose dates lie relative to
 * the real today, lets „Mitglieder“ see the birth date again (the project `contacts` gave it to
 * „Finanzen“ only), lets Eva send there, releases the Graph sender to it and sets the area's notice
 * address; Eva creates a birthday occasion from the starter, previews it, sends herself a test mail
 * and switches it on. A tick sends the day's mail once and warns Eva and the notice address once
 * about the member without an address; Eva stops and releases a coming mail on the occasion's page
 * and on the start page, and opts a member out of the occasion on its page; the admin's start page
 * shows the last run without a member's name. Runs after the project `sending`, which set the
 * system sender and the Graph sender and saved Eva's session; the club and the admin's session
 * come from `fundament`. The tests build on each other and share the pages of the admin and of
 * Eva. The members stay for later projects.
 *
 * On a Sunday from 08:00 (club time) a tick also sends the Sunday preview to Eva and to the notice
 * address, so mails to them are always counted by subject.
 */
test.describe.configure({ mode: 'serial' });

// oxlint-disable-next-line init-declarations -- signed in once in `beforeAll`, shared by the serial tests
let admin: Page;
/** Eva, with the session `sending` saved; she sends in „Mitglieder“ from the first test on. */
// oxlint-disable-next-line init-declarations -- see admin
let eva: Page;

test.beforeAll(async ({ browser }, testInfo) => {
	const adminContext = await newAdminContext(browser, testInfo);
	admin = await adminContext.newPage();
	const evaContext = await newUserContext(browser, testInfo, 'eva');
	eva = await evaContext.newPage();
});

test.afterAll(async () => {
	await admin.context().close();
	await eva.context().close();
});

/** Where the tick endpoint of the app is. */
const APP = { cronSecret: E2E_SERVER_ENV.CRON_SECRET, url: E2E_URL };
/** The club's zone: the app's „today“ (`todayInClubZone`). */
const CLUB_ZONE = 'Europe/Berlin';
const MEMBERS = 'Mitglieder';
const EVA_ADDRESS = 'eva@verein.test';
/** The notice address of „Mitglieder“: an invented mailbox of the member office. */
const NOTICE_ADDRESS = 'mitgliederbuero@example.org';
/** The subject of the warning about members who got no mail because of their address. */
const ADDRESS_WARNING = `Bitte anders gratulieren: Mitglieder in „${MEMBERS}“ ohne Mail`;
/** The Graph sender of the project `sending`. */
const SENDER_ADDRESS = 'verein@verein.test';
const SENDER_LABEL = `Sportverein Beispiel <${SENDER_ADDRESS}>`;
const OCCASION = 'Geburtstagsgruß';
/** The name the starter „Geburtstag“ gives a new template. */
const TEMPLATE = 'Geburtstag';
const SUBJECT_40 = 'Alles Gute zum 40. Geburtstag';
const PREVIEW_FRAME = 'iframe[title="Vorschau der Mail"]';
const OCCASION_PAGE = /\/occasions\/(?<id>[\w-]{36})$/u;
const MAIL_TIMEOUT_MS = 15_000;
const FLOW_TIMEOUT_MS = 90_000;

/** A calendar day; a `CalendarDate` of `@internationalized/date` is one. */
type Day = Readonly<{ year: number; month: number; day: number }>;

/** A member of the import: its number, name, birth date (`DD.MM.YYYY`) and address („-“: none). */
type ImportedMember = Readonly<{
	nr: number;
	firstName: string;
	lastName: string;
	birthday: string;
	email: string;
}>;

/** 29 February, the day a year without it moves to the 28th. */
const LEAP_DAY = { day: 29, month: 2 } as const;

/**
 * The member's name as the app shows it.
 *
 * @param member The member.
 * @returns First and last name.
 */
function nameOf(member: ImportedMember): string {
	return `${member.firstName} ${member.lastName}`;
}

/**
 * A number with two digits.
 *
 * @param value The number.
 * @returns E.g. `07`.
 */
function twoDigits(value: number): string {
	return String(value).padStart(2, '0');
}

/**
 * A calendar day as German Excel writes it.
 *
 * @param date The day.
 * @returns `DD.MM.YYYY`.
 */
function excelDate(date: Day): string {
	return `${twoDigits(date.day)}.${twoDigits(date.month)}.${String(date.year)}`;
}

/**
 * A calendar day as the app's pages show it (`formatCalendarDate`, German).
 *
 * @param date The day.
 * @returns E.g. `29.11.2026`.
 */
function shownDate(date: Day): string {
	const iso = `${String(date.year)}-${twoDigits(date.month)}-${twoDigits(date.day)}`;
	return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(`${iso}T00:00:00Z`),
	);
}

/** Today in the club's zone, the day the tick and the lists count from. */
const TODAY = today(CLUB_ZONE);
/**
 * The day C turns 30: tomorrow, unless tomorrow is 29 February. Then nobody turns 30 on it (the
 * year 30 years before has no 29 February), so C's day is 1 March, still within the coming week.
 */
const TOMORROW = TODAY.add({ days: 1 });
const C_DAY =
	TOMORROW.month === LEAP_DAY.month && TOMORROW.day === LEAP_DAY.day
		? TODAY.add({ days: 2 })
		: TOMORROW;

/*
 * The invented members, numbers of their own. A and B turn 40 today: 40 years back keeps a 29
 * February. D turns 35 today, which the rule „ab 30 alle 10“ leaves out (on a 29 February D's day
 * is moved to the 28th and lies before today: due neither way).
 */
const MEMBER_A: ImportedMember = {
	birthday: excelDate(TODAY.subtract({ years: 40 })),
	email: 'anton.achterberg@example.org',
	firstName: 'Anton',
	lastName: 'Achterberg',
	nr: 7001,
};
const MEMBER_B: ImportedMember = {
	birthday: excelDate(TODAY.subtract({ years: 40 })),
	email: '-',
	firstName: 'Berta',
	lastName: 'Brinkmann',
	nr: 7002,
};
const MEMBER_C: ImportedMember = {
	birthday: excelDate(C_DAY.subtract({ years: 30 })),
	email: 'carlo.claasen@example.org',
	firstName: 'Carlo',
	lastName: 'Claasen',
	nr: 7003,
};
const MEMBER_D: ImportedMember = {
	birthday: excelDate(TODAY.subtract({ years: 35 })),
	email: 'doro.dammann@example.org',
	firstName: 'Doro',
	lastName: 'Dammann',
	nr: 7004,
};

/**
 * The row of a member in a table of the page.
 *
 * @param grid The table.
 * @param member The member.
 * @returns The row.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Playwright locator
function rowOf(grid: Locator, member: ImportedMember): Locator {
	return grid.getByRole('row', { name: new RegExp(nameOf(member), 'u') });
}

/**
 * Expects the coming mail of a member: its day, years, state and, for whoever may send, the button
 * („Stoppen“, „Freigeben“ or none).
 *
 * @param grid The table of the coming mails.
 * @param member The member.
 * @param cells The texts of the cells after the member's name.
 */
async function expectMail(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Playwright locator
	grid: Locator,
	member: ImportedMember,
	cells: readonly string[],
): Promise<void> {
	await expect(rowOf(grid, member).getByRole('gridcell')).toHaveText(cells);
}

/**
 * The member export as German Excel saves a CSV file, with the headers of the export the project
 * `contacts` imported, so its remembered mapping applies.
 *
 * @returns The bytes of the file.
 */
function memberCsv(): Buffer {
	const header =
		'Nr.;Vorname;Nachname;Geburtstag;E-Mail;Typ;Status;Mitglied seit;Mitglied bis;Abteilungen;Geschlecht';
	const lines = [MEMBER_A, MEMBER_B, MEMBER_C, MEMBER_D].map((member) =>
		[
			String(member.nr),
			member.firstName,
			member.lastName,
			member.birthday,
			member.email,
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
 * Ticks a checkbox by its label, as a user does; the styled box covers the input.
 *
 * @param page The page.
 * @param label The label of the checkbox.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function tick(page: Page, label: Readonly<RegExp> | string): Promise<void> {
	await page.getByText(label, { exact: true }).click();
	await expect(page.getByRole('checkbox', { name: label })).toBeChecked();
}

/**
 * Imports the members, replacing the stock of the earlier projects: more than a fifth goes, so the
 * import asks to confirm the deletions.
 *
 * @param page The admin's page.
 */
// oxlint-disable-next-line max-statements, typescript/prefer-readonly-parameter-types -- one flow through the import, step by step; see choose
async function importMembers(page: Page): Promise<void> {
	await page.goto('/contacts/import/members');
	const button = page.getByRole('button', { name: 'Datei auswählen' });
	await expect(button).toBeEnabled();
	const chooser = page.waitForEvent('filechooser');
	await button.click();
	const fileChooser = await chooser;
	await fileChooser.setFiles({ buffer: memberCsv(), mimeType: 'text/csv', name: 'mitglieder.csv' });
	await expect(page.getByText('Die Zuordnung vom letzten Import wurde übernommen.')).toBeVisible();
	await page.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
	await expect(page.getByRole('heading', { name: 'Schritt 3 von 4: Vorschau' })).toBeFocused();
	await page.getByRole('button', { name: 'Import bestätigen' }).click();
	await expect(page.getByText('Bitte bestätige die Löschungen.')).toBeVisible();
	await tick(page, /^Ich bestätige, dass \d+ Mitglieder gelöscht werden\.$/u);
	await page.getByRole('button', { name: 'Import bestätigen' }).click();
	await expect(page.getByRole('status')).toHaveText(
		/^Import abgeschlossen: 4 neu, 0 geändert, \d+ gelöscht\.$/u,
	);
}

/** What the serial tests hand on. */
const shared = { occasionId: '' };

/**
 * Opens the occasion's page and waits until it is hydrated.
 *
 * @param page Eva's page.
 * @returns The table of the coming mails.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
async function openOccasion(page: Page): Promise<Locator> {
	await page.goto(`/occasions/${shared.occasionId}`);
	await expect(page.getByRole('heading', { level: 1, name: OCCASION })).toBeVisible();
	await expect(page.getByRole('switch', { name: 'Automatisch versenden' })).toBeEnabled();
	return page.getByRole('grid', { name: `Kommende Mails von „${OCCASION}“` });
}

/**
 * How many mails went to an address.
 *
 * @param address The recipient.
 * @returns The number.
 */
async function countMailsTo(address: string): Promise<number> {
	const mails = await messagesTo(address);
	return mails.length;
}

/**
 * The mails to an address with a subject: other mails to it (the Sunday preview) do not count.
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
 * Expects exactly one warning about the members without an address at a recipient, greeting it
 * and naming B only.
 *
 * @param address The recipient.
 * @param greeting The greeting: with the user's name, or without one for the notice address.
 */
async function expectAddressWarning(address: string, greeting: string): Promise<void> {
	await expect
		.poll(
			async () => {
				const warnings = await mailsWith(address, ADDRESS_WARNING);
				return warnings.length;
			},
			{ message: `one warning to ${address}`, timeout: MAIL_TIMEOUT_MS },
		)
		.toBe(1);
	const [warning] = await mailsWith(address, ADDRESS_WARNING);
	const { text } = await messageDetails(warning?.id ?? '');
	expect(text).toContain(greeting);
	expect(text).toContain(
		`${nameOf(MEMBER_B)} – ${OCCASION} am ${shownDate(TODAY)}: keine E-Mail-Adresse`,
	);
	expect(text).not.toMatch(
		new RegExp([MEMBER_A, MEMBER_C, MEMBER_D].map((member) => nameOf(member)).join('|'), 'u'),
	);
}

/**
 * Opens the start page and waits until it is shown.
 *
 * @param page The user's page.
 * @param area The name of the user's section of „Mitglieder“: the area and the user's level.
 * @returns The section and its table of the coming automatic mails.
 */
async function openStartPage(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see choose
	page: Page,
	area: string,
): Promise<{ section: Locator; upcoming: Locator }> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Deine Bereiche' })).toBeVisible();
	const section = page.getByRole('region', { exact: true, name: area });
	const upcoming = section.getByRole('grid', {
		name: `Kommende automatische Mails in „${MEMBERS}“`,
	});
	return { section, upcoming };
}

// oxlint-disable-next-line max-statements -- one flow through the admin's pages, step by step
test('an admin prepares members, the birth date and a sender for automatic mails', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);
	// Only this project's mails count.
	await deleteAllMessages();
	await importMembers(admin);

	// The project `contacts` gave the birth date to „Finanzen“ only; a date rule in „Mitglieder“ needs it.
	await admin.goto('/admin/contact-settings');
	const forMembers = 'Geburtsdatum (Mitglieder) für Mitglieder';
	await admin
		.locator('label')
		.filter({ has: admin.getByRole('checkbox', { exact: true, name: forMembers }) })
		.click();
	await expect(admin.getByRole('status')).toHaveText(
		'Geburtsdatum (Mitglieder): Finanzen, Mitglieder',
	);

	await admin.goto('/admin/users');
	await admin.getByLabel(`${MEMBERS} für Eva`).click();
	await admin.getByRole('option', { name: 'Versenden' }).click();
	await expect(admin.getByRole('status')).toHaveText(`${MEMBERS} für Eva: Versenden`);

	// The Graph sender of the project `sending` sends for „Mitglieder“ as well.
	await admin.goto('/admin/sending');
	await admin.getByRole('link', { exact: true, name: SENDER_ADDRESS }).click();
	await expect(admin.getByRole('heading', { level: 1, name: SENDER_ADDRESS })).toBeVisible();
	const save = admin.getByRole('button', { name: 'Speichern' });
	await expect(save).toBeEnabled();
	await admin
		.getByRole('group', { name: 'Freigegebene Bereiche' })
		.getByText(MEMBERS, { exact: true })
		.click();
	await expect(admin.getByRole('checkbox', { name: MEMBERS })).toBeChecked();
	await save.click();
	await expect(admin.getByText('Gespeichert.', { exact: true })).toBeVisible();
});

// oxlint-disable-next-line max-statements -- one flow on the areas page, step by step
test('an admin sets the notice address of the members area', async () => {
	await admin.goto('/admin/areas');
	await expect(
		admin.getByRole('heading', { exact: true, level: 1, name: 'Bereiche' }),
	).toBeVisible();
	const field = admin.getByRole('textbox', {
		name: `Adresse für Hinweise (optional) für ${MEMBERS}`,
	});
	// The page says that the mails to this address carry names (Design 9.6).
	await expect(field).toHaveAccessibleDescription(
		'Diese Adresse bekommt die Vorschau und Warnungen des Bereichs, mit Namen.',
	);
	const save = admin
		.getByRole('row')
		.filter({ has: admin.getByRole('rowheader', { exact: true, name: MEMBERS }) })
		.getByRole('button', { name: 'Speichern' });
	await expect(save).toBeEnabled();
	await field.fill(NOTICE_ADDRESS);
	await save.click();
	await expect(admin.getByRole('status')).toHaveText(
		`Die Adresse für Hinweise von ${MEMBERS} wurde gespeichert.`,
	);
	await expectNoA11yViolations(admin);
	// It is stored: the page shows it after a reload.
	await admin.reload();
	await expect(field).toHaveValue(NOTICE_ADDRESS);
});

// oxlint-disable-next-line max-statements -- one flow through the editor's pages, step by step
test('an editor creates a birthday occasion, previews it, tests it and switches it on', async () => {
	test.setTimeout(FLOW_TIMEOUT_MS);

	// A template from the starter „Geburtstag“ in „Mitglieder“.
	await eva.goto('/templates/new');
	const createTemplate = eva.getByRole('button', { name: 'Vorlage anlegen' });
	await expect(createTemplate).toBeEnabled();
	await choose(eva, { label: 'Bereich', option: MEMBERS });
	await eva.getByText(TEMPLATE, { exact: true }).click();
	await expect(eva.getByRole('radio', { name: TEMPLATE })).toBeChecked();
	await expect(eva.getByLabel('Betreff')).toHaveValue(
		'Alles Gute zum {{occasion.years}}. Geburtstag',
	);
	await createTemplate.click();
	await expect(eva.getByRole('heading', { exact: true, level: 1, name: TEMPLATE })).toBeVisible();

	// The occasion: a date rule on the birth date, from 30 every 10 years, at midnight.
	await eva.goto('/occasions/new');
	const create = eva.getByRole('button', { name: 'Anlass anlegen' });
	await expect(create).toBeEnabled();
	await choose(eva, { label: 'Bereich', option: MEMBERS });
	await eva.getByLabel('Name', { exact: true }).fill(OCCASION);
	await eva
		.getByRole('radiogroup', { name: 'Auslöser' })
		.getByText('Datumsregel', { exact: true })
		.click();
	await expect(eva.getByRole('radio', { name: 'Datumsregel' })).toBeChecked();
	await expect(eva.getByRole('radio', { name: 'Geburtstag' })).toBeChecked();
	await eva.getByLabel('Ab (Jahre)').fill('30');
	await eva.getByLabel('Alle … Jahre').fill('10');
	await eva.getByRole('group', { name: 'Uhrzeit' }).getByRole('spinbutton').first().click();
	await eva.keyboard.type('0000');
	await choose(eva, { label: 'Vorlage', option: TEMPLATE });
	await choose(eva, { label: 'Absender', option: SENDER_LABEL });
	// A personal occasion sends no unsubscribe link unless the editor turns it on.
	await expect(eva.getByRole('checkbox', { name: 'Abmeldelink in jeder Mail' })).not.toBeChecked();
	await expect(eva.getByText(/^Der Anlass ist zunächst ausgeschaltet\./u)).toBeVisible();
	await expectNoA11yViolations(eva);
	await create.click();
	await expect(eva).toHaveURL(OCCASION_PAGE);
	shared.occasionId = OCCASION_PAGE.exec(eva.url())?.groups?.id ?? '';

	// The page tells the rule in words; a new occasion is switched off.
	await expect(eva.getByRole('heading', { level: 1, name: OCCASION })).toBeVisible();
	await expect(eva.getByText('Geburtstag: ab 30 alle 10 Jahre', { exact: true })).toBeVisible();
	await expect(eva.getByText('Um 00:00 Uhr an alle Mitglieder.', { exact: true })).toBeVisible();
	await expect(eva.getByText('Ausgeschaltet.', { exact: true })).toBeVisible();
	const toggle = eva.getByRole('switch', { name: 'Automatisch versenden' });
	await expect(toggle).toBeEnabled();
	await expect(toggle).not.toBeChecked();
	// While it is off the list of coming mails says that nothing goes out yet.
	const offNote = eva.getByText(
		'Der Anlass ist ausgeschaltet; diese Mails gingen erst, wenn er eingeschaltet ist.',
		{ exact: true },
	);
	await expect(offNote).toBeVisible();
	await expect(eva.getByRole('link', { name: `${OCCASION} versenden` })).toHaveCount(0);
	await expectNoA11yViolations(eva);

	// The preview with A: the years of A's next birthday, today.
	await eva.getByRole('combobox', { name: 'Mitglied für die Vorschau' }).fill(MEMBER_A.lastName);
	await eva.getByRole('option', { name: `${nameOf(MEMBER_A)} (Mitglied)` }).click();
	await expect(
		eva.frameLocator(PREVIEW_FRAME).getByText(SUBJECT_40, { exact: true }),
	).toBeVisible();
	await expectNoA11yViolations(eva, [PREVIEW_FRAME]);
	await eva.getByRole('button', { name: 'Testmail an mich senden' }).click();
	await expect(eva.getByText(`Die Testmail ist unterwegs an ${EVA_ADDRESS}.`)).toBeVisible();
	// The test mail went to Eva only, within the request.
	const evasMails = await messagesTo(EVA_ADDRESS);
	const testMails = evasMails.filter(({ subject }) => subject.startsWith('[Test]'));
	expect(testMails.map(({ subject }) => subject)).toStrictEqual([`[Test] ${SUBJECT_40}`]);
	const testDetails = await messageDetails(testMails[0]?.id ?? '');
	expect(testDetails.text).toContain('zu deinem 40. Geburtstag');
	expect(await countMailsTo(MEMBER_A.email)).toBe(0);

	// The visible track covers the hidden input of the switch; a click on its label switches it.
	await eva.getByText('Automatisch versenden', { exact: true }).click();
	await expect(eva.getByText('Der Anlass ist eingeschaltet.', { exact: true })).toBeVisible();
	await expect(toggle).toBeChecked();
	await expect(offNote).toHaveCount(0);
	await expect(
		eva.getByText(`Eingeschaltet seit ${shownDate(TODAY)}.`, { exact: true }),
	).toBeVisible();
	await expectNoA11yViolations(eva, [PREVIEW_FRAME]);
});

// oxlint-disable-next-line max-statements -- the mails of two ticks, then what the page shows
test('a tick sends the day’s birthday mail once', async () => {
	await runTick(APP);
	await expect.poll(async () => countMailsTo(MEMBER_A.email), { timeout: MAIL_TIMEOUT_MS }).toBe(1);
	const [mail] = await messagesTo(MEMBER_A.email);
	expect(mail?.subject).toBe(SUBJECT_40);
	const details = await messageDetails(mail?.id ?? '');
	expect(details.text).toContain('zu deinem 40. Geburtstag');
	// A personal occasion without the link: no unsubscribe header either.
	expect(details.unsubscribeLinks).toStrictEqual([]);

	// The next run of the same day finds A in the logbook and sends nothing more.
	await runTick(APP);
	expect(await countMailsTo(MEMBER_A.email)).toBe(1);
	for (const member of [MEMBER_C, MEMBER_D]) {
		// oxlint-disable-next-line no-await-in-loop -- one member after another
		expect(await countMailsTo(member.email), `no mail to ${nameOf(member)}`).toBe(0);
	}

	const upcoming = await openOccasion(eva);
	await expectMail(upcoming, MEMBER_A, [shownDate(TODAY), '40', 'schon verschickt', '']);
	// B has no address: someone has to congratulate another way.
	await expectMail(upcoming, MEMBER_B, [shownDate(TODAY), '40', 'bitte anders gratulieren', '']);
	// One wave for the day, with A's mail; B gets no entry.
	const wave = eva
		.getByRole('grid', { name: `Letzte Wellen von „${OCCASION}“` })
		.getByRole('row', { name: new RegExp(`^${OCCASION},`, 'u') });
	await expect(wave).toHaveCount(1);
	await expect(wave).toContainText('Gesendet: 1');
});

test('the responsibles are warned once about a member without an address', async () => {
	// The two runs of the last test found B without an address: one warning to each responsible,
	// Eva (`send` in „Mitglieder“) in her language with her name, the notice address in German.
	await expectAddressWarning(EVA_ADDRESS, 'Hallo Eva,');
	await expectAddressWarning(NOTICE_ADDRESS, 'Hallo,');
});

// oxlint-disable-next-line max-statements -- one flow on the occasion's page, step by step
test('a coming mail is stopped and released', async () => {
	const upcoming = await openOccasion(eva);
	const day = shownDate(C_DAY);
	await expectMail(upcoming, MEMBER_C, [day, '30', 'kommt', 'Stoppen']);
	// D turns 35: not a year of the rule.
	await expect(rowOf(upcoming, MEMBER_D)).toHaveCount(0);
	await expectNoA11yViolations(eva);

	const rowC = rowOf(upcoming, MEMBER_C);
	await rowC.getByRole('button', { name: `Mail an ${nameOf(MEMBER_C)} am ${day} stoppen` }).click();
	await expect(
		eva.getByText(`Die Mail an ${nameOf(MEMBER_C)} ist gestoppt.`, { exact: true }),
	).toBeVisible();
	await expectMail(upcoming, MEMBER_C, [day, '30', 'gestoppt', 'Freigeben']);
	await expectNoA11yViolations(eva);

	await rowC
		.getByRole('button', { name: `Mail an ${nameOf(MEMBER_C)} am ${day} freigeben` })
		.click();
	await expect(
		eva.getByText(
			`Die Mail an ${nameOf(MEMBER_C)} ist freigegeben; der nächste Lauf legt sie an.`,
			{
				exact: true,
			},
		),
	).toBeVisible();
	await expectMail(upcoming, MEMBER_C, [day, '30', 'kommt', 'Stoppen']);
	await expectNoA11yViolations(eva);
});

// oxlint-disable-next-line max-statements -- one flow on the contact's page, step by step
test('an editor opts a member out of the occasion and removes it again', async () => {
	await eva.goto('/contacts');
	const search = eva.getByRole('button', { name: 'Suchen' });
	await expect(search).toBeEnabled();
	await eva.getByLabel('Suche', { exact: true }).fill(MEMBER_D.lastName);
	await search.click();
	await expect(eva.getByRole('status')).toHaveText('1 Kontakt gefunden.');
	await eva.getByRole('link', { name: nameOf(MEMBER_D) }).click();
	await expect(eva.getByRole('heading', { level: 1, name: nameOf(MEMBER_D) })).toBeVisible();
	await expect(eva.getByText('Keine Widersprüche für einzelne Anlässe.')).toBeVisible();
	await expectNoA11yViolations(eva);

	const option = `${OCCASION} (${MEMBERS})`;
	// The box sits at the bottom of the window, its suggestions below it: a click on an option would
	// first scroll the page, which closes them. The occasion is picked by keyboard, as a user can.
	const box = eva.getByRole('combobox', { name: 'Widerspruch für einen Anlass hinzufügen' });
	await box.fill(OCCASION);
	// The box lists every occasion without filtering by the text. A key pressed before the list is
	// open or while another option has the focus would pick that one, so the keys go on until the
	// focus stands on the wanted option, and only then comes Enter.
	const wanted = eva.getByRole('option', { exact: true, name: option });
	await expect(wanted).toBeVisible();
	await expect(async () => {
		await box.press('ArrowDown');
		await expect(wanted).toHaveAttribute('data-focused', 'true', { timeout: 500 });
	}).toPass();
	await box.press('Enter');
	await expect(eva.getByRole('status')).toHaveText(`Widerspruch für ${OCCASION} gespeichert.`);
	const optOuts = eva
		.getByRole('list', { name: 'Widersprüche für einzelne Anlässe' })
		.getByRole('listitem');
	await expect(optOuts).toHaveCount(1);
	await expect(optOuts).toContainText(`${option}, seit `);
	await expectNoA11yViolations(eva);

	await eva.getByRole('button', { name: `Aufheben: Widerspruch für ${OCCASION}` }).click();
	await expect(eva.getByRole('status')).toHaveText(`Widerspruch für ${OCCASION} aufgehoben.`);
	await expect(eva.getByText('Keine Widersprüche für einzelne Anlässe.')).toBeVisible();
	await expectNoA11yViolations(eva);
});

// oxlint-disable-next-line max-statements -- one flow on the start page, step by step
test('an editor sees the coming mails on the start page and stops and releases one', async () => {
	const { section, upcoming } = await openStartPage(eva, `${MEMBERS} – Versenden`);
	const day = shownDate(C_DAY);
	const todayShown = shownDate(TODAY);
	const forC = `„${OCCASION}“ an ${nameOf(MEMBER_C)} am ${day}`;
	const stop = upcoming.getByRole('button', { name: `Mail ${forC} stoppen` });
	await expect(stop).toBeEnabled();
	// The list spans the area's occasions, so it names the occasion of each mail.
	await expectMail(upcoming, MEMBER_A, [OCCASION, todayShown, '40', 'schon verschickt', '']);
	await expectMail(upcoming, MEMBER_B, [
		OCCASION,
		todayShown,
		'40',
		'bitte anders gratulieren',
		'',
	]);
	await expectMail(upcoming, MEMBER_C, [OCCASION, day, '30', 'kommt', 'Stoppen']);
	await expect(rowOf(upcoming, MEMBER_D)).toHaveCount(0);
	// B has no address: the list of whom to congratulate another way names B with the reason.
	const otherwise = section.getByRole('grid', {
		name: `Bitte anders gratulieren in „${MEMBERS}“`,
	});
	await expect(rowOf(otherwise, MEMBER_B).getByRole('gridcell')).toHaveText([
		OCCASION,
		todayShown,
		'Keine E-Mail-Adresse',
	]);
	await expect(otherwise.getByRole('row', { name: /Achterberg|Claasen|Dammann/u })).toHaveCount(0);
	// The area's sending numbers, with the way to the sending overview.
	await expect(section.getByRole('heading', { level: 3, name: 'Versand' })).toBeVisible();
	for (const label of ['Unklare Einträge', 'Fehlgeschlagene Einträge', 'Rückläufer-Markierungen']) {
		// oxlint-disable-next-line no-await-in-loop -- one label after another
		await expect(section.getByText(label, { exact: true })).toBeVisible();
	}
	await expect(section.getByRole('link', { name: 'Zur Versandübersicht' })).toHaveAttribute(
		'href',
		'/sending',
	);
	await expectNoA11yViolations(eva);

	await stop.click();
	await expect(
		eva.getByText(`Die Mail an ${nameOf(MEMBER_C)} ist gestoppt.`, { exact: true }),
	).toBeVisible();
	await expectMail(upcoming, MEMBER_C, [OCCASION, day, '30', 'gestoppt', 'Freigeben']);
	await expectNoA11yViolations(eva);

	await upcoming.getByRole('button', { name: `Mail ${forC} freigeben` }).click();
	await expect(
		eva.getByText(
			`Die Mail an ${nameOf(MEMBER_C)} ist freigegeben; der nächste Lauf legt sie an.`,
			{ exact: true },
		),
	).toBeVisible();
	await expectMail(upcoming, MEMBER_C, [OCCASION, day, '30', 'kommt', 'Stoppen']);
});

// oxlint-disable-next-line max-statements -- the operations section, then the area's section
test('an admin sees the last run on the start page, without the names of members', async () => {
	await runTick(APP);
	const { section, upcoming } = await openStartPage(admin, `${MEMBERS} – Bearbeiten`);
	const operations = admin.getByRole('region', { exact: true, name: 'Betrieb' });
	// The tick just ran, and none of its steps failed.
	await expect(
		operations.getByText(/^Letzter Lauf: (?:gerade eben|vor 1 Minute) \(/u),
	).toBeVisible();
	await expect(operations.getByText(/^Störung:/u)).toHaveCount(0);
	await expect(operations.getByText('Schritte mit Fehler im letzten Lauf:')).toHaveCount(0);
	// The admin role gives no area: the operations name no member.
	await expect(operations).not.toContainText(
		new RegExp(
			[MEMBER_A, MEMBER_B, MEMBER_C, MEMBER_D].map(({ lastName }) => lastName).join('|'),
			'u',
		),
	);
	// The admin edits „Mitglieder“, so its section shows the mails by right, but no button to stop.
	await expect(section).toBeVisible();
	await expectMail(upcoming, MEMBER_C, [OCCASION, shownDate(C_DAY), '30', 'kommt']);
	await expect(upcoming.getByRole('button')).toHaveCount(0);
	await expectNoA11yViolations(admin);
});
