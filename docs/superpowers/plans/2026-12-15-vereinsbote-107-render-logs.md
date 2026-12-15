# Render-Logs ohne Meldungen Implementation Plan (#107)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein fehlgeschlagener Server-Render hinterlässt in den Logs der Produktion keine Meldung und keinen Stack mehr, nur Labels.

**Architecture:** Ein Wächter für `console.error` (`server/monitoring/console-guard.ts`) kürzt jeden Fehler, den ein Framework oder eine Bibliothek ausgibt, auf `errorLabelWithCause` und lässt Texte und Zahlen (die Zeilen der Tür) durch. `server.ts` installiert ihn einmal, nur in Produktionsbauten. Die Tür und `reportingRenderFailures` bleiben unverändert.

**Tech Stack:** TypeScript, Vitest (`vite-plus/test`), TanStack Start (nur gelesen), `build:node` für die Probe.

**Spec:** `docs/superpowers/specs/2026-12-15-vereinsbote-107-render-logs-design.md` (bindend, wo der Plan abweicht).

## Global Constraints

- Alles, was Code ist, ist Englisch; Specs und Pläne sind Deutsch. Die Doku-Website bleibt unverändert (ihr Satz „Das Log enthält nur Codes“ stimmt mit dem Wächter erst ganz).
- Kein `console.error(` im Quelltext außerhalb von `server/monitoring/report.ts`, auch nicht in Kommentaren des Wächters (`sites.test.ts` sucht den Text). Der Wächter speichert die bisherige Funktion und ruft sie auf.
- Der Wächter wirft nie, fängt nichts und ändert nur, was ausgegeben wird.
- TDD: erst der Test, rot sehen, dann der Code. Testdaten erfunden (`example.org`). Imports in `apps/web/src` mit `@/`.
- `vp check` mit 0 Fehlern und 0 Warnungen; Lint-Grenzen: `max-statements` 10, `max-params` 3, `exports-last`, vitest `max-expects` 5, `no-conditional-in-test`.
- Ein Changeset (`'web': patch`, Englisch). AGENTS.md, CONTRIBUTING.md und `docs/agents/monitoring.md` im selben Change; das README bleibt.
- Shell: `export PATH="$HOME/.local/share/vite-plus/bin:$PATH"` vor `vp`. Commits mit `but` über den Skill `commit-and-pr`, Branch `fix/107-render-logs`, keine Claude-Zeilen.

## Review Focus

1. **Das echte Framework:** Die Unit-Tests nutzen Attrappen; dass TanStack bei einem echten Render-Fehler nur Labels loggt, zeigt allein die Probe in Task 3 (Dev-Modus mit Meldung, Node-Bau ohne).
2. **Formatierte Zeilen:** `('%s failed', error)` ergibt `('%s failed', '<label>')`; das Label steht an der Stelle des Fehlers. Test in Task 1.
3. **Eine Konsole, die sich nicht ersetzen lässt** (eingefroren): Der Wächter wirft beim Laden des Moduls nicht (das risse den Worker mit). Test in Task 1.
4. **Doppelter Einbau** (Vite lädt neu, zwei Bundle-Kopien, ein Isolate mit vielen Anfragen): genau eine Hülle. Test in Task 1.
5. **Dev-Modus:** `vp dev` behält Meldung und Stack, weil `server.ts` den Wächter nur unter `import.meta.env.PROD` aufruft. Quelltext-Test in Task 2 und die Probe in Task 3.

---

### Task 1: Der Wächter

**Files:**
- Create: `apps/web/src/server/monitoring/console-guard.ts`
- Test: `apps/web/src/server/monitoring/console-guard.test.ts`

