import type { Page } from '@playwright/test';
import { z } from 'zod';

import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-error-message';

import { E2E_SERVER_ENV, E2E_URL } from './env';
import { memberExportRows } from './fixtures/member-export';
import { newAdminContext } from './helpers/admin-session';
import { openPage } from './helpers/open-page';
import { sentryEnvelopes } from './helpers/providers';
import { expect, test } from './helpers/test';

/*
 * The error monitoring as the fake Sentry (`e2e/fakes/providers.ts`) sees it. Runs last, after the
 * project `privacy`, so the check of the last test reads everything the whole run reported. An
 * unexpected failure of a server function is provoked: the area name carries a NUL character,
 * which PostgreSQL refuses, so the query fails with the typed name among its parameters. The
 * event must carry the source, the runtime and the environment, and nothing of the name.
 */
test.describe.configure({ mode: 'serial' });

// oxlint-disable-next-line init-declarations -- signed in once in `beforeAll`, shared by the serial tests
let admin: Page;

/** What the admin's page posted to `/api/errors`, in order. */
const reporterPosts: string[] = [];

test.beforeAll(async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	admin = await context.newPage();
	admin.on('request', (request) => {
		if (new URL(request.url()).pathname === '/api/errors') reporterPosts.push(request.method());
	});
});

test.afterAll(async () => {
	await admin.context().close();
});

/** Typed into the area form; the NUL makes the insert fail, the rest must never reach Sentry. */
const SECRET_AREA_NAME = 'Geheimbereich\u0000Zebrafink';
const SOURCE = 'server function failed';
/**
 * PostgreSQL's code for the NUL (`character_not_in_repertoire`), in the event's value as the
 * cause's label: another test's failed server function cannot pass for this one.
 */
const NUL_CODE = /\b22021\b/u;
/** The route ID of the areas page, where the failure happens. */
const AREAS_ROUTE = '/admin/areas';
const FORBIDDEN = 403;
const METHOD_NOT_ALLOWED = 405;

const exceptionValue = z.object({ type: z.string().optional(), value: z.string().optional() });
const event = z.object({
	environment: z.string(),
	exception: z.object({ values: z.array(exceptionValue) }),
	release: z.string().optional(),
	tags: z.record(z.string(), z.string()),
});

type ReportedEvent = z.infer<typeof event>;

/**
 * The error events of the envelopes: line 1 is the envelope header, then a header and a payload
 * per item.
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

/** @returns The events of the NUL failure (`SOURCE`, `NUL_CODE`) the fake Sentry has taken so far. */
async function reportedEvents(): Promise<ReportedEvent[]> {
	const events = eventsOf(await sentryEnvelopes());
	return events.filter(
		(reported) =>
			reported.tags.source === SOURCE && NUL_CODE.test(reported.exception.values[0]?.value ?? ''),
	);
}

/** @returns The events the browser reporter sent that the fake Sentry has taken so far. */
async function browserEvents(): Promise<ReportedEvent[]> {
	const events = eventsOf(await sentryEnvelopes());
	return events.filter((reported) => reported.tags.runtime === 'browser');
}

test('an unexpected failure of a server function is reported with its source', async () => {
	await openPage(admin, '/admin/areas');
	await admin.getByLabel('Name', { exact: true }).fill(SECRET_AREA_NAME);
	await admin.getByRole('button', { name: 'Anlegen' }).click();
	await expect(admin.getByRole('alert')).toHaveText(
		'Das hat nicht geklappt. Bitte versuche es noch einmal.',
	);
	await expect
		.poll(async () => reportedEvents(), { message: 'the fake Sentry got the event' })
		.toHaveLength(1);
	const [reported] = await reportedEvents();
	expect(reported?.tags.runtime).toBe('node');
	expect(reported?.environment).toBe('e2e');
	expect(reported?.release).toMatch(/^vereinsbote@\d+\.\d+\.\d+/u);
});

/** @returns The browser events of the contact list page. */
async function contactListEvents(): Promise<ReportedEvent[]> {
	const events = await browserEvents();
	return events.filter((reported) => reported.tags.route === '/contacts/');
}

/** @returns The browser events of the areas page. */
async function areasPageEvents(): Promise<ReportedEvent[]> {
	const events = await browserEvents();
	return events.filter((reported) => reported.tags.route === AREAS_ROUTE);
}

test('a failed server function reaches Sentry once, not again from the browser', async () => {
	// The first test failed a server function in this page and the error UI showed the generic
	// message, so the page did get the failure: nothing was posted to `/api/errors` for it, and the
	// fake Sentry holds the server event only.
	await expect(admin.getByRole('alert')).toBeVisible();
	await admin.waitForLoadState('networkidle');
	expect(await reportedEvents()).toHaveLength(1);
	expect(reporterPosts).toStrictEqual([]);
	// The reporter's skip itself: the browser gets a failed server function as a plain `Error` with
	// the fixed message (the class does not survive the wire). Rejected unhandled (the event is
	// dispatched, as the browser would), it must stay unreported; the control rejection after it
	// must be, which shows the reporter is alive here.
	await admin.evaluate((message) => {
		for (const reason of [new Error(message), new RangeError('control')]) {
			globalThis.dispatchEvent(
				new PromiseRejectionEvent('unhandledrejection', { promise: Promise.resolve(), reason }),
			);
		}
	}, SERVER_FUNCTION_ERROR_MESSAGE);
	await expect
		.poll(areasPageEvents, { message: 'the control rejection is reported' })
		.toHaveLength(1);
	await admin.waitForLoadState('networkidle');
	const events = await areasPageEvents();
	expect(events.map((reported) => reported.exception.values[0]?.type)).toStrictEqual([
		'RangeError',
	]);
	expect(reporterPosts).toHaveLength(1);
});

