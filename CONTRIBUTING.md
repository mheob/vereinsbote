# Contributing to Vereinsbote

Thank you for helping. This is the guide for everyone who works on the code, the tests, the docs or the releases of Vereinsbote. [README.md](README.md) is the short introduction, the docs website ([vereinsbote.de](https://vereinsbote.de), sources in `apps/docs`) holds the guides for operators and the handbook for volunteers, and [AGENTS.md](AGENTS.md) holds the rules for code in brief (for coding agents and humans alike). Detail per area of the code is in `docs/agents/` (see [Where to look](#where-to-look)).

## Contents

- [Prerequisites](#prerequisites)
- [Local development](#local-development)
- [Development workflow](#development-workflow)
- [Tests](#tests)
- [Builds and the Cloudflare smoke test](#builds-and-the-cloudflare-smoke-test)
- [Sample mails and the Mailpit relay](#sample-mails-and-the-mailpit-relay)
- [Docs website](#docs-website)
- [Commit style](#commit-style)
- [Pull requests and merging](#pull-requests-and-merging)
- [CI](#ci)
- [Security scanning](#security-scanning)
- [Supply-chain security](#supply-chain-security)
- [Releases](#releases)
- [Code conventions](#code-conventions)
- [Where to look](#where-to-look)
- [Reporting a vulnerability](#reporting-a-vulnerability)
- [Keeping the docs current](#keeping-the-docs-current)

## Prerequisites

- Node.js 26 (`.node-version`)
- pnpm 12 (`packageManager` in `package.json`)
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
- `apps/web/.env.example` lists every environment variable with a comment, and `apps/web/src/server/env.ts` validates them at startup. What each one does on which platform is on the docs website: [Environment variables](https://vereinsbote.de/en/install/environment-variables/) (source: `apps/docs/src/content/docs/en/install/environment-variables.md`).
- `pnpm install` also installs the Git hooks (`.vite-hooks/`) through `vp config`.
- To try a change of `APP_SECRET` locally, run `vp run --filter web secrets:rekey` with `DATABASE_URL`, `APP_SECRET` (the new secret) and `APP_SECRET_PREVIOUS` (the old one) set; the steps are on the docs website, "Security".

### The repository

A pnpm workspace:

- `apps/web`: the app (TanStack Start, React, React Aria Components, Tailwind v4, Drizzle, Better Auth, zod).
- `apps/docs`: the docs website (Astro with Starlight), see [Docs website](#docs-website).
- `packages/`: internal packages. `packages/privacy` holds the privacy templates, plain TypeScript without a build step.
- `scripts/`: the repository tooling (catalog check, Vite+ check, the release branch script) with its tests.

`vp test` runs the tests of all of them. The architecture in brief is on the docs website, [Architecture](https://vereinsbote.de/en/developers/architecture/).

### Commands

| Task | Command |
| --- | --- |
| Format, lint, types | `vp check` (`vp check --fix` fixes what it can) |
| All unit tests | `vp test` |
| One test file | `vp test run apps/web/src/i18n/translate.test.ts` |
| Catalog, Vite+ versions, dependency advisories | `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cve` |
| Generate a migration | `vp run --filter web db:generate` |
| Commit (czg) | `pnpm commit` |
| Add a changeset | `pnpm changeset` (`pnpm changeset --empty` for a change without a user-facing effect) |

More commands (PostgreSQL and S3 tests, snapshots, E2E, the smoke test, screenshots, fake providers, coverage) are in `docs/agents/commands.md` and in the sections below.

## Development workflow

1. Find or open the issue for the work (in English), then create a branch from `main`.
2. Write the failing test first (TDD), then the code. See [Tests](#tests).
3. Run `vp check` (format, lint, types; it must report 0 errors and 0 warnings) and `vp test`. After a dependency change also run `pnpm check:catalog`, `pnpm check:vite-plus` and `pnpm cve` (the `pre-push` hook and CI run the last one too).
4. For pages and flows, run the end-to-end tests: `vp run --filter web e2e`. They run the axe check in light and dark mode; look at a changed page yourself in both (the theme menu in the top bar) and with the sidebar collapsed. Colours, radii and shadows come only from the tokens in `apps/web/src/styles.css`, the building blocks from `apps/web/src/components/ui/` (see [docs/agents/frontend.md](docs/agents/frontend.md), „Design system“).
5. For a user-facing change, add a changeset: `pnpm changeset`, pick `web`, choose the bump (`patch` for a fix, `minor` for a feature, `major` for a breaking change) and write the changelog text in English. Commit the file in `.changeset/` with the change. Docs, tests, CI and dependency updates need none; for them `pnpm changeset --empty` satisfies the `pre-push` hook. The `pre-push` hook runs `pnpm exec changeset status --since=origin/main` (skipped when `CI` is set) and refuses a push of changed packages without a changeset.
6. A change to behavior, settings or flows updates the docs website (`apps/docs/src/content/docs/`) in the same pull request, in German and in English. See [Docs website](#docs-website).
7. Commit and open a pull request. See [Commit style](#commit-style) and [Pull requests and merging](#pull-requests-and-merging).

## Tests

Test data is always invented: made-up names, addresses at `example.org` (or a `.test` or `.example` domain). Never commit a club's real export, not even a shortened one. Import files for tests are built in the test, XLSX files with `write-excel-file` and CSV files as text, so the repository holds no binary fixtures. Dates that must fall on a given day (a birthday today for a date rule) are computed from today in the club's zone (`today('Europe/Berlin')` of `@internationalized/date`), never the machine's local date, and chosen so they exist on every day of the year (40 years back keeps a 29 February, 30 years back does not). **Never use real mail accounts or credentials in tests or in development**, and never put them in the repository.

### Unit tests

- They sit next to the code (`*.test.ts`, `*.test.tsx`) and import from `vite-plus/test`.
- Database tests use PGlite through `createTestDb()`, called inside the test; it closes the database when the test ends.
- Tests that need real PostgreSQL concurrency (`*.postgres.test.ts`) run only when `TEST_POSTGRES_URL` is set; otherwise `vp test` counts them as skipped, and `vp test --reporter=verbose` shows why (the reason is in the test's title). With the dev services running: `TEST_POSTGRES_URL=postgres://vereinsbote:vereinsbote@localhost:5432/vereinsbote vp test`. Each such test creates a database of its own and drops it again. CI sets the variable.
- The S3 storage test (`s3.seaweedfs.test.ts`) runs only when `TEST_S3_URL` is set, like the PostgreSQL tests: `TEST_S3_URL=http://vereinsbote:vereinsbote-dev-secret@localhost:8333/vereinsbote vp test` (user, secret, host and bucket of the SeaweedFS in `compose.dev.yml`; CI sets it).
- Mail snapshots (`apps/web/src/mail/render/__snapshots__`) pin the HTML of the standard layout, the mail every club sends. Update them only on purpose after a deliberate change of the layout, with `vp test -u`, and read the diff before you commit.
- The XSS and bypass corpus of the HTML import (`apps/web/src/server/html-import/*.test.ts`, `bypass.test.ts`) only grows. It covers `{{unsubscribe.url}}` too: allowed only as the whole `href` of a link, refused with anything before or after it or with a fallback, in `src`, in CSS, in another attribute, in the title and in an Outlook conditional comment. A new bypass found gets its vector as a test first; never remove or loosen a case to make a change pass.
- Coverage: `vp test --coverage` (report `coverage/lcov.info`). See [Security scanning](#security-scanning) for what counts.
- More on PGlite, timeouts and the test helpers: [docs/agents/testing.md](docs/agents/testing.md).

### End-to-end tests

```sh
docker compose -f docker/compose.dev.yml up -d
pnpm --filter web exec playwright install chromium   # once
vp run --filter web e2e
```

Playwright builds the Node output and starts it on port 3100 with fixed test values (`apps/web/e2e/env.ts`). The values in that file replace the shell's, so your own `MS_LOGIN_*` or `HEARTBEAT_URL` do not leak into the run. Every run empties the database `vereinsbote_e2e` and the Mailpit inbox, so the development database `vereinsbote` stays untouched.

`compose.dev.yml` creates `vereinsbote_e2e` when its volume is new. If an older volume lacks it, create it:

```sh
docker compose -f docker/compose.dev.yml exec postgres createdb --username=vereinsbote vereinsbote_e2e
```

**Projects.** Each test file (`*.e2e.ts` in `apps/web/e2e/`) is a Playwright project of its own in `apps/web/playwright.config.ts`. A new file needs a project entry, with `dependencies` when it builds on another file's data; a file without one does not run. The projects run in this order, each on the data of the ones before it:

| Project | Depends on | Covers |
| --- | --- | --- |
| `fundament` | none | setup, sign-in, users and areas; its last test signs the admin in by link and saves the session |
| `contacts` | `fundament` | imports, contact pages and contact settings |
| `design` | `fundament` | the brand page with its preview and image upload, the sample mails (see [Sample mails](#sample-mails-and-the-mailpit-relay)) |
| `templates` | `contacts`, `design` | templates, the block editor, the preview, the image library, the HTML import, global layouts |
| `sending` | `templates` | a Graph connection, senders, the system sender, occasions and manual sending, unsubscribe, bounces, invitations with an `.ics` file; its first test sets the system sender, so every later mail goes through the fake provider |
| `automatic` | `sending` | date rules, birthday occasion, the tick, the notice address, stopping and releasing a coming mail, the admins' operations section of the start page |
| `invoices` | `automatic` | invoice and credit note occasions, a compressed ZUGFeRD PDF read under the real CSP, the partner suggestion, the invoice e-mail |
| `privacy` | `invoices` | retention periods, the privacy templates and their print, orphaned entries, the contact export, Sentry as a processor |
| `monitoring` | `privacy` | an unexpected failure reaches the fake Sentry, the browser reporter, `POST /api/errors`; the last test scans every envelope of the whole run for personal data |

The details of every project are in [docs/agents/testing.md](docs/agents/testing.md).

**Rules for E2E files:**

- Import `test` from `apps/web/e2e/helpers/test.ts`, never from `@playwright/test`. It watches every browser context of the run (the `page` fixture's and those a test or a `beforeAll` opens with `browser.newContext()`) and fails the test during which a page reported a Content Security Policy violation. A report reaches the test through a Playwright binding, a moment after the page saw the violation; a test that provokes one on purpose waits for it with `cspViolationsReported(page)` before it goes on or closes the page.
- Open a signed-in user's page that the test acts on with `openPage` and reload it with `reloadPage` (`apps/web/e2e/helpers/open-page.ts`), never with a bare `page.goto`: they wait until the button „Benutzermenü“ is enabled and the browser is idle, since a click while React hydrates the page or rebuilds a table right after can get lost.
- Later projects open the admin's pages with `newAdminContext` (`apps/web/e2e/helpers/admin-session.ts`), the session `fundament` saved, not with a new sign-in: the server sends one sign-in link per address and minute, and ten per day. `sending` saves Eva's session the same way (`saveUserSession`, `newUserContext`) for `automatic` and `invoices`. Another user signs in with `signIn` (`apps/web/e2e/helpers/sign-in.ts`), which follows the link to the confirmation page and presses „Anmelden“.
- `runTick` (`apps/web/e2e/helpers/tick.ts`) runs a tick by hand (`POST /api/tick` with the `CRON_SECRET`), because `TICK_INTERVAL_MS` keeps the server from ticking on its own; the date rules make their waves in it. A test that checks the mails a tick sends counts them by subject: on a Sunday from 08:00 every tick may also send the Sunday preview to the responsibles of an area.
- `messagesTo` and `messageDetails` (`apps/web/e2e/helpers/mailpit.ts`) read a sent mail's attachments and unsubscribe headers in Mailpit, `attachmentText` the content of an attachment (the `.ics` of an event), and `addNdr` (`apps/web/e2e/helpers/providers.ts`) puts a bounce report into the fake Graph inbox.
- `invoices` builds its PDFs and XMLs in the test (`@/components/invoices/read/testing`); never commit a binary fixture.
- Every new page gets an axe check.

**Fake providers.** `vp run --filter web dev:providers` starts a stand-in for Microsoft Graph, Resend and Sentry on port 3200 (`apps/web/e2e/fakes/providers.ts`). Playwright starts it itself; you can start it for the dev server too. Set `DEV_PROVIDERS_URL=http://localhost:3200` (with an `http://localhost` `APP_URL`; the app refuses the variable on any other host, on Cloudflare and on Vercel) and create a Graph or Resend connection with any tenant, client ID and secret: the fake takes every secret except `wrong-secret`, which it answers with 401 (a way to see a disturbed connection). Accepted mail goes to Mailpit through `localhost:1025`. The restriction test of a Graph sender reads a mailbox that is not a sender mailbox and so answers „restricted“; `readable@verein.test` answers „readable“ (the warning). The tests steer it through `/__control/` (`apps/web/e2e/helpers/providers.ts`): which sender inboxes are readable, a bounce report in an inbox (`addNdr`), a signed Resend webhook to the app (`sendResendWebhook`) and the list of accepted Resend mails with their ids (`resendMails`). It passes Graph attachments on to Mailpit, not those of Resend. As Sentry it takes error reports at `POST /sentry/api/<id>/envelope/` (answer `200 {}`) and keeps them for `sentryEnvelopes()`; with `SENTRY_DSN=http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1` the app reports to it (a local DSN needs an `http://localhost` `APP_URL`).

## Builds and the Cloudflare smoke test

Each target has its build: `vp run --filter web build:node`, `build:vercel` and `build:cloudflare`. Their output, when each applies the migrations and the platform details are in [docs/agents/server-platform.md](docs/agents/server-platform.md). Installing and updating an instance on Vercel, Cloudflare Workers or Docker, the image storage per platform and the smoke test before the first deploy are in the [installation guide](https://vereinsbote.de/en/install/overview/) on the docs website (source: `apps/docs/src/content/docs/en/install/`).

### Local smoke test of the Cloudflare build

The built Worker runs locally in workerd (`wrangler dev`) against the development PostgreSQL. The Worker's Neon driver speaks WebSocket, so Neon's own proxy (`wsproxy`, a service of `compose.dev.yml` behind the profile `cloudflare`) passes its connections on to PostgreSQL. `DEV_NEON_WS_PROXY` makes the driver use it, without TLS; the app accepts it only with an `http://localhost` `APP_URL`. The fake providers play Sentry, so the Worker's error reports can be checked too. The CI job `cloudflare-smoke` runs the same steps (see [CI](#ci)).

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
- `/login` renders; `/setup` with the `SETUP_TOKEN` creates the first admin and leads to `/admin/users` (a POST server function, a transaction and a session on workerd); „Abmelden“ in the user menu of the top bar leads back to `/login`.
- An unknown `/media/<id>.png` answers `404`.
- The cron handler: a `POST` of `{"cron":"*/15 * * * *"}` to `/cdn-cgi/local/explorer/api/local/scheduled?worker=vereinsbote` answers `"outcome":"ok"`. (`wrangler dev --test-scheduled` and `/__scheduled` do not reach this build: its generated config sets `no_bundle`, so wrangler injects no test middleware.)
- A `TypeError` thrown on `/login` reaches the fake Sentry through `/api/errors` as an event with `runtime: 'browser'` and the route `/login`, without its message.

The suite runs once per database and per start of `wrangler dev`: its setup creates the first admin, and the Worker reports the same error once an hour per isolate. To run it again, stop `wrangler dev`, drop and create the database, migrate and start `wrangler dev` again.

After the suite, the CI job also checks a failing cron run. By hand: `docker compose -f docker/compose.dev.yml --profile cloudflare stop wsproxy`, then the cron `POST` above answers an outcome other than `ok`, and `curl -s localhost:3200/__control/sentry/envelopes` holds an event with the source `scheduled tick failed` and `runtime: 'cloudflare'`, without the database URL.

Still by hand, on a fresh database (the suite signs its admin out, and the Worker sends no sign-in link without a system sender):

- `/media` from the local R2 (the generated config keeps the `MEDIA_BUCKET` binding, and `wrangler dev` simulates the bucket on disk): `/setup` signs the first admin in; upload a logo on `/admin/brand` and save, then `curl -s -o /dev/null -D - localhost:8787/media/<id>.png` (the address is the `src` of the logo in the preview) answers `200` with `Content-Type: image/png`, `Cache-Control: public, max-age=86400` and `Content-Security-Policy: default-src 'none'; sandbox`.
- After a cron run, an expired row in `verification` is gone.

Afterwards: stop `wrangler dev` and the fake providers, drop the database (`dropdb --username=vereinsbote vereinsbote_smoke` in the `postgres` container) and run `docker compose -f docker/compose.dev.yml --profile cloudflare stop wsproxy`. This covers the Worker's code paths, not Cloudflare's network, Hyperdrive or Neon itself; see the checklist in the installation guide.

## Sample mails and the Mailpit relay

`vp run --filter web mail:sample` sends four sample mails (the standard layout with all blocks to a woman informally; the formal form to a company; two columns; the full CD with logos and icon links) with invented data to `sample@example.org` through `DEV_SMTP_URL`, so they land in Mailpit (<http://localhost:8025>). It reads `DEV_SMTP_URL` (required) and `APP_URL` from the environment (load `apps/web/.env` as shown above). Real mailboxes cannot reach `localhost`, so every image goes along as an inline attachment (`cid:`); the photo is generated on the fly. How the mail code works: [docs/agents/mail-templates.md](docs/agents/mail-templates.md).

For a look in real mail clients, Mailpit can release (relay) a mail to your own mailbox:

```sh
cp docker/mailpit-relay.example.yaml docker/mailpit-relay.yaml   # fill in your SMTP account
docker compose -f docker/compose.dev.yml -f docker/compose.relay.yml up -d mailpit
vp run --filter web mail:sample
```

Then open a mail in Mailpit, press "Release" and enter the address of a mailbox of your own. **`docker/mailpit-relay.yaml` holds the credentials of an SMTP account: it is in `.gitignore` and must never be committed.** Only `docker/mailpit-relay.example.yaml`, with placeholder values, is in the repository. Before a release that touches the layout, look at the four mails in Outlook (classic and new), Gmail (web and app), Apple Mail and the iOS mail app. The E2E tests (project `design`) already check them with Mailpit's HTML check (at least 80 % supported) and with axe, but only real clients show how they look.

## Docs website

The website [vereinsbote.de](https://vereinsbote.de) lives in `apps/docs`: Astro with Starlight, static, German at `/` and English at `/en/`, search with Pagefind in the browser, no cookies and nothing from other origins. Cloudflare Workers Builds deploys it as the Worker `vereinsbote-docs` (static assets only); until 1.0.0 it shows `main`, from then on the branch `release`.

```sh
vp run --filter docs dev            # http://localhost:4321 (no search: Pagefind indexes only the build)
vp run --filter docs build          # apps/docs/dist; checks the internal links and writes _headers
vp run --filter docs preview        # the build under wrangler dev on :4321, with the headers as on Cloudflare
vp run --filter web docs:check      # builds, starts the preview and checks it with Playwright and axe
```

- Every page exists in German (`apps/docs/src/content/docs/<slug>.md(x)`) and English (`…/docs/en/<slug>.md(x)`) under the same English slug; `vp test` fails on a missing one.
- A change to behavior, settings or flows updates the website in the same pull request. Facts of providers come from their own pages, with a „Quellen“ or "Sources" section that names the day each was read.
- The handbook's screenshots come from the app (`vp run --filter web screenshots`, see [Releases](#releases)).
- Checks, headers and CSP, sources of provider facts and deployment: [docs/agents/docs-website.md](docs/agents/docs-website.md).

## Commit style

Run `pnpm commit` (czg) for a Conventional Commit. The `commit-msg` hook checks it with commitlint (`@mheob/commitlint-config`):

- lowercase type, optional scope
- description at most 50 characters, starting lowercase, no period at the end
- header at most 72 characters

The `pre-commit` hook runs `vp staged`, which fixes and checks the staged files. The `pre-push` hook runs `pnpm exec changeset status --since=origin/main` (it refuses a push of changed packages without a changeset) and `pnpm cve` (it refuses a push while the lockfile has a high or critical advisory); both are skipped in CI. Never skip the hooks.

If `.git/gitbutler` exists, GitButler manages the checkout: commit with the `but` CLI, not with `git add` or `git commit`.

## Pull requests and merging

- Every pull request needs an issue that exists before it and that its description closes. If there is none, open it first, in English; if you are unsure whether one is needed, ask the maintainer. A brainstorming, a design spec or a plan that yields a sensible unit of work gets an issue too.
- Give issues and pull requests the labels that fit them. `gh label list` shows the set. If none fits and a new one would help in more than one case, create it.
- Issues live on the maintainer's project board; the ticket goes to "In Progress" when work on it starts.
- The PR title follows Conventional Commits. [Kodiak](https://kodiakhq.com) squash-merges as soon as all checks are green, with the PR title and description as the commit message, then deletes the branch. So put closing keywords such as `Closes #123` in the description, not only in individual commits. Kodiak's configuration is shared by all repositories and lives in `mheob/.github`; this repository has none of its own.
- CI must pass (see [CI](#ci)). A change to the Worker entry, the platform code or a flow the smoke test covers can also be checked locally ([Cloudflare smoke test](#local-smoke-test-of-the-cloudflare-build)).
- SonarQube Cloud (quality gate, coverage) and Snyk (dependency check) comment on the pull request. Fix what they report in the code or the dependency (see [Security scanning](#security-scanning)).
- A code owner (`.github/CODEOWNERS`) must approve. That is a repository setting, not a file: a branch ruleset for `main` with "Require a pull request before merging", "Require review from Code Owners" and the CI jobs as "Required status checks". GitHub does not let authors approve their own pull requests, so the ruleset lists the owner (the repository admin role) in its bypass list; the owner's own pull requests bypass the review.
- Major dependency updates carry the label `major ⚠️`. Kodiak does not merge them; they are reviewed and merged by hand.
- **Private vulnerability reporting** must be switched on in the repository settings (the "Private vulnerability reporting" switch on the security settings page, called "Advanced Security" or "Code security" depending on the GitHub plan). Without it the Security tab offers no "Report a vulnerability" button, and `SECURITY.md` points nowhere.

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A branch with a pull request is checked once, by the pull request run; a push run beside it would check the same commit twice. A branch without a pull request is not checked (the `pre-push` hook is its check).

A change that is only documentation skips the tests, the builds and the browser checks. Documentation is Markdown at the root and in `docs/`, `.changeset/` and `.github/`; Markdown below `apps/` and `packages/` counts as code, since the docs website and tests read it. The job `changes` decides (`.github/scripts/changed-code.sh`, tested by `scripts/changed-code.test.ts`), and in doubt everything runs. `check` always runs in full. The workflow is never left out as a whole, because a required check that is not reported blocks the merge: `docker`, `e2e`, `docs` and `cloudflare-smoke` are skipped as jobs, `test` and `build` skip their steps (`test` still runs the SonarQube Cloud scan on a pull request).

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
  - `sonar-project.properties` holds the organization `mheob`, the project key `mheob_vereinsbote` and the paths: `sonar.sources` (the app, the docs website, the workspace packages and the repository tooling) and `sonar.tests` with `sonar.test.inclusions` (the unit, E2E, smoke, docs and screenshot test files, which `sonar.exclusions` keeps out of the sources). Everything else (`docs/`, `docker/`, `.github/`, `.changeset/` …) is not analyzed.
  - The file sets `sonar.scanner.autoconfig.enabled=false`. The scanner's automatic configuration is a beta a project opts into in SonarQube Cloud (Administration, General settings, General, Miscellaneous). With it on, the scanner ignores `sonar.sources`, `sonar.tests` and `sonar.test.inclusions`, analyzes the whole repository and applies `sonar.exclusions` to the tests too, and the log warns that these properties "have no effect". The value in the file wins over the project setting; the owner can switch the setting off as well.
  - The `test` job runs `vp test --coverage` (provider v8, report `coverage/lcov.info`, configured in the root `vite.config.ts`) and then the scan action. The scan runs on pushes to `main` and on pull requests of this repository, not on forks (they get no secrets).
  - The quality gate asks for 80 % coverage on new code. It counts the unit tests only, so `sonar.coverage.exclusions` leaves out the code that runs only inside the framework or a runtime and is tested end to end instead: routes, React components (`*.tsx`), server functions (thin wrappers around the tested `server/` modules), the router, the Node and Workers entry points, the migration CLIs and the sample mail CLI (`sample-cli.ts`). Plain modules next to them (hooks, helpers) still count, so new logic belongs in a plain module with unit tests. The test files themselves are excluded from the sources.
  - A Sonar finding that is a false positive is marked as such in SonarQube Cloud with a short reason, not silenced in the code.
  - `sonar.cpd.exclusions` leaves the two dictionaries `i18n/de.ts` and `i18n/en.ts` out of the duplication check: they share their key structure by design.
  - Setup by the owner: in SonarQube Cloud import `mheob/vereinsbote` into the organization `mheob` (it gets the key `mheob_vereinsbote`), switch Automatic Analysis off in the project's administration (Analysis Method), leave "Enable automatic configuration" off (General settings, General, Miscellaneous), create a token (My Account, Security) and add it as the repository secret `SONAR_TOKEN`. Optionally add the SonarQube Cloud check to the `main` ruleset as a required status check.
  - `@vitest/coverage-v8` must have the version of Vitest that Vite+ bundles. It is part of the `vite-plus toolchain` Renovate group and of `pnpm check:vite-plus`.
- **Snyk** checks the pull requests through its GitHub integration; there is no Snyk CLI or token in CI.
  - Setup by the owner: import the repository in Snyk. Its PR check then reports new vulnerabilities in the lockfile.
  - `.snyk` is the policy file, one next to each manifest Snyk tests (the root `.snyk` for `package.json`, `apps/web/.snyk` for `apps/web/package.json`). Ignore only a finding that no released version fixes, with a reason and an expiry date, so it gets reviewed again. Otherwise update the dependency.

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
  - Exceptions are listed in the file with their reasons. Do not weaken these settings.
  - `overrides` lift vulnerable transitive versions: drizzle-kit's loader (`@esbuild-kit/core-utils`) pins esbuild 0.18, which has a dev server advisory (fixed in 0.25), and drizzle-kit itself asks for esbuild 0.25, which Snyk rates critical (insecure binary download in `installFromNPM`, fixed in 0.28.1). Both scoped overrides resolve that esbuild to the catalog version. wrangler, its miniflare and `@cloudflare/workers-utils` pin undici 8.13.1, which skips certificate checks (fixed in 8.14.1); an override lifts every undici 8. miniflare and `@cloudflare/vite-plugin` pin ws 8.23.1, which a remote peer can crash (fixed in 8.23.2); an override lifts every ws 8. `@react-email/render` reaches domutils 3 through html-to-text and htmlparser2, which has denial-of-service flaws fixed only in domutils 4; htmlparser2 merely re-exports domutils and the mail render never calls it, so a scoped override lifts htmlparser2's domutils to 4. svgo (through astro, the docs website's build only) reaches css-what 7, itself and through css-select 6, which can overflow the stack on nested selectors (fixed in 8.1.0), and domutils 3 through css-select 6, with the same flaws as above; both only became ESM-only in the fixed major. Scoped overrides lift css-what and that domutils. Drop them once svgo takes the fixed versions (#135). `vite` and `vitest` follow the catalog as well (Vite+).
- **Dependencies:** every external dependency is `"catalog:"` in `package.json` (a workspace package `"workspace:*"`), and versions live only in `pnpm-workspace.yaml`. Always use the newest stable version; an older one needs a proven reason as a comment at the catalog entry. After a change run `pnpm check:catalog` and `pnpm check:vite-plus`.

### Keeping the pins current with Renovate

The [Renovate GitHub App](https://github.com/apps/renovate) must be installed for the repository. It reads `.github/renovate.json`, which extends `github>mheob/renovate-config`. Do not add a `renovate.json` at the root (the onboarding pull request creates one): Renovate reads it first and would ignore the rules in `.github/renovate.json`.

- That preset includes `config:best-practices`, which sets and updates the SHA pins of the actions and the digests of the images.
- Renovate also updates the versions in the pnpm catalog, `packageManager` and `.node-version`.
- Updates come once a week, with non-major updates grouped.

Rules of this repository in `.github/renovate.json`:

- `vite-plus`, its core (`vite` in the catalog), `vitest` and `@vitest/coverage-v8` come together in one pull request. `pnpm check:vite-plus` (`scripts/check-vite-plus-versions.ts`) fails CI when the installed versions differ from what `vite-plus` declares.
- `oxfmt` and `oxlint` get no updates of their own. They follow the versions that ship with Vite+.
- `nitro` (a new one can break a platform build in ways no required check notices) waits for approval on the Dependency Dashboard and gets a pull request of its own.

## Releases

Versions, the changelog, git tags and GitHub Releases come from [Changesets](https://github.com/changesets/changesets) (`.changeset/`). Only the app (`apps/web`, package `web`) is versioned; the root package is not, and the packages in `packages/` have no version: they ship inside the app, so a changeset names `web`. Nothing is published to npm (`access: restricted`). What clubs see of this is on the docs website, [Releases](https://vereinsbote.de/en/developers/releases/).

Do not edit the version or the changelog by hand and never run `changeset version` in a branch.

- **Changesets:** a pull request with a user-facing change carries a Markdown file in `.changeset/` (`pnpm changeset`) that names the bump (`patch`, `minor`, `major`) and the changelog text. Dependency updates and other changes without a user-facing effect need none; nothing in CI requires one.
- **Release pull request:** on every push to `main` that touches `.changeset/`, `apps/`, `packages/`, `pnpm-lock.yaml` or the workflow, `.github/workflows/release.yml` runs [`changesets/action`](https://github.com/changesets/action). With changesets present it opens or updates the pull request "chore(release): version packages". It runs `pnpm run version-packages` (`changeset version`, which raises the version in `apps/web/package.json`, writes `apps/web/CHANGELOG.md` through `@mheob/changeset-changelog` and deletes the used changesets).
- **Release:** merging that pull request leaves no changesets, so the next run executes `pnpm run release` (`changeset git-tag`: a git tag `web@<version>` for the new version), pushes the tag and creates the GitHub Release from the changelog entry.
- **Screenshots before a release:** the handbook's images come from the app. Before every release, with the dev services running (`docker compose -f docker/compose.dev.yml up -d`), run `vp run --filter web screenshots`: the whole E2E flow, then the pages listed in `apps/web/e2e/screenshots/shots.ts`, in German and English, into `apps/docs/src/assets/screenshots/`. Look at the changed images: dates and times in them, and the smoothing of some edges, change with every run. Commit the images whose content changed, with a pull request, so the handbook shows the version that is released. The run is not part of CI. Do this before the code owner approves the release pull request.
- **First release:** a `major` changeset turns `0.0.0` into `1.0.0` (it comes with the last pull request of sub-plan 8).
- **The code owner's approval is the release gate.**
  - The version pull request is opened by the GitHub App `mheob-helper` (author `mheob-helper[bot]`), so it needs the approval of a code owner before Kodiak merges it. That approval is the deliberate release step. The app must not be on the bypass list of the `main` ruleset.
  - The branch ruleset for `main` must have "Require review from Code Owners" and either "Dismiss stale pull request approvals when new commits are pushed" or "Require approval of the most recent reviewable push", because Changesets keeps pushing to the open version pull request: an approval must not carry over to commits the owner has not seen.
  - The owner's own pull requests bypass the review. That is why the release pull request must never be opened with the owner's token.
- **Release app:** the workflow creates a short-lived installation token of the GitHub App `mheob-helper` with [`actions/create-github-app-token`](https://github.com/actions/create-github-app-token), limited to `contents: write` and `pull-requests: write` and revoked when the job ends. A `GITHUB_TOKEN` would not trigger CI on the release pull request. Its commits and tags carry the app's bot user (`mheob-helper[bot]`) as Git identity.
  - Setup by the owner: install the app on the repository with the repository permissions Contents, Pull requests and Workflows (read and write), then create (Settings, Secrets and variables, Actions) the variable `BOT_CLIENT_ID` (the app's client ID) and the secret `BOT_PRIVATE_KEY` (a private key of the app). Workflows is only requested by the job `release-branch` (below).
- Its `GITHUB_TOKEN` is read-only (`permissions: contents: read`) like in every other workflow; only the app token writes. The workflow is the only one with persisted checkout credentials (`changeset git-tag` checks existing tags with an authenticated `git ls-remote`); it runs only on `main`, never code from pull requests.
- **Branch `release`:** clubs deploy their fork from the branch `release` (Vercel, Cloudflare Workers Builds, Docker), so it holds only released code. Never push to it yourself. After every run of the job above, the job `release-branch` moves it to the newest tag `web@<version>`: it creates the branch at the first release and fast-forwards it after that, through the GitHub API with `force=false`, never by force.
  - It needs its own app token with `contents: write` and `workflows: write`: a fast-forward to a release that changed `.github/workflows/` is refused without `workflows`. The token is created only when there is something to move, and nothing else runs in that job (no install).
  - If `release` is ahead of the newest tag or has diverged from it (someone moved it by hand, or a tag points at an older commit), the job fails with an error that says which, and changes nothing. Move it back by hand, then run the workflow again (Actions, Release, "Run workflow"). The same repairs a failed run. The step's logic is `.github/scripts/release-branch-target.sh`; `scripts/release-branch.test.ts` runs it against throwaway repositories as part of `vp test`.
  - Setup by the owner: a branch ruleset for `release` that restricts creations, updates and deletions and blocks force pushes, with only the app `mheob-helper` on its bypass list.
  - The workflow runs only in `mheob/vereinsbote` (`if: github.repository == …`), never in a fork.

More on CI, pins and releases: [docs/agents/supply-chain-releases.md](docs/agents/supply-chain-releases.md).

## Code conventions

Everything that is code is English: identifiers, file names, URL paths, HTML ids, CSS classes, cookie names and test titles. Only visible text is translated. Imports inside `apps/web/src` use the `@/` alias, never `../`. The full rules are in [AGENTS.md](AGENTS.md), "Golden rules".

### Translations

Every visible string goes into both `apps/web/src/i18n/de.ts` and `en.ts`, with the same key. Read it with `useT()` (components) or `translate()` (server). Never hard-code UI text. The one exception are the texts of the privacy templates: they live in `packages/privacy`, in German and English side by side, because they are content for the app and the docs website, not interface; a test there keeps both languages in the same structure. Every new page also sets its document title with `pageHead` (`apps/web/src/i18n/page-title.ts`). A new code that an outbox entry can carry (a skip reason, a failure, a provider's code) needs its text `outbox.code.<code>` for the sending overview; `apps/web/src/components/sending/overview-texts.test.ts` fails without it.

### Accessibility and security

- The app meets WCAG 2.2 AA. Use React Aria Components, show errors at the field, announce changes in live regions, and add an axe check for every new page in the E2E tests.
- Forms use `PostForm`. Server functions run behind the CSRF middleware and authorize from the session, never from client input; only the public functions of the unsubscribe page authorize by the token of the link. The one-click unsubscribe POST and Resend's webhook (`/api/webhooks/resend/<connectionId>`) are route handlers outside the CSRF middleware (mail providers send no `Origin`): the one-click POST checks its token itself, the webhook the Svix signature with the connection's webhook secret.
- Keep secrets, e-mail addresses, tokens and contact data out of logs, URLs and error messages; log codes only (`errorLabel`). Log errors through the door `reportError` (a caught, unexpected error; with `SENTRY_DSN` it also sends an event without message, request or user) or `logCondition` (a known operating condition; logs only), never with `console.error` (see [docs/agents/monitoring.md](docs/agents/monitoring.md)). A library's own `console.error` is cut to labels in production builds by a guard (`monitoring/console-guard.ts`); it cannot recognize a text a library composes with data. Errors of the browser reach Sentry only through the small reporter in `components/monitoring/` and `POST /api/errors`: never add Sentry code to the client or send a message from it. Search terms and filter values go by POST. Server functions return expected refusals as results; anything they throw reaches the browser only as a generic error. Request middleware is not covered by that: what it throws reaches the browser with its message.
- On Cloudflare, never share the database or other I/O objects across requests, and keep `nodemailer` and `pg` out of that bundle. The request's database ends with the response: work after it must not use the database (the system mailer prepares a login link inside the request and only delivers it once the request's work is done). A Worker invocation has a limit of subrequests: requests to the mail providers go through the invocation's budget (`TickContext.subrequests`, `budgetedFetch` in `apps/web/src/platform/subrequests.ts`).
- Heavy browser libraries (Tiptap, `read-excel-file`, `papaparse`, `fflate`) load only by dynamic `import()` in client code; CI fails when one reaches a server bundle (see [AGENTS.md](AGENTS.md)).
- GitHub Actions are pinned by commit SHA and images by digest. Renovate maintains the pins.

## Where to look

Detail per area of the code lives in `docs/agents/`; AGENTS.md lists the files with a line each. What users see and do is in the handbook on the docs website. The areas in short:

- Brand, templates, the editor, the HTML import and the starter templates: [mail-templates.md](docs/agents/mail-templates.md) and [media.md](docs/agents/media.md). Handbook: [Design](https://vereinsbote.de/en/handbook/design/), [Templates](https://vereinsbote.de/en/handbook/templates/).
- Contacts, imports, suppressions and opt-outs: [contacts.md](docs/agents/contacts.md). Handbook: [Contacts](https://vereinsbote.de/en/handbook/contacts/), [Imports](https://vereinsbote.de/en/handbook/imports/).
- Sending (outbox, transports, senders, occasions, waves, invoices, date rules, unsubscribe and bounces, the start page): [sending.md](docs/agents/sending.md), [send-flow.md](docs/agents/send-flow.md), [occasions-waves.md](docs/agents/occasions-waves.md), [invoices.md](docs/agents/invoices.md), [date-rules.md](docs/agents/date-rules.md), [unsubscribe-bounces.md](docs/agents/unsubscribe-bounces.md) and [dashboard-overview.md](docs/agents/dashboard-overview.md). Providers: [Microsoft Entra](https://vereinsbote.de/en/providers/entra/) and [Resend](https://vereinsbote.de/en/providers/resend/). Handbook: [Occasions](https://vereinsbote.de/en/handbook/occasions/), [Date rules](https://vereinsbote.de/en/handbook/date-rules/), [Invoices](https://vereinsbote.de/en/handbook/invoices/), [Sending](https://vereinsbote.de/en/handbook/sending/).
- Operations (the start page's operations section, system mails, warning mails, health, the reverse proxy, a new `APP_SECRET`, security headers) and error monitoring: [Running it](https://vereinsbote.de/en/operations/running/), [Security](https://vereinsbote.de/en/operations/security/), [Sentry](https://vereinsbote.de/en/providers/sentry/) and [Better Stack](https://vereinsbote.de/en/providers/better-stack/) (sources in `apps/docs/src/content/docs/en/`); in code [monitoring.md](docs/agents/monitoring.md), [privacy.md](docs/agents/privacy.md), [server-platform.md](docs/agents/server-platform.md). The privacy templates for no instance in particular: [Privacy templates](https://vereinsbote.de/en/privacy/templates/) (`packages/privacy`, rendered by `apps/docs`).

The spec is `docs/superpowers/specs/2026-11-23-vereinsbote-design.md`, the roadmap and plans are in `docs/superpowers/plans/`.

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private vulnerability reporting, see [SECURITY.md](SECURITY.md).

## Keeping the docs current

A change to commands, setup, conventions, architecture or operations updates `README.md`, `AGENTS.md` and this file in the same pull request. A change to behavior, settings or flows updates the docs website in the same pull request, in both languages. Facts about development (setup, tests, CI, releases) belong here, not in the README.
