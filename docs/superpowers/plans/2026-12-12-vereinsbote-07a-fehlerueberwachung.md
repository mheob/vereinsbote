# Vereinsbote – Teilplan 7a: Fehlerüberwachung mit Sentry – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Instanz mit `SENTRY_DSN` (nur EU-Region) meldet unerwartete Fehler von Server und Browser an Sentry, auf Node/Docker, Vercel und Cloudflare Workers, ohne personenbezogene Daten; ohne DSN ändert sich nichts. Dazu ein CI-Rauchtest der Cloudflare-Laufzeit (#45).

**Architecture:**
- **Server:** `@sentry/core` allein. Ein `ServerRuntimeClient` pro Isolate, ohne Integrationen und Tracing, mit eigenem Transport über `fetch`. Jede Sendung geht an `platform.waitUntil`.
- **Die Tür:** Alle Fehler-Logs laufen durch eine Tür in `apps/web/src/server/monitoring/`. `reportError` schreibt die Logzeile und sendet, `logCondition` schreibt nur die Logzeile.
- **Positivliste:** `sanitizeEvent` baut jedes Event aus der Liste in Design 7.2 neu; es ist das `beforeSend` des Clients.
- **Drosselung:** derselbe Schlüssel einmal pro Stunde, höchstens 30 Events pro Minute, getrennt für Server und Browser.
- **Browser:** Ein eigener kleiner Melder ohne Sentry-Code schickt JSON an `POST /api/errors`. Der Server prüft den Bericht, zerlegt den Stack mit `defaultStackParser` aus `@sentry/browser` und sendet ein Event nach derselben Positivliste.
- **Datenschutz:** Sentry wird eine Zeile in `packages/privacy`; das Profil bekommt `errorMonitoring`.

**Tech Stack:** wie Teilplan 7. Neu: `@sentry/core` und `@sentry/browser` (11.27.0, Stand 2026-12-12), beide nur im Server-Code importiert.

**Spec:** `docs/superpowers/specs/2026-12-12-vereinsbote-07a-fehlerueberwachung-design.md` (freigegeben am 2026-12-12). Es gilt vor der Master-Spec `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (Abschnitt 6.10) und vor #44.

**Fahrplan und Glossar:** `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`, `docs/agents/domain.md`.

**Branches und Issues** (Branch `<type>/<issue>-<slug>`; PR über `commit-and-pr` mit `Closes #<issue>`):

| PR | Tasks | Issue | Branch |
|---|---|---|---|
| 1 Server und Datenschutz | 0–6 | #98 (Sub-Issue von #44) | `feat/98-sentry-server` |
| 2 Browser | 7–9 | #99 (Sub-Issue von #44) | `feat/99-sentry-browser` |
| 3 Rauchtest Cloudflare | 10 | #45 (Sub-Issue von #43) | `ci/45-cloudflare-smoke-test` |

- Task 0 ist der erste Commit auf dem Branch von PR 1: `docs: add design and plan of sub-plan 7a`.
- **Reihenfolge:** Die PRs bauen aufeinander auf und entstehen als GitButler-Stapel 1 → 2 → 3.
- Nach jedem Merge den Fahrplan nachziehen (Zeile 7a, Zeitplan, „Offene Punkte“). Issue und Board auf Done setzen. Danach `main`-CI, Sonar und die Release-PR prüfen.
- #44 schließt mit PR 2, #43 mit PR 3. Das Source-Map-Issue #100 bleibt im Backlog unter #55.

## Global Constraints

- **Grundlage:** Es gelten alle Regeln aus `AGENTS.md`, aus `docs/agents/*.md` und die Global Constraints der Teilpläne 1–7. Besonders:
  - Vite+ (`vp`), pnpm-Catalog strikt, neueste stabile Versionen, `@/`-Imports.
  - Alles, was Code ist, ist englisch.
  - TDD.
  - Test-Daten sind erfunden (`example.org`, `.test`). E2E-Dateien importieren `test` aus `e2e/helpers/test.ts`. Keine CSP-Verletzung, axe unverändert.
- **Glossar:** Fehlerüberwachung `monitoring`, Fehlerbericht (Browser) `errorReport`, Betriebszustand `condition`, Drosselung `throttle`, Quelle `source`.
- **Abhängigkeiten:** `@sentry/core` und `@sentry/browser` in derselben Version im Catalog, als `dependencies` von `apps/web`.
  - `minimumReleaseAge` ist 1440 Minuten. 11.27.0 erschien am 2026-12-11 um 15:17 UTC. Lehnt pnpm die Version als zu jung ab, nimm die neueste Version, die es annimmt, und schreib den Grund als Kommentar an den Catalog-Eintrag. Die Einstellung wird nie gelockert.
  - Danach `pnpm check:catalog` und `pnpm check:vite-plus`.
- **Nur im Server-Code:** `@sentry/core` und `@sentry/browser` werden nur in `apps/web/src/server/monitoring/**` importiert, nie in `components/`, `routes/` (außer in Handlern per dynamischem `import()`), `mail/` oder `i18n/`. Das Client-Bundle enthält keinen Sentry-Code (CI-Prüfung, Task 6).
- **Kein Node-Modul, kein `eval`:** Kein Import von `node:*` in `server/monitoring/**`. Das Workers-Bundle enthält kein `@sentry/node`, kein `@opentelemetry`, keine Replay- oder Feedback-Teile.
- **Was nie in ein Event gehört:** Meldungstexte, `request`, `user`, IP, `breadcrumbs`, `contexts`, `extra`, `server_name`, Quelltextzeilen. Weitere Log-Argumente (IDs, Schrittnamen) gehen nur ins Log. Die DSN steht nie in Logs, Fehlermeldungen, Antworten oder im Profil.
- **Logzeilen bleiben gleich:** Jede Stelle druckt nach der Umstellung denselben Text wie vorher; nur der Aufruf wechselt von `console.error` zur Tür.
- **Feste Werte:**

  | Was | Wert |
  |---|---|
  | EU-DSN | `https://<32 Hex-Zeichen>@o<Ziffern>.ingest.de.sentry.io/<Ziffern>`, kein Passwort, Port, Query, Fragment |
  | Lokale DSN | `http://<32 Hex-Zeichen>@localhost:<port>/<pfad>/<Ziffern>` (auch `127.0.0.1`), nur bei lokaler `http://`-`APP_URL`, auf allen Plattformen |
  | `SENTRY_ENVIRONMENT` | Standard `production`, Muster `^[a-z0-9_.-]{1,64}$` |
  | Release | `vereinsbote@<version aus apps/web/package.json>` |
  | Drosselung | gleicher Schlüssel einmal in 3 600 000 ms; je Spur (`server`, `browser`) höchstens 30 Events pro Minute; höchstens 500 Schlüssel im Speicher |
  | Frames | höchstens 50 (die jüngsten) |
  | Bericht (Browser) | JSON, höchstens 16 384 Bytes; `stack` höchstens 8192 Zeichen; `name` `^[\w.$]{1,100}$`; `route` `^(?:__root__\|/[\w$./-]{0,199})$` |
  | Melder | höchstens 10 Berichte pro Dokument |
  | Flush | höchstens 2000 ms (Node beim Herunterfahren, vor `process.exit`, am Ende des Cron-Laufs) |

