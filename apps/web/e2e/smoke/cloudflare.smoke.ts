/* oxlint-disable no-restricted-imports -- the E2E folder has no alias, and the smoke test shares the helpers of `e2e/` */
import type { Page } from '@playwright/test';
import { z } from 'zod';

import { resetSentry, sentryEnvelopes } from '../helpers/providers';
import { expect, test } from '../helpers/test';
import { SMOKE_SETUP_TOKEN, SMOKE_WORKER } from './env';

/*
 * The checks of the local smoke test of the Cloudflare build (CONTRIBUTING.md), against the built Worker in
 * workerd (`wrangler dev`, see `playwright.smoke.config.ts`): the database through the Neon driver,
 * a redirect and the not-found page through the request middleware, a server function with a
 * transaction and a session, the local R2 bucket, the cron handler and the browser's error report
 * through the Worker to the fake Sentry. The failing cron is a step of the CI job of its own: it
 * stops the database proxy.
 */

const HTTP_TEMPORARY_REDIRECT = 307;
const HTTP_NOT_FOUND = 404;

const health = z.object({ ok: z.boolean() });
/** The answer of wrangler's local explorer API, with the outcome of the scheduled event. */
const scheduled = z.object({ result: z.object({ outcome: z.string() }) });
const exceptionValue = z.object({ type: z.string().optional(), value: z.string().optional() });
const event = z.object({
	exception: z.object({ values: z.array(exceptionValue) }),
	tags: z.record(z.string(), z.string()),
});

type ReportedEvent = z.infer<typeof event>;

/**
 * The events of the envelopes the fake Sentry took: line 1 of an envelope is its header, then a
 * header and a payload per item.
 *
 * @param texts The envelope texts.
 * @returns The events.
 */
function eventsOf(texts: readonly string[]): ReportedEvent[] {
	const lines = texts.flatMap((text) => text.split('\n').slice(1));
	return lines.flatMap((line) => {
		const parsed = event.safeParse(JSON.parse(line));
		return parsed.success ? [parsed.data] : [];
	});
}

/** @returns The events of the sign-in page that the browser reported through the Worker. */
async function loginPageEvents(): Promise<ReportedEvent[]> {
	const events = eventsOf(await sentryEnvelopes());
	return events.filter(({ tags }) => tags.runtime === 'browser' && tags.route === '/login');
}

test('the health check reaches the database through the Neon driver', async ({ request }) => {
	const response = await request.get('/api/health');
	expect(response.ok()).toBe(true);
	expect(health.parse(await response.json())).toStrictEqual({ ok: true });
});

test('a signed-out admin page redirects to the sign-in page', async ({ request }) => {
	const response = await request.get('/admin/users', { maxRedirects: 0 });
	expect(response.status()).toBe(HTTP_TEMPORARY_REDIRECT);
	expect(response.headers().location).toBe('/login');
});

test('an unknown address shows the translated not-found page', async ({ baseURL, page }) => {
	const german = await page.goto('/does-not-exist');
	expect(german?.status()).toBe(HTTP_NOT_FOUND);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden');
	await page.context().addCookies([{ name: 'locale', url: baseURL, value: 'en' }]);
	const english = await page.goto('/does-not-exist');
	expect(english?.status()).toBe(HTTP_NOT_FOUND);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('the sign-in page renders', async ({ page }) => {
	await page.goto('/login');
	await expect(page).toHaveTitle('Anmelden – Vereinsbote');
	await expect(page.getByRole('button', { name: 'Anmeldelink anfordern' })).toBeEnabled();
});

/**
 * Signs out through the user menu of the top bar. The click waits for the menu's button, which is
 * pending until the page is hydrated.
 *
 * @param page The signed-in page.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function signOut(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Benutzermenü' }).click();
	await page.getByRole('menuitem', { name: 'Abmelden' }).click();
}

test('the setup creates the first admin, who signs out again', async ({ page }) => {
	await page.goto('/setup');
	await expect(page.getByRole('button', { name: 'Einrichtung abschließen' })).toBeEnabled();
	await page.getByLabel('Einrichtungs-Token').fill(SMOKE_SETUP_TOKEN);
	await page.getByLabel('Name').fill('Sam Smoke');
	await page.getByLabel('E-Mail').fill('admin@smoke.test');
	await page.getByRole('button', { name: 'Einrichtung abschließen' }).click();
	await expect(page).toHaveURL(/\/admin\/users$/u);
	await expect(page.getByRole('heading', { exact: true, name: 'Benutzer' })).toBeVisible();
	await signOut(page);
	await expect(page).toHaveURL(/\/login$/u);
});

test('an unknown image of the local R2 bucket answers 404', async ({ request }) => {
	const response = await request.get(`/media/${crypto.randomUUID()}.png`);
	expect(response.status()).toBe(HTTP_NOT_FOUND);
});

test('the cron handler runs a tick', async ({ request }) => {
	// wrangler's local trigger of a scheduled event; `/__scheduled` does not reach this build (CONTRIBUTING.md).
	const response = await request.post(
		`/cdn-cgi/local/explorer/api/local/scheduled?worker=${SMOKE_WORKER}`,
		{ data: { cron: '*/15 * * * *' } },
	);
	expect(scheduled.parse(await response.json()).result.outcome).toBe('ok');
});

test('an error of the browser reaches the fake Sentry through the Worker, without its message', async ({
	page,
}) => {
	await resetSentry();
	await page.goto('/login');
	await expect(page.getByRole('button', { name: 'Anmeldelink anfordern' })).toBeEnabled();
	await page.evaluate(() => {
		setTimeout(() => {
			throw new TypeError('smoke alice@example.org');
		}, 0);
	});
	await expect
		.poll(loginPageEvents, { message: 'the fake Sentry got the browser event' })
		.toHaveLength(1);
	const [reported] = await loginPageEvents();
	// The type, never the message.
	expect(reported?.exception.values[0]).toMatchObject({ type: 'TypeError', value: 'TypeError' });
	for (const text of await sentryEnvelopes()) {
		expect(text).not.toContain('alice');
		expect(text).not.toContain('example.org');
	}
});
