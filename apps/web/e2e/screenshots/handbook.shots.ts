/* oxlint-disable no-restricted-imports -- the E2E folder has no alias, and the screenshots share the helpers of `e2e/` */
import path from 'node:path';

import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';

import { LOCALE_COOKIE } from '../../src/i18n/locale';
import { E2E_URL } from '../env';
import { memberExportRows, memberExportXlsx, XLSX_MIME } from '../fixtures/member-export';
import { newAdminContext, newUserContext } from '../helpers/admin-session';
import { expect, test } from '../helpers/test';
import type { Shot } from './shots';
import { SHOTS } from './shots';

/*
 * The screenshots of the handbook (see `shots.ts`), in German and English, on the data the whole
 * end-to-end flow left behind (`playwright.screenshots.config.ts`). Each image waits for its
 * `ready` element; without it the test fails before it writes anything.
 */

const VIEWPORT = { height: 800, width: 1280 };
const LOCALES = ['de', 'en'] as const;
const SCREENSHOTS = path.join(import.meta.dirname, '../../../docs/src/assets/screenshots');

/**
 * Puts an export of the club's membership software into the page's file input, as an import's
 * first step does; the import itself is never confirmed.
 *
 * @param page The page of the import.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function uploadMembers(page: Page): Promise<void> {
	const buffer = await memberExportXlsx(memberExportRows(new Date()));
	await page
		.locator('input[type="file"]')
		.setInputFiles({ buffer, mimeType: XLSX_MIME, name: 'mitglieder.xlsx' });
}

/**
 * Opens the page of a screenshot: its path, the area to choose, the link to follow and the path to
 * append.
 *
 * @param page A page of the context.
 * @param shot The screenshot.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see uploadMembers
async function openShot(page: Page, shot: Shot): Promise<void> {
	await page.goto(shot.path);
	if (shot.area !== undefined) {
		await page.locator('role=main >> button[aria-haspopup="listbox"] >> nth=0').click();
		await page.locator(`role=option[name="${shot.area}" s]`).click();
		await page.waitForLoadState('networkidle');
	}
	if (shot.open !== undefined) {
		await page.locator(shot.open).click();
		await page.waitForLoadState('networkidle');
	}
	if (shot.append !== undefined) await page.goto(`${new URL(page.url()).pathname}${shot.append}`);
	if (shot.upload === 'members') await uploadMembers(page);
}

/**
 * The context a screenshot is taken in: without a session, with the editor's or with the admin's.
 *
 * @param browser The worker's browser.
 * @param info The test's info.
 * @param shot The screenshot.
 * @returns The context.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's browser and info are handles, mutable by design
async function shotContext(browser: Browser, info: TestInfo, shot: Shot): Promise<BrowserContext> {
	if (shot.signedOut === true) return browser.newContext();
	if (shot.editor === true) return newUserContext(browser, info, 'eva');
	return newAdminContext(browser, info);
}

/**
 * Waits until every frame of the page has its fonts and the images in view. Not `networkidle`: the
 * template editor goes on with requests after it is ready.
 *
 * @param page The page of the screenshot.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see uploadMembers
async function settle(page: Page): Promise<void> {
	await Promise.all(
		page
			.frames()
			.map(async (frame) =>
				frame.waitForFunction(
					() =>
						document.fonts.status === 'loaded' &&
						[...document.images].every(
							(image) =>
								image.complete ||
								(image.loading === 'lazy' &&
									image.getBoundingClientRect().top >= window.innerHeight),
						),
				),
			),
	);
}

for (const locale of LOCALES) {
	for (const shot of SHOTS) {
		test(`${locale}: ${shot.name}`, async ({ browser }, testInfo) => {
			const context = await shotContext(browser, testInfo, shot);
			if (locale === 'en')
				await context.addCookies([{ name: LOCALE_COOKIE, url: E2E_URL, value: 'en' }]);
			const page = await context.newPage();
			await page.setViewportSize(VIEWPORT);

			await openShot(page, shot);
			await expect(page.locator(shot.ready).first()).toBeVisible();
			await settle(page);
			// A page moves the focus to its heading after a step; the image shows no focus ring.
			await page.evaluate(() => {
				if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
			});
			await page.screenshot({
				animations: 'disabled',
				caret: 'hide',
				path: path.join(SCREENSHOTS, locale, `${shot.name}.png`),
			});
			await context.close();
		});
	}
}
