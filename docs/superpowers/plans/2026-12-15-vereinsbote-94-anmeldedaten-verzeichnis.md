# Anmelde-Daten im Verzeichnis Implementation Plan (#94)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Eintrag für das Verzeichnis der Verarbeitungstätigkeiten nennt die kurzlebigen Anmelde- und Schutzdaten mit Betroffenen und Fristen, auf Deutsch und Englisch, und jede Frist stimmt nachweislich mit dem Code der App überein.

**Architecture:** Das Paket `@vereinsbote/privacy` hält die Fristen als Konstanten (`SIGN_IN_PERIODS`) und baut die Texte daraus; ein Test der App vergleicht sie mit den Werten der App (Muster `DEFAULT_RETENTION`). Das Paket importiert nichts aus der App.

**Tech Stack:** TypeScript, Vitest (`vite-plus/test`), Astro (Doku-Website, nur gebaut).

**Spec:** `docs/superpowers/specs/2026-12-15-vereinsbote-94-anmeldedaten-verzeichnis-design.md` (bindend, wo der Plan abweicht).

## Global Constraints

- Alles, was Code ist, ist Englisch; Specs und Pläne Deutsch. Die Texte des Eintrags stehen einmal je Sprache nebeneinander (`{ de, en }`, Typ `Localized`), nie als lange parallele Blöcke.
- Der Eintrag schreibt nur, was der Code tut (`docs/agents/privacy.md`, „Changing a document“). Die Anmelde-Daten sind bei jedem Profil gleich: kein `ifUsed`, keine Lücke.
- Das Paket importiert nichts aus der App und hat keine Laufzeit-Abhängigkeit; Imports in `apps/web/src` mit `@/`.
- TDD: erst der Test, rot sehen, dann der Code. Testdaten erfunden. `vp check` mit 0 Fehlern und 0 Warnungen; Lint-Grenzen: `max-statements` 10, `max-params` 3, `exports-last`, vitest `max-expects` 5, `no-conditional-in-test`.
- Ein Changeset (`'web': patch`, Englisch). README, AGENTS.md und CONTRIBUTING.md ändern sich nicht (kein Befehl, keine Einrichtung, keine Konvention).
- Shell: `export PATH="$HOME/.local/share/vite-plus/bin:$PATH"` vor `vp`. Commits mit `but` über den Skill `commit-and-pr`, Branch `feat/94-sign-in-data-record`, keine Claude-Zeilen.

## Review Focus

1. **Deutsch und Englisch gleich aufgebaut:** gleiche Zahl von Listenpunkten und Lücken in allen Profilen; `index.test.ts` vergleicht es, die neuen Texte müssen es bestehen. Test in Task 1.
2. **Nur Wahres:** Jede Zahl im Text kommt aus `SIGN_IN_PERIODS`, und der Test der App bindet diese an `auth.ts`, `sign-in-limits.ts` und `prune.ts`. Test in Task 2.
3. **„Täglicher Lauf“ gegen jeden Lauf:** Die Zeile über die Löschfristen und die Maßnahme „Löschfristen“ sagen „täglich“; die neuen Zeilen löschen bei jedem Lauf und sagen „bei ihrem nächsten Lauf“. Kein Satz darf beides für dieselben Daten behaupten. Test in Task 1.
4. **Reihenfolge und Positionen:** Bestehende Tests lesen `.slice(0, 3)` der Fristen und einen Regex über die Reihenfolge Merkbuch, Logos, Mitglieder, Partner, Benutzer, Sitzungen, Rechnungen; die neuen Zeilen dürfen sie nicht brechen. Test in Task 1 (die bestehenden bleiben grün).
5. **Klartext gegen HMAC:** Der Link-Datensatz hält die Adresse im Klartext, Fenster und Tageszähler nur einen HMAC; der Text darf das nicht vertauschen und nicht „anonym“ sagen. Test in Task 1.

---

### Task 1: Konstanten und Texte im Paket