## Entscheidungen dieses Plans

Was das Design dem Builder überlässt (Design 15), hier festgelegt:

1. **Module** (alle unter `apps/web/src/server/monitoring/`, außer wo anders genannt):
   - `event.ts`: das Server-Event, die Positivliste (`sanitizeEvent`), Dateinamen kürzen, der Drosselungsschlüssel. Rein, nur `@sentry/core` und `@/server/error-label`.
   - `throttle.ts`: die Drosselung. Rein, ohne Importe.
   - `monitor.ts`: Client und Transport, Drosselung und Senden (`createMonitor`), testbar mit eingespritztem `fetch`.
   - `report.ts`: die Tür (`configureMonitoring`, `reportError`, `logCondition`, `flushMonitoring`, PR 2: `reportBrowserError`). Der einzige Ort mit `console.error`.
   - PR 2: `browser-event.ts` (Stack des Browsers zerlegen, Browser-Event), `error-report-request.ts` (die Prüfungen der Route).
   - PR 2: die Route `routes/api/errors.ts` und der Melder `components/monitoring/error-reporter.ts` (ohne Server-Importe) samt `components/monitoring/error-reporter-mount.tsx`.
2. **Ein Monitor pro Isolate:**
   - `configureMonitoring` legt ihn beim ersten Aufruf an. Spätere Aufrufe ändern nichts.
   - Ohne DSN entsteht keiner, und die Tür loggt nur.
   - Der Monitor hält kein I/O-Objekt: Jede Sendung ist ein eigenes `fetch`.
   - Das `waitUntil` beim Anlegen muss ohne Kontext gültig sein, denn es dient allen späteren Anfragen. Node und Vercel geben `runAfterResponse`, das die laufende Anfrage selbst sucht. Cloudflare gibt in Anfragen und im Cron denselben Runner über `waitUntil` aus `cloudflare:workers`, das die laufende Anfrage oder das laufende Event selbst kennt.
   - Der Transport reicht jede Sendung als Promise an `waitUntil`, das nie abgewiesen wird. So kann `createBackgroundRunner` nie `background work failed` melden, und es entsteht keine Schleife.
3. **Wo `configureMonitoring` aufgerufen wird:**
   - `createSharedContext` (Node und Vercel, Anfragen).
   - `createIsolateServices` (Cloudflare, Anfragen).
   - Das Nitro-Plugin in `node-server.ts` nach `readEnv`.
   - `handleCronEvent` in `cloudflare-worker.ts` nach `parseEnv`. Dort steht außerdem `await flushMonitoring(2000)` im `finally`; der Lauf liegt ohnehin unter `ctx.waitUntil`.
   - `context.ts` exportiert dafür `cloudflareBackgroundRunner(): Promise<Platform['waitUntil']>`, das auch `createIsolateServices` nutzt.
4. **Fehler beim Laden einer Seite auf dem Server** (Design 15, zweiter Punkt): kein eigener Server-Weg.
   - Loader erreichen Server-Code nur über Server-Funktionen, und deren Fehler meldet `publicError`.
   - Was beim Laden oder Rendern auf dem Server sonst scheitert, scheitert beim Hydrieren erneut im Browser. Dort meldet es `defaultOnCatch` des Routers (PR 2) als `route error`.
   - Ein `ServerFunctionError` meldet der Melder nicht, sonst käme er doppelt.
5. **Betriebszustände (Design 7.1, Entscheidung 5).** `logCondition` nimmt nur die Quellen aus `CONDITION_SOURCES`; der Typ `ConditionSource` schließt andere zur Compile-Zeit aus. Die Liste:

   | Quelle | Stelle |
   |---|---|
   | `migrations and tick interval not started` | `platform/node-server.ts` (`readEnv`, ungültige Umgebung) |
   | `better auth` | `server/auth/auth.ts` `logAuthEvent` auf Stufe `error`, wenn kein Argument ein `Error` ist |
   | `better auth HTTP` | `server/auth/auth.ts` `handleAuthRequest`, Status ≥ 500: `logCondition('better auth HTTP', String(status))` |
   | `resend webhook secret does not decrypt` | `server/bounces/resend-webhook-handler.ts` |
   | `resend webhook refused` | `server/bounces/resend-webhook-handler.ts` |
   | `graph bounces skipped` | `server/bounces/graph-step.ts` (beide Stellen) |
   | `outbox probe failed` | `server/sending/outbox-step.ts` (Probe einer schon gestörten Anbindung) |
   | `outbox transport not opened` | `server/sending/outbox-step.ts` (`SecretDecryptError`, die Anbindung wird gestört) |
   | `tick heartbeat failed` | `server/tick/tick.ts`, nur der Zweig mit HTTP-Status |
   | `tick chain failed` | `server/tick/http.ts`, nur der Zweig mit HTTP-Status |

   - Alle anderen `console.error`-Stellen in `apps/web/src` werden zu `reportError`. Heute sind es 47 Stellen ohne das CLI-Skript (`command grep -rn "console\.error" apps/web/src` ohne Tests): 37 werden `reportError`, 10 werden `logCondition`, und `logAuthEvent` bekommt beide Zweige.
   - Ausgenommen ist nur `server/db/migrate-vercel-cli.ts`, ein CLI-Skript.
   - In `logAuthEvent` gilt: Ist ein Argument ein `Error`, meldet die Stelle das erste davon mit `reportError('better auth', error, level, ...labels)`.
6. **API der Tür:** Die Logzeile ist immer genau `console.error(source, ...logValues)`. Der Aufrufer gibt das Label mit, wie heute (`errorLabel` oder `errorLabelWithCause`). Das Event baut die Tür selbst aus `error`; sein Wert ist immer `errorLabelWithCause(error)`, bei einem String der String.
7. **Release:** `apps/web/vite.config.ts` liest `version` aus `./package.json` und setzt `define: { 'import.meta.env.VITE_VB_VERSION': JSON.stringify(version) }`. Das gilt im Build und im Vitest-Zweig. `platform/env.d.ts` deklariert `readonly VITE_VB_VERSION: string`.
8. **Dateinamen der Frames** (`trimFilename`):
   - Query und Fragment fallen weg, ebenso `file://` und eine Origin.
   - Enthält der Pfad `node_modules/`, bleibt er ab dem letzten `node_modules/`.
   - Sonst bleibt er ab dem ersten `dist/` oder `.vercel/output/`; ohne beide bleibt nur der Dateiname.
   - Browser-Pfade (PR 2) bleiben nur, wenn sie `^/[\w./-]{1,200}$` treffen und eine Skriptdatei nennen (Endung `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts` oder `.tsx`), sonst werden sie `<redacted>`. Chrome und Firefox benennen den Frame eines Inline-Skripts nach der Seite, deren Pfad ein Token oder eine ID tragen kann (Design 7.2: nie der echte Pfad). `sanitizeEvent` prüft das für `platform: 'javascript'` erneut.
   - `in_app` ist falsch für `node_modules/` und `node:`.
   - Funktionsnamen, die `^[\w$.<>\[\] /-]{1,100}$` nicht treffen, werden `?`.
