import path from 'node:path';

import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';

import { signIn } from './sign-in';

/** The admin the project `fundament` sets up. */
const ADMIN_EMAIL = 'admin@verein.test';

/** Where a test's project keeps its output; all projects share the config's folder. */
type ProjectInfo = Readonly<{ project: Readonly<{ outputDir: string }> }>;

/** The language and time zone of a context, if not the config's. */
type ContextOptions = Readonly<Pick<BrowserContextOptions, 'locale' | 'timezoneId'>>;

/**
 * The file with a user's signed-in browser state. It lies in Playwright's output folder, which
 * Playwright empties at the start of every run, so a session never outlives its run.
 *
 * @param info The test's or the worker's info.
 * @param user The name the session is saved under, e.g. `admin`.
 * @returns The path of the file.
 */
function sessionPath(info: ProjectInfo, user: string): string {
	return path.join(info.project.outputDir, `${user}-session.json`);
}

/**
 * Saves the session of the signed-in user of a page for the later projects. The server sends one
 * sign-in link per address and minute, so a later project opens the user's pages with this session
 * instead of asking for a link of its own.
 *
 * @param page A page of the user's context, signed in.
 * @param info The test's info.
 * @param user The name to save the session under.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function saveUserSession(page: Page, info: ProjectInfo, user: string): Promise<void> {
	await page.context().storageState({ path: sessionPath(info, user) });
}

/**
 * Signs the admin in through a sign-in link and saves the session for the later projects, which
 * share this one session instead of asking for links of their own.
 *
 * @param page A page of a context of its own.
 * @param info The test's info.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see saveUserSession
async function saveAdminSession(page: Page, info: ProjectInfo): Promise<void> {
	await signIn(page, ADMIN_EMAIL);
	await saveUserSession(page, info, 'admin');
}

/**
 * A new context in which a user is signed in, with the session an earlier project saved.
 *
 * @param browser The worker's browser (watched for CSP violations by `helpers/test.ts`).
 * @param info The test's or the worker's info.
 * @param user The name the session was saved under.
 * @param options The language and time zone of the context, if not the config's.
 * @returns The context.
 */
// oxlint-disable-next-line max-params, typescript/prefer-readonly-parameter-types -- the browser, the info, the user and the options; see saveUserSession
async function newUserContext(
	browser: Browser,
	info: ProjectInfo,
	user: string,
	options: ContextOptions = {},
): Promise<BrowserContext> {
	return browser.newContext({ ...options, storageState: sessionPath(info, user) });
}

/**
 * A new context in which the admin is signed in, with the session `fundament` saved.
 *
 * @param browser The worker's browser (watched for CSP violations by `helpers/test.ts`).
 * @param info The test's or the worker's info.
 * @param options The language and time zone of the context, if not the config's.
 * @returns The context.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see saveUserSession
async function newAdminContext(
	browser: Browser,
	info: ProjectInfo,
	options: ContextOptions = {},
): Promise<BrowserContext> {
	return newUserContext(browser, info, 'admin', options);
}

export { newAdminContext, newUserContext, saveAdminSession, saveUserSession };
