/* oxlint-disable no-restricted-imports -- the E2E folder has no alias, and the checks of the docs website share the helpers of `e2e/` */
import { expectNoA11yViolations } from '../helpers/a11y';
import { expect, test } from '../helpers/test';
import { DOCS_PAGES, DOCS_URL } from './pages';

/*
 * The docs website as Cloudflare serves it: the build under `wrangler dev`, with the headers of
 * `_headers` (see `playwright.docs.config.ts`). Every test fails on a violation of the Content
 * Security Policy (`helpers/test.ts`).
 */

const HSTS = 'max-age=63072000; includeSubDomains';
const NARROW_SCREEN = { height: 812, width: 375 };

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`${colorScheme} color scheme`, () => {
		test.use({ colorScheme });

		for (const { kind, path } of DOCS_PAGES) {
			test(`${kind} ${path} passes axe`, async ({ page }) => {
				await page.goto(path);

				await expectNoA11yViolations(page);
			});
		}
	});
}

for (const { path } of DOCS_PAGES) {
	test(`${path} requests nothing from another origin`, async ({ page }) => {
		const foreign: string[] = [];
		page.on('request', (request) => {
			const url = new URL(request.url());
			if (url.protocol.startsWith('http') && url.origin !== DOCS_URL) foreign.push(url.href);
		});

		await page.goto(path, { waitUntil: 'load' });

		expect(foreign).toStrictEqual([]);
	});
}

for (const path of ['/', '/does-not-exist/']) {
	test(`${path} carries the security headers`, async ({ request }) => {
		const response = await request.get(path);
		const headers = response.headers();
		const policy = headers['content-security-policy'] ?? '';

		expect(policy).toContain("frame-ancestors 'none'");
		expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval' 'sha256-");
		expect(policy).not.toMatch(/'unsafe-eval'|script-src[^;]*'unsafe-inline'/u);
		expect(headers['strict-transport-security']).toBe(HSTS);
		expect(headers['x-content-type-options']).toBe('nosniff');
	});
}

/*
 * The start page has no sidebar (Starlight's `splash` template), so its hero and its cards are the
 * way into the docs: one link to the first page of every section of the sidebar.
 */
for (const { links, path } of [
	{
		links: [
			['Installieren', '/install/overview/'],
			['Handbuch lesen', '/handbook/sign-in/'],
			['Installation', '/install/overview/'],
			['Anbieter', '/providers/entra/'],
			['Betrieb', '/operations/running/'],
			['Datenschutz', '/privacy/templates/'],
			['Handbuch', '/handbook/sign-in/'],
			['Entwickler', '/developers/architecture/'],
		],
		path: '/',
	},
	{
		links: [
			['Install', '/en/install/overview/'],
			['Read the handbook', '/en/handbook/sign-in/'],
			['Installation', '/en/install/overview/'],
			['Providers', '/en/providers/entra/'],
			['Operations', '/en/operations/running/'],
			['Privacy', '/en/privacy/templates/'],
			['Handbook', '/en/handbook/sign-in/'],
			['Developers', '/en/developers/architecture/'],
		],
		path: '/en/',
	},
] as const) {
	test(`the start page ${path} links every section of the docs`, async ({ page, request }) => {
		await page.goto(path);
		const main = page.getByRole('main');

		await Promise.all(
			links.map(async ([name, href]) => {
				await expect(main.getByRole('link', { exact: true, name })).toHaveAttribute('href', href);
				await expect(await request.get(href)).toBeOK();
			}),
		);
	});
}

test('the search finds a page, in German', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Suchen' }).click();
	const dialog = page.getByRole('dialog', { name: 'Suchen' });
	await dialog.getByRole('textbox', { name: 'Suchen' }).fill('Vercel');

	await expect(dialog.getByRole('link', { name: /^Vercel/u }).first()).toBeVisible();
	await expect(dialog.getByText(/Ergebnisse? für Vercel/u)).toBeVisible();
	await expectNoA11yViolations(page);
});

