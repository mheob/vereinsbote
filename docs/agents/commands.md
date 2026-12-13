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
| Send the sample mails to Mailpit | `vp run --filter web mail:sample` (`DEV_SMTP_URL`, `APP_URL`; relay to real mailboxes: README) |
| Rebuild the social icons | `vp run --filter web icons:social` (by hand, when the set changes) |
| Unit tests with coverage (`coverage/lcov.info`, read by SonarQube Cloud) | `vp test --coverage` |
| E2E (Playwright) | `docker compose -f docker/compose.dev.yml up -d`, then `vp run --filter web e2e` |
| Local smoke test of the Cloudflare build (workerd) | see README, "Local smoke test of the Cloudflare build" (Compose profile `cloudflare`, `wrangler dev`) |
| Changeset status | `pnpm exec changeset status --since=origin/main` |

- The first E2E run needs `pnpm --filter web exec playwright install chromium`. E2E empties the database `vereinsbote_e2e` and the Mailpit inbox. Details are in the README.