**Files:**
- Modify: `packages/privacy/src/record-of-processing.ts`, `packages/privacy/src/index.ts`
- Test: `packages/privacy/src/record-of-processing.test.ts`

**Interfaces:**
- Produces: `SIGN_IN_PERIODS: Readonly<{ loginLinkMinutes: 15; loginLinkWindowSeconds: 60; rateLimitIdleSeconds: 120; sessionDays: 7; sessionRefreshDays: 1 }>`, exportiert aus `record-of-processing.ts` und aus `index.ts`. Task 2 vergleicht ihn mit den Werten der App.

- [ ] **Step 1: Failing tests** in `record-of-processing.test.ts` (über alle `PROFILES`, deutsch und englisch, mit den vorhandenen Helfern `listOf` und `englishTextOf`):
  - `names the short-lived sign-in data as a category`: „Datenkategorien“ enthält genau einen Punkt, der mit `Technische Daten der Anmeldung und des Missbrauchsschutzes (kurzlebig)` beginnt und „E-Mail-Adresse“, „HMAC der Adresse“, „nicht im Klartext“, „IP-Adresse“ und „Pfad“ nennt, aber nicht „anonym“; englisch ebenso (`Technical data of sign-in and abuse protection (short-lived)`, `HMAC of the address`, `not in plain text`).
  - `names the people who enter an address on the sign-in page as data subjects`: „Betroffene Personen“ enthält einen Punkt mit „auch ohne eingeladen zu sein“, englisch „even without being invited“.
  - `states the periods of the short-lived sign-in data`: „Löschfristen“ enthält Punkte, die mit `Datensätze der Anmelde-Links`, `Zeitfenster der Anmelde-Links`, `Tageszähler der Anmelde-Links` und `Zähler des Ratenbegrenzers` beginnen; die Zahlen im Text sind `SIGN_IN_PERIODS.loginLinkMinutes` Minuten, `loginLinkWindowSeconds` Sekunden und `rateLimitIdleSeconds` Sekunden; jeder dieser Punkte sagt „bei ihrem nächsten Lauf“ (englisch: `at its next run`) und keiner „täglich“.
  - `states the session period with its renewal`: der Punkt, der mit `Sitzungen der Benutzer` beginnt, nennt `SIGN_IN_PERIODS.sessionDays` Tage und die Erneuerung nach `sessionRefreshDays` Tag; englisch ebenso; die alte Fassung „wenn sie ablaufen“ steht nicht mehr da.
  - `exports the sign-in periods`: `SIGN_IN_PERIODS` aus `./index` ist `{ loginLinkMinutes: 15, loginLinkWindowSeconds: 60, rateLimitIdleSeconds: 120, sessionDays: 7, sessionRefreshDays: 1 }`.
- [ ] **Step 2: Run, see fail** (`vp test run packages/privacy`). Expected: FAIL (Export und Texte fehlen); `index.test.ts` bleibt grün.
- [ ] **Step 3: Implement** `SIGN_IN_PERIODS` neben `DEFAULT_RETENTION` (Kommentar: sie spiegelt `auth.ts`, `sign-in-limits.ts` und `prune.ts`, ein Test der App vergleicht), die Textbausteine in `DATA.others`, `DATA_SUBJECTS.list` und `RETENTION.fixed` mit Zahlen aus der Konstante (Funktionen je Sprache wie bei `RETENTION.months`, „1 Tag“ gegen „2 Tage“ beachten) und den Export in `index.ts`. Der Sitzungspunkt ersetzt „Sitzungen der Benutzer: wenn sie ablaufen“ an derselben Stelle; die vier neuen Punkte folgen direkt dahinter, vor „Rechnungen“. Die Spec nennt die Wortlaute.
- [ ] **Step 4: Run, see pass** (`vp test run packages/privacy`), dann `vp check --fix` und `vp check`. Expected: PASS, 0 Fehler, 0 Warnungen.
- [ ] **Step 5: Commit** Spec, diesen Plan und das Paket über `commit-and-pr` auf `feat/94-sign-in-data-record`: `feat(privacy): name short-lived sign-in data in the record`. Mit `pnpm exec commitlint < Datei` prüfen.

