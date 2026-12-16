import { defineConfig, devices } from '@playwright/test';

import { SMOKE_URL } from './e2e/smoke/env';

// oxlint-disable-next-line node/no-process-env -- CI sets `CI`, the only switch of this config
const isCi = process.env.CI !== undefined;

/**
 * The smoke test of the Cloudflare build (`vp run --filter web smoke:cloudflare`): the files
 * `e2e/smoke/*.smoke.ts` against the built Worker under `wrangler dev`, which runs already, with
 * the fake providers beside it (CONTRIBUTING.md, "Local smoke test of the Cloudflare build"; the CI job
 * `cloudflare-smoke`). No `webServer`: the Worker needs the Compose profile `cloudflare` and a
 * migrated database, which the caller sets up. The E2E config (`playwright.config.ts`) names its
 * files one by one, so neither config runs the other's files.
 */
export default defineConfig({
	forbidOnly: isCi,
	fullyParallel: false,
	projects: [
		{ name: 'cloudflare', testMatch: '*.smoke.ts', use: { ...devices['Desktop Chrome'] } },
	],
	reporter: isCi ? [['github'], ['list']] : 'list',
	testDir: './e2e/smoke',
	use: {
		baseURL: SMOKE_URL,
		locale: 'de-DE',
		trace: 'retain-on-failure',
	},
	workers: 1,
});
