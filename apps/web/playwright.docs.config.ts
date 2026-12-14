import { defineConfig, devices } from '@playwright/test';

import { DOCS_URL } from './e2e/docs/pages';

// oxlint-disable-next-line node/no-process-env -- CI sets `CI`, the only switch of this config
const isCi = process.env.CI !== undefined;

/**
 * The checks of the docs website (`vp run --filter web docs:check`; the CI job `docs`): the files
 * `e2e/docs/*.docs.ts` against the built website under `wrangler dev`, so the headers of
 * `_headers` apply as on Cloudflare. They live in `apps/web` to share the E2E helpers (axe, the
 * watch for violations of the Content Security Policy) with the app's tests. The E2E config
 * (`playwright.config.ts`) names its files one by one, so neither config runs the other's files.
 */
export default defineConfig({
	forbidOnly: isCi,
	fullyParallel: false,
	projects: [{ name: 'docs', testMatch: '*.docs.ts', use: { ...devices['Desktop Chrome'] } }],
	reporter: isCi ? [['github'], ['list']] : 'list',
	testDir: './e2e/docs',
	use: {
		baseURL: DOCS_URL,
		locale: 'de-DE',
		trace: 'retain-on-failure',
	},
	webServer: {
		command: 'pnpm --filter docs run build && pnpm --filter docs run preview',
		env: { WRANGLER_SEND_METRICS: 'false' },
		reuseExistingServer: !isCi,
		timeout: 180_000,
		url: `${DOCS_URL}/`,
	},
	workers: 1,
});