9. **Fake-Endpunkt:**
   - `e2e/fakes/providers.ts` nimmt `POST /sentry/api/<id>/envelope/` an, speichert den Envelope als Text und antwortet `200 {}`.
   - `GET /__control/sentry/envelopes` gibt die Liste zurück, `POST /__control/sentry/reset` leert sie.
   - `/__control/reset` lässt die Envelopes stehen, damit die Prüfung am Ende des Laufs alles sieht.
   - E2E-DSN: `http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1`, `SENTRY_ENVIRONMENT: 'e2e'`.
10. **E2E:** ein neues Playwright-Projekt `monitoring` mit `dependencies: ['privacy']` (also zuletzt) und der Datei `e2e/monitoring.e2e.ts` im seriellen Modus. Die Prüfung auf personenbezogene Daten ist dort der letzte Test. Die Sentry-Zeile der Datenschutz-Seite prüft `privacy.e2e.ts`.
11. **Doku:** neue Datei `docs/agents/monitoring.md`, verlinkt unter „Where to look“ in `AGENTS.md`. Die goldene Regel zu Logs nennt die Tür.
12. **Rauchtest (PR 3):**
    - Ein Job `cloudflare-smoke` in `.github/workflows/ci.yml`. Er nutzt `docker compose -f docker/compose.dev.yml --profile cloudflare up -d postgres wsproxy`, den Fake-Server (`node apps/web/e2e/fakes/providers.ts`) und `wrangler dev` wie im README.
    - Die Prüfungen laufen als Playwright-Projekt in `apps/web/playwright.smoke.config.ts` mit `e2e/smoke/cloudflare.smoke.ts`, gestartet mit `vp run --filter web smoke:cloudflare`.
    - Der scheiternde Cron ist ein eigener Schritt im Job: `wsproxy` stoppen, Cron auslösen, Envelope prüfen.
    - Das Hochladen eines Logos nach R2 bleibt eine Handprüfung im README.

## Review Focus

1. **Ein Fehler, der Daten im Text trägt, in `cause`, `AggregateError` oder in eigenen Feldern.** Beispiele: ein Drizzle-Fehler mit Query und Parametern, ein `AggregateError` aus `retention`, ein Fehler mit `.email` oder `.response`.
   - Erwartet: Das Event trägt nur `name` und `errorLabelWithCause`, keine Meldung und kein Feld.
   - Test: Task 2 (`sanitizeEvent`, `serverEvent`) und Task 3 (Envelope-Bytes).
2. **Sentry ist nicht erreichbar oder hängt.** `fetch` wirft, antwortet `429` mit `Retry-After` oder kommt nie zurück.
   - Erwartet: `reportError` kehrt sofort zurück und wirft nie. Es entsteht keine unbehandelte Abweisung, und `monitoring send failed` steht höchstens einmal im Log. `flushMonitoring(2000)` endet nach höchstens 2 s.
   - Test: Task 3.
3. **Ein gefälschter Bericht an `/api/errors`.**
   - Beispiele: Stack-Zeilen mit `https://evil.test/a.js?token=…`, `file:///Users/alice/…` oder `at alice@example.org (x:1:1)`. Dazu ein Bericht mit 20 000 Bytes ohne `Content-Length`, `Origin: https://evil.test` und 1000 Berichte in einer Minute.
   - Erwartet: kein Token, keine Adresse und kein Home-Pfad im Event; `413`, `403`; höchstens 30 Events pro Minute; die Meldungen des Servers bleiben möglich.
   - Test: Task 7.
4. **Fehler vor `configureMonitoring` oder bei ungültiger Umgebung.** Beispiele: ein `EnvError` beim Start unter Node, eine fehlende DSN, Migrationen, die scheitern.
   - Erwartet: nur das Log und kein Wurf aus der Tür. Bei gescheiterten Migrationen geht das Event vor `process.exit(1)` hinaus (Flush).
   - Test: Task 3 und Task 4.
5. **Eine Instanz ohne DSN.**
   - Erwartet: genau die Logzeilen von heute, `POST /api/errors` antwortet `404`, der Browser hängt keine Listener an, und `loadFrame` liefert `reportErrors: false`.
   - Test: Task 3, Task 7, Task 8.

Die Dateien stehen im Block **Files** jedes Tasks. Tests liegen neben dem Code, E2E unter `apps/web/e2e`.

---

# PR 1 – Server und Datenschutz (Issue #98)

### Task 0: Design, Plan, Spec und Fahrplan

**Files:**
- Modify: Design (Status „Freigegeben 2026-12-12“), `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (6.10 und die Liste der Funktionen nach Design 13), Fahrplan (Design 13)
- Add: dieser Plan

- [ ] **Step 1:** Spec und Fahrplan nach Design 13 anpassen.
  - Fahrplan: Zeile „7a Fehlerüberwachung“ zwischen 7 und 8 mit Design, Plan und den PRs #98, #99, #45. Der Zeitplan zieht die Sentry-Zeile auf ab 2026-12-12 vor.
  - Fahrplan: Der Punkt „Betriebsüberwachung“ nennt die Entscheidungen 1 bis 5.
  - Fahrplan, Teilplan 8: die Anleitung aus Design 10.4 und Sentry in den Vorlagen der Website.
- [ ] **Step 2: Commit** (über `commit-and-pr`, Branch `feat/98-sentry-server`): `docs: add design and plan of sub-plan 7a`

---

### Task 1: Einstellungen, Abhängigkeiten, Release

**Files:**
- Modify: `pnpm-workspace.yaml` (Catalog), `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/src/platform/env.d.ts`, `apps/web/src/server/env.ts`, `apps/web/.env.example`
- Create: `apps/web/src/server/monitoring/release.ts`
- Test: `apps/web/src/server/env.test.ts`, `apps/web/src/server/monitoring/release.test.ts`

**Interfaces:**
- Produces:

```ts
// server/env.ts
interface SentrySettings { readonly dsn: string; readonly environment: string }
interface Env { /* … */ sentry: SentrySettings | null }
// VARIABLE_ORDER: 'SENTRY_DSN', 'SENTRY_ENVIRONMENT' nach 'HEARTBEAT_URL'
// server/monitoring/release.ts
const RELEASE: string; // `vereinsbote@${import.meta.env.VITE_VB_VERSION}`
```

- [ ] **Step 1: Write the failing tests** (`env.test.ts`, neuer `describe('SENTRY_DSN')`)
  - Angenommen: `https://0123456789abcdef0123456789abcdef@o4507.ingest.de.sentry.io/4508` → `env.sentry` ist `{ dsn: <derselbe Text>, environment: 'production' }`.
  - Abgelehnt mit `EnvError` und `variables` gleich `['SENTRY_DSN']`; die Meldung enthält den Wert nicht. Die Fälle:
    - `…@o1.ingest.us.sentry.io/1` und `…@o1.ingest.sentry.io/1`
    - `…@sentry.io/1`, `…@sentry.example.org/1`
    - `http://…@o1.ingest.de.sentry.io/1`, `https://…@o1.ingest.de.sentry.io:443/1`
    - `…/1?x=1`, `…/1#x`
    - `https://key:secret@…/1`, `https://@…/1`, `https://…@o1.ingest.de.sentry.io/`, `…/abc`, ein Schlüssel mit 31 Zeichen
  - Lokal: `http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1` angenommen bei `APP_URL=http://localhost:3000` (die Regel fragt die Plattform nicht ab, anders als `DEV_PROVIDERS_URL`). Bei `APP_URL=https://verein.example.org` abgelehnt.
  - `SENTRY_ENVIRONMENT=preview` → `environment: 'preview'`. `Preview` und ein Wert mit 65 Zeichen → `EnvError(['SENTRY_ENVIRONMENT'])`, aber nur mit DSN; ohne DSN bleibt ein ungültiger Wert ungeprüft und `env.sentry` ist `null`.
  - Ohne beide Variablen: `env.sentry === null`.
  - `release.test.ts`: `RELEASE` passt auf `^vereinsbote@\d+\.\d+\.\d+` und enthält die Version aus `apps/web/package.json`.
