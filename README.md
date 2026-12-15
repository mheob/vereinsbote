# Vereinsbote

Vereinsbote is an open-source web app a club uses to send e-mails to its members and partners. The interface is available in German (default) and English.

The guides for operators, the handbook for volunteers and the docs for contributors are on [vereinsbote.de](https://vereinsbote.de), in German and English.

## Requirements

- Node.js 26 (see `.node-version`)
- pnpm 12 (see `packageManager` in `package.json`)
- [Vite+](https://viteplus.dev) with its CLI `vp`
- Docker, for PostgreSQL, Mailpit and SeaweedFS (S3 storage for images)

## Local development

```sh
pnpm install
docker compose -f docker/compose.dev.yml up -d   # PostgreSQL :5432, Mailpit :1025 (SMTP) and :8025 (web), SeaweedFS :8333 (S3)
cp apps/web/.env.example apps/web/.env           # fill in, see below
set -a; . apps/web/.env; set +a                  # load the variables into the shell
vp run --filter web db:migrate
vp dev                                           # http://localhost:3000
```

- Generate the secrets in `apps/web/.env` (the commands are in the file) and set `DEV_SMTP_URL=smtp://localhost:1025`. All mails then end up in Mailpit at <http://localhost:8025>.
- Images need a storage. Set the `S3_*` variables to the SeaweedFS of `compose.dev.yml` (the values are in `apps/web/.env.example`); without storage `/admin/brand` shows the upload as unavailable and `/media` answers 404. See [docs/agents/media.md](docs/agents/media.md).
- On first start, `/setup` walks you through creating the first admin with the `SETUP_TOKEN`.
- The repository is a pnpm workspace: the app in `apps/web`, the docs website in `apps/docs` (see [Docs website](#docs-website)) and internal packages in `packages/` (`packages/privacy`: the privacy templates, plain TypeScript without a build step). `vp test` runs the tests of all of them and of the repository tooling in `scripts/`.
- Checks: `vp check` (format, lint, types), `vp test`, `pnpm check:catalog`, `pnpm check:vite-plus` and `pnpm cve`.
- Tests that need real PostgreSQL concurrency (`*.postgres.test.ts`) run only when `TEST_POSTGRES_URL` is set; otherwise `vp test` counts them as skipped, and `vp test --reporter=verbose` shows why (the reason is in the test's title). With the dev services running: `TEST_POSTGRES_URL=postgres://vereinsbote:vereinsbote@localhost:5432/vereinsbote vp test`. Each such test creates a database of its own and drops it again. CI sets the variable.
- The S3 storage test (`s3.seaweedfs.test.ts`) runs only when `TEST_S3_URL` is set, like the PostgreSQL tests: `TEST_S3_URL=http://vereinsbote:vereinsbote-dev-secret@localhost:8333/vereinsbote vp test` (user, secret, host and bucket of the SeaweedFS in `compose.dev.yml`; CI sets it).
- Mail snapshots (`apps/web/src/mail/render/__snapshots__`) pin the HTML of the standard layout. After a deliberate change of the layout, update them with `vp test -u` and read the diff; see [CONTRIBUTING.md](CONTRIBUTING.md#development-workflow).
- Commits: `pnpm commit` starts czg for Conventional Commits. `pnpm install` installs the Git hooks (`.vite-hooks/`) through `vp config`.
- Changesets: every user-facing change needs one, add it with `pnpm changeset`. The `pre-push` hook runs `pnpm exec changeset status --since=origin/main` (skipped when `CI` is set) and refuses a push of changed packages without a changeset. For a change without a user-facing effect (docs, tests, CI), add an empty one: `pnpm changeset --empty`. See [Releases](#releases).

### End-to-end tests

```sh
docker compose -f docker/compose.dev.yml up -d
pnpm --filter web exec playwright install chromium   # once
vp run --filter web e2e
```

Playwright builds the Node output and starts it on port 3100 with fixed test values (`apps/web/e2e/env.ts`). The values in that file replace the shell's, so your own `MS_LOGIN_*` or `HEARTBEAT_URL` do not leak into the run. Every run empties the database `vereinsbote_e2e` and the Mailpit inbox, so the development database `vereinsbote` stays untouched.

Each test file is a Playwright project of its own in `apps/web/playwright.config.ts`: `fundament` (`fundament.e2e.ts`: setup, sign-in, users and areas), `contacts` (`contacts.e2e.ts`: imports, contact pages and contact settings), `design` (`design.e2e.ts`: the brand page with its preview and image upload, and the sample mails), `templates` (`templates.e2e.ts`: templates, the block editor, the preview, the image library, the HTML import and global layouts), `sending` (`sending.e2e.ts`: a Graph connection, a sender and the system sender, a login link through the connection, a disturbed connection, a failed invitation and a secret about to expire; then occasions and manual sending: a circular with a PDF attachment and an event, one mail per address and the unsubscribe headers, the unsubscribe page and the one-click unsubscribe, personal mails first under a daily limit, a bounce report in the Graph inbox, a stopped wave, a template an occasion keeps from deletion, and an invitation refused without a valid event that then carries its event as a calendar file (.ics)), `automatic` (`automatic.e2e.ts`: an import of invented members whose birth dates lie relative to today in Europe/Berlin, a birthday occasion with a date rule from the starter, its preview, test mail and switch, the notice address of the members area, a tick that sends the day's mail once and warns the responsibles once about a member without an address, stopping and releasing a coming mail on the occasion's page and on the start page, an opt-out of the occasion on the contact page, and the admins' operations section of the start page; on a Sunday from 08:00 its ticks also send the Sunday preview, so it counts mails by subject), `invoices` (`invoices.e2e.ts`: invoice and credit note occasions in „Finanzen“, a compressed ZUGFeRD PDF read under the real Content Security Policy, the partner suggestion, the invoice e-mail, a PDF and an XML as one invoice, a partner created in the flow, a credit note refused among invoices, the test mail and the mail in Mailpit without unsubscribe headers, and the document number in the sending overview) and `privacy` (`privacy.e2e.ts`: the retention periods on the privacy page, a value out of range refused at the field, a saved period kept after a reload; the templates below them with the instance's values (Microsoft for its Graph connection, a marked gap for the provider of its own PostgreSQL), their print without navigation and form, and the processors table within an A4 page in print; the orphaned entries linked from the contact list, deleted one by one and all shown, and a suppressed member removed by an import whose suppression shows as orphaned; the contact export of a member downloaded from the contact page by a user who does not see the entry date, and the dialog of a former contact with its errors at the fields, an unknown number, the file of the removed member and a number of the stock that leads to its page; Sentry as a processor) and `monitoring` (`monitoring.e2e.ts`: an unexpected failure of a server function, an area name PostgreSQL refuses, reaches the fake Sentry as an event with its source, `runtime: 'node'`, the environment `e2e` and the release, and the browser does not report it again; an uncaught error of the browser arrives with its type and route but without its message; a route error of the first render arrives once; `POST /api/errors` refuses another origin with `403` and another method with an empty `405`; the last test scans every envelope of the whole run for an e-mail address, a secret, the app's address and the names of the test fixtures). `contacts` and `design` depend on `fundament` and run after it, on the club that `fundament` set up; `templates` depends on `contacts` and `design`, because it uses their contacts and the saved brand; `sending` depends on `templates`, because it uses its templates, and sets the system sender, which sends every later mail through the fake provider; `automatic` depends on `sending`, with its Graph sender; its import replaces the earlier members; `invoices` depends on `automatic`; `privacy` depends on `invoices`; `monitoring` depends on `privacy` and runs last. `fundament`'s last test signs the admin in by link and saves the session (`helpers/admin-session.ts`, in Playwright's `test-results` folder), which the later projects open their admin pages with, because the server sends only one sign-in link per address and minute; `sending` saves Eva's session the same way for `automatic` and `invoices`. A new `*.e2e.ts` file needs a project entry of its own, with `dependencies` when it builds on another file's data; a file without one does not run. Playwright also starts the fake Graph, Resend and Sentry server (see [Fake providers](#fake-providers-for-development-and-tests)); the app reaches it through `DEV_PROVIDERS_URL`, and its error reports through the local `SENTRY_DSN` of `env.ts`, and `helpers/tick.ts` runs a tick by hand (`POST /api/tick` with the `CRON_SECRET`), because `TICK_INTERVAL_MS` keeps the server from ticking on its own. Every E2E file imports `test` from `apps/web/e2e/helpers/test.ts`, which watches every browser context of the run (the `page` fixture's and those a test or a `beforeAll` opens with `browser.newContext()`) and fails the test during which a page reported a Content Security Policy violation. A report reaches the test through a Playwright binding, a moment after the page saw the violation; a test that provokes one on purpose waits for it with `cspViolationsReported(page)` before it goes on or closes the page. A test opens a signed-in user's page that it acts on with `openPage` (or reloads it with `reloadPage`) from `helpers/open-page.ts`: it waits until the button „Abmelden“ is enabled and the browser is idle, since a click while React hydrates the page or rebuilds a table right after can get lost. The `design` project also runs `mail:sample` (see [Sample mails](#sample-mails-and-the-mailpit-relay)) against Mailpit and requires at least 80 % support in Mailpit's HTML check and no axe violation for each sample mail.

`compose.dev.yml` creates `vereinsbote_e2e` when its volume is new. If an older volume lacks it, create it:

```sh
docker compose -f docker/compose.dev.yml exec postgres createdb --username=vereinsbote vereinsbote_e2e
```

## Docs website

The website [vereinsbote.de](https://vereinsbote.de) lives in `apps/docs`: Astro with Starlight, static, German at `/` and English at `/en/`, search with Pagefind in the browser, no cookies and nothing from other origins. Cloudflare Workers Builds deploys it as the Worker `vereinsbote-docs` (static assets only); until 1.0.0 it shows `main`, from then on the branch `release`.

```sh
vp run --filter docs dev            # http://localhost:4321 (no search: Pagefind indexes only the build)
vp run --filter docs build          # apps/docs/dist; checks the internal links and writes _headers
vp run --filter docs preview        # the build under wrangler dev on :4321, with the headers as on Cloudflare
vp run --filter web docs:check      # builds, starts the preview and checks it with Playwright and axe
```

The handbook's screenshots come from the app (`vp run --filter web screenshots`, see "Releases"). Every page exists in German (`apps/docs/src/content/docs/<slug>.md(x)`) and English (`…/docs/en/<slug>.md(x)`) under the same English slug; `vp test` fails on a missing one. A change to behavior, settings or flows updates the website in the same pull request. The details (checks, headers and CSP, sources of provider facts, deployment) are in [docs/agents/docs-website.md](docs/agents/docs-website.md).

## Environment variables

`apps/web/.env.example` lists every variable with a comment, and `apps/web/src/server/env.ts` validates them at startup. What each one does on which platform is on the docs website: [Environment variables](https://vereinsbote.de/en/install/environment-variables/) (source: `apps/docs/src/content/docs/en/install/environment-variables.md`).

## Builds and deployment

Each target has its build: `vp run --filter web build:node`, `build:vercel` and `build:cloudflare`. Their output, when each applies the migrations and the platform details are in [docs/agents/server-platform.md](docs/agents/server-platform.md). Installing and updating an instance on Vercel, Cloudflare Workers or Docker, the image storage per platform and the smoke test before the first deploy are in the [installation guide](https://vereinsbote.de/en/install/overview/) on the docs website (source: `apps/docs/src/content/docs/en/install/`).

### Local smoke test of the Cloudflare build

The built Worker runs locally in workerd (`wrangler dev`) against the development PostgreSQL. The Worker's Neon driver speaks WebSocket, so Neon's own proxy (`wsproxy`, a service of `compose.dev.yml` behind the profile `cloudflare`) passes its connections on to PostgreSQL. `DEV_NEON_WS_PROXY` makes the driver use it, without TLS; the app accepts it only with an `http://localhost` `APP_URL`. The fake providers play Sentry (see [Fake providers](#fake-providers-for-development-and-tests)), so the Worker's error reports can be checked too. The CI job `cloudflare-smoke` runs the same steps (see [CI](#ci)).

```sh
docker compose -f docker/compose.dev.yml --profile cloudflare up -d   # adds wsproxy on 127.0.0.1:4444
docker compose -f docker/compose.dev.yml exec postgres createdb --username=vereinsbote vereinsbote_smoke
DATABASE_URL=postgres://vereinsbote:vereinsbote@localhost:5432/vereinsbote_smoke vp run --filter web db:migrate
vp run --filter web build:cloudflare
vp run --filter web dev:providers   # in a shell of its own: the fake Sentry on port 3200
cd apps/web && pnpm exec wrangler dev --config dist/cloudflare/server/wrangler.json --port 8787 \
  --var APP_URL:http://localhost:8787 --var DEV_NEON_WS_PROXY:localhost:4444/v1 \
  --var DATABASE_URL:postgres://vereinsbote:vereinsbote@postgres:5432/vereinsbote_smoke \
  --var APP_SECRET:"$(openssl rand -base64 32)" --var CRON_SECRET:"$(openssl rand -hex 32)" \
  --var SETUP_TOKEN:smoke-only-setup-token-0001 \
  --var SENTRY_DSN:http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1
vp run --filter web smoke:cloudflare   # in a third shell, from the repository root
```

`DATABASE_URL` names the host `postgres` as the proxy sees it, inside the Compose network. `SETUP_TOKEN` is the fixed test value the smoke test types (`apps/web/e2e/smoke/env.ts`). If port 8787 is taken, use another one for `--port` and `APP_URL` and give the same address to the smoke test as `SMOKE_URL` (`SMOKE_URL=http://localhost:8788 vp run --filter web smoke:cloudflare`).

`smoke:cloudflare` runs Playwright with `apps/web/playwright.smoke.config.ts` (the files `apps/web/e2e/smoke/*.smoke.ts`, no `webServer`: the Worker and the fake providers must be running). It checks:

- `/api/health` returns `{"ok":true}` (database through the Neon driver).
- Signed out, `/admin/users` answers `307` with `Location: /login`: a page's redirect survives the request middleware that ends the request's database.
- `/does-not-exist` answers `404` with the translated not-found page („Seite nicht gefunden“; with the cookie `locale=en`, "Page not found").
- `/login` renders; `/setup` with the `SETUP_TOKEN` creates the first admin and leads to `/admin/users` (a POST server function, a transaction and a session on workerd); the header's Sign out button („Abmelden“) leads back to `/login`.
- An unknown `/media/<id>.png` answers `404`.
- The cron handler: a `POST` of `{"cron":"*/15 * * * *"}` to `/cdn-cgi/local/explorer/api/local/scheduled?worker=vereinsbote` answers `"outcome":"ok"`. (`wrangler dev --test-scheduled` and `/__scheduled` do not reach this build: its generated config sets `no_bundle`, so wrangler injects no test middleware.)
- A `TypeError` thrown on `/login` reaches the fake Sentry through `/api/errors` as an event with `runtime: 'browser'` and the route `/login`, without its message.

The suite runs once per database and per start of `wrangler dev`: its setup creates the first admin, and the Worker reports the same error once an hour per isolate. To run it again, stop `wrangler dev`, drop and create the database, migrate and start `wrangler dev` again.

After the suite, the CI job also checks a failing cron run. By hand: `docker compose -f docker/compose.dev.yml --profile cloudflare stop wsproxy`, then the cron `POST` above answers an outcome other than `ok`, and `curl -s localhost:3200/__control/sentry/envelopes` holds an event with the source `scheduled tick failed` and `runtime: 'cloudflare'`, without the database URL.

Still by hand, on a fresh database (the suite signs its admin out, and the Worker sends no sign-in link without a system sender):

- `/media` from the local R2 (the generated config keeps the `MEDIA_BUCKET` binding, and `wrangler dev` simulates the bucket on disk): `/setup` signs the first admin in; upload a logo on `/admin/brand` and save, then `curl -s -o /dev/null -D - localhost:8787/media/<id>.png` (the address is the `src` of the logo in the preview) answers `200` with `Content-Type: image/png`, `Cache-Control: public, max-age=86400` and `Content-Security-Policy: default-src 'none'; sandbox`.
- After a cron run, an expired row in `verification` is gone.

Afterwards: stop `wrangler dev` and the fake providers, drop the database (`dropdb --username=vereinsbote vereinsbote_smoke` in the `postgres` container) and run `docker compose -f docker/compose.dev.yml --profile cloudflare stop wsproxy`. This covers the Worker's code paths, not Cloudflare's network, Hyperdrive or Neon itself; see the checklist below.

## Brand and mails

Admins set the corporate design on `/admin/brand`; every mail is built from blocks in one standard layout, with placeholders and social icons. How the code does it: [docs/agents/mail-templates.md](docs/agents/mail-templates.md). What users see and do: the handbook, [Design](https://vereinsbote.de/en/handbook/design/).

## Templates and layouts

A template is a mail's content, kept per area (`/templates`); admins keep the global layouts. The editor, the preview, the image library, the HTML import and the starter templates in code: [docs/agents/mail-templates.md](docs/agents/mail-templates.md) and [docs/agents/media.md](docs/agents/media.md). What users see and do: the handbook, [Templates](https://vereinsbote.de/en/handbook/templates/).

### Sample mails and the Mailpit relay

`vp run --filter web mail:sample` sends four sample mails (the standard layout with all blocks to a woman informally; the formal form to a company; two columns; the full CD with logos and icon links) with invented data to `sample@example.org` through `DEV_SMTP_URL`, so they land in Mailpit (<http://localhost:8025>). It reads `DEV_SMTP_URL` (required) and `APP_URL` from the environment (load `apps/web/.env` as shown above). Real mailboxes cannot reach `localhost`, so every image goes along as an inline attachment (`cid:`); the photo is generated on the fly.

For a look in real mail clients, Mailpit can release (relay) a mail to your own mailbox:

```sh
cp docker/mailpit-relay.example.yaml docker/mailpit-relay.yaml   # fill in your SMTP account
docker compose -f docker/compose.dev.yml -f docker/compose.relay.yml up -d mailpit
vp run --filter web mail:sample
```

Then open a mail in Mailpit, press "Release" and enter the address of a mailbox of your own. **`docker/mailpit-relay.yaml` holds the credentials of an SMTP account: it is in `.gitignore` and must never be committed.** Only `docker/mailpit-relay.example.yaml`, with placeholder values, is in the repository. Before a release that touches the layout, look at the four mails in Outlook (classic and new), Gmail (web and app), Apple Mail and the iOS mail app. The E2E tests already check them with Mailpit's HTML check (at least 80 % supported) and with axe, but only real clients show how they look.

## Contacts and imports

Contacts are the club's members and partners (`/contacts`): imported from CSV or XLSX in the browser, partners also entered in the app, with suppressions and opt-outs kept apart from the contact. In code: [docs/agents/contacts.md](docs/agents/contacts.md). What users see and do: the handbook, [Contacts](https://vereinsbote.de/en/handbook/contacts/) and [Imports](https://vereinsbote.de/en/handbook/imports/).

## Sending

Mails leave the app through a connection to a provider (Microsoft Graph or Resend) and a sender on it: as waves of an occasion, by date rule or as invoices, always through the outbox. In code: [sending.md](docs/agents/sending.md), [send-flow.md](docs/agents/send-flow.md), [occasions-waves.md](docs/agents/occasions-waves.md), [invoices.md](docs/agents/invoices.md), [date-rules.md](docs/agents/date-rules.md), [unsubscribe-bounces.md](docs/agents/unsubscribe-bounces.md) and [dashboard-overview.md](docs/agents/dashboard-overview.md) in `docs/agents/`. Setting up the providers: [Microsoft Entra](https://vereinsbote.de/en/providers/entra/) and [Resend](https://vereinsbote.de/en/providers/resend/) on the docs website. What users see and do: the handbook, [Occasions](https://vereinsbote.de/en/handbook/occasions/), [Date rules](https://vereinsbote.de/en/handbook/date-rules/), [Invoices](https://vereinsbote.de/en/handbook/invoices/) and [Sending](https://vereinsbote.de/en/handbook/sending/).

### Fake providers for development and tests

`vp run --filter web dev:providers` starts a stand-in for Microsoft Graph, Resend and Sentry on port 3200 (`apps/web/e2e/fakes/providers.ts`). Set `DEV_PROVIDERS_URL=http://localhost:3200` (with an `http://localhost` `APP_URL`; the app refuses the variable on any other host, on Cloudflare and on Vercel) and create a Graph or Resend connection with any tenant, client ID and secret: the fake takes every secret except `wrong-secret`, which it answers with 401 (a way to see a disturbed connection). Accepted mail goes to Mailpit through `localhost:1025`. The restriction test of a Graph sender reads a mailbox that is not a sender mailbox and so answers „restricted“; `readable@verein.test` answers „readable“ (the warning). The tests steer it through `/__control/` (`apps/web/e2e/helpers/providers.ts`): which sender inboxes are readable, a bounce report in an inbox (`addNdr`), a signed Resend webhook to the app (`sendResendWebhook`) and the list of accepted Resend mails with their ids (`resendMails`). It passes Graph attachments on to Mailpit, not those of Resend. As Sentry it takes error reports at `POST /sentry/api/<id>/envelope/` (answer `200 {}`) and keeps them for `sentryEnvelopes()`; with `SENTRY_DSN=http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1` the app reports to it (a local DSN needs an `http://localhost` `APP_URL`). **Never use real accounts in tests or development**; the fake exists so that nobody has to.

## Operations

Running an instance (the start page's operations section, system mails, the warning mails, health, the reverse proxy, a new `APP_SECRET` with `APP_SECRET_PREVIOUS` and `vp run --filter web secrets:rekey`, the security headers) and the error monitoring with Sentry and a heartbeat are on the docs website: [Running it](https://vereinsbote.de/en/operations/running/), [Security](https://vereinsbote.de/en/operations/security/), [Sentry](https://vereinsbote.de/en/providers/sentry/) and [Better Stack](https://vereinsbote.de/en/providers/better-stack/) (sources in `apps/docs/src/content/docs/en/`). How the code does it: `docs/agents/` (`sending.md`, `monitoring.md`, `privacy.md`, `dashboard-overview.md`, `server-platform.md`). The admin pages (users, contact settings, privacy, orphaned entries, the contact export): the handbook on [vereinsbote.de](https://vereinsbote.de). The privacy templates for no instance in particular are on [Privacy templates](https://vereinsbote.de/en/privacy/templates/) (`packages/privacy`, rendered by `apps/docs`).

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A branch with a pull request is checked once, by the pull request run; a push run beside it would check the same commit twice. A branch without a pull request is not checked (the `pre-push` hook is its check).

- `check`: `vp check`, `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cve` (dependency advisories) and, on pull requests, commitlint over all commits of the pull request
- `test`: `vp test --coverage`, with a PostgreSQL and a SeaweedFS service container (trust authentication, so the workflow holds no password) and `TEST_POSTGRES_URL` and `TEST_S3_URL`, so the concurrency and storage tests run as well; then the SonarQube Cloud scan (see [Security scanning](#security-scanning))
- `build`: the three targets. The job also checks that Tiptap, `read-excel-file`, `papaparse`, `fflate` and `unpdf` (pdf.js) are in no server bundle (the editor, the import reader and the invoice reader load them by dynamic `import()` in the browser only; the check looks for a chunk named after them or their `node_modules/` path), and that `nodemailer`, `pg` (with `pg-pool` and `pg-protocol`), `s3mini` and `@vercel/blob` do not end up in the Cloudflare bundle: it fails on their module paths (`node_modules/pg-pool/…`), which the bundle keeps in comments and source maps, but not on the copy of pg's `package.json` that Neon's driver carries as text. It also checks that no server bundle holds `@sentry/node`, `@sentry/node-core`, `@opentelemetry` or Sentry's replay and feedback code (`@sentry/replay`, `@sentry/replay-canvas`, `@sentry/feedback`, and the older `@sentry-internal/replay` and `@sentry-internal/feedback`), and that no client asset contains `__SENTRY__` or `ingest.de.sentry.io` (the browser has no Sentry code).
- `docker`: builds `docker/Dockerfile` (without pushing)
- `e2e`: the end-to-end tests, against PostgreSQL, Mailpit and SeaweedFS as service containers
- `docs`: builds the [docs website](#docs-website) and checks it under `wrangler dev` (`docs:check`): axe on each kind of page in the light and the dark color scheme, the Content Security Policy and the other headers, no request to another origin, the search, the menu on a narrow screen and the language switch. A failed run keeps the Playwright traces as an artifact
- `cloudflare-smoke`: the [local smoke test of the Cloudflare build](#local-smoke-test-of-the-cloudflare-build) in workerd: PostgreSQL and `wsproxy` from `docker/compose.dev.yml` (profile `cloudflare`, so the images keep their digests), the build, the fake providers and `wrangler dev` in the background, then `smoke:cloudflare`; last a cron run with `wsproxy` stopped, which must not end `ok` and must reach the fake Sentry as an event with the source `scheduled tick failed`, `runtime: 'cloudflare'` and no database URL. A failed run keeps the Playwright traces and the logs of the Worker and the fake providers as an artifact

`voidzero-dev/setup-vp` sets up Vite+, Node (from `.node-version`) and pnpm (from `packageManager`), and installs the dependencies with `--frozen-lockfile`. A newer push cancels the running checks of the same pull request; on `main`, every commit keeps its run.

## Security scanning

Three scanners look at the code and the dependencies. None needs a secret except SonarQube Cloud.

- **cve-lite (`pnpm cve`):**
  - It checks `pnpm-lock.yaml` against OSV and the npm registry advisories and fails on `high` or `critical` (`cve-lite . --fail-on high --verbose`, cache in `.cache/cve-lite`).
  - It runs locally in the `pre-push` hook (skipped when `CI` is set) and in the CI `check` job.
  - It knows only OSV and npm advisories. Snyk uses its own database and can report more, so a clean `pnpm cve` does not mean a clean Snyk check.
  - Fix a finding by updating the dependency or, when the parent has no fix yet, with a scoped entry in `overrides` (like the esbuild one in `pnpm-workspace.yaml`).
- **SonarQube Cloud** analyzes in CI, not through Automatic Analysis (that cannot import coverage).
  - `sonar-project.properties` holds the organization `mheob`, the project key `mheob_vereinsbote` and the paths. The `test` job runs `vp test --coverage` (provider v8, report `coverage/lcov.info`, configured in the root `vite.config.ts`) and then the scan action. The scan runs on pushes to `main` and on pull requests of this repository, not on forks (they get no secrets).
  - The quality gate asks for 80 % coverage on new code. It counts the unit tests only, so `sonar.coverage.exclusions` leaves out the code that runs only inside the framework or a runtime and is tested end to end instead: routes, React components (`*.tsx`), server functions (thin wrappers around the tested `server/` modules), the router, the Node and Workers entry points, the migration CLIs and the sample mail CLI (`sample-cli.ts`). Plain modules next to them (hooks, helpers) still count. The test files themselves are excluded from the sources.
  - `sonar.cpd.exclusions` leaves the two dictionaries `i18n/de.ts` and `i18n/en.ts` out of the duplication check: they share their key structure by design.
  - Setup by the owner: in SonarQube Cloud import `mheob/vereinsbote` into the organization `mheob` (it gets the key `mheob_vereinsbote`), switch Automatic Analysis off in the project's administration (Analysis Method), create a token (My Account, Security) and add it as the repository secret `SONAR_TOKEN`. Optionally add the SonarQube Cloud check to the `main` ruleset as a required status check.
  - `@vitest/coverage-v8` must have the version of Vitest that Vite+ bundles. It is part of the `vite-plus toolchain` Renovate group and of `pnpm check:vite-plus`.
- **Snyk** checks the pull requests through its GitHub integration; there is no Snyk CLI or token in CI.
  - Setup by the owner: import the repository in Snyk. Its PR check then reports new vulnerabilities in the lockfile.
  - `.snyk` is the policy file, one next to each manifest Snyk tests (the root `.snyk` for `package.json`, `apps/web/.snyk` for `apps/web/package.json`). Ignore only a finding that no released version fixes, with a reason and an expiry date, so it gets reviewed again. Otherwise update the dependency.

## Releases

Versions, the changelog, git tags and GitHub Releases come from [Changesets](https://github.com/changesets/changesets) (`.changeset/`). Only the app (`apps/web`, package `web`) is versioned; the root package is not, and the packages in `packages/` have no version: they ship inside the app, so a changeset names `web`. Nothing is published to npm (`access: restricted`).

- **Changesets:** a pull request with a user-facing change carries a Markdown file in `.changeset/` (`pnpm changeset`) that names the bump (`patch`, `minor`, `major`) and the changelog text. Dependency updates and other changes without a user-facing effect need none; nothing in CI requires one.
- **Release pull request:** on every push to `main` that touches `.changeset/`, `apps/`, `packages/`, `pnpm-lock.yaml` or the workflow, `.github/workflows/release.yml` runs [`changesets/action`](https://github.com/changesets/action). With changesets present it opens or updates the pull request "chore(release): version packages". It runs `pnpm run version-packages` (`changeset version`, which raises the version in `apps/web/package.json`, writes `apps/web/CHANGELOG.md` through `@mheob/changeset-changelog` and deletes the used changesets).
- **Release:** merging that pull request leaves no changesets, so the next run executes `pnpm run release` (`changeset git-tag`: a git tag `web@<version>` for the new version), pushes the tag and creates the GitHub Release from the changelog entry.
- **Screenshots before a release:** the handbook's images come from the app. Before every release, with the dev services running (`docker compose -f docker/compose.dev.yml up -d`), run `vp run --filter web screenshots`: the whole E2E flow, then the pages listed in `apps/web/e2e/screenshots/shots.ts`, in German and English, into `apps/docs/src/assets/screenshots/`. Look at the changed images: dates and times in them, and the smoothing of some edges, change with every run. Commit the images whose content changed, with a pull request, so the handbook shows the version that is released. The run is not part of CI.
- **First release:** a `major` changeset turns `0.0.0` into `1.0.0` (it comes with the last pull request of sub-plan 8).
- **The code owner's approval is the release gate.**
  - The version pull request is opened by the GitHub App `mheob-helper` (author `mheob-helper[bot]`), so it needs the approval of a code owner before Kodiak merges it. That approval is the deliberate release step. The app must not be on the bypass list of the `main` ruleset.
  - The branch ruleset for `main` must have "Require review from Code Owners" and either "Dismiss stale pull request approvals when new commits are pushed" or "Require approval of the most recent reviewable push", because Changesets keeps pushing to the open version pull request: an approval must not carry over to commits the owner has not seen.
  - The owner's own pull requests bypass the review (see "Contributing and merging"). That is why the release pull request must never be opened with the owner's token.
- **Release app:** the workflow creates a short-lived installation token of the GitHub App `mheob-helper` with [`actions/create-github-app-token`](https://github.com/actions/create-github-app-token), limited to `contents: write` and `pull-requests: write` and revoked when the job ends. A `GITHUB_TOKEN` would not trigger CI on the release pull request. Its commits and tags carry the app's bot user (`mheob-helper[bot]`) as Git identity.
  - Setup by the owner: install the app on the repository with the repository permissions Contents, Pull requests and Workflows (read and write), then create (Settings, Secrets and variables, Actions) the variable `BOT_CLIENT_ID` (the app's client ID) and the secret `BOT_PRIVATE_KEY` (a private key of the app). Workflows is only requested by the job `release-branch` (below).
- Its `GITHUB_TOKEN` is read-only (`permissions: contents: read`) like in every other workflow; only the app token writes. The workflow is the only one with persisted checkout credentials (`changeset git-tag` checks existing tags with an authenticated `git ls-remote`); it runs only on `main`, never code from pull requests.
- **Branch `release`:** clubs deploy their fork from the branch `release` (Vercel, Cloudflare Workers Builds, Docker), so it holds only released code. After every run of the job above, the job `release-branch` moves it to the newest tag `web@<version>`: it creates the branch at the first release and fast-forwards it after that, through the GitHub API with `force=false`, never by force.
  - It needs its own app token with `contents: write` and `workflows: write`: a fast-forward to a release that changed `.github/workflows/` is refused without `workflows`. The token is created only when there is something to move, and nothing else runs in that job (no install).
  - If `release` is ahead of the newest tag or has diverged from it (someone moved it by hand, or a tag points at an older commit), the job fails with an error that says which, and changes nothing. Move it back by hand, then run the workflow again (Actions, Release, "Run workflow"). The same repairs a failed run. The step's logic is `.github/scripts/release-branch-target.sh`; `scripts/release-branch.test.ts` runs it against throwaway repositories as part of `vp test`.
  - Setup by the owner: a branch ruleset for `release` that restricts creations, updates and deletions and blocks force pushes, with only the app `mheob-helper` on its bypass list.
  - The workflow runs only in `mheob/vereinsbote` (`if: github.repository == …`), never in a fork.

## Supply-chain security

- **Pins:**
  - GitHub Actions are pinned to the commit SHA of their release (`uses: owner/action@<sha> # vX.Y.Z`).
  - Container images are pinned by digest (`image:tag@sha256:…`) in the Dockerfile, in both Compose files and in the CI service containers.
- **CI:**
  - The CI workflow runs with a read-only token (`permissions: contents: read`) and `persist-credentials: false`, without `pull_request_target`. The release workflow runs only on `main` and writes with the token of the release app (see [Releases](#releases)).
- **pnpm (`pnpm-workspace.yaml`):**
  - It installs only versions that are at least a day old (`minimumReleaseAge`).
  - It refuses versions published with less trust evidence than their predecessors (`trustPolicy: no-downgrade`).
  - It runs install scripts only for packages listed in `allowBuilds` (`strictDepBuilds`).
  - Transitive dependencies come from the registry only (`blockExoticSubdeps`).
  - Exceptions are listed in the file with their reasons.
  - `overrides` lift vulnerable transitive versions: drizzle-kit's loader (`@esbuild-kit/core-utils`) pins esbuild 0.18, which has a dev server advisory (fixed in 0.25), and drizzle-kit itself asks for esbuild 0.25, which Snyk rates critical (insecure binary download in `installFromNPM`, fixed in 0.28.1). Both scoped overrides resolve that esbuild to the catalog version. `@vercel/blob` reaches zod 4.1.11 through `@vercel/cli-config`, which can exhaust memory on oversized constrained collections (GHSA-mrhx-c7xc-m3w5, fixed in 4.6.6); a scoped override lifts that zod to the catalog version. `@cloudflare/vite-plugin` 1.x reaches undici 7.30.2 through its own miniflare, which skips certificate checks (fixed in 7.30.4); an override scoped to that miniflare version lifts its undici. `@react-email/render` reaches domutils 3 through html-to-text and htmlparser2, which has denial-of-service flaws fixed only in domutils 4; htmlparser2 merely re-exports domutils and the mail render never calls it, so a scoped override lifts htmlparser2's domutils to 4. svgo (through astro, the docs website's build only) asks for css-what 7, itself and through css-select 6, which can overflow the stack on nested selectors (fixed in 8.1.0; 8.0 only became ESM-only); two scoped overrides lift that css-what. write-excel-file (unit tests only) reaches minimatch 10 through archiver-node 8 (fixed in 11.0.8); a scoped override lifts its archiver-node to 9, which changes only readdir-glob (minimatch 11) and drops the unused minimatch. Drop both once their parents take the fixed versions (#135). `vite` and `vitest` follow the catalog as well (Vite+).

### Keeping the pins current with Renovate

The [Renovate GitHub App](https://github.com/apps/renovate) must be installed for the repository. It reads `.github/renovate.json`, which extends `github>mheob/renovate-config`. Do not add a `renovate.json` at the root (the onboarding pull request creates one): Renovate reads it first and would ignore the rules in `.github/renovate.json`.

- That preset includes `config:best-practices`, which sets and updates the SHA pins of the actions and the digests of the images.
- Renovate also updates the versions in the pnpm catalog, `packageManager` and `.node-version`.
- Updates come once a week, with non-major updates grouped.

Rules of this repository in `.github/renovate.json`:

- `vite-plus`, its core (`vite` in the catalog), `vitest` and `@vitest/coverage-v8` come together in one pull request. `pnpm check:vite-plus` (`scripts/check-vite-plus-versions.ts`) fails CI when the installed versions differ from what `vite-plus` declares.
- `oxfmt` and `oxlint` get no updates of their own. They follow the versions that ship with Vite+.
- `nitro` (Nitro 3 is a release candidate) waits for approval on the Dependency Dashboard and gets a pull request of its own.

## Contributing and merging

- **Kodiak:**
  - [Kodiak](https://kodiakhq.com) merges a pull request as soon as all checks are green, without needing a label.
  - Its configuration is shared by all repositories and lives in `mheob/.github` (`.github/.kodiak.toml`); this repository has none of its own.
  - It squash-merges: the pull request's title and description become the commit message, then the branch is deleted.
  - So the title follows Conventional Commits, and closing keywords such as `Closes #123` belong in the pull request's description, not only in individual commits.
- **Issues first:** every pull request needs an issue, written in English, that exists before the pull request and that its description closes (see [CONTRIBUTING.md](CONTRIBUTING.md#pull-requests)).
- **Labels:** issues and pull requests carry the labels that fit them (`gh label list` shows the set); when none fits and a new one would help in more than one case, a new label is created.
- **Private vulnerability reporting** must be switched on in the repository settings (the "Private vulnerability reporting" switch on the security settings page, called "Advanced Security" or "Code security" depending on the GitHub plan). Without it the Security tab offers no "Report a vulnerability" button, and `SECURITY.md` points nowhere.
- **Major updates:** Renovate labels them `major ⚠️`. Kodiak does not merge them; they are reviewed and merged by hand.
- **Code-owner review:**
  - Pull requests need the approval of a code owner (`.github/CODEOWNERS`), which matters above all for Renovate's.
  - This is a repository setting, not a file: a branch ruleset for `main` with "Require a pull request before merging", "Require review from Code Owners" and the CI jobs as "Required status checks".
  - GitHub does not let authors approve their own pull requests. The ruleset therefore lists the owner (the repository admin role) in its bypass list, so the owner can merge their own pull requests.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [AGENTS.md](AGENTS.md) for the rules that coding agents and contributors follow.

## Security

Please report vulnerabilities privately, not in a public issue: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
