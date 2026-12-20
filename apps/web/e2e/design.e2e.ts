import { spawn } from 'node:child_process';
import { once } from 'node:events';

import type { Locator, Page } from '@playwright/test';

import { E2E_SERVER_ENV } from './env';
import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext } from './helpers/admin-session';
import { deleteAllMessages, listMessages, messageHtml, supportedShare } from './helpers/mailpit';
import { openPage } from './helpers/open-page';
import { expect, test } from './helpers/test';

/*
 * The design of the mails, as the admin sees it. Runs after the project `fundament`, which set the
 * club up (admin@verein.test) and saved the admin's session. The tests build on each other and share
 * the pages of the admin.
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

const HTTP_OK = 200;
/** Where a PNG keeps its size: in the IHDR chunk right after the signature. */
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;

/** A logo as the author of a club might have it: an SVG, built here as text. */
const LOGO_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96"><rect width="240" height="96" fill="#1d4ed8"/></svg>';

const FRAME_TITLE = 'Vorschau einer Mail mit dem CD';

/**
 * Whether an image of the preview frame has loaded.
 *
 * @param image The image in the frame.
 * @returns True once the browser decoded it.
 */
async function isLoaded(image: Locator): Promise<boolean> {
	return image.evaluate(
		(element) => element instanceof HTMLImageElement && element.naturalWidth > 0,
	);
}