- [ ] **Step 2: Run to verify they fail**: `vp test run apps/web/src/server/env.test.ts apps/web/src/server/monitoring` → FAIL
- [ ] **Step 3: Implement**
  - Schema-Regeln wie `toDevProvidersUrl`. Die lokale Ausnahme prüft eine Funktion `misplacedSentryDsn` nach dem Muster von `misplacedNeonProxy` (ohne Plattform).
  - Catalog-Einträge, `define` (Entscheidung 7).
  - `.env.example` bekommt beide Variablen mit Kommentar: nur EU, DPA in Sentry annehmen.
- [ ] **Step 4: Verify**: `vp test run apps/web/src/server` → PASS; `pnpm check:catalog`, `pnpm check:vite-plus`, `vp check` → grün
- [ ] **Step 5: Commit**: `feat(monitoring): read the sentry settings`

---

### Task 2: Event, Positivliste, Drosselung

**Files:**
- Create: `apps/web/src/server/monitoring/event.ts`, `apps/web/src/server/monitoring/throttle.ts`
- Test: `event.test.ts`, `throttle.test.ts`

**Interfaces:**
- Consumes: `errorLabelWithCause` (`@/server/error-label`), `PlatformName`.
- Produces:

```ts
// server/monitoring/event.ts
import type { ErrorEvent, Event, StackFrame } from '@sentry/core';
type MonitoringRuntime = PlatformName | 'browser';
/** Baut das Event eines Server-Fehlers: Typ, Label, Frames, Tags, Fingerprint (Design 7.2). */
function serverEvent(source: string, error: unknown, runtime: PlatformName): ErrorEvent;
/** Die Positivliste: ein neues Event nur aus den erlaubten Feldern; das `beforeSend` des Clients. */
function sanitizeEvent(event: Event): ErrorEvent;
function trimFilename(filename: string): string; // Entscheidung 8, Server-Regeln
function toFrames(frames: readonly StackFrame[], trim: (filename: string) => string): StackFrame[]; // höchstens 50, nur die fünf Felder
/** `source|value|route|<filename>:<function>` des obersten Frames mit `in_app`. */
function throttleKey(event: ErrorEvent): string;
// server/monitoring/throttle.ts
type Lane = 'browser' | 'server';
interface Throttle { allow(lane: Lane, key: string): boolean }
function createThrottle(options: Readonly<{ now: () => number; windowMs?: number; perMinute?: number; maxKeys?: number }>): Throttle;
```

- [ ] **Step 1: Write the failing tests**
  - `serverEvent('server function failed', error, 'node')`. Der Fehler ist ein `TypeError` mit der Meldung `kontakt alice@example.org token=abc123`, einer `cause` mit `code: '23505'`, einem Feld `email` und einem Stack aus `/home/alice/vb/apps/web/dist/node/server/_chunks/x.mjs:10:5` und `node_modules/.pnpm/drizzle-orm@1/node_modules/drizzle-orm/session.js:3:1`. Erwartet:
    - `exception.values[0]` ist `{ type: 'TypeError', value: 'TypeError (cause: 23505)', mechanism: { type: 'generic', handled: true } }` mit Frames.
    - `JSON.stringify(event)` enthält weder `alice`, `example.org`, `abc123` noch `/home/`.
    - Ein Frame ist `dist/node/server/_chunks/x.mjs` mit `in_app: true`, einer `node_modules/drizzle-orm/session.js` mit `in_app: false`.
    - `tags` ist `{ source: 'server function failed', runtime: 'node' }`, `fingerprint` ist `['{{ default }}', 'server function failed']`, dazu `level: 'error'` und `platform: 'node'`.
  - `serverEvent(…, 'HTTP 503', …)` → `type: 'Report'`, `value: 'HTTP 503'`, keine Frames. `serverEvent(…, { a: 1 }, …)` → `type: 'Report'`, `value: 'unknown'`. Ein `error.name` außerhalb `^[\w.$]{1,100}$` wird `Error`.
  - `AggregateError` aus zwei Fehlern mit Adressen ergibt den Wert `AggregateError` und keine Adresse.
  - 80 Frames ergeben 50, die jüngsten.
  - `sanitizeEvent` auf einem Event mit `message`, `request` (URL mit Token, Header, Cookies), `user` (`ip_address`), `breadcrumbs`, `contexts`, `extra`, `server_name`, `modules`, `sdk`, `transaction`, `spans` und Frames mit `context_line`, `pre_context`, `vars` und `abs_path`: Es behält genau `event_id`, `timestamp`, `level`, `platform`, `release`, `environment`, `tags` (nur `source`, `runtime`, `route` mit String-Werten), `fingerprint` und `exception` mit den fünf Frame-Feldern.
  - `trimFilename`, je Eingabe → Ausgabe:
    - `file:///app/apps/web/dist/node/server/index.mjs?v=1#x` → `dist/node/server/index.mjs`
    - `/var/task/.vercel/output/functions/__server.func/index.mjs` → `.vercel/output/functions/__server.func/index.mjs`
    - `index.js` → `index.js`
    - `node:internal/process/task_queues` → bleibt
    - `/Users/alice/x/node_modules/.pnpm/a@1/node_modules/a/b.js` → `node_modules/a/b.js`
  - `throttleKey` zweier Fehler mit gleichem Label, aber verschiedenem oberstem App-Frame unterscheidet sich, bei gleichem Frame ist er gleich.
  - Throttle mit fester Uhr:
    - Gleicher Schlüssel bei 0 ms und bei 3 599 999 ms → `true`, dann `false`; bei 3 600 000 ms wieder `true`.
    - 31 verschiedene Server-Schlüssel in einer Minute → der 31. ist `false`. Ein Browser-Schlüssel danach ist `true`, und nach 60 000 ms ist ein Server-Schlüssel wieder `true`.
    - Mit 600 Schlüsseln bleiben höchstens 500 im Speicher, und ein abgelaufener Schlüssel ist wieder erlaubt.
- [ ] **Step 2: Run to verify they fail**: `vp test run apps/web/src/server/monitoring` → FAIL
- [ ] **Step 3: Implement**: Frames mit `createStackParser(nodeStackLineParser())` aus `@sentry/core` bzw. `@sentry/core/server` parsen.
- [ ] **Step 4: Verify**: `vp test run apps/web/src/server/monitoring` → PASS
- [ ] **Step 5: Commit**: `feat(monitoring): build events from a positive list`

---

### Task 3: Client, Transport und die Tür