### Task 2: Der Test der App, der die Fristen bindet

**Files:**
- Modify: `apps/web/src/server/auth/auth.ts` (Export der drei Konstanten), `apps/web/src/server/auth/prune.ts` (Export von `STALE_RATE_LIMIT_MS`)
- Test: `apps/web/src/server/privacy/profile.test.ts`

**Interfaces:**
- Consumes: `SIGN_IN_PERIODS` aus `@vereinsbote/privacy` (Task 1).
- Produces: `LOGIN_LINK_TTL_SECONDS`, `SESSION_TTL_SECONDS`, `SESSION_REFRESH_AGE_SECONDS` aus `auth.ts` und `STALE_RATE_LIMIT_MS` aus `prune.ts`, je als benannter Export; sonst ändert sich nichts an ihnen.

- [ ] **Step 1: Failing test** in `profile.test.ts`, neben dem Vergleich von `DEFAULT_RETENTION`: `keeps the sign-in periods of the template equal to the app's`: `SIGN_IN_PERIODS` gleicht `{ loginLinkMinutes: LOGIN_LINK_TTL_SECONDS / 60, loginLinkWindowSeconds: LOGIN_LINK_WINDOW_SECONDS, rateLimitIdleSeconds: STALE_RATE_LIMIT_MS / 1000, sessionDays: SESSION_TTL_SECONDS / 86_400, sessionRefreshDays: SESSION_REFRESH_AGE_SECONDS / 86_400 }` (die Teiler als benannte Konstanten im Test).
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/privacy/profile.test.ts`). Expected: FAIL (die Konstanten sind nicht exportiert).
- [ ] **Step 3: Implement** die Exporte (benannt, am Ende der Datei, in der Reihenfolge, die das Lint verlangt). Beweis, dass der Test etwas bindet: Wird ein Wert in `auth.ts` vorübergehend geändert (zum Beispiel `SESSION_TTL_SECONDS` auf 3 Tage), schlägt der Test fehl; danach zurücksetzen.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/privacy`), dann `vp check`. Expected: PASS, 0/0.
- [ ] **Step 5: Commit** mit `test(privacy): bind the sign-in periods to the app`.

### Task 3: Doku, Changeset und Prüfungen

**Files:**
- Modify: `docs/agents/privacy.md`
- Create: `.changeset/name-sign-in-data.md`

**Interfaces:** keine.

- [ ] **Step 1: Doku.** `docs/agents/privacy.md`, Absatz „The record of processing“ und „Changing a document“: die neue Kategorie (Klartext-Adresse im Link-Datensatz, HMAC in Fenster und Tageszähler, IP-Adresse und Pfad im Ratenbegrenzer), die neue Betroffenen-Zeile, die Fristen mit `SIGN_IN_PERIODS` und dass der Test in `server/privacy/profile.test.ts` sie an die App bindet, und dass diese Zeilen bei jedem Lauf der Zeitsteuerung löschen, nicht täglich. Changeset `name-sign-in-data.md`: `'web': patch`, ein bis zwei Sätze Englisch (der Eintrag für das Verzeichnis nennt jetzt die kurzlebigen Anmelde-Daten mit ihren Fristen).
- [ ] **Step 2: E2E und Website prüfen:** `grep` in `apps/web/e2e` und `apps/docs` nach Tests oder Texten, die Fristen oder Listenpunkte des Eintrags zählen oder wörtlich nennen; nötige Anpassung gehört in diesen Task. `vp run --filter docs build` (die Seite `privacy/templates` rendert den Eintrag) und `vp run --filter web docs:check`. Expected: Exit 0, die Prüfungen grün.
- [ ] **Step 3: Run alles:** `vp check` und `vp test`. Expected: 0 Fehler, 0 Warnungen; alle Tests grün.
- [ ] **Step 4: Commit** mit `docs(privacy): describe the sign-in data in the record`, danach `pnpm exec changeset status --since origin/main`. Expected: `web` patch.