// oxlint-disable-next-line max-statements -- one flow through the page, step by step
test('an admin sets up the brand', async () => {
	await openPage(admin, '/');
	await admin.getByRole('link', { name: 'CD einrichten' }).click();
	await expect(admin).toHaveURL(/\/admin\/brand$/u);
	await expect(admin).toHaveTitle('CD – Vereinsbote');
	await expect(admin.getByRole('heading', { exact: true, level: 1, name: 'CD' })).toBeVisible();
	const save = admin.getByRole('button', { name: 'Speichern' });
	await expect(save).toBeEnabled();
	await expect(admin.getByText('Impressum und Datenschutz werden empfohlen.')).toBeVisible();

	// A second tab opened before the first saves: its save is refused later.
	const other = await admin.context().newPage();
	await openPage(other, '/admin/brand');
	await expect(other.getByRole('button', { name: 'Speichern' })).toBeEnabled();

	await admin.getByLabel('Vereinsname').fill('Sportverein Beispiel');
	const frame = admin.frameLocator(`iframe[title="${FRAME_TITLE}"]`);
	await expect(frame.locator('body')).toContainText('Sportverein Beispiel');
	// The page and the mail of the preview, as long as the colours are the neutral ones.
	await expectNoA11yViolations(admin);

	// The real upload: the SVG becomes a PNG in the browser and shows in the preview.
	const header = admin.getByRole('group', { name: 'Kopf-Logo' });
	const chooser = admin.waitForEvent('filechooser');
	await header.getByRole('button', { name: 'Bild auswählen' }).click();
	const fileChooser = await chooser;
	await fileChooser.setFiles({
		buffer: Buffer.from(LOGO_SVG),
		mimeType: 'image/svg+xml',
		name: 'logo.svg',
	});
	await expect(header.getByText('Das Bild wurde hochgeladen.')).toBeVisible();
	const logo = frame.locator('img[src*="/media/"]').first();
	await expect(logo).toHaveAttribute('src', /\/media\/[\w-]{22}\.png$/u);
	await expect.poll(async () => isLoaded(logo)).toBe(true);
	const logoPath = new URL((await logo.getAttribute('src')) ?? '').pathname;

	// A weak text colour is flagged at both fields of the pair, and a screen reader hears it once
	// the colour is committed; saving stays possible.
	const status = admin.getByRole('status').filter({ hasText: 'auf Hintergrund' });
	const textWarning = /Text auf Hintergrund: Kontrast 4,4\d:1, empfohlen mindestens 4,5:1\./u;
	const textColor = admin.getByLabel('Textfarbe');
	const background = admin.getByLabel('Hintergrundfarbe');
	const linkColor = admin.getByLabel('Linkfarbe');
	await textColor.fill('#777777');
	await textColor.blur();
	await expect(status).toHaveText(textWarning);
	await expect(textColor).toHaveAccessibleDescription(textWarning);
	await expect(background).toHaveAccessibleDescription(textWarning);
	await expect(linkColor).not.toHaveAccessibleDescription(/Kontrast/u);
	// A dark background weakens the links as well: both warnings at the background, one announcement.
	await background.fill('#555555');
	await background.blur();
	await expect(status).toHaveText(
		/^Text auf Hintergrund: Kontrast 1,\d\d:1, [^.]+\. Links auf Hintergrund: Kontrast 1,\d\d:1, [^.]+\.$/u,
	);
	await expect(background).toHaveAccessibleDescription(/Text auf .+ Links auf Hintergrund/u);
	await expect(linkColor).toHaveAccessibleDescription(/Links auf Hintergrund: Kontrast 1,\d\d:1/u);
	await background.fill('#ffffff');
	await background.blur();
	await expect(status).toHaveText(
		/^Text auf Hintergrund: Kontrast 4,4\d:1, [^.]+\. Links auf Hintergrund: Kontrast jetzt ausreichend\.$/u,
	);
	await expect(linkColor).not.toHaveAccessibleDescription(/Kontrast/u);

	// A link to Instagram can be shown as an icon, others only as text.
	await admin.getByRole('button', { name: 'Link hinzufügen' }).click();
	await expect(admin.getByRole('radio', { name: 'Icon' })).toBeDisabled();
	await admin.getByLabel('Adresse von Link 1').fill('https://www.instagram.com/verein.example');
	// The radio's input is visually hidden: the visible label is what a pointer presses.
	await admin.getByText('Icon', { exact: true }).click();
	await expect(admin.getByRole('radio', { name: 'Icon' })).toBeChecked();
	const icon = frame.locator('img[src*="/social/instagram-"]');
	await expect(icon).toBeVisible();
	await expect.poll(async () => isLoaded(icon)).toBe(true);

	// The preview at phone width and as text.
	const modes = admin.getByRole('radiogroup', { name: 'Darstellung der Vorschau' });
	await modes.getByRole('radio', { name: 'Mobil' }).check();
	await expect(admin.locator(`iframe[title="${FRAME_TITLE}"]`)).toHaveCSS('width', '375px');
	await modes.getByRole('radio', { name: 'Nur Text' }).check();
	await expect(admin.locator('pre')).toContainText('Einladung zum Sommerfest');
	await modes.getByRole('radio', { name: 'Desktop' }).check();
	await expect(frame.locator('img[src*="/media/"]').first()).toBeVisible();

	// The frame shows the mail in the colours just chosen, weak ones included: not part of the check.
	await expectNoA11yViolations(admin, [`iframe[title="${FRAME_TITLE}"]`]);

	await save.click();
	await expect(admin.getByText('Das CD wurde gespeichert.')).toBeVisible();

	// The notice on the start page is gone.
	await admin.goto('/');
	await expect(admin.getByRole('heading', { name: 'Deine Bereiche' })).toBeVisible();
	await expect(admin.getByRole('link', { name: 'CD einrichten' })).toHaveCount(0);

	// The logo is served as a PNG, drawn at twice the width of the header logo (the SVG says 240 px),
	// and the page shows what was saved.
	const media = await admin.request.get(logoPath);
	expect(media.status()).toBe(HTTP_OK);
	expect(media.headers()['content-type']).toBe('image/png');
	const png = await media.body();
	expect({
		height: png.readUInt32BE(PNG_HEIGHT_OFFSET),
		width: png.readUInt32BE(PNG_WIDTH_OFFSET),
	}).toStrictEqual({ height: 192, width: 480 });
	await admin.goto('/admin/brand');
	await expect(admin.getByLabel('Vereinsname')).toHaveValue('Sportverein Beispiel');
	await expect(admin.getByLabel('Textfarbe')).toHaveValue('#777777');

	// The other tab still has the old version: its save is refused, and reloading shows the saved CD.
	await other.getByLabel('Vereinsname').fill('Anderer Name');
	await other.getByRole('button', { name: 'Speichern' }).click();
	await expect(other.getByRole('alert')).toContainText(
		'Das CD wurde inzwischen geändert. Neu laden?',
	);
	await other.getByRole('button', { name: 'Neu laden' }).click();
	await expect(other.getByLabel('Vereinsname')).toHaveValue('Sportverein Beispiel');
	await other.close();
});

test('the administration in the sidebar marks only the current page', async () => {
	await openPage(admin, '/admin/brand');
	const adminNav = admin.getByRole('navigation', { name: 'Verwaltung' });
	await expect(adminNav.getByRole('link', { name: 'Corporate Design' })).toHaveAttribute(
		'aria-current',
		'page',
	);
	await expect(admin.locator('[aria-current="page"]')).toHaveCount(1);
	await adminNav.getByRole('link', { name: 'Benutzer' }).click();
	await expect(admin).toHaveURL(/\/admin\/users$/u);
	await expect(adminNav.getByRole('link', { name: 'Benutzer' })).toHaveAttribute(
		'aria-current',
		'page',
	);
	await expect(adminNav.getByRole('link', { name: 'Corporate Design' })).not.toHaveAttribute(
		'aria-current',
	);
});