**Files:**
- Create: `apps/web/src/server/monitoring/monitor.ts`, `apps/web/src/server/monitoring/report.ts`
- Test: `monitor.test.ts`, `report.test.ts`

**Interfaces:**
- Consumes: `serverEvent`, `sanitizeEvent`, `throttleKey`, `createThrottle` (Task 2); `SentrySettings` und `RELEASE` (Task 1).
- Produces:

```ts
// server/monitoring/monitor.ts
interface MonitorSetup {
  readonly sentry: SentrySettings;
  readonly runtime: PlatformName;
  readonly release: string;
  /** Hält eine Sendung am Leben; bekommt nur Promises, die nie abgewiesen werden. */
  readonly waitUntil: (promise: Promise<unknown>) => void;
  readonly fetch?: typeof fetch; // Standard: globalThis.fetch
  readonly now?: () => number; // Standard: Date.now
  /** Einmal pro Isolate, wenn eine Sendung scheitert: das Label des Fehlers. */
  readonly onSendFailure: (label: string) => void;
}
interface Monitor {
  report(source: string, error: unknown): void; // Spur `server`, gedrosselt
  flush(timeoutMs: number): Promise<void>;
}
function createMonitor(setup: MonitorSetup): Monitor;
// server/monitoring/report.ts
type LogValue = number | string;
const CONDITION_SOURCES: readonly [/* Entscheidung 5, in dieser Reihenfolge */];
type ConditionSource = (typeof CONDITION_SOURCES)[number];
interface MonitoringSetup { readonly env: Env; readonly waitUntil: Platform['waitUntil'] } // Laufzeit aus platformName()
function configureMonitoring(setup: MonitoringSetup): void; // erster Aufruf pro Isolate gewinnt; ohne `env.sentry` kein Monitor
function reportError(source: string, error: unknown, ...logValues: readonly LogValue[]): void;
function logCondition(source: ConditionSource, ...logValues: readonly LogValue[]): void;
function flushMonitoring(timeoutMs: number): Promise<void>; // ohne Monitor sofort fertig
```

- [ ] **Step 1: Write the failing tests**
  - `monitor.test.ts` mit einem `fetch`, das URL, Header und Body festhält:
    - Ein Bericht ergibt eine Anfrage an `http://localhost:3200/sentry/api/1/envelope/` (lokale DSN des Tests). Der Envelope hat eine Kopfzeile ohne `server_name`, IP oder Benutzer und ein Item `event` nach der Positivliste mit `release` und `environment`.
    - Der Body enthält keinen Wert aus dem Fehler (Fall aus Task 2), keinen Item-Typ außer `event` und kein `client_report`.
    - `waitUntil` bekam genau ein Promise; es löst sich auch dann auf, wenn `fetch` abweist.
    - `fetch` wirft → `report` wirft nicht, `onSendFailure` wird einmal gerufen, auch bei drei Fehlschlägen.
    - `fetch` antwortet `429` mit `Retry-After: 60` → der nächste Bericht innerhalb von 60 s sendet nicht.
    - `fetch` kommt nie zurück → `flush(2000)` endet nach höchstens 2 s (falsche Uhr von Vitest).
    - Derselbe Fehler zweimal → eine Anfrage.
  - `report.test.ts` (`console.error` beobachtet):
    - Ohne `configureMonitoring`: `reportError('outbox send failed', error, 'ECONNRESET')` druckt genau `['outbox send failed', 'ECONNRESET']`, sendet nichts und wirft nicht.
    - Mit einer `env` ohne `sentry`: dasselbe.
    - Mit DSN wird zusätzlich gesendet; die weiteren Log-Werte (`'step-a'`, eine ID) stehen nicht im Envelope.
    - `logCondition('graph bounces skipped', 'connection.disturbed')` druckt die Zeile und sendet auch mit DSN nichts.
    - `CONDITION_SOURCES` ist genau die Liste aus Entscheidung 5.
    - Ein zweites `configureMonitoring` mit einer anderen DSN ändert das Ziel nicht.
    - Ein Sendefehler druckt einmal `['monitoring send failed', <Label>]`.
- [ ] **Step 2: Run to verify they fail**: `vp test run apps/web/src/server/monitoring` → FAIL
- [ ] **Step 3: Implement**
  - Der Client: `new ServerRuntimeClient({ dsn, environment, release, platform: 'node', runtime: { name: runtime }, integrations: [], defaultIntegrations: false, sendDefaultPii: false, sendClientReports: false, maxBreadcrumbs: 0, stackParser, transport, beforeSend: sanitizeEvent, beforeSendTransaction: () => null })`, dann `client.init()`.
  - Senden mit `client.captureEvent(serverEvent(...), {}, new Scope())`, nachdem die Drosselung zugestimmt hat.
  - Transport: `createTransport(options, makeRequest)`. `makeRequest` ruft `fetch(url, { method: 'POST', body, headers })` und reicht dieses Promise, gegen Abweisung gesichert, an `waitUntil`.
- [ ] **Step 4: Verify**: `vp test run apps/web/src/server/monitoring` → PASS
- [ ] **Step 5: Commit**: `feat(monitoring): add the door for errors`

---

### Task 4: Die Tür an jeder Stelle, Monitoring auf allen Plattformen

**Files:**
- Modify: jede Datei mit `console.error` (Entscheidung 5: 37 Stellen `reportError`, 10 Stellen `logCondition`, `logAuthEvent` mit beiden Zweigen), `apps/web/src/platform/context.ts`, `node-server.ts`, `cloudflare-worker.ts`
- Create: `apps/web/src/server/monitoring/sites.test.ts`
- Test: die vorhandenen Tests der geänderten Module (ihre Erwartungen an `console.error` bleiben gültig), `apps/web/src/platform/background.test.ts`

**Interfaces:**
- Consumes: `configureMonitoring`, `reportError`, `logCondition`, `flushMonitoring` (Task 3).
- Produces: `cloudflareBackgroundRunner(): Promise<Platform['waitUntil']>` in `platform/context.ts`.

- [ ] **Step 1: Write the failing test** `sites.test.ts`. Er liest alle `.ts`/`.tsx` unter `apps/web/src` ohne `*.test.*`, ohne `*-cli.ts` und ohne `server/monitoring/report.ts`. Erwartet:
  - kein `console.error(`;
  - jede Datei aus der Tabelle in Entscheidung 5 enthält `logCondition('<Quelle>'`;
  - `server/sending/outbox-step.ts` enthält `reportError('outbox send failed'`, und `server/tick/tick.ts` enthält beide Formen von `tick heartbeat failed`.
- [ ] **Step 2: Run to verify it fails**: `vp test run apps/web/src/server/monitoring/sites.test.ts` → FAIL
- [ ] **Step 3: Implement**
  - Stelle für Stelle umstellen, mit gleichem Text und gleichen Argumenten (Entscheidung 6). Die `oxlint-disable no-console`-Kommentare fallen weg.
  - In Server-Funktions-Dateien und in `__root.tsx` die Tür per dynamischem `import('@/server/monitoring/report')` laden, wie heute `error-label`.
  - `configureMonitoring` an den Stellen aus Entscheidung 3.
  - Node: Der `close`-Hook ruft `await flushMonitoring(2000)` nach `pool.close()`. Scheitern die Migrationen, ruft er `reportError(...)`, dann `await flushMonitoring(2000)`, dann `process.exit(1)`.
