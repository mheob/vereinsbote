# Less common commands

Read this when you need a command that is not in the root table (providers, S3 and PostgreSQL tests, snapshots, E2E, coverage).

Run them from the repository root.

| Task | Command |
| --- | --- |
| Format only | `vp fmt` |
| Unit tests incl. the PostgreSQL concurrency tests | `TEST_POSTGRES_URL=postgres://vereinsbote:vereinsbote@localhost:5432/vereinsbote vp test` (dev services running) |
| Unit tests incl. the S3 storage test (SeaweedFS) | `TEST_S3_URL=http://vereinsbote:vereinsbote-dev-secret@localhost:8333/vereinsbote vp test` (dev services running); both variables can be set together |
| Update mail snapshots | `vp test -u`, only after a deliberate change of the layout, and read the diff of `apps/web/src/mail/render/__snapshots__` |
| Fake Graph, Resend and Sentry server, http://localhost:3200 (accepted mail goes to Mailpit; the e2e run starts it itself) | `vp run --filter web dev:providers` (`DEV_PROVIDERS_URL=http://localhost:3200`) |
| Send the sample mails to Mailpit | `vp run --filter web mail:sample` (`DEV_SMTP_URL`, `APP_URL`; relay to real mailboxes: CONTRIBUTING.md, "Sample mails and the Mailpit relay") |
| Change `APP_SECRET`: re-encrypt the stored credentials (`mail_connections`) under the new secret | `vp run --filter web secrets:rekey` (`DATABASE_URL`, `APP_SECRET` new, `APP_SECRET_PREVIOUS` old; prints numbers only; exit 1 when no secret opens with either key; with nothing to re-encrypt it hints that the two secrets may be swapped) |
| Rebuild the social icons | `vp run --filter web icons:social` (by hand, when the set changes) |
| Unit tests with coverage (`coverage/lcov.info`, read by SonarQube Cloud) | `vp test --coverage` |
| E2E (Playwright) | `docker compose -f docker/compose.dev.yml up -d`, then `vp run --filter web e2e` |
| Local smoke test of the Cloudflare build (workerd) | `vp run --filter web smoke:cloudflare`, against a running `wrangler dev` and the fake providers; setup in CONTRIBUTING.md, "Local smoke test of the Cloudflare build" (Compose profile `cloudflare`, database `vereinsbote_smoke`, `SMOKE_URL` for a port other than 8787). CI job `cloudflare-smoke` |
| Screenshots of the handbook (docs website) | `docker compose -f docker/compose.dev.yml up -d`, then `vp run --filter web screenshots`: the whole E2E flow, then PNGs into `apps/docs/src/assets/screenshots/<de\|en>/`; locally before a release, not in CI |
| Changeset status | `pnpm exec changeset status --since=origin/main` |

- The first E2E run needs `pnpm --filter web exec playwright install chromium`. E2E empties the database `vereinsbote_e2e` and the Mailpit inbox. Details are in CONTRIBUTING.md, "End-to-end tests".
- The smoke test (`apps/web/playwright.smoke.config.ts`, files `apps/web/e2e/smoke/*.smoke.ts`) has no `webServer`. It runs once per database and per start of `wrangler dev`: its setup creates the first admin, and the throttle reports the same error once an hour per isolate.
