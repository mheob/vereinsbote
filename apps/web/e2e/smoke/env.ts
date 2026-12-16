/*
 * The settings of the Cloudflare smoke test (`playwright.smoke.config.ts`). The built Worker runs
 * under `wrangler dev` (CONTRIBUTING.md, "Local smoke test of the Cloudflare build"; the CI job
 * `cloudflare-smoke`), started with these values; none is a real secret.
 */

/**
 * The Worker under `wrangler dev`, also its `APP_URL`. `SMOKE_URL` names another one, for a
 * machine where port 8787 is taken; `APP_URL` of the Worker must then be the same address.
 */
// oxlint-disable-next-line node/no-process-env -- the one switch of the smoke test
const SMOKE_URL = process.env.SMOKE_URL ?? 'http://localhost:8787';

/** The `SETUP_TOKEN` the Worker is started with; the smoke test sets up the first admin with it. */
const SMOKE_SETUP_TOKEN = 'smoke-only-setup-token-0001';

/** The name of the Worker in its generated config, which the local cron trigger names. */
const SMOKE_WORKER = 'vereinsbote';

export { SMOKE_SETUP_TOKEN, SMOKE_URL, SMOKE_WORKER };