- [ ] **Step 4: Verify**: `vp test` → PASS; `vp check` → 0 Fehler, 0 Warnungen
- [ ] **Step 5: Commit**: `feat(monitoring): report errors on all platforms`

---

### Task 5: Sentry in den Datenschutz-Vorlagen

**Files:**
- Modify: `packages/privacy/src/profile.ts` (`errorMonitoring: boolean | null`, `GENERIC_PROFILE` `null`), `processors.ts` (`PROVIDERS.sentry`, Zweck `errorMonitoring`, Zeile `sentry` nach `heartbeat`, Texte nach Design 10.2), `record-of-processing.ts` (Maßnahme `errorMonitoring`), `sources.md` (Abschnitt „Sentry (error monitoring)“ mit der Tabelle aus Design 10.3), die Profile in allen Tests des Pakets
- Modify: `apps/web/src/server/privacy/profile.ts` (`errorMonitoring: env.sentry !== null`), `profile.test.ts`
- Test: `processors.test.ts`, `record-of-processing.test.ts`, `index.test.ts`, `apps/web/src/server/privacy/profile.test.ts`

**Interfaces:**
- Consumes: `Env.sentry` (Task 1).
- Produces: `PrivacyProfile.errorMonitoring: boolean | null`.

- [ ] **Step 1: Write the failing tests**
  - `errorMonitoring: true`: eine Zeile mit dem Anbieter `Sentry – Functional Software, Inc. d/b/a Sentry, 45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA` und dem Zweck „Fehlerüberwachung (Sentry)“. Der Vertrag nennt `5.1.0`, `29.05.2024` und `https://sentry.io/legal/dpa/`. Der Ort nennt Frankfurt und die Daten in den USA, die Übermittlung DPF und `2021/914`.
  - `false` ergibt keine Zeile, `null` die Zeile mit „, falls genutzt“ bzw. „, if used“.
  - `de` und `en` haben dieselbe Struktur; die Sentry-Zeile steht nach der Heartbeat-Zeile.
  - Verzeichnis:
    - Sentry steht unter den Empfängern und in den Drittländern mit Sitz USA.
    - Die Maßnahme „Fehlerüberwachung ohne personenbezogene Daten“ erscheint bei `true`, bei `null` mit „(falls genutzt)“ und fehlt bei `false`.
  - Jede Sentry-URL aus `PROVIDERS.sentry` steht in `sources.md` (der vorhandene Test der Quellen deckt das ab, sobald die Fakten in `PROVIDERS` stehen).
  - `instanceProfile`: `errorMonitoring` ist `true` mit DSN, sonst `false`. `JSON.stringify(profile)` enthält weder die DSN noch `ingest.de.sentry.io`.
- [ ] **Step 2: Run to verify they fail**: `vp test run packages/privacy apps/web/src/server/privacy/profile.test.ts` → FAIL
- [ ] **Step 3: Implement** nach Design 10.1–10.3. `AS_OF` bleibt `2026-12-12`. Wird später als an diesem Tag umgesetzt, die Seiten neu lesen und alles zusammen setzen (Design 10.3).
- [ ] **Step 4: Verify**: `vp test run packages/privacy apps/web/src/server/privacy` → PASS
- [ ] **Step 5: Commit**: `feat(privacy): add sentry as a processor`

---

### Task 6: Fake-Endpunkt, E2E, Bundle-Prüfung, Doku, PR 1

**Files:**
- Modify: `apps/web/e2e/fakes/providers.ts` (Entscheidung 9), `apps/web/e2e/helpers/providers.ts` (`sentryEnvelopes()`, `resetSentry()`), `apps/web/e2e/env.ts` (`SENTRY_DSN`, `SENTRY_ENVIRONMENT`), `apps/web/playwright.config.ts` (Projekt `monitoring`), `apps/web/e2e/privacy.e2e.ts` (Sentry-Zeile)
- Create: `apps/web/e2e/monitoring.e2e.ts`
- Modify: `apps/web/src/platform/security-headers.test.ts` (keine Policy nennt `sentry`)
- Modify: `.github/workflows/ci.yml`, Job `build`: neue Prüfung für alle drei Ziele.
  - Server-Bundle: kein `node_modules/(@sentry/node|@sentry/node-core|@opentelemetry|@sentry-internal/replay|@sentry-internal/feedback)/`.
  - Client-Assets: kein `__SENTRY__` und kein `ingest.de.sentry.io`.
  - Die Verzeichnisse wie im vorhandenen Schritt per `case`. Die Client-Pfade je Ziel prüft der Builder am Build.
- Modify: `README.md` (Umgebungsvariablen; unter „Operations“ ein Abschnitt „Error monitoring (Sentry)“ mit dem Verweis auf die Anleitung in Teilplan 8), `AGENTS.md` (goldene Regel zu Logs: durch `reportError`/`logCondition`; „Where to look“: `monitoring.md`), `CONTRIBUTING.md` (Zeile zu Logs), `docs/agents/monitoring.md` (neu: Tür, Betriebszustände, Positivliste, Drosselung, Plattformen, Fake-Endpunkt), `docs/agents/server-platform.md`, `docs/agents/privacy.md`, `docs/agents/stack.md`, `docs/agents/testing.md`
- Create: `.changeset/<name>.md` (`web: minor`): `Report unexpected server errors to Sentry when SENTRY_DSN is set (EU region only), without personal data.`

- [ ] **Step 1: Write the failing E2E test** `monitoring.e2e.ts`:
  - Ein geworfener Fehler auf dem Server wird ausgelöst und erscheint als Event mit seiner Quelle, `runtime: 'node'` und `environment: 'e2e'`.
    - Auslöser ist ein neuer Schalter `POST /__control/graph/unreadable`. Danach antwortet die nächste Graph-Anfrage `200` mit einem Body, der kein JSON ist.
    - Die Seite, die die Anfrage stellt, wählt der Builder so, dass eine `reportError`-Stelle trifft und keine aus Entscheidung 5.
  - Letzter Test: Kein gesammelter Envelope enthält eine Adresse (`/[\w.+-]+@[\w-]+\.(?:test|org)\b/`), `APP_SECRET`, `CRON_SECRET`, `SETUP_TOKEN`, einen Namen aus den Fixtures der E2E-Tests (der Builder sammelt sie in einer Liste in `monitoring.e2e.ts`) oder `E2E_URL`.
  - `privacy.e2e.ts`: Die Datenschutz-Seite zeigt eine Zeile „Sentry“.
- [ ] **Step 2: Run to verify it fails**: `vp run --filter web e2e` (Projekte `privacy`, `monitoring`) → FAIL
- [ ] **Step 3: Implement** Fake-Endpunkt, Schalter, Umgebung, Projekt, CI-Prüfung und Doku.
- [ ] **Step 4: Verify**: `vp check`, `vp test`, `vp run --filter web e2e` → grün; alle drei Builds lokal (`build:node`, `build:vercel`, `build:cloudflare`) und die neue grep-Prüfung von Hand
- [ ] **Step 5: Commit und PR**:
  - Commit: `feat(monitoring): report server errors to sentry`.
  - PR mit dem Titel `feat(monitoring): report server errors to sentry` und `Closes #98`. Auto-fix an, Sonar prüfen.
  - Board und Issue #98 auf In review.