// oxlint-disable-next-line max-statements -- one flow on a phone, step by step
test('on a phone the preview is on a tab of its own', async () => {
	await admin.setViewportSize({ height: 800, width: 390 });
	try {
		await openPage(admin, '/admin/brand');
		const settings = admin.getByRole('tab', { name: 'Einstellungen' });
		const preview = admin.getByRole('tab', { name: 'Vorschau' });
		await expect(admin.getByRole('tablist', { name: 'Einstellungen und Vorschau' })).toBeVisible();
		await expect(settings).toHaveAttribute('aria-selected', 'true');
		await expect(admin.getByLabel('Vereinsname')).toBeVisible();
		await expectNoA11yViolations(admin);
		// Keyboard: arrow keys switch the tab.
		await settings.focus();
		await admin.keyboard.press('ArrowRight');
		await expect(preview).toHaveAttribute('aria-selected', 'true');
		await expect(admin.locator('iframe')).toHaveCount(1);
		const frame = admin.frameLocator('iframe[title="Vorschau einer Mail mit dem CD"]');
		await expect(frame.locator('body')).toContainText('Einladung zum Sommerfest');
		await expect(admin.getByLabel('Vereinsname')).toBeHidden();
		await expectNoA11yViolations(admin, ['iframe']);
	} finally {
		await admin.setViewportSize({ height: 720, width: 1280 });
	}
});

test('the areas and layouts pages pass axe in both themes', async () => {
	await openPage(admin, '/admin/areas');
	await expect(
		admin.getByRole('heading', { exact: true, level: 1, name: 'Bereiche' }),
	).toBeVisible();
	await expect(admin.getByRole('heading', { level: 2, name: 'Bereich anlegen' })).toBeVisible();
	await expect(admin.getByRole('button', { name: 'Anlegen' })).toBeEnabled();
	await expectNoA11yViolations(admin);

	// No layout yet: the table says so in its empty state.
	await openPage(admin, '/admin/layouts');
	await expect(admin.getByText('Es gibt noch keine Layouts.')).toBeVisible();
	await expect(admin.getByRole('heading', { level: 2, name: 'Layout importieren' })).toBeVisible();
	await expect(admin.getByRole('button', { name: 'Prüfen' })).toBeEnabled();
	await expectNoA11yViolations(admin);
});

const SAMPLE_MAIL_COUNT = 4;
/** What Mailpit's HTML check must find supported in the mail clients' CSS and HTML (Plan 3, decision 11). */
const MIN_SUPPORTED_PERCENT = 80;
const SAMPLE_TIMEOUT_MS = 120_000;

/**
 * Runs `mail:sample` as a developer does, with the settings of this run: it sends to Mailpit
 * through DEV_SMTP_URL and points the images at APP_URL.
 */
async function runSampleScript(): Promise<void> {
	const child = spawn('pnpm', ['exec', 'tsx', 'src/server/mail/sample-cli.ts'], {
		cwd: process.cwd(),
		// oxlint-disable-next-line node/no-process-env -- the script needs the shell's PATH next to the settings
		env: { ...process.env, ...E2E_SERVER_ENV },
		stdio: ['ignore', 'ignore', 'inherit'],
	});
	const closed: unknown[] = await once(child, 'close');
	expect(closed[0], 'exit code of mail:sample').toBe(0);
}

// oxlint-disable-next-line max-statements -- sends, then checks each mail the same way
test('the sample mails are supported by mail clients and accessible', async ({ page }) => {
	test.setTimeout(SAMPLE_TIMEOUT_MS);
	await deleteAllMessages();
	await runSampleScript();
	const messages = await listMessages();
	expect(messages).toHaveLength(SAMPLE_MAIL_COUNT);
	for (const { id, subject } of messages) {
		// oxlint-disable-next-line no-await-in-loop -- one mail after the other keeps failures readable
		const supported = await supportedShare(id);
		expect(supported, `Mailpit's HTML check of "${subject}"`).toBeGreaterThanOrEqual(
			MIN_SUPPORTED_PERCENT,
		);
		// The mail as a mailbox shows it, in a page of its own: axe checks the rendered mail (Design 22).
		// The `cid:` images stay empty here, which does not matter for the rules.
		// oxlint-disable-next-line no-await-in-loop -- see above
		await page.setContent(await messageHtml(id));
		// oxlint-disable-next-line no-await-in-loop -- see above
		await expectNoA11yViolations(page);
	}
});
