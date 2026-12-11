import type { Page } from '@playwright/test';

import { expectNoA11yViolations } from './helpers/a11y';
import { newAdminContext } from './helpers/admin-session';
import { expect, test } from './helpers/test';

/*
 * The privacy page (sub-plan 7, PR 1), as the admin sees it: the retention periods with their
 * defaults, a refusal at the field, a saved change that survives a reload, and the defaults again
 * at the end because later tests count on them. Runs after the project `invoices`.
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