---

# PR 2 – Browser (Issue #99)

### Task 7: Route `/api/errors` und das Browser-Event

**Files:**
- Create: `apps/web/src/server/monitoring/browser-event.ts`, `apps/web/src/server/monitoring/error-report-request.ts`, `apps/web/src/routes/api/errors.ts`
- Modify: `apps/web/src/server/monitoring/monitor.ts` (`reportBrowser`), `report.ts` (`reportBrowserError`)
- Test: `browser-event.test.ts`, `error-report-request.test.ts`, `monitor.test.ts`

**Interfaces:**
- Consumes: `sanitizeEvent`, `toFrames`, `throttleKey`, Spur `browser` (Task 2); `checkBodySize` (`@/platform/body-limit`); `getAppServices` (`@/platform/context`).
- Produces:

```ts
// server/monitoring/browser-event.ts
const errorReportSchema: z.ZodType<ErrorReport>; // strictObject, Werte aus „Feste Werte“
interface ErrorReport { readonly kind: 'error' | 'rejection' | 'route'; readonly name: string; readonly stack: string; readonly route: string }
const BROWSER_SOURCES: Readonly<Record<ErrorReport['kind'], string>>; // error → 'browser error', rejection → 'browser rejection', route → 'route error'
function browserEvent(report: ErrorReport): ErrorEvent; // defaultStackParser, Pfade nach Entscheidung 8, `value` = `name`, tags { source, runtime: 'browser', route }, mechanism handled: false (route: true), platform 'javascript'
// server/monitoring/monitor.ts
interface Monitor { /* … */ reportBrowser(report: ErrorReport): void } // Spur `browser`
// server/monitoring/report.ts
function reportBrowserError(report: ErrorReport): void; // ohne Monitor: nichts, kein Log
// server/monitoring/error-report-request.ts
interface ErrorReportDeps { readonly appOrigin: string; readonly enabled: boolean; readonly report: (report: ErrorReport) => void }
async function handleErrorReport(request: Request, deps: ErrorReportDeps): Promise<Response>;
```

- [ ] **Step 1: Write the failing tests**
  - `handleErrorReport`:
    - Mit `enabled: false` → `404`, und `report` wird nicht gerufen.
    - `Origin: https://evil.test` ohne `Sec-Fetch-Site` → `403`; `Sec-Fetch-Site: cross-site` → `403`; `Sec-Fetch-Site: same-origin` → weiter; `Origin` gleich `appOrigin` → weiter.
    - `Content-Type: text/plain` → `400`.
    - 20 000 Bytes als Strom ohne `Content-Length` → `413`.
    - Kein JSON, ein Feld zu viel, `name: 'a b'`, `route: '/contacts/42?x'` → je `400`.
    - Ein gültiger Bericht → `204` ohne Body, `report` einmal gerufen.
  - `browserEvent`: Ein Chrome-Stack beginnt mit `TypeError: alice@example.org fehlt` und hat Frames mit `http://localhost:3100/assets/index-Abc.js?v=1:1:2000` und `https://evil.test/x.js?token=abc:1:1`. Dazu kommt die Zeile `    at alice@example.org (x:1:1)`. Erwartet:
    - Frames `/assets/index-Abc.js` und `/x.js`.
    - `JSON.stringify(event)` enthält weder `alice`, `token`, `evil.test` noch `localhost`.
    - `value` ist `TypeError`, `tags.route` ist `/contacts/$contactId`, `tags.runtime` ist `browser`.
  - Stacks aus Firefox (`fn@http://…/a.js:1:2`) und Safari ergeben Frames ohne Origin und Query.
  - `monitor.reportBrowser`: 31 verschiedene Berichte in einer Minute ergeben 30 Anfragen; ein Server-Bericht danach sendet noch.
- [ ] **Step 2: Run to verify they fail**: `vp test run apps/web/src/server/monitoring` → FAIL
- [ ] **Step 3: Implement**
  - Die Route `createFileRoute('/api/errors')` mit `server.handlers.POST`. Sie lädt `getAppServices` und die Tür per dynamischem Import.
  - Sie gibt `enabled: env.sentry !== null`, `appOrigin: env.appUrl.origin` und `report: reportBrowserError` mit.
  - Die Größe prüft `checkBodySize(request, 16_384)`, danach liest sie den Body.
- [ ] **Step 4: Verify**: `vp test run apps/web/src/server/monitoring` → PASS; `vp check` → grün
- [ ] **Step 5: Commit**: `feat(monitoring): accept error reports from the browser`

---

### Task 8: Der Melder im Browser

**Files:**
- Create: `apps/web/src/components/monitoring/error-reporter.ts`, `apps/web/src/components/monitoring/error-reporter-mount.tsx`
- Modify: `apps/web/src/routes/__root.tsx` (`loadFrame` gibt `reportErrors` zurück, auch ohne Sitzung; die Shell rendert `<ErrorReporterMount enabled={data?.reportErrors ?? false} />`), `apps/web/src/router-defaults.ts` (`defaultOnCatch: reportRouteError`), `apps/web/src/platform/server-fn-errors.ts` (exportiert `SERVER_FUNCTION_ERROR_MESSAGE`)
- Test: `error-reporter.test.ts`, `apps/web/src/routes/__root.test.ts` (falls vorhanden, sonst im E2E)

**Interfaces:**
- Consumes: `ErrorReport` (nur als Typ, Task 7); `SERVER_FUNCTION_ERROR_MESSAGE`.
- Produces:

```ts
// components/monitoring/error-reporter.ts (keine Server-Importe, kein Sentry-Code)
function stackWithoutMessage(stack: string): string; // ab der ersten Frame-Zeile (V8 `^\s+at `, Gecko/WebKit `^[^@\s]*@.+:\d+:\d+$`), höchstens 8192 Zeichen
function toErrorReport(kind: ErrorReport['kind'], error: unknown, route: string): ErrorReport | null; // null für ServerFunctionError (Name oder Meldung), Redirects, Not-Found
interface ErrorReporter { report(kind: ErrorReport['kind'], error: unknown): void }
function createErrorReporter(options: Readonly<{ send: (report: ErrorReport) => void; route: () => string; maxReports?: number }>): ErrorReporter; // 10 pro Dokument, Duplikate (name + erste Frame-Zeile) einmal
/** Hängt `error`, `unhandledrejection` und `reportRouteError` an; einmal pro Dokument; gibt das Abhängen zurück. */
function installErrorReporter(target: Window, route: () => string): () => void;
function reportRouteError(error: unknown): void; // ohne Installation: nichts
// components/monitoring/error-reporter-mount.tsx
function ErrorReporterMount(props: Readonly<{ enabled: boolean }>): null; // useEffect, Route = routeId des tiefsten Treffers aus useRouter().state.matches
```

