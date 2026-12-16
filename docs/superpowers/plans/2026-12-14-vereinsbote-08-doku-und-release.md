# Vereinsbote – Teilplan 8: Doku-Website und Release – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Doku-Website `vereinsbote.de` auf Deutsch und Englisch, ein Update-Weg über den Branch `release` und das erste Release 1.0.0.

**Architecture:**
- **Release:** Ein neuer Job `release-branch` in `.github/workflows/release.yml` schiebt `release` nach jedem Lauf per Fast-Forward auf den neuesten Tag `web@*`. Er nutzt ein Token der App `mheob-helper` mit `contents: write` und `workflows: write`, das erst direkt vor dem Push entsteht.
- **Website:** `apps/docs` (Paket `docs`), Astro mit Starlight, statisch, Deutsch unter `/`, Englisch unter `/en/`, Suche mit Pagefind. Ausgeliefert als Cloudflare Worker nur mit Assets (`apps/docs/wrangler.jsonc`), gebaut von Workers Builds.
- **Prüfungen der Website:**
  - Vitest prüft, dass jede Seite in beiden Sprachen existiert.
  - Der Build prüft die internen Links.
  - Eine Playwright-Config in `apps/web` (`playwright.docs.config.ts`) prüft die gebaute Website unter `wrangler dev`: axe, CSP, keine fremden Origins.
- **Screenshots:** Eine zweite Playwright-Config in `apps/web` (`playwright.screenshots.config.ts`) läuft nach allen E2E-Projekten auf deren Daten und schreibt PNGs nach `apps/docs/src/assets/screenshots/`.
- **Datenschutz-Vorlagen:** Eine Astro-Komponente rendert `privacyDocuments(GENERIC_PROFILE, locale)` aus `@vereinsbote/privacy`.

**Tech Stack:** wie Teilplan 7a. Neu: `astro` 7.5.1, `@astrojs/starlight` 0.43.3, `starlight-links-validator` 0.27.2 (Stand 2026-12-14). `wrangler` und `@axe-core/playwright` gibt es schon im Catalog.

**Spec:** `docs/superpowers/specs/2026-12-14-vereinsbote-08-doku-und-release-design.md` (freigegeben am 2026-12-14). Es gilt vor der Master-Spec `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (Abschnitt 8).

**Fahrplan und Glossar:** `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`, `docs/agents/domain.md`.

**Branches und Issues** (Branch `<type>/<issue>-<slug>`; PR über `commit-and-pr` mit `Closes #<issue>`; alle Issues sind Sub-Issues von #46):

| PR | Tasks | Issue | Branch |
|---|---|---|---|
| 1 Branch `release` | 0–1 | #113 | `ci/113-release-branch` |
| 2 Grundgerüst der Website | 2–5 | #114 | `feat/114-docs-website` |
| 3 Installation, Anbieter, Betrieb | 6–8 | #115 | `docs/115-install-guides` |
| 4 Datenschutz-Vorlagen | 9 | #116 | `docs/116-privacy-templates` |
| 5 Screenshots und Handbuch | 10–11 | #117 | `docs/117-handbook` |
| 6 Entwickler-Doku und 1.0.0 | 12 | #118 | `docs/118-release-1-0-0` |