test('an uncaught error of the browser is reported with its type and route, without its message', async () => {
	await admin.goto('/contacts');
	await expect(admin.getByRole('heading', { level: 1 })).toBeVisible();
	await admin.evaluate(() => {
		setTimeout(() => {
			throw new TypeError('e2e alice@example.org');
		}, 0);
	});
	await expect
		.poll(contactListEvents, { message: 'the fake Sentry got the browser event' })
		.toHaveLength(1);
	const [reported] = await contactListEvents();
	expect(reported?.exception.values[0]?.type).toBe('TypeError');
	expect(reported?.exception.values[0]?.value).toBe('TypeError');
	// The list page is the index route of `/contacts`.
	expect(reported?.tags.route).toBe('/contacts/');
	expect(JSON.stringify(reported)).not.toContain('alice');
});

/** @returns The browser events of the login page. */
async function loginPageEvents(): Promise<ReportedEvent[]> {
	const events = await browserEvents();
	return events.filter((reported) => reported.tags.route === '/login');
}

test('a route error of the first render reaches Sentry once, with its route', async ({ page }) => {
	// A search parameter of the wrong type (`error` must be a text, `1` is read as a number) fails
	// the login route on the server and again when the page hydrates. The router catches it in the
	// commit that shows the error page, before the reporter is attached (the reporter keeps it), and
	// once more after that; the duplicate check sends it once. The second catch means this test
	// passes without the kept errors too: those are covered by the unit tests.
	await page.goto('/login?error=1');
	await expect
		.poll(loginPageEvents, { message: 'the route error of the hydration is reported' })
		.toHaveLength(1);
	await page.waitForLoadState('networkidle');
	const reported = await loginPageEvents();
	expect(reported).toHaveLength(1);
	expect(reported[0]?.tags.source).toBe('route error');
});

test('a report from another origin is refused', async () => {
	const response = await admin.request.post('/api/errors', {
		data: { kind: 'error', name: 'TypeError', route: '/contacts/', stack: '' },
		headers: { Origin: 'https://evil.test' },
	});
	expect(response.status()).toBe(FORBIDDEN);
});

test('another method than POST gets an empty 405 with the security headers, never a page', async () => {
	const response = await admin.request.get('/api/errors');
	expect(response.status()).toBe(METHOD_NOT_ALLOWED);
	expect(response.headers()).toMatchObject({
		allow: 'POST',
		'x-content-type-options': 'nosniff',
		'x-frame-options': 'DENY',
	});
	expect(await response.text()).toBe('');
});

// Names the tests of the other files typed or imported: the members of the export fixture, the
// people and organizations the tests name themselves, the club and the Graph connection. Full
// names only: a first name alone could match code by accident.
const EXPORT_MEMBERS = memberExportRows(new Date()).map(
	({ firstName, lastName }) => `${firstName} ${lastName}`,
);
const FIXTURE_NAMES = [
	...EXPORT_MEMBERS,
	'Alex Admin',
	'Alex Albers',
	'Anton Achterberg',
	'Berta Brinkmann',
	'Carlo Claasen',
	'Doro Dammann',
	'Hanna Vogel',
	'Ines Brenner',
	'Jonas Brandt',
	'Neuer Partner GmbH',
	'Jonas Jung',
	'Lena Müller',
	'Tom Vogel',
	'Sportpresse Nord',
	'Autohaus Schäfer',
	'Bäckerei Körner',
	'Getränke Weiß',
	'Sporthaus Großmann',
	'Sportverein Beispiel',
	'Vereins-Graph',
	'Zebrafink',
	'Geheimbereich',
	'alice',
	'e2e alice@example.org',
];
const ADDRESS = /[\w.+-]+@[\w-]+\.(?:test|org|example)\b/u;

test('no envelope of the whole run holds personal data or a secret', async () => {
	const texts = await sentryEnvelopes();
	expect(texts.length, 'the run reported something').toBeGreaterThan(0);
	const forbidden = [
		E2E_SERVER_ENV.APP_SECRET,
		E2E_SERVER_ENV.CRON_SECRET,
		E2E_SERVER_ENV.SETUP_TOKEN,
		E2E_URL,
		...FIXTURE_NAMES,
	];
	for (const text of texts) {
		expect(text).not.toMatch(ADDRESS);
		for (const value of forbidden) expect(text).not.toContain(value);
	}
});