- [ ] **Step 1: Write the failing tests** (`error-reporter.test.ts`, Fenster aus `happy-dom` oder ein eigenes `EventTarget`, wie in den vorhandenen Komponententests)
  - `stackWithoutMessage`:
    - Bei `TypeError: a\nmehrzeilig alice@example.org\n    at f (http://x/a.js:1:2)` bleibt nur die `at`-Zeile.
    - Ein Gecko-Stack bleibt.
    - 20 000 Zeichen werden auf 8192 gekürzt.
  - `toErrorReport`:
    - `new TypeError('x')` → `{ kind, name: 'TypeError', stack, route }` ohne `x`.
    - Ein Fehler mit `name: 'ServerFunctionError'` → `null`, ebenso ein `Error` mit der Meldung `SERVER_FUNCTION_ERROR_MESSAGE`, `redirect(...)` und `notFound()`.
    - Ein String als Abweisung → `name: 'NonError'`, `stack: ''`.
  - `createErrorReporter`: 12 verschiedene Fehler → 10 gesendet; derselbe zweimal → einmal.
  - `installErrorReporter`:
    - Ein `ErrorEvent` und ein `PromiseRejectionEvent` am Fenster senden je einen Bericht mit der Route des Treffers.
    - Nach dem Abhängen sendet nichts mehr, ein zweites Installieren hängt nichts doppelt an.
    - Gesendet wird mit `fetch('/api/errors', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' } })`; ein `fetch`, das abweist, wirft nicht und loggt nicht.
  - `ErrorReporterMount` mit `enabled: false` hängt keinen Listener an.
- [ ] **Step 2: Run to verify they fail**: `vp test run apps/web/src/components/monitoring` → FAIL
- [ ] **Step 3: Implement**. `loadFrame` liest `reportErrors` aus `getAppServices()` (auf Cloudflare ohne Datenbank).
- [ ] **Step 4: Verify**: `vp test` → PASS; `vp check` → grün
- [ ] **Step 5: Commit**: `feat(monitoring): report browser errors`

---

### Task 9: E2E, Doku, PR 2

**Files:**
- Modify: `apps/web/e2e/monitoring.e2e.ts`, `README.md` (Abschnitt „Error monitoring (Sentry)“: Browser über `/api/errors`), `docs/agents/monitoring.md`, `docs/agents/frontend.md` (Melder, `defaultOnCatch`, keine neue CSP-Quelle)
- Create: `.changeset/<name>.md` (`web: minor`): `Report browser errors to Sentry through the instance, without the message or any personal data.`

- [ ] **Step 1: Write the failing E2E tests** (vor der Prüfung am Ende):
  - Auf `/contacts` (angemeldet) wirft der Test im Browser `setTimeout(() => { throw new TypeError('e2e alice@example.org') })`. Erwartet: ein Event mit `runtime: 'browser'`, `value: 'TypeError'`, `route: '/contacts'`, ohne `alice`.
  - Der Fehlerfall aus Task 6 (`/__control/graph/unreadable`) im Browser ergibt kein zusätzliches Browser-Event: Ein `ServerFunctionError` kommt nicht doppelt.
  - `curl`-artig per `request.post('/api/errors')` mit `Origin: https://evil.test` → `403`.
- [ ] **Step 2: Run to verify it fails**: `vp run --filter web e2e` → FAIL
- [ ] **Step 3: Implement** die Doku.
- [ ] **Step 4: Verify**: `vp check`, `vp test`, `vp run --filter web e2e` → grün; die CI-Prüfung der Client-Assets (Task 6) bleibt grün
- [ ] **Step 5: Commit und PR**:
  - Commit: `feat(monitoring): report browser errors to sentry`.
  - PR mit dem Titel `feat(monitoring): report browser errors to sentry` und `Closes #99`. Auto-fix an, Sonar prüfen.
  - Nach dem Merge #44 schließen (beide Sub-Issues fertig).

---

# PR 3 – Rauchtest der Cloudflare-Laufzeit (Issue #45)

### Task 10: CI-Job `cloudflare-smoke`

**Files:**
- Create: `apps/web/playwright.smoke.config.ts` (`baseURL: http://localhost:8787`, Chromium, ohne `webServer`), `apps/web/e2e/smoke/cloudflare.smoke.ts`
- Modify: `apps/web/package.json` (Skript `smoke:cloudflare`), `.github/workflows/ci.yml` (Job `cloudflare-smoke`, Actions per SHA, Images per Digest aus `compose.dev.yml`), `README.md` („Local smoke test of the Cloudflare build“ nutzt das Skript; „CI“ nennt den Job), `CONTRIBUTING.md` (CI), `docs/agents/commands.md`, `docs/agents/supply-chain-releases.md`
- Create: `.changeset/<name>.md` (`--empty`)

- [ ] **Step 1: Write the smoke tests** `cloudflare.smoke.ts` nach den Prüfungen des README:
  - `/api/health` → `{ ok: true }`.
  - `/admin/users` abgemeldet → `307` nach `/login`.
  - `/does-not-exist` → `404` mit „Seite nicht gefunden“, mit dem Cookie `locale=en` „Page not found“.
  - `/login` wird gerendert.
  - `/setup` mit dem `SETUP_TOKEN` legt den ersten Admin an und führt zu `/admin/users`; „Abmelden“ führt zurück zu `/login`.
  - `/media/<unbekannt>.png` → `404`.
  - Der Cron (`/cdn-cgi/local/explorer/api/local/scheduled?worker=vereinsbote`) antwortet `"outcome":"ok"`.
  - Ein Fehler im Browser (wie in Task 9) erscheint am Fake-Endpunkt als Event mit `runtime: 'browser'` und ohne Adresse.
- [ ] **Step 2: Run locally against the README setup** (mit `SENTRY_DSN` auf den Fake-Server und gestartetem Fake-Server): `vp run --filter web smoke:cloudflare` → grün. Ein absichtlicher Fehler (z. B. `/api/health` erwartet `{ ok: false }`) → rot.
- [ ] **Step 3: Implement the job**
  - Schritte: Checkout, `setup-vp`, Compose mit Profil `cloudflare` (`postgres`, `wsproxy`), Datenbank anlegen und migrieren, `build:cloudflare`.
  - Dann der Fake-Server und `wrangler dev` mit `--var SENTRY_DSN:http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1` im Hintergrund; warten, bis `/api/health` antwortet.
  - Chromium installieren, `smoke:cloudflare` laufen lassen.
  - Danach der scheiternde Cron: `docker compose … stop wsproxy`, Cron auslösen, dann prüfen. Erwartet: `outcome` ist nicht `ok`, und ein Envelope enthält die Quelle des gescheiterten Laufs (`scheduled tick failed` oder eine andere `reportError`-Quelle des Ticks) mit `runtime: 'cloudflare'` und ohne `postgres://`.
  - Am Ende Spuren als Artefakt (`if: failure()`), Compose herunterfahren.
- [ ] **Step 4: Verify**: Der Job läuft auf dem PR grün. Ein absichtlich kaputter Commit auf dem Branch (z. B. eine falsche Erwartung) macht ihn rot; danach wieder zurücknehmen.
- [ ] **Step 5: Commit und PR**:
  - Commit: `ci: run the cloudflare smoke test`.
  - PR mit dem Titel `ci: run the cloudflare smoke test` und `Closes #45`. Auto-fix an.
  - Nach dem Merge: #43 schließen, Fahrplan: 7a fertig, „Betriebsüberwachung“ erledigt.
