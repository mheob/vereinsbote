import type { Page } from '@playwright/test';
import { z } from 'zod';

import { E2E_SERVER_ENV, E2E_URL } from './env';
import { memberExportRows } from './fixtures/member-export';
import { newAdminContext } from './helpers/admin-session';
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

test.beforeAll(async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	admin = await context.newPage();
});

test.afterAll(async () => {
	await admin.context().close();
});

/** Typed into the area form; the NUL makes the insert fail, the rest must never reach Sentry. */
const SECRET_AREA_NAME = 'Geheimbereich\u0000Zebrafink';
const SOURCE = 'server function failed';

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

/** @returns The events with the source `SOURCE` that the fake Sentry has taken so far. */
async function reportedEvents(): Promise<ReportedEvent[]> {
	const events = eventsOf(await sentryEnvelopes());
	return events.filter((reported) => reported.tags.source === SOURCE);
}

test('an unexpected failure of a server function is reported with its source', async () => {
	await admin.goto('/admin/areas');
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
