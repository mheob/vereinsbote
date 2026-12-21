# AGENTS.md

Instructions for coding agents (Claude Code, Codex and others). Humans: see [CONTRIBUTING.md](CONTRIBUTING.md) (local setup, tests, CI, releases); [README.md](README.md) is the short introduction. Installing and running an instance: the docs website ([vereinsbote.de](https://vereinsbote.de), sources in `apps/docs`). Detail per area lives in `docs/agents/`: read its file (see "Where to look") before you touch the area.

## Project

Vereinsbote is an open-source web app a club uses to send e-mails to its members and partners. The interface is German (default) and English. One instance serves one club, and it runs on Vercel, Cloudflare Workers or Node/Docker. The docs website `vereinsbote.de` (German and English) lives in `apps/docs`.

- Spec: `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (a sub-plan's design next to it wins where it differs). Roadmap and plans: `docs/superpowers/plans/` (`…-00-fahrplan.md` is the roadmap).
- Domain terms are German in the spec and English in the code (glossary: `docs/agents/domain.md`). Access levels are cumulative (`read` < `edit` < `send`); the admin role gives no area access; there are no passwords and no self-registration (admins invite users).

## Stack and toolchain

- **Vite+ is the only toolchain** (`vp`). Configure only in `vite.config.ts` (root: `fmt`, `lint`, `staged`, `test`; the app's plugins in `apps/web/vite.config.ts`). Do not add `vitest.config.ts`, `oxlint.config.ts`, `.oxlintrc.json`, `.oxfmtrc.json`, Husky or lefthook. Tests import from `vite-plus/test`, Vite APIs from `vite-plus`.
- **pnpm 12**, `catalogMode: strict`: every external dependency is `"catalog:"`, versions live only in the catalog. After touching dependencies run `pnpm check:catalog` and `pnpm check:vite-plus`.
- **Always the newest stable version** of Node (26), pnpm, TypeScript, every dependency and image; an older one needs a proven reason as a comment at the catalog entry.
- A library must not need Node modules the browser or Workers lack (`nodemailer`, `pg` are the Node-only exceptions) nor `eval` or `new Function` (no `unsafe-eval` in the CSP; zod runs `jitless`).
- App in `apps/web`: TanStack Start, React, React Aria Components, Tailwind v4, Drizzle, Better Auth, zod.
- Docs website in `apps/docs` (package `docs`, private, no version): Astro with Starlight, static, German at `/` and English at `/en/`, served by a Cloudflare Worker with static assets only.
- Workspace packages in `packages/`: `@vereinsbote/privacy` (the privacy templates for the app and the docs website: record of processing, processors, known limits). Plain TypeScript without runtime dependencies and without a build step (`exports` points at `src/index.ts`); the app takes it as `workspace:*`. Its facts come from the providers' own pages and, for the Vereinsbote's own setup (the R2 binding, the Blob and Neon regions it recommends), from the repository; `packages/privacy/src/sources.md` lists each with its source and the day the pages were read.

## Commands

Run them from the repository root.

| Task | Command |
| --- | --- |
| Install (also installs the Git hooks) | `pnpm install` |
| Dev services (PostgreSQL, Mailpit) | `docker compose -f docker/compose.dev.yml up -d` |
| Migrate the dev database | `vp run --filter web db:migrate` (needs `apps/web/.env` loaded, see CONTRIBUTING.md) |
| Dev server, http://localhost:3000 | `vp dev` |
| Change `APP_SECRET`: seal the stored credentials under the new secret (the old one is `APP_SECRET_PREVIOUS`; it also keeps old unsubscribe links working) | `vp run --filter web secrets:rekey` (needs `DATABASE_URL`, `APP_SECRET`, `APP_SECRET_PREVIOUS`; docs website, "Security") |
| Format, lint, types | `vp check` (`vp check --fix` fixes what it can) |
| All unit tests | `vp test` |
| One test file | `vp test run apps/web/src/i18n/translate.test.ts` |
| Catalog and Vite+ version checks | `pnpm check:catalog`, `pnpm check:vite-plus` |
| Dependency advisories | `pnpm cve` |
| Build per target | `vp run --filter web build:node`, `build:vercel`, `build:cloudflare` |
| Docs website: dev server (http://localhost:4321), build | `vp run --filter docs dev`, `vp run --filter docs build` |
| Check the built docs website (axe, CSP, headers) | `vp run --filter web docs:check` |
| Generate a migration | `vp run --filter web db:generate` |
| Commit (czg) | `pnpm commit` |
| Add a changeset | `pnpm changeset` (`pnpm changeset --empty` for a change without a user-facing effect) |

More commands (PostgreSQL and S3 tests, snapshots, E2E, the Cloudflare smoke test, the screenshots of the handbook, fake providers, coverage): `docs/agents/commands.md`.

A change is done when `vp check` reports 0 errors and 0 warnings and `vp test` passes. Changes to pages or flows also run the E2E tests.

## Golden rules

- **Everything that is code is English:** identifiers, file names, URL paths, HTML ids, CSS classes, cookie names, test titles. Only visible text is translated.
- Imports in `apps/web/src` use `@/`, never `../`. UI text lives only in `i18n/de.ts` and `i18n/en.ts` (every key in both; `useT()`, `translate()`); the one exception: the texts of the privacy templates in `packages/privacy`, which are content for the app and the website. Paths from `paths.ts`.
- WCAG 2.2 AA: React Aria Components, errors at the field, an axe check per page in E2E (light and dark). Forms use `PostForm` and `SubmitButton`.
- **Look:** colours, radii and shadows only from the tokens in `styles.css` (`bg-surface`, `text-fg-muted`, `border-line`, never a palette class like `bg-blue-600`; the palette guard test fails on one); pages from the building blocks in `components/ui/` (`Page`, `PageHeader`, `Card`, `buttonClass`, `Badge`, `Notice`, `EmptyState`, `Switch`, `Checkbox`). Details: `docs/agents/frontend.md`, „Design system“.
- **Typed text refuses control characters** (NUL, tab, line breaks, escape, DEL; PostgreSQL rejects NUL with `22021`) at its field: the rule lives in `apps/web/src/validation/text.ts` (`hasControlCharacter`, the zod schemas `lineText` and `multilineText`, `searchText` for a search term, which drops them instead). A new text field uses it in the check that gives its field error; text that reaches a query unchecked is a bug.
- Server functions validate with zod, authorize from `requireRequestPrincipal` and return expected refusals as results, never thrown. Search terms and filter values go by POST, never into a URL.
- **No secrets, e-mail addresses or tokens** in logs, URLs, error messages or error events; log codes only (`errorLabel`). Errors are logged only through the door in `apps/web/src/server/monitoring/report.ts`, never with `console.error`: `reportError` for a caught, unexpected error (it logs and, with `SENTRY_DSN`, sends a message-free event), `logCondition` for a known operating condition (it logs only). A library's own `console.error` is cut to labels in production builds by the guard in `monitoring/console-guard.ts` (a text with data it cannot recognize). Credentials only through `encryptSecret` with its associated data; the app stores no OAuth tokens of Microsoft (hooks in `auth.ts` null them).
- Contact data leaves the server only filtered by `loadContactAccess` (never call it inside a transaction). Addresses go through `normalizeEmail`, "today" is `todayInClubZone`.
- One door per thing: mail to a provider only through a `Transport` (`openSenderTransport`), HTML only through `importHtml`, templates through `saveTemplate`, images through `storeImage`, attachments through `storeAttachment`. An `uncertain` outbox entry is never resent automatically.
- Cloudflare: database, auth and mailer are request-scoped, never cache an I/O object across requests; `nodemailer` and `pg` never reach its bundle; work after the response goes through `platform.waitUntil`.
- Mail code (`apps/web/src/mail/**`) runs in the browser, on Workers and on Node: no server imports at runtime, no Node modules. Heavy browser libraries load by dynamic `import()` only.
- Migrations run on deploy and must stay compatible with older data.
- **TDD:** write the failing test first, see it fail, then implement. Test data is always invented (`example.org`, `.test`); build import files in the test. E2E files import `test` from `apps/web/e2e/helpers/test.ts`, never from `@playwright/test`, and open a signed-in user's page they act on with `openPage` (`apps/web/e2e/helpers/open-page.ts`), never with a bare `page.goto`.
- GitHub Actions are pinned by commit SHA, container images by digest. Do not weaken `minimumReleaseAge`, `trustPolicy`, `strictDepBuilds` or `blockExoticSubdeps` in `pnpm-workspace.yaml`.
- **Every user-facing change gets a changeset** (English, `patch` fix, `minor` feature, `major` breaking). Never edit `apps/web/package.json`'s `version` or `apps/web/CHANGELOG.md`.
- A change to commands, setup, conventions, architecture or operations updates `README.md`, `AGENTS.md` and `CONTRIBUTING.md` in the same change (development facts belong in `CONTRIBUTING.md`; the README stays a short introduction).
- A change to behavior, settings or flows updates the docs website (`apps/docs`) in the same change, in both languages.

## Commits

- Conventional Commits per `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, starting lowercase, no period at the end, header at most 72 characters. Example: `feat(areas): rename an area`.
- `pnpm commit` starts czg. The Git hooks come from Vite+ (`.vite-hooks/`): `pre-commit` runs `vp staged`, `commit-msg` runs commitlint. Never skip them.
- If `.git/gitbutler` exists, GitButler manages the checkout. Commit with the `but` CLI, not with `git add` or `git commit` (see the `but` skill if available).
- Pull requests are squash-merged with the PR title and description as the commit message. Put `Closes #123` in the PR description.

## Where to look

Read the file when you touch the area. All in `docs/agents/`.

- [domain.md](docs/agents/domain.md): glossary German to code.
- [stack.md](docs/agents/stack.md): dependencies, toolchain, libraries.
- [commands.md](docs/agents/commands.md): PostgreSQL, S3, E2E, snapshots, coverage.
- [frontend.md](docs/agents/frontend.md): routes, components, i18n, page frame, forms, CSP, the design system (tokens, `components/ui`, sidebar, theme).
- [server-platform.md](docs/agents/server-platform.md): server functions, public routes, Cloudflare, logging, migrations.
- [mail-templates.md](docs/agents/mail-templates.md): `apps/web/src/mail/**`, templates, editor, HTML import.
- [media.md](docs/agents/media.md): images, attachments, storages, S3 variables.
- [sending.md](docs/agents/sending.md): outbox, transports, senders, system mails, login links, tick steps.
- [send-flow.md](docs/agents/send-flow.md): manual sending of an occasion and the test mail.
- [unsubscribe-bounces.md](docs/agents/unsubscribe-bounces.md): unsubscribe, one-click, bounces, Resend's webhook.
- [occasions-waves.md](docs/agents/occasions-waves.md): occasions, waves, events and the `.ics` file.
- [invoices.md](docs/agents/invoices.md): invoice occasions and their flow.
- [monitoring.md](docs/agents/monitoring.md): the door for errors, `reportError` and `logCondition`, the console guard for libraries' errors, the event's positive list, the throttle, sending per platform, the browser reporter and `POST /api/errors`, the fake Sentry and the bundle check.
- [privacy.md](docs/agents/privacy.md): retention periods, the privacy page, the `retention` tick step, orphaned entries, the contact export, the privacy templates (`packages/privacy`).
- [date-rules.md](docs/agents/date-rules.md): date rules, logbook, Sunday preview, warnings.
- [dashboard-overview.md](docs/agents/dashboard-overview.md): the start page and the sending overview.
- [contacts.md](docs/agents/contacts.md): contacts, import, suppressions, opt-outs, invoice e-mail.
- [testing.md](docs/agents/testing.md): PGlite, PostgreSQL tests, Playwright projects.
- [supply-chain-releases.md](docs/agents/supply-chain-releases.md): CI, pins, advisories, changesets, releases, the branch `release`.
- [docs-website.md](docs/agents/docs-website.md): the docs website (`apps/docs`): languages, commands, its checks, headers and CSP, gaps, sources of provider facts, deployment through Workers Builds.