**Interfaces:**
- Consumes: `errorLabelWithCause(error: unknown): string` aus `@/server/error-label`.
- Produces: `interface ErrorSink { error: (...data: unknown[]) => void }` und `guardConsoleError(target?: ErrorSink): void` (Vorgabe: `console`). Nach dem Aufruf ruft `target.error` die bisherige Funktion (mit `target` als `this`) mit bereinigten Argumenten auf: Text (`string`) und Zahl bleiben; ein `Error` wird an derselben Stelle zu `errorLabelWithCause(error)`; alles andere entfällt; bleibt bei einem Aufruf mit Argumenten nichts übrig, geht die feste Zeile `console.error output omitted` hinaus; ein Aufruf ohne Argumente bleibt unverändert. Ist `target.error` schon eine Hülle (Markierung `Symbol.for('vereinsbote.console-guard')` auf der Funktion), tut der Aufruf nichts. Kann `target.error` nicht ersetzt werden, bleibt es ohne Fehler beim Alten.

- [ ] **Step 1: Failing tests** in `console-guard.test.ts` mit einem Attrappen-Ziel (`{ error: vi.fn() }`, nie die echte Konsole). Ein Fehler wie `Object.assign(new Error('connection reset for alice@example.org'), { code: 'ECONNRESET', cause: Object.assign(new Error('refused'), { code: '28P01' }) })`:
  - `cuts an error to its label`: `('Error in renderToReadableStream:', error)` gibt `['Error in renderToReadableStream:', 'ECONNRESET (cause: 28P01)']` weiter, und der JSON-Text der Argumente enthält weder `alice` noch `example.org` noch einen Stack.
  - `keeps the label where the error was`: `('%s failed', error)` gibt `['%s failed', 'ECONNRESET (cause: 28P01)']` weiter.
  - `passes texts and numbers unchanged`: `('tick chain failed', 'E_X', 3)` kommt gleich an.
  - `leaves out objects, null, functions and the React info`: `('Error in renderToReadableStream:', error, { componentStack: '\n    at Page' }, null, () => undefined)` ergibt `['Error in renderToReadableStream:', 'ECONNRESET (cause: 28P01)']`.
  - `says so when nothing is left`: `({ message: 'x' })` gibt `['console.error output omitted']` weiter; ein Aufruf ohne Argumente gibt `[]` weiter.
  - `calls the earlier function on the target`: die bisherige Funktion sieht `this === target`.
  - `wraps once`: zweimal `guardConsoleError(target)`, auch mit einem per `vi.resetModules()` frisch geladenen Modul, danach ruft ein `target.error('x')` die bisherige Funktion genau einmal auf.
  - `does not throw for a target it cannot change`: `Object.freeze({ error: vi.fn() })` wirft nicht, und `error` bleibt dieselbe Funktion.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/monitoring/console-guard.test.ts`). Expected: FAIL (Modul fehlt).
- [ ] **Step 3: Implement** `console-guard.ts` wie in den Interfaces. Die Bereinigung ist eine kleine Funktion über die Argumente; ersetzt wird mit `Reflect.set(target, 'error', hülle)`, dessen Rückgabe `false` stillschweigend bleibt; die Markierung kommt mit `Reflect.set` auf die Hülle. Exporte ans Ende, Kommentare mit JSDoc im Stil von `report.ts`.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/monitoring/console-guard.test.ts`), dann `vp check --fix` und `vp check`. Expected: PASS, 0 Fehler, 0 Warnungen.
- [ ] **Step 5: Commit** die Spec, diesen Plan, den Wächter und seinen Test über `commit-and-pr` auf `fix/107-render-logs`: `fix(monitoring): cut library errors to labels in logs`. Mit `pnpm exec commitlint < Datei` prüfen.

### Task 2: Einbau in `server.ts` und die Tür unter dem Wächter

**Files:**
- Modify: `apps/web/src/server.ts`
- Test: `apps/web/src/server/monitoring/sites.test.ts`, `apps/web/src/server/monitoring/report.test.ts`

**Interfaces:**
- Consumes: `guardConsoleError` (Task 1).
- Produces: `server.ts` ruft `guardConsoleError()` einmal beim Laden auf, vor `createServerEntry`, und nur in der Produktion: `if (import.meta.env.PROD) { guardConsoleError(); }`; der Kopfkommentar der Datei nennt es.