**Owner-Issues** (Label `ops 🛠️`, Sub-Issues von #46; Design, Abschnitt 8):

| Schritt | Issue | Nötig vor |
|---|---|---|
| 1 Cloudflare-Zone `vereinsbote.de` | #119 | Merge von PR 2 |
| 2 Worker `vereinsbote-docs` über Workers Builds, Domain, `www` | #120 | Merge von PR 2 |
| 3 Ruleset `release`, App-Berechtigung „Workflows: write“ | #121 | Freigabe des Release-PRs (#54) |
| 4 Test-Fork: „Sync fork“ auf `release` | #122 | Task 6 (Seite „Updates“) |
| 5 Angaben fürs Impressum | #123 | PR 6 |
| 6 Produktions-Branch auf `release` umstellen | #124 | Release-Tag |

- **Reihenfolge:**
  - PR 1 ist unabhängig.
  - PR 2 kommt vor 3 bis 6; 3, 4 und 5 bauen auf PR 2, nicht aufeinander. Sie werden ein GitButler-Stapel auf PR 2 oder einzeln nach dessen Merge.
  - PR 6 kommt zuletzt.
- Nach jedem Merge: Fahrplan nachziehen (Zeile 8, Zeitplan), Issue und Board auf Done, `main`-CI, Sonar und den Release-PR prüfen.
- #46 schließt, wenn alle Sub-Issues geschlossen sind. #51 schließt mit PR 3 (Workers Paid dokumentiert).

## Global Constraints

- **Grundlage:** Es gelten alle Regeln aus `AGENTS.md`, aus `docs/agents/*.md` und die Global Constraints der Teilpläne 1 bis 7a. Besonders:
  - Vite+ (`vp`), pnpm-Catalog strikt, neueste stabile Versionen.
  - Alles, was Code ist, ist englisch: auch Slugs, Dateinamen und URL-Pfade der Website.
  - TDD für jede Logik in `.ts`.
  - Test-Daten sind erfunden (`example.org`, `.test`).
- **Abhängigkeiten:** `astro`, `@astrojs/starlight` und `starlight-links-validator` neu im Catalog. `apps/docs` nimmt sie als `dependencies`, `wrangler`, `vite-plus` und `@vereinsbote/privacy` (`workspace:*`) dazu.
  - `minimumReleaseAge` ist 1440 Minuten. Lehnt pnpm eine Version als zu jung ab, nimm die neueste, die es annimmt, und schreib den Grund an den Catalog-Eintrag. Die Einstellung wird nie gelockert, `allowBuilds` bleibt unverändert (`sharp` 0.35.6 hat kein Install-Skript).
  - Kein `@astrojs/check` (verlangt TypeScript 5 oder 6, der Catalog hat 7).
  - Danach `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cve`.
- **Sprachen:** Jede Seite gibt es unter `apps/docs/src/content/docs/<slug>.md(x)` (Deutsch) und `apps/docs/src/content/docs/en/<slug>.md(x)` (Englisch), mit demselben Slug.
- **Keine Dritten:** keine Webfonts, keine Skripte, Bilder, Einbettungen oder Analytics von anderen Origins; keine Cookies.
- **Fakten der Anbieter** (Tarife, Regionen, Verträge, Menüpfade) nur von deren eigenen Seiten. Jede Seite mit solchen Fakten endet mit dem Abschnitt „Quellen“ bzw. „Sources“: je Quelle Titel, Link und „gelesen am YYYY-MM-DD“.
- **Beispielwerte** in Anleitungen sind erfunden: `example.org`, `<platzhalter>`, nie ein echter Schlüssel, Tenant oder eine echte Adresse.
- **Feste Werte:**

  | Was | Wert |
  |---|---|
  | Worker der Doku | `vereinsbote-docs` |
  | Domain | `vereinsbote.de` (`site`), `www.vereinsbote.de` → 301 |
  | Sprachen | `root`: `lang: 'de'`, Label `Deutsch`; `en`: `lang: 'en'`, Label `English` |
  | Port von `wrangler dev` der Doku | 4321 |
  | Screenshots | `apps/docs/src/assets/screenshots/<de\|en>/<name>.png`, Viewport 1280 × 800 |
  | Release-Tags | `web@<version>` |
  | HSTS | `max-age=63072000; includeSubDomains` |
  | Changeset 1.0.0 | `'web': major`, Text `First stable release.` |

## Entscheidungen dieses Plans

Was das Design dem Builder überlässt (Design 11), hier festgelegt:

1. **Push auf `release` über die REST-API, nicht über `git push`:** `gh api` legt den Ref an (`POST /repos/{repo}/git/refs`) oder schiebt ihn (`PATCH /repos/{repo}/git/refs/heads/release` mit `force=false`). Der Checkout behält keine Zugangsdaten. `force=false` lehnt alles ab, was kein Fast-Forward ist.
2. **Prüfungen der Website leben in `apps/web`,** wie der Rauchtest (`playwright.smoke.config.ts`). So nutzen sie `e2e/helpers/test.ts` (CSP-Verletzungen) und `e2e/helpers/a11y.ts` (axe) ohne Kopie.
   - Config `apps/web/playwright.docs.config.ts`, Dateien `apps/web/e2e/docs/*.docs.ts`, Skript `docs:check` in `apps/web/package.json`.
   - Der `webServer` baut die Website und startet `wrangler dev` im Paket `docs`, damit `_headers` gelten.
3. **Screenshot-Lauf:**
   - `apps/web/playwright.screenshots.config.ts` übernimmt `projects`, `use` und `webServer` aus `playwright.config.ts` und hängt das Projekt `screenshots` mit `dependencies: ['monitoring']` an. So läuft erst der ganze E2E-Fluss.
   - Datei `apps/web/e2e/screenshots/handbook.shots.ts`, Liste der Bilder in `apps/web/e2e/screenshots/shots.ts`, Skript `screenshots` in `apps/web/package.json`.
   - Englisch über das Cookie `locale=en` (`LOCALE_COOKIE` aus `apps/web/src/i18n/locale.ts`) im Kontext von `newAdminContext`.
4. **Gliederung der Website** (Slugs, in beiden Sprachen gleich):

   | Bereich | Slugs |
   |---|---|
   | Start | `index` |
   | Installation | `install/overview`, `install/fork`, `install/vercel`, `install/cloudflare`, `install/docker`, `install/first-start`, `install/environment-variables`, `install/media-storage`, `install/smoke-test`, `install/updates` |
   | Anbieter | `providers/entra`, `providers/resend`, `providers/database`, `providers/sentry`, `providers/better-stack` |
   | Betrieb | `operations/running`, `operations/security` |
   | Datenschutz | `privacy/templates` |
   | Handbuch | `handbook/sign-in`, `handbook/start-page`, `handbook/contacts`, `handbook/imports`, `handbook/design`, `handbook/templates`, `handbook/occasions`, `handbook/date-rules`, `handbook/invoices`, `handbook/sending`, `handbook/administration` |
   | Entwickler | `developers/architecture`, `developers/contributing`, `developers/releases` |
   | Rechtliches | `legal/imprint`, `legal/privacy-policy` |

   Die Seitentitel sind deutsch bzw. englisch; die Slugs bleiben englisch.
5. **Lücken** (`Gap.astro`) gibt es für die Datenschutz-Vorlagen und das Impressum: `<mark class="gap">`, davor ein visuell verstecktes `Lücke:` bzw. `Gap:` (`gapLabel(lang)`), mit gestricheltem Rand und Hintergrund, auch im Druck (`print-color-adjust: exact`).
6. **Sonar:**
   - `sonar.sources` bekommt `apps/docs/src`, `apps/docs/astro.config.ts` und `apps/docs/vite.config.ts`.
   - `sonar.coverage.exclusions` bekommt `apps/docs/src/**/*.astro`, `apps/docs/*.config.ts`, `apps/web/playwright.docs.config.ts` und `apps/web/playwright.screenshots.config.ts`.
   - `sonar.exclusions` und `sonar.test.inclusions` bekommen `**/*.docs.ts` und `**/*.shots.ts`.
   - Die Coverage in der Root-`vite.config.ts` nimmt `apps/docs/src/**/*.ts` mit, ohne Tests.
7. **`.astro` und `vp check`:** `.astro`-Dateien sind dünne Vorlagen. Meldet oxlint oder oxfmt in ihnen Fehler, die nicht zu beheben sind, kommen sie mit Begründung in die `ignorePatterns` der Root-`vite.config.ts`. Braucht die Typprüfung von `vp check` die Typen aus `astro sync`, läuft `vp run --filter docs sync` im CI-Job `check` vor `vp check`; `docs/agents/docs-website.md` sagt das.

## Review Focus

1. **Die Suche unter der CSP.** Pagefind lädt WebAssembly und Index-Dateien. Erwartet: Eine Suche nach „Vercel“ zeigt Treffer, ohne CSP-Verletzung. Test: Task 4 (`site.docs.ts`, „search finds a page“).
2. **Dunkles Farbschema.** Starlight schaltet nach `prefers-color-scheme` um. Erwartet: Beide Schemas bestehen axe. Test: Task 4 prüft jede Seite mit `colorScheme: 'light'` und `'dark'`.
3. **Schmaler Bildschirm.** Auf 375 px Breite steckt die Navigation im Menü. Erwartet: Das Menü öffnet sich per Tastatur, die Seite besteht axe. Test: Task 4 („mobile menu“).
4. **Lücken im Druck.** Erwartet: Eine Lücke der Datenschutz-Vorlagen hat bei `media: 'print'` sichtbaren Rand und Hintergrund. Test: Task 9 („gaps stay visible in print“).
5. **`release` ist abgewichen** (jemand hat ihn trotz Ruleset bewegt) oder ein Tag zeigt auf einen älteren Commit. Erwartet: Der Job scheitert mit einer Meldung und überschreibt nichts. Test: Task 1, Schritt 3 (Probelauf in einem Wegwerf-Repo).

---

### Task 0: Design und Plan auf dem Branch von PR 1

**Files:**
- Modify: `docs/superpowers/plans/2026-12-14-vereinsbote-08-doku-und-release.md` (Issue-Nummern eintragen)

- [ ] **Step 1:** Der Design-Commit liegt auf `docs/46-subplan-8-design`. Branch umbenennen: `but reword docs/46-subplan-8-design -m ci/113-release-branch`.
- [ ] **Step 2:** Plan dazu committen, Nachricht `docs(plans): add the plan of sub-plan 8` mit `Refs #46`. Mit `pnpm exec commitlint` prüfen.

### Task 1: Job `release-branch`

**Files:**
- Modify: `.github/workflows/release.yml`
- Modify: `README.md` (Abschnitt „Releases“), `docs/agents/supply-chain-releases.md`, `CONTRIBUTING.md` (falls es den Release-Ablauf nennt)
- Create: `.changeset/<name>.md` (leer)

**Interfaces:**
- Produces: den Branch `release`, der auf den neuesten Tag `web@*` zeigt. Workers Builds und die Anleitungen (Task 6) bauen darauf.

- [ ] **Step 1: Schutz vor Forks.** Job `release` bekommt `if: github.repository == 'mheob/vereinsbote'`.
- [ ] **Step 2: Job `release-branch`** mit `needs: release`, demselben `if`, `timeout-minutes: 5`, `permissions: contents: read`:
  1. `actions/checkout` (gleiche SHA wie im Job `release`) mit `fetch-depth: 0` und `persist-credentials: false`.
  2. Schritt `target` (Bash, `set -euo pipefail`):
     - `tag` ist der erste Eintrag von `git tag --list 'web@*' --sort=-version:refname`. Ohne Tag: Ausgabe „no release yet“, Ende.
     - `sha` ist `git rev-list -n 1 "$tag"`, `current` ist `git rev-parse -q --verify refs/remotes/origin/release` oder leer.
     - `current == sha`: Ausgabe „release is up to date“, Ende.
     - `current` gesetzt und `git merge-base --is-ancestor "$current" "$sha"` scheitert: `::error::release is not an ancestor of $tag; it was moved by hand` und Exit 1.
     - Sonst `sha` und `create=true|false` (ob `current` leer war) nach `$GITHUB_OUTPUT`.
  3. `actions/create-github-app-token` (gleiche SHA wie im Job `release`), nur wenn `steps.target.outputs.sha` gesetzt ist: `permission-contents: write`, `permission-workflows: write`.
  4. Schritt „Move the release branch“, gleiche Bedingung, `GH_TOKEN` vom App-Token:
     - `create=true`: `gh api repos/$GITHUB_REPOSITORY/git/refs -f ref=refs/heads/release -f sha=$SHA`
     - sonst: `gh api -X PATCH repos/$GITHUB_REPOSITORY/git/refs/heads/release -f sha=$SHA -F force=false`
  - Jeder Schritt bekommt einen Kommentar zum Warum, im Stil der Datei, darunter: warum ein eigener Job (Workflow-Dateien, Design 6.4), warum `force=false`, wie man repariert (`workflow_dispatch`).
- [ ] **Step 3: Probelauf des Schritts `target`.** Den Bash-Teil in ein Skript im Scratchpad kopieren und in einem Wegwerf-Repo mit erfundenen Commits und Tags durchspielen, jeder Fall mit erwarteter Ausgabe:
  - kein Tag → „no release yet“, keine Ausgabe-Variablen;
  - Tag, kein `origin/release` → `create=true`;
  - `release` auf `web@1.0.0`, neuer Tag `web@1.1.0` dahinter → `create=false`, `sha` von `web@1.1.0`;
  - `web@1.10.0` und `web@1.9.0` → `web@1.10.0` gewinnt;
  - `release` auf einem Commit, der kein Vorfahr des Tags ist → Exit 1 mit der Fehlermeldung;
  - `release` gleich dem Tag → „release is up to date“.
  Falls `actionlint` lokal vorhanden ist, `actionlint .github/workflows/release.yml`; sonst im PR vermerken, dass es nicht lief.
- [ ] **Step 4: Doku.**
  - README „Releases“: der Branch `release` und wofür er da ist (Produktions-Branch der Forks); der Job; „Setup by the owner“ nennt die zusätzliche Berechtigung „Workflows“ (read and write) und das Ruleset für `release` (nur die App als Ausnahme); Reparatur über „Run workflow“.
  - Den Satz „the initial changeset (`minor`) turns `0.0.0` into `0.1.0`“ ersetzen: das erste Release ist 1.0.0 über einen `major`-Changeset (kommt mit PR 6).
  - `supply-chain-releases.md`: die Ausnahme des Jobs `release-branch` (Token mit `workflows: write`, nur dort, kein Install) neben der bestehenden Ausnahme von `release.yml`.
- [ ] **Step 5:** `vp check` (0/0), leerer Changeset, Commit `ci(release): move the release branch to each release` mit `Closes #113`; PR über `commit-and-pr`, Auto-fix an, Issue und Board „In review“.

### Task 2: Paket `apps/docs` mit Sprachen und Startseite

**Files:**
- Modify: `pnpm-workspace.yaml` (Catalog), `vite.config.ts` (Root: `test.projects`, Coverage), `sonar-project.properties`, `.gitignore` (`apps/docs/.astro`)
- Create: `apps/docs/package.json`, `apps/docs/astro.config.ts`, `apps/docs/src/content.config.ts`, `apps/docs/tsconfig.json`, `apps/docs/vite.config.ts`, `apps/docs/wrangler.jsonc`
- Create: `apps/docs/src/lib/translations.ts`, Test `apps/docs/src/lib/translations.test.ts`
- Create: `apps/docs/src/content/docs/index.mdx`, `apps/docs/src/content/docs/en/index.mdx`

**Interfaces:**
- Produces: `missingTranslations(slugs: readonly string[]): readonly string[]` in `apps/docs/src/lib/translations.ts`. `slugs` sind Pfade relativ zu `src/content/docs` ohne Endung (`install/vercel`, `en/install/vercel`); das Ergebnis sind die fehlenden Gegenstücke, nach Code-Points sortiert, z. B. `en/install/vercel`.
- Produces: `contentSlugs(root: URL): Promise<readonly string[]>` im selben Modul, liest `.md` und `.mdx` rekursiv.
- Produces: Paket-Skripte `dev` (`astro dev`), `build` (`astro build`), `preview` (`wrangler dev --port 4321`), `deploy` (`wrangler deploy`), ggf. `sync` (`astro sync`).

- [ ] **Step 1: Failing tests** in `translations.test.ts`:
  - `missingTranslations(['index', 'en/index'])` ergibt `[]`.
  - `missingTranslations(['install/vercel', 'index', 'en/index'])` ergibt `['en/install/vercel']`.
  - `missingTranslations(['en/install/docker'])` ergibt `['install/docker']`.
  - „every page exists in both languages“: `missingTranslations(await contentSlugs(new URL('../content/docs/', import.meta.url)))` ergibt `[]`.
- [ ] **Step 2:** `vp test run apps/docs/src/lib/translations.test.ts` → FAIL (Modul fehlt; vorher `apps/docs/vite.config.ts` mit `defineConfig({ test: { name: 'docs' } })` wie in `packages/privacy` und `'apps/docs'` in den Root-`test.projects`).
- [ ] **Step 3:** `translations.ts` implementieren (`node:fs/promises` `readdir` mit `recursive: true` ist im Test und im Modul erlaubt; das Modul läuft nie im Browser).
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Astro und Starlight.**
  - Catalog-Einträge.
  - `astro.config.ts`: `site: 'https://vereinsbote.de'`, Starlight mit `title: 'Vereinsbote'`, `defaultLocale: 'root'`, `locales` aus den festen Werten, `plugins: [starlightLinksValidator()]`, `social`-Link auf das Repo, Sidebar nach der Gliederung (Entscheidung 4) mit `translations` für `en`.
  - `content.config.ts` mit `docsLoader()` und `docsSchema()`.
  - Startseite in beiden Sprachen: was der Vereinsbote ist, für wen (Vereine mit Mitglieds- und Partnerdaten, Ehrenamtliche), was er kann (Spec 1 und 2), was nicht, Link zum Repo. Noch ohne Links auf Seiten, die es nicht gibt.
- [ ] **Step 6: `wrangler.jsonc`** mit `name: "vereinsbote-docs"`, aktuellem `compatibility_date`, `assets: { directory: "./dist", not_found_handling: "404-page" }`, `routes: [{ pattern: "vereinsbote.de", custom_domain: true }]`, Kommentaren wie in `apps/web/wrangler.jsonc` (keine Secrets, keine Bindungen, Workers Builds deployt).
- [ ] **Step 7:** `vp run --filter docs build` → baut ohne Fehler, `apps/docs/dist/index.html` und `dist/en/index.html` existieren, `dist/pagefind/` existiert. `vp check` 0/0 (Entscheidung 7), `vp test`, `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cve`.
- [ ] **Step 8:** Sonar und Coverage (Entscheidung 6), `.gitignore`. Commit `feat(docs): add the docs website with both languages`.

### Task 3: Kopfzeilen, Lücken, Rechtliches

**Files:**
- Create: `apps/docs/public/_headers`
- Create: `apps/docs/src/lib/gap.ts` (+ Test), `apps/docs/src/components/Gap.astro`
- Create: `apps/docs/src/content/docs/legal/imprint.mdx`, `legal/privacy-policy.md` und beide unter `en/`

**Interfaces:**
- Produces: `gapLabel(lang: string): string` in `apps/docs/src/lib/gap.ts`: `'Lücke:'` für `de`, sonst `'Gap:'` (wie `privacy.gap` in `apps/web/src/i18n/*.ts`).
- Produces: `Gap.astro` mit Prop `text: string` und `lang: string`; rendert `<mark class="gap"><span class="sr-only">{gapLabel(lang)} </span>{text}</mark>`.

- [ ] **Step 1: Failing test** `gapLabel('de')` ist `'Lücke:'`, `gapLabel('en')` ist `'Gap:'`; → FAIL; implementieren; → PASS.
- [ ] **Step 2: `_headers`** für `/*`:
  - `Content-Security-Policy`: `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` plus die Hashes der Inline-Skripte von Starlight (Weg: die CSP-Unterstützung von Astro, sonst Hashes beim Build); `style-src 'self'` (plus `'unsafe-inline'` nur, wenn Starlight es nachweislich braucht, mit Kommentar); `img-src 'self' data:`; `connect-src 'self'`; `font-src 'self'`; `object-src 'none'`; `base-uri 'none'`; `form-action 'none'`; `frame-ancestors 'none'`.
  - `Strict-Transport-Security` (fester Wert), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`.
  - Eine Kommentarzeile oben erklärt, dass Cloudflare die Datei auf die Assets anwendet.
- [ ] **Step 3: Gap-Stil** in einer CSS-Datei der Website (über Starlights `customCss`): gestrichelter Rand, Hintergrund, `box-decoration-break: clone`, `print-color-adjust: exact`, Kontrast ≥ 4,5:1 in beiden Farbschemas.
- [ ] **Step 4: Rechtliches.**
  - Impressum nach § 5 DDG mit `Gap` für Name, Anschrift und Kontakt-Adresse (bis #123).
  - Datenschutzerklärung: Verantwortlicher (als `Gap`), Hosting bei Cloudflare, was Cloudflare beim Abruf verarbeitet und wie lange (von Cloudflares Seiten, mit „Quellen“), keine Cookies, kein Tracking, keine Einbettungen, Links zu GitHub (eigene Erklärung von GitHub), Rechte der Betroffenen, Beschwerderecht.
  - Englisch mit dem Satz, dass die deutsche Fassung verbindlich ist.
  - Beide im Footer bzw. in der Sidebar unter „Rechtliches“.
- [ ] **Step 5:** Build, `vp check`, `vp test`. Commit `feat(docs): add headers, imprint and privacy policy`.

### Task 4: Prüfung der Website und CI-Job `docs`

**Files:**
- Create: `apps/web/playwright.docs.config.ts`, `apps/web/e2e/docs/site.docs.ts`, `apps/web/e2e/docs/pages.ts`
- Modify: `apps/web/package.json` (Skript `docs:check`), `.github/workflows/ci.yml` (Job `docs`)

**Interfaces:**
- Consumes: `test`, `expect` aus `apps/web/e2e/helpers/test.ts`; `expectNoA11yViolations(page, exclude?)` aus `apps/web/e2e/helpers/a11y.ts`.
- Produces: `DOCS_PAGES: readonly Readonly<{ kind: string; path: string }>[]` in `apps/web/e2e/docs/pages.ts`. Spätere Tasks hängen ihre Seitentypen an.

- [ ] **Step 1: Config.** `playwright.docs.config.ts` wie `playwright.smoke.config.ts` (ein Projekt, `testDir: './e2e/docs'`, `testMatch: '*.docs.ts'`, `baseURL: 'http://localhost:4321'`, `workers: 1`). `webServer`: `pnpm --filter docs run build && pnpm --filter docs run preview`, `url: 'http://localhost:4321/'`, `reuseExistingServer: !isCi`, `env: { WRANGLER_SEND_METRICS: 'false' }`. Die Kopfzeile erklärt, warum die Prüfung in `apps/web` liegt (Entscheidung 2).
- [ ] **Step 2: Tests** in `site.docs.ts` (Kopf mit `oxlint-disable no-restricted-imports` wie beim Rauchtest):
  - Für jede Seite aus `DOCS_PAGES` (zunächst Start `/` und `/en/`, Impressum, 404 unter `/does-not-exist/`) und jedes Farbschema `light`, `dark`: Seite laden, `expectNoA11yViolations(page)`.
  - „no request leaves the site“: Alle Anfragen beim Laden jeder Seite gehen an `http://localhost:4321`.
  - „headers are set“: Die Antwort von `/` trägt `content-security-policy` mit `frame-ancestors 'none'` und ohne `'unsafe-eval'`, sowie `strict-transport-security` mit dem festen Wert.
  - „search finds a page“: Suche öffnen (Tastatur `/` oder Knopf), „Vereinsbote“ tippen, mindestens ein Treffer; danach axe auf dem offenen Dialog. (Ab Task 6 „Vercel“.)
  - „mobile menu“: Viewport 375 × 812, Menü-Knopf per Tastatur öffnen, Sidebar sichtbar, axe.
  - „language switch“: Von `/` auf Englisch wechseln landet auf `/en/`.
  - CSP-Verletzungen lässt `helpers/test.ts` jeden Test scheitern.
- [ ] **Step 3:** `vp run --filter web docs:check` → alle grün. Einmal gegenprüfen, dass er scheitert: ein fremdes Bild (`https://example.org/x.png`) vorübergehend in die Startseite → Test „no request leaves the site“ oder die CSP schlägt an; wieder entfernen.
- [ ] **Step 4: CI-Job `docs`** in `ci.yml` nach dem Muster von `e2e`: Checkout (`persist-credentials: false`), `setup-vp` (gleiche SHA), Chromium installieren (`pnpm --filter web exec playwright install --with-deps chromium`), `vp run --filter web docs:check` (baut selbst), `WRANGLER_SEND_METRICS: "false"`, `timeout-minutes: 15`, Traces bei Fehler hochladen (`apps/web/test-results`, wie im Job `e2e`).
- [ ] **Step 5:** `vp check`, Commit `ci(docs): check the docs website in every pull request`.

### Task 5: Regeln, Befehle, PR 2

**Files:**
- Create: `docs/agents/docs-website.md`
- Modify: `AGENTS.md` (Commands, Golden rules, Where to look), `CONTRIBUTING.md` (Development workflow, Keeping the docs current), `README.md` (Kurzabschnitt „Docs website“)

- [ ] **Step 1: `docs/agents/docs-website.md`**: Aufbau von `apps/docs`, Sprachregel (Slugs englisch, beide Sprachen, der Test), Befehle (`dev`, `build`, `preview`, `docs:check`), Prüfungen (Entscheidung 2), Quellen und Lesedatum, Lücken, CSP und `_headers`, keine Dritten, Deployment über Workers Builds (Produktion bis 1.0.0 `main`, dann `release`; Vorschau nur ohne Fork-PRs), was live ist (Design 7.2), die Ergebnisse von #120 (Node, pnpm, Root Directory, Befehle).
- [ ] **Step 2: AGENTS.md:** Befehle in die Tabelle (`vp run --filter docs dev`, `build`, `vp run --filter web docs:check`); Golden rule: „A change to behavior, settings or flows updates the docs website in the same change, in both languages.“; „Where to look“ verlinkt die neue Datei; im Abschnitt „Project“ `apps/docs` neben `apps/web`.
- [ ] **Step 3: CONTRIBUTING.md** (gleiche Regel, Befehle) und README (ein kurzer Abschnitt mit Link auf `vereinsbote.de` und den Befehlen). Spec und Fahrplan folgen in PR 6.
- [ ] **Step 4:** `vp check`, `vp test`, `docs:check`. Leerer Changeset. Commit `docs: describe the docs website for contributors`. PR über `commit-and-pr` mit `Closes #114`, Auto-fix an. Im PR-Text: Merge erst nach #119 und #120, sonst scheitert das Deployment an der Route.

### Task 6: Installation und Updates

**Files:**
- Create: `apps/docs/src/content/docs/install/*.md` und `en/install/*.md` (Slugs aus Entscheidung 4)
- Modify: `apps/web/e2e/docs/pages.ts` (eine Anleitung mit Code und Tabelle: `install/environment-variables`)

- [ ] **Step 1: Übersicht und Fork** (Design 6.1): was man braucht, welche Plattform wofür; Fork mit allen Branches, Standard-Branch auf `release` vor dem Import, nichts im Fork ändern.
- [ ] **Step 2: Vercel, Cloudflare, Docker** (Design 6.2). Inhalt aus README „Builds and deployment“ (ohne den lokalen Rauchtest) und aus dem Fahrplan „Aus Teilplan 7“:
  - Vercel: Root Directory `apps/web`, Produktions-Branch `release`, Node 26.x, pnpm 12, Migrationen nur in Produktions-Builds, Vorschau ohne Produktionsdatenbank, Pro oder Enterprise für den Vertrag, `fra1`, Blob privat in `fra1`.
  - Cloudflare: Workers Paid als Voraussetzung (CPU-Zeit eines Imports, schließt #51), Workers Builds mit Worker-Name `vereinsbote`, Produktions-Branch `release`, Deploy-Befehl `deploy:cloudflare` mit `DATABASE_URL` als Build-Secret, übrige Variablen als Secrets des Workers, R2-Bucket in der EU, **Builds für andere Branches aus** (mit Begründung). Die genauen Einstellungen von Workers Builds aus #120.
  - Docker: Klon, `git checkout release`, Compose, Reverse Proxy.
  - #52 prüft die Anleitungen für Vercel und Cloudflare am echten Deployment, bis 1.0.0 mit `main` als Produktions-Branch (Design 6.4).
- [ ] **Step 3: Erster Start, Umgebungsvariablen, Bilder-Speicher, Rauchtest** aus README „Environment variables“, „Image storage“, „Manual smoke test before the first deploy“.
- [ ] **Step 4: Updates** (Design 6.3): `gh repo sync <besitzer>/<fork> -b release` als Weg; der Knopf „Sync fork“ als zweiter Weg (#122 hat belegt, dass er den gleichnamigen Branch `release` holt, #169); Migrationen beim Deploy; Abschnitt „Upgrade-Hinweise“ (bei 1.0.0 leer, mit Erklärung) und Link auf die GitHub Releases.
- [ ] **Step 5:** Sidebar ergänzen, `pages.ts` ergänzen, Suche im Test auf „Vercel“ umstellen. Build, `docs:check`, Test der Sprachen. Commit `docs(install): add the installation and update guides`.

### Task 7: Anbieter

**Files:**
- Create: `apps/docs/src/content/docs/providers/*.md` und `en/providers/*.md`

- [ ] **Step 1: Entra** (`providers/entra`): zwei App-Registrierungen (Anmeldung: `MS_LOGIN_*`, Tenant-ID als GUID; Versand: Graph), RBAC for Applications mit nur `Mail.Send` und `Mail.Read` auf die Absenderpostfächer, Ablaufdatum des Secrets in der App eintragen, Warn-Mails davor. Nur Text, jeder Schritt mit Link auf Microsoft Learn (Design, Entscheidung 6). Was die App erwartet, aus `docs/agents/sending.md` und dem README „Sending“.
- [ ] **Step 2: Resend** (`providers/resend`): Domain, DNS-Einträge (SPF, DKIM, DMARC, wie Resend sie nennt), Tarifgrenzen, API-Key mit „Sending access“, Webhook für Rückläufer und das Signing Secret.
- [ ] **Step 3: Datenbank** (`providers/database`): Neon in Frankfurt; über den Vercel Marketplace und welcher Vertrag dann gilt (auf den Seiten von Vercel und Neon recherchieren, Ergebnis mit Quelle); Docker mit eigenem PostgreSQL.
- [ ] **Step 4: Sentry und Better Stack** nach Design 7a, 10.4 und README „Error monitoring“: EU-Organisation, DPA unter „Legal & Compliance“, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, Rate-Limit auf dem DSN-Schlüssel; Better Stack Heartbeat über `HEARTBEAT_URL`.
- [ ] **Step 5:** Jede Seite mit „Quellen“ (Global Constraints). Sidebar, Build, `docs:check`. Commit `docs(providers): add the provider guides`.

### Task 8: Betrieb, README, PR 3

**Files:**
- Create: `apps/docs/src/content/docs/operations/*.md` und `en/operations/*.md`
- Modify: `README.md`, `docs/agents/*.md` (was aus der README nur dort fehlt), `AGENTS.md`, `CONTRIBUTING.md` (Links, die auf entfernte README-Abschnitte zeigen)

- [ ] **Step 1: Betrieb** aus README „Operations“, soweit für Betreiber: `SETUP_TOKEN` entfernen, `APP_SECRET` wechseln (und was dann passiert), Reverse Proxy, Datenbank-Pools, Systemmails, Warn-Mails, Startseite „Betrieb“, Health, Sentry, Kopfzeilen (`operations/running`, `operations/security`).
- [ ] **Step 2: README verschlanken** (Design 7.6). Raus: „Environment variables“, „Builds and deployment“ ohne „Local smoke test of the Cloudflare build“, „Image storage“, „Operations“ samt „Error monitoring“; aus „Brand and mails“, „Templates and layouts“, „Contacts and imports“, „Sending“ alles, was Verhalten für Benutzer beschreibt (das Handbuch in Task 11 übernimmt es). An ihre Stelle je ein Satz mit Link auf die Seite der Website.
- [ ] **Step 3: Nichts verlieren.** Jede Implementierungs-Angabe der entfernten Abschnitte, die `docs/agents/` noch nicht hat, dort ergänzen; Anker-Links in README, AGENTS, CONTRIBUTING und `docs/agents/` reparieren (`grep -rn "README.md#" docs AGENTS.md CONTRIBUTING.md README.md`).
- [ ] **Step 4:** `vp check`, `vp test`, `docs:check`. Leerer Changeset. Commit `docs: move the operator guides to the website`. PR mit `Closes #115` und `Closes #51`.

### Task 9: Datenschutz-Vorlagen, PR 4

**Files:**
- Create: `apps/docs/src/components/PrivacyDocument.astro`, `apps/docs/src/lib/privacy.ts` (+ Test)
- Create: `apps/docs/src/content/docs/privacy/templates.mdx`, `en/privacy/templates.mdx`
- Modify: `apps/web/e2e/docs/pages.ts`, `apps/web/e2e/docs/site.docs.ts`

**Interfaces:**
- Consumes: `privacyDocuments`, `GENERIC_PROFILE`, Typen `Inline`, `Paragraph`, `PrivacyDocument`, `Section` aus `@vereinsbote/privacy`; `Gap.astro` (Task 3).
- Produces: `privacyLocale(lang: string): PrivacyLocale` (`'de'` für `de`, sonst `'en'`) und `formatAsOf(asOf: string, lang: string): string` (`2026-12-12` → `12. Dezember 2026` bzw. `December 12, 2026`, über `Intl.DateTimeFormat` mit `timeZone: 'UTC'`) in `apps/docs/src/lib/privacy.ts`.

- [ ] **Step 1: Failing tests** für `privacyLocale` und `formatAsOf` mit den Werten oben; → FAIL; implementieren; → PASS.
- [ ] **Step 2: `PrivacyDocument.astro`** rendert pro Dokument Titel (h2), Stand, Einleitung, Abschnitte (h3, Absätze, Liste, Tabelle mit `<th scope="col">`); Text als Text, Lücken über `Gap.astro`. Vorbild ist `apps/web/src/components/privacy/privacy-document.tsx` (ohne React, ohne Druckknopf).
- [ ] **Step 3: Seite** `privacy/templates.mdx` in beiden Sprachen: kurze Einleitung (allgemeines Profil, die Datenschutz-Seite der App zeigt das Profil der eigenen Instanz, Lücken füllt der Verein), dann die Komponente.
- [ ] **Step 4: Test** in `site.docs.ts`: die Seite in `DOCS_PAGES`; „gaps stay visible in print“: `page.emulateMedia({ media: 'print' })`, die erste `mark.gap` hat einen `border-top-style` von `dashed` und eine Hintergrundfarbe ungleich `rgba(0, 0, 0, 0)`; ihr Text beginnt für Screenreader mit „Lücke:“ (`/`) bzw. „Gap:“ (`/en/`).
- [ ] **Step 5:** Build, `vp check`, `vp test`, `docs:check`. Leerer Changeset. Commit `docs(privacy): show the privacy templates on the website`. PR mit `Closes #116`.

### Task 10: Screenshot-Lauf

**Files:**
- Create: `apps/web/playwright.screenshots.config.ts`, `apps/web/e2e/screenshots/shots.ts`, `apps/web/e2e/screenshots/handbook.shots.ts`
- Modify: `apps/web/package.json` (Skript `screenshots`), `apps/web/playwright.config.ts` (nur falls `projects`/`use`/`webServer` dafür exportiert werden müssen)

**Interfaces:**
- Consumes: `newAdminContext(browser, info, options)` aus `e2e/helpers/admin-session.ts`; `LOCALE_COOKIE` aus `apps/web/src/i18n/locale.ts`.
- Produces: `SHOTS: readonly Shot[]` mit `type Shot = Readonly<{ name: string; path: string; ready: string }>` in `shots.ts`: `name` ist der Dateiname ohne Endung, `path` die Seite der App, `ready` ein Testid- oder Rollen-Selektor, der sichtbar sein muss, bevor das Bild entsteht.
- Produces: Bilder `apps/docs/src/assets/screenshots/<de|en>/<name>.png` für Task 11.

- [ ] **Step 1: Liste** der Bilder in `shots.ts`, eines pro Handbuch-Abschnitt, etwa 20 bis 30: Anmeldung, Startseite, Kontaktliste, Kontakt, Import (Zuordnung), Gestaltung, Layouts, Vorlagenliste, Editor mit Vorschau, Bilder, Anlässe, Anlass mit Datumsregel, Versand (Schritt Empfänger), Rechnungen, Versandübersicht, Welle, Benutzer, Bereiche, Absender, Datenschutz-Seite. Pfade aus `apps/web/src/routes/` und den IDs, die der E2E-Fluss anlegt (über die Listen der Seiten öffnen, nicht über feste IDs).
- [ ] **Step 2: Lauf** in `handbook.shots.ts`: für `de` und `en` je ein Kontext über `newAdminContext` mit `viewport: { width: 1280, height: 800 }`, für `en` das Cookie `locale=en`; je Bild Seite öffnen, `await expect(page.locator(shot.ready)).toBeVisible()`, dann `page.screenshot({ path, animations: 'disabled', caret: 'hide' })`. Fehlt `ready`, scheitert der Test, ohne ein Bild zu schreiben (Design 10).
- [ ] **Step 3: Config** und Skript `screenshots` (`playwright test --config playwright.screenshots.config.ts`), Kopfkommentar: läuft den ganzen E2E-Fluss, nur lokal vor einem Release, schreibt in `apps/docs`.
- [ ] **Step 4:** Mit laufenden Dev-Diensten `vp run --filter web screenshots` → alle Bilder in beiden Ordnern; Stichprobe ansehen: keine echten Daten, keine Fehlerseite. Einmal gegenprüfen: einen falschen `ready`-Selektor → der Lauf scheitert und schreibt kein Bild; wieder richtig stellen.
- [ ] **Step 5:** Sonar (Entscheidung 6), `vp check`. Commit `test(e2e): take the screenshots of the handbook`.

### Task 11: Handbuch, PR 5

**Files:**
- Create: `apps/docs/src/content/docs/handbook/*.md(x)` und `en/handbook/*.md(x)`
- Create: `apps/docs/src/assets/screenshots/de/*.png`, `en/*.png` (aus Task 10)
- Modify: `apps/web/e2e/docs/pages.ts` (eine Handbuch-Seite mit Bild), `README.md`, `CONTRIBUTING.md`, `docs/agents/docs-website.md` (Screenshots vor jedem Release)

- [ ] **Step 1: Seiten** nach Entscheidung 4, für Ehrenamtliche geschrieben, im Deutschen in der Du-Form wie die Texte der App (`apps/web/src/i18n/de.ts`). Inhalt aus der Spec, den Abschnitten der README, die Task 8 entfernt hat, und der App selbst. Jede Seite: wofür, wer darf das (Stufen `read`, `edit`, `send`), Schritte, Bild.
- [ ] **Step 2: Bilder** über `astro:assets` (`![Alt](../../../assets/screenshots/de/<name>.png)`), Alternativtext in der Sprache der Seite, der sagt, was das Bild zeigt.
- [ ] **Step 3:** Sidebar, `pages.ts`, Build, `docs:check` (axe auf einer Handbuch-Seite mit Bild, beide Farbschemas), Test der Sprachen.
- [ ] **Step 4:** README und CONTRIBUTING: Screenshot-Lauf als Schritt vor jedem Release. Leerer Changeset. Commit `docs(handbook): add the handbook for volunteers`. PR mit `Closes #117`.

### Task 12: Entwickler-Doku, Upgrade-Hinweise, 1.0.0, PR 6

**Files:**
- Create: `apps/docs/src/content/docs/developers/*.md` und `en/developers/*.md`
- Modify: `apps/docs/src/content/docs/legal/imprint.mdx` und `en/legal/imprint.mdx` (Angaben aus #123 statt Lücken)
- Modify: `apps/docs/src/content/docs/install/updates.md` und `en/…` (falls #122 den Knopf belegt hat)
- Modify: `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (Abschnitt 8), `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`
- Create: `.changeset/first-stable-release.md`

- [ ] **Step 1: Entwickler:** Architektur (Monorepo `apps/web`, `apps/docs`, `packages/privacy`; Stack; drei Plattformen; „eine Tür pro Sache“ aus AGENTS), Mitwirken (verweist auf `CONTRIBUTING.md`, `AGENTS.md`, `SECURITY.md`), Release (Changesets, Release-PR, Freigabe durch den Codeowner, Tag, Branch `release`, Screenshots vorher).
- [ ] **Step 2: Impressum** mit den Angaben aus #123; `grep -rn "Gap" apps/docs/src/content/docs/legal` findet danach keine Lücke mehr.
- [ ] **Step 3: Spec und Fahrplan** nach Design 13: Spec 8 (Fork plus Import, Branch `release`, Entra nur Text, Domain und Hosting); Fahrplan Zeile 8 mit Design, PRs, Issues; #47 und #48 entschieden; „Aus Teilplan 2“ (#51), „Aus Teilplan 7“ und „Betriebsüberwachung“ (Anleitungen) als erledigt.
- [ ] **Step 4: Changeset** `.changeset/first-stable-release.md`:

  ```md
  ---
  'web': major
  ---

  First stable release.
  ```

  `pnpm exec changeset status --since=origin/main` zeigt `web` als `major`.
- [ ] **Step 5:** `vp check`, `vp test`, `docs:check`. Commit `docs: add the developer docs and release 1.0.0`. PR mit `Closes #118`. Danach: der Release-PR springt auf 1.0.0; seine Freigabe ist #54 (erst nach #121).
