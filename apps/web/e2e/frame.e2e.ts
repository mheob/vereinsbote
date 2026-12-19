import type { Page } from '@playwright/test';

import { newAdminContext } from './helpers/admin-session';
import { openPage } from './helpers/open-page';
import { expect, test } from './helpers/test';

/*
 * The frame of a signed-in user: the sidebar, its state and the theme across reloads, and the
 * drawer on a phone. Runs after the project `fundament`, which set the club up and saved the
 * admin's session. Each test has a context of its own, so its cookies stay its own.
 */

/**
 * The HTML the server delivers for a path with the page's cookies, before any script runs.
 *
 * @param page The admin's page.
 * @param path The path.
 * @returns The HTML.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function deliveredHtml(page: Page, path: string): Promise<string> {
	const response = await page.request.get(path);
	return response.text();
}

// oxlint-disable-next-line max-statements -- one flow, checked after each step
test('the sidebar keeps its state across reloads', async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	const page = await context.newPage();
	await openPage(page, '/admin/users');
	const toggle = page.getByRole('button', { name: 'Seitenleiste ein- oder ausklappen' });
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(deliveredHtml(page, '/admin/users')).resolves.toContain('data-state="collapsed"');
	await toggle.click();
	await expect(deliveredHtml(page, '/admin/users')).resolves.toContain('data-state="expanded"');
	await context.close();
});

// oxlint-disable-next-line max-statements -- one flow, checked after each step
test('the theme is rendered by the server after a choice', async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	const page = await context.newPage();
	await openPage(page, '/');
	await page.getByRole('button', { name: 'Darstellung' }).click();
	await page.getByRole('menuitemradio', { name: 'Dunkel' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(deliveredHtml(page, '/')).resolves.toMatch(/<html[^>]*data-theme="dark"/u);
	await page.getByRole('button', { name: 'Darstellung' }).click();
	await page.getByRole('menuitemradio', { name: 'System' }).click();
	await expect(page.locator('html')).not.toHaveAttribute('data-theme');
	await expect(deliveredHtml(page, '/')).resolves.not.toMatch(/<html[^>]*data-theme=/u);
	await context.close();
});

test('each navigation landmark is there once', async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	const page = await context.newPage();
	await openPage(page, '/admin/contact-settings');
	await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(1);
	const admin = page.getByRole('navigation', { name: 'Verwaltung' });
	await expect(admin).toHaveCount(1);
	await expect(admin.getByRole('link', { name: 'Kontakt-Einstellungen' })).toHaveAttribute(
		'aria-current',
		'page',
	);
	await expect(page.getByRole('banner')).toContainText('Verwaltung / Kontakt-Einstellungen');
	await context.close();
});

// oxlint-disable-next-line max-statements -- one flow on a phone, step by step
test('on a phone the navigation is a drawer', async ({ browser }, testInfo) => {
	const context = await newAdminContext(browser, testInfo);
	await context.addCookies([
		{ name: 'sidebar', url: testInfo.project.use.baseURL ?? '', value: 'collapsed' },
	]);
	const page = await context.newPage();
	await page.setViewportSize({ height: 812, width: 375 });
	await openPage(page, '/');
	await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeHidden();
	const menu = page.getByRole('button', { name: 'Menü öffnen' });
	await menu.click();
	const drawer = page.getByRole('dialog', { name: 'Navigation' });
	await expect(drawer).toBeVisible();
	await expect(drawer.getByText('Kontakte', { exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(drawer).toBeHidden();
	await expect(menu).toBeFocused();
	await menu.click();
	await drawer.getByRole('link', { name: 'Kontakte' }).click();
	await expect(page).toHaveURL(/\/contacts$/u);
	await expect(drawer).toBeHidden();
	await context.close();
});