test('the menu opens by keyboard on a narrow screen', async ({ page }) => {
	await page.setViewportSize(NARROW_SCREEN);
	await page.goto('/legal/imprint/');
	const link = page
		.getByRole('navigation', { name: 'Hauptnavigation' })
		.getByRole('link', { name: 'Datenschutzerklärung' });
	await expect(link).toBeHidden();
	await page.getByRole('button', { name: 'Menü' }).focus();
	await page.keyboard.press('Enter');

	await expect(link).toBeVisible();
	await expectNoA11yViolations(page);
});

for (const { label, path } of [
	{ label: 'Lücke:', path: '/privacy/templates/' },
	{ label: 'Gap:', path: '/en/privacy/templates/' },
]) {
	test(`gaps stay visible in print on ${path}`, async ({ page }) => {
		await page.emulateMedia({ media: 'print' });
		await page.goto(path);
		const gap = page.locator('mark.gap').first();

		await expect(gap).toHaveCSS('border-top-style', 'dashed');
		await expect(gap).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		await expect(gap).toHaveText(new RegExp(`^${label} `, 'u'));
	});
}

for (const { path, label } of [
	{ label: 'E-Mail:', path: '/legal/imprint/' },
	{ label: 'E-mail:', path: '/en/legal/imprint/' },
	{ label: 'Alexander Böhm', path: '/legal/privacy-policy/' },
]) {
	test(`${path} names the operator and no gap is left`, async ({ page }) => {
		await page.goto(path);

		await expect(page.getByRole('main')).toContainText(label);
		await expect(page.locator('mark.gap')).toHaveCount(0);
	});
}

for (const path of [
	'/legal/imprint/',
	'/en/legal/imprint/',
	'/legal/privacy-policy/',
	'/en/legal/privacy-policy/',
]) {
	test(`${path} shows the contact address as a link, but not in the clear in the HTML`, async ({
		page,
		request,
	}) => {
		const response = await request.get(path);
		const html = await response.text();
		expect(html).not.toContain('mail@vereinsbote.de');
		expect(html).not.toMatch(/mail@/u);

		await page.goto(path);
		const link = page.getByRole('main').getByRole('link', { name: 'mail@vereinsbote.de' });

		await expect(link).toHaveCount(1);
		await expect(link).toHaveAttribute('href', 'mailto:mail@vereinsbote.de');
	});
}

test('robots.txt allows the crawlers and the AI tools', async ({ request }) => {
	const response = await request.get('/robots.txt');
	const body = await response.text();

	await expect(response).toBeOK();
	expect(response.headers()['content-type']).toContain('text/plain');
	expect(body).toMatch(/^User-agent: \*$/mu);
	expect(body).toMatch(/^Allow: \/$/mu);
	expect(body).not.toMatch(/^Disallow:/mu);
	expect(body).toMatch(/^Content-Signal: search=yes, ai-input=yes, ai-train=yes$/mu);
});

test('robots.txt names the sitemap and the sitemap exists', async ({ request }) => {
	const response = await request.get('/robots.txt');
	const body = await response.text();

	expect(body).toMatch(/^Sitemap: https:\/\/vereinsbote\.de\/sitemap-index\.xml$/mu);
	await expect(await request.get('/sitemap-index.xml')).toBeOK();
});

test('security.txt names the private reporting and expires in the future', async ({ request }) => {
	const response = await request.get('/.well-known/security.txt');
	const body = await response.text();

	await expect(response).toBeOK();
	expect(response.headers()['content-type']).toContain('text/plain');
	expect(body).toContain('Contact: https://github.com/mheob/vereinsbote/security/advisories/new');
	expect(body).toContain('Canonical: https://vereinsbote.de/.well-known/security.txt');
	const expires = /^Expires: (?<date>\S+)$/mu.exec(body)?.groups?.date;
	expect(new Date(expires ?? '').getTime()).toBeGreaterThan(Date.now());
});

test('the language switch leads to the English page', async ({ page }) => {
	await page.goto('/legal/imprint/');
	await page.getByRole('combobox', { name: 'Sprache wählen' }).selectOption({ label: 'English' });

	await expect(page).toHaveURL(`${DOCS_URL}/en/legal/imprint/`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Imprint');
});
