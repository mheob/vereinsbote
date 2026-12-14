---
title: Smoke test
description: What to check before the first deployment to production, on Vercel and on Cloudflare.
---

Before the volunteers use Vereinsbote, you check once that everything works. On Vercel, first on a preview deployment with its own database; on Cloudflare, on the worker itself.

## Vercel: a preview first

Previews are usually behind Vercel's Deployment Protection (Settings → Deployment Protection; the recommended level "Standard Protection" protects all domains except those of production). A plain `curl` then gets Vercel's sign-in page. For the checks, create a "Protection Bypass for Automation" secret in the Deployment Protection settings and send it as the header `x-vercel-protection-bypass`, or switch the protection off for the duration of the test and on again afterward. In the browser, being signed in to Vercel is enough.

1. The variables from `apps/web/.env.example` for **Preview**, with the `DATABASE_URL` of a separate database (for example a branch at Neon) and `MIGRATE_ON_PREVIEW=1`.
2. Deploy a branch as a preview. The build log shows `pnpm v12`, the build and `Migrations applied.`
3. On the preview's address:
   - `/api/health` answers `{"ok":true}`.
   - `/setup` creates the first admin; `/admin/users` and `/admin/areas` load.
   - An invitation and a changed level are saved.
   - Signing out works; signed out, `/admin/users` redirects to `/login`.
   - An unknown address shows the not-found page.
4. Call the scheduling the way Vercel Cron does:

   ```sh
   curl -s -H "Authorization: Bearer $CRON_SECRET" \
     -H "x-vercel-protection-bypass: $VERCEL_BYPASS" https://<preview>/api/tick
   ```

   The answer is the report of a finished run. The function's log shows no `no waitUntil` warning.

5. The headers of a page (`X-Frame-Options: DENY` and a `Content-Security-Policy` with a nonce) and of a file under `/assets/` (`X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`).
6. Then move to production with the production variables (without `MIGRATE_ON_PREVIEW`). This rebuilds: this build log also shows `Migrations applied.`, not `Migrations skipped` and no `Migrations not run` error. Under Settings → Cron Jobs, `/api/tick` is listed.

## Cloudflare

1. All secrets are set; `DATABASE_URL` points to a database at Neon.
2. The build shows the build, `Migrations applied.` and the deployment.
3. On the worker's address, the same checks as on Vercel: health, setup, the admin pages, signing out, the redirect from `/admin/users`, the not-found page and the headers of a page and of a file under `/assets/`.
4. Trigger the Cron Trigger once in the dashboard (on the worker under Triggers → Cron). After that, `wrangler tail` shows no `scheduled tick failed` and no `no waitUntil` warning, and the start page shows a fresh last run under "Operations".

## Docker

After `docker compose -f docker/compose.yml up -d --build`: the same checks through the reverse proxy's address. The server starts the scheduling by itself; whether it runs, the admins' start page shows under "Operations".

## Sources

- [Deployment Protection](https://vercel.com/docs/deployment-protection) (Vercel Docs), read on 2026-12-14
- [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) (Vercel Docs), read on 2026-12-14
