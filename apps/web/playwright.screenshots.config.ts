import { defineConfig, devices } from '@playwright/test';

import base from './playwright.config';

/**
 * The screenshots of the handbook on the docs website (`e2e/screenshots/`). The run takes the
 * whole end-to-end flow of `playwright.config.ts` first, with its database, servers and fake
 * providers, and then the project `screenshots` on the data the flow left behind. It writes PNGs
 * into `apps/docs/src/assets/screenshots/<de|en>/`. Not part of CI: run it locally before a release
 * (`vp run --filter web screenshots`, with the services of `docker/compose.dev.yml`).
 */
export default defineConfig({
	...base,
	projects: [
		...(base.projects ?? []),
		{
			dependencies: ['monitoring'],
			name: 'screenshots',
			testMatch: 'screenshots/handbook.shots.ts',
			use: { ...devices['Desktop Chrome'] },
		},
	],
});