- [ ] **Step 1: Failing test** in `sites.test.ts`: `installs the console guard for production builds only` liest `server.ts` und erwartet `toMatch(/if \(import\.meta\.env\.PROD\) \{\s*guardConsoleError\(\);\s*\}/u)`. Dazu ein Prüftest der Tür in `report.test.ts` (nutzt `quietLog()`): `its lines pass through the console guard unchanged` ruft `guardConsoleError()` über der Spionfunktion der Konsole auf, dann `reportError('page render failed', failure(), 'E_RENDER')` und `logCondition('tick chain failed', 'E_X', 2)`; die Spionfunktion sieht genau `['page render failed', 'E_RENDER']` und `['tick chain failed', 'E_X', 2]`. Die Konsole stellt ein `afterEach` selbst wieder her.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/monitoring`). Expected: der Quelltext-Test schlägt fehl (kein Aufruf in `server.ts`); der Test der Tür ist von Anfang an grün (er hält fest, was der Entwurf zusichert). Sein Beweis: Wird im Wächter vorübergehend die Zahl verworfen, schlägt er fehl; danach zurücksetzen.
- [ ] **Step 3: Implement** den Einbau in `server.ts` (Import `@/server/monitoring/console-guard`).
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/monitoring`), `vp check`. Expected: PASS, 0/0.
- [ ] **Step 5: Commit** mit `fix(monitoring): guard console errors of the server`.

### Task 3: Probe gegen den echten Render, Doku und Changeset

**Files:**
- Modify: `docs/agents/monitoring.md`, `AGENTS.md`, `CONTRIBUTING.md`
- Create: `.changeset/quiet-render-logs.md`
- Throwaway (nicht einchecken): eine Route `apps/web/src/routes/probe-render.tsx`, deren Komponente beim Rendern `new Error('render failed for alice@example.org')` wirft.

**Interfaces:**
- Consumes: `server.ts` mit dem Wächter (Task 2).
- Produces: nichts für andere Tasks.

- [ ] **Step 1: Probe im Dev-Modus** (`docker compose -f docker/compose.dev.yml up -d`, Umgebung wie in `apps/web/e2e/env.ts`, `vp dev`, die Probe-Seite abrufen). Expected: das Log zeigt die Meldung `render failed for alice@example.org` (der Wächter ist im Dev-Modus aus: die Probe trifft die Stellen des Frameworks).
- [ ] **Step 2: Probe im Node-Bau** (`vp run --filter web build:node`, `node dist/node/server/index.mjs` mit derselben Umgebung, dieselbe Seite). Expected: das Log zeigt die Zeile der Tür (`page render failed Error`), `Error in renderToReadableStream: Error` und Zeilen mit nur `Error`; keine Zeile enthält `alice@example.org` oder `    at `. Die Antwort bleibt `500`.
- [ ] **Step 3: Probe löschen und aufräumen:** die Probe-Route, den erzeugten Routenbaum und `dist/` zurücksetzen (`git status` zeigt nur die Doku-Dateien), Server und Docker beenden (nur die selbst gestarteten Prozesse, `docker compose down` ohne `-v`).
- [ ] **Step 4: Doku.** `monitoring.md`: den Satz „that log is the framework's, outside the door“ durch den Wächter ersetzen (was er tut, dass `server.ts` ihn nur in Produktionsbauten installiert, dass er nur den Weg über `console.error` schützt, dass ein Text mit Daten und ein geworfener Text nicht erkannt werden, und dass ein TanStack-Update diesen Weg einmal gegen den Node-Bau neu prüft); die Zeile im Verzeichnis von AGENTS.md nennt ihn. AGENTS.md (Regel zum Loggen) und CONTRIBUTING.md (die entsprechende Zeile) bekommen je einen Satz: ein `console.error` einer Bibliothek kürzt der Wächter in der Produktion auf Labels, ein Text mit Daten erkennt er nicht. Changeset `quiet-render-logs.md`: `'web': patch`, ein bis zwei Sätze Englisch (Fehler von Framework und Bibliotheken stehen im Log nur noch als Code, nie mit Meldung).
- [ ] **Step 5: Run alles:** `vp check` und `vp test`. Expected: 0 Fehler, 0 Warnungen; alle Tests grün.
- [ ] **Step 6: Commit** mit `docs(monitoring): describe the console guard`, danach `pnpm exec changeset status --since origin/main`. Expected: `web` patch.
