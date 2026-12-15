# Keine Microsoft-Token in der Datenbank Implementation Plan (#148)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die App speichert keine Token von Microsoft mehr (neu nicht, vorhandene werden gelöscht), und der Eintrag für das Verzeichnis der Verarbeitungstätigkeiten nennt die Verknüpfung mit dem Microsoft-Konto und den kurzen Status-Datensatz des Anmeldevorgangs mit ihren Fristen.

**Architecture:** Zwei Datenbank-Hooks von Better Auth (`databaseHooks.account.create.before` und `.update.before`) überschreiben die fünf Token-Felder mit `NULL`; eine Daten-Migration `0035` leert die vorhandenen Zeilen. Das Paket `@vereinsbote/privacy` bekommt `SIGN_IN_PERIODS.oauthStateMinutes` und drei Zeilen, die nur bei eingerichteter oder unbekannter Microsoft-Anmeldung stehen; ein Test der App bindet die Frist an das, was Better Auth wirklich schreibt.

**Tech Stack:** TypeScript, Better Auth 1.7.30, Drizzle (PGlite in Tests), Vitest (`vite-plus/test`).

**Spec:** `docs/superpowers/specs/2026-12-15-vereinsbote-148-microsoft-token-design.md` (bindend, wo der Plan abweicht).

## Global Constraints

- Alles, was Code ist, ist Englisch; Specs und Pläne Deutsch; Texte des Eintrags `{ de, en }` nebeneinander (Typ `Localized`), Doku-Website nicht anfassen (sie rendert aus dem Paket).
- Imports in `apps/web/src` mit `@/`. Das Paket importiert nichts aus der App.
- Der Eintrag schreibt nur, was der Code tut (`docs/agents/privacy.md`, „Changing a document“).
- Migrationen laufen bei der Bereitstellung und müssen mit älteren Daten verträglich sein: nur ein wiederholbares `UPDATE`, kein Schema.
- TDD: erst der Test, rot sehen, dann der Code; Testdaten erfunden (`example.org`, `.test`). `vp check` mit 0 Fehlern und 0 Warnungen; Lint-Grenzen: `max-statements` 10, `max-params` 3, `exports-last`, vitest `max-expects` 5, `no-conditional-in-test`, jsdoc an Helfern.
- Ein Changeset (`'web': patch`, Englisch). `AGENTS.md` bekommt einen Halbsatz bei der Regel zu Zugangsdaten; README und CONTRIBUTING ändern sich nicht (kein Befehl, keine Einrichtung).
- Shell: `export PATH="$HOME/.local/share/vite-plus/bin:$PATH"` vor `vp`; `command ls`. Commits mit `but` über den Skill `commit-and-pr`, Branch `fix/148-no-microsoft-tokens`, Messages mit `pnpm exec commitlint < Datei` prüfen (keine Zeile des Rumpfs beginnt mit `wort:`), keine Claude-Zeilen.

## Review Focus

1. **Die Anmeldung bleibt heil:** Die Hooks dürfen `accountId`, `providerId`, `userId` und `scope` nicht verändern oder verlieren; die Zeile muss weiter angelegt und aktualisiert werden. Test in Task 1.
2. **Aktualisierung mit nur einem Teil der Felder:** Better Auth ruft `updateAccount` bei jeder Anmeldung mit den frischen Token auf, bei einem Konto ohne Refresh-Token auch ohne dieses Feld; die Hooks dürfen weder werfen noch Token stehen lassen. Test in Task 1.
3. **Teilweise gefüllte Zeilen in der Migration:** Eine Zeile mit nur einem `id_token`, nur einem abgelaufenen Zugriffs-Token oder nur einer Ablaufzeit muss auch geleert werden; eine Zeile ohne Token bleibt Byte für Byte gleich (auch `updated_at`). Test in Task 2.
4. **Status-Datensatz ohne Adresse, Frist aus dem Code:** Der Datensatz von `signInSocial` hält keine E-Mail-Adresse und läuft nach `SIGN_IN_PERIODS.oauthStateMinutes` Minuten ab. Test in Task 3.
5. **Bedingte Zeilen in beiden Sprachen:** Bei `microsoftLogin` `false` steht nichts von Microsoft in Kategorien und Löschfristen, bei `null` mit „falls eingerichtet“ / "if set up", bei `true` ohne; Deutsch und Englisch gleich aufgebaut (`index.test.ts` vergleicht es über Profile mit allen drei Werten). Test in Task 3.
6. **Bestehende Tests bleiben:** Die Tests von #94 lesen die Fristen mit `.slice(0, 3)`, einen Regex über die Reihenfolge der festen Zeilen und `toStrictEqual` auf `SIGN_IN_PERIODS`; die neuen Zeilen stehen hinter den festen Zeilen, der Export-Test wird um `oauthStateMinutes` ergänzt.

---

### Task 1: Hooks, die die Token nullen

**Files:**
- Modify: `apps/web/src/server/auth/auth.ts`
- Test: `apps/web/src/server/auth/auth.test.ts`

**Interfaces:**
- Produces: in `buildAuth` unter `databaseHooks` ein Eintrag `account: { create: { before }, update: { before } }`; beide geben `{ data: NO_PROVIDER_TOKENS }` zurück. `NO_PROVIDER_TOKENS` ist eine nicht exportierte Konstante in `auth.ts`: `{ accessToken: null, accessTokenExpiresAt: null, idToken: null, refreshToken: null, refreshTokenExpiresAt: null }`. Task 2 und 3 nutzen nichts davon.

- [ ] **Step 1: Failing tests** in `auth.test.ts`, neuer `describe('provider tokens')` in `describe('passwordless sign-in')` hinter den Microsoft-Tests. Hilfen: `setup()`, `insertUser(db, { email: 'anna@example.org', name: 'Anna' })` und der Kontext von Better Auth über `await auth.$context` (`context.internalAdapter`); die Zeile liest ein Helfer `accountRow(db, userId)` mit `db.select().from(account).where(eq(account.userId, userId))` (`account` aus `@/server/db/schema`).
  - `does not store the tokens of a new Microsoft account`: `internalAdapter.linkAccount({ accessToken: 'at-1', accessTokenExpiresAt: <Datum>, accountId: 'ms-oid-1', idToken: 'id-1', providerId: 'microsoft', refreshToken: 'rt-1', refreshTokenExpiresAt: <Datum>, scope: 'openid profile', userId })`: die Zeile hat `accessToken`, `accessTokenExpiresAt`, `idToken`, `refreshToken`, `refreshTokenExpiresAt` `null` und `accountId` `ms-oid-1`, `providerId` `microsoft`, `scope` `openid profile`, `userId` gleich.
  - `drops the tokens of a sign-in that updates the account`: erst `linkAccount` ohne Token, dann `internalAdapter.updateAccount(id, { accessToken, accessTokenExpiresAt, idToken, refreshToken, refreshTokenExpiresAt })`: alle fünf bleiben `null`, `accountId` und `scope` unverändert.
  - `updates the account without a refresh token`: `updateAccount(id, { accessToken: 'at-2', idToken: 'id-2' })` (ohne die anderen Felder) wirft nicht, alle fünf Felder sind `null`.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/auth/auth.test.ts -t "provider tokens"`). Expected: FAIL; die Token stehen in der Zeile.
- [ ] **Step 3: Implement** `NO_PROVIDER_TOKENS` und die beiden Hooks in `buildAuth` neben den bestehenden `databaseHooks`. Ein Kommentar nennt den Grund: Die App liest die Token nie (`DISABLED_PATHS`), also speichert sie sie nicht; Better Auth hat das Profil geholt, bevor es die Zeile schreibt; die Konto-ID, den Anbieter und den Benutzer ändern die Hooks nicht. Falls das Lint wegen `require-await` meckert, wie beim bestehenden `user.create.before` mit einem begründeten `oxlint-disable-next-line` lösen.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/auth`), dann `vp check --fix` und `vp check`. Expected: PASS, 0 Fehler, 0 Warnungen. Beweis, dass die Tests etwas binden: den `update`-Hook vorübergehend entfernen, der zweite und dritte Test schlagen fehl; zurücksetzen.
- [ ] **Step 5: Commit** Spec, diesen Plan und die Hooks über `commit-and-pr` auf `fix/148-no-microsoft-tokens`: `fix(auth): do not store Microsoft sign-in tokens`.

### Task 2: Daten-Migration, die vorhandene Token leert

**Files:**
- Create: `apps/web/drizzle/0035_<name>.sql` samt Eintrag in `apps/web/drizzle/meta/_journal.json` und `meta/0035_snapshot.json` (erzeugt von Drizzle)
- Test: `apps/web/src/server/auth/clear-provider-tokens.test.ts` (neu)

**Interfaces:** keine; die Migration ändert kein Schema.

- [ ] **Step 1: Failing test** `clear-provider-tokens.test.ts` nach dem Muster von `orphans.test.ts` (eigene `PGlite`, `readMigrationFiles({ migrationsFolder })`, `applyMigrations`): `clears the stored Microsoft tokens and nothing else`. Die Migration wird gefunden über den Text des `UPDATE` (`migration.sql.some((s) => s.includes('"account"') && s.includes('"id_token" = NULL'))`), `added` ist größer als 0. Bis vor sie migrieren (`slice(0, added)`), einen Benutzer (`insert into "user" …` mit den Pflichtspalten; Spalten aus `schema/auth.ts` nehmen) und drei `account`-Zeilen mit `client.exec` einfügen: **a** alle fünf Felder gefüllt, **b** nur `id_token` gefüllt, **c** nur `access_token_expires_at` gefüllt, **d** keines gefüllt (`updated_at` auf ein festes Datum). Dann `applyMigrations(db, migrations)`: a, b und c haben alle fünf Felder `null`, bei allen vier bleiben `account_id`, `provider_id`, `user_id` und `scope` gleich, d ist unverändert einschließlich `updated_at`. Ein zweites Ausführen des Skripts (`client.exec` mit dem SQL der Migration) ändert nichts. Aufteilen in zwei oder drei `it`, damit `max-expects` (5) hält. Timeout 30 s wie in `apply-migrations.test.ts`.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/auth/clear-provider-tokens.test.ts`). Expected: FAIL (keine solche Migration gefunden: `added` ist `-1`).
- [ ] **Step 3: Implement** die Migration: `vp run --filter web db:generate -- --custom --name=clear_provider_tokens` erzeugt die leere Datei samt Journal und Snapshot; Inhalt: `UPDATE "account" SET "access_token" = NULL, "access_token_expires_at" = NULL, "id_token" = NULL, "refresh_token" = NULL, "refresh_token_expires_at" = NULL WHERE "access_token" IS NOT NULL OR "access_token_expires_at" IS NOT NULL OR "id_token" IS NOT NULL OR "refresh_token" IS NOT NULL OR "refresh_token_expires_at" IS NOT NULL;` mit einem Kommentar `-- …` in der ersten Zeile, der den Grund nennt. Der Name der Datei kommt von Drizzle; `updated_at` setzt das `UPDATE` nicht (kein Schreibzugriff der App).
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/auth/clear-provider-tokens.test.ts apps/web/src/server/db`), dann `vp check`. Expected: PASS, 0/0. Prüfen, dass `git status` nur die Migration, das Journal und den Snapshot zeigt und dass `vp run --filter web db:generate` danach „No schema changes“ meldet.
- [ ] **Step 5: Commit** mit `fix(db): clear stored Microsoft sign-in tokens`.

### Task 3: Verzeichnis: Konstante, Zeilen, Bindung an Better Auth

**Files:**
- Modify: `packages/privacy/src/record-of-processing.ts`
- Test: `packages/privacy/src/record-of-processing.test.ts`, `apps/web/src/server/auth/auth.test.ts`

**Interfaces:**
- Produces: `SIGN_IN_PERIODS.oauthStateMinutes: 10` (Kommentar: spiegelt die feste Gültigkeit des Status-Datensatzes in Better Auths `generateState`, `expiresAt` jetzt plus 600 000 ms; ein Test der App bindet sie). Bedingte Zeilen in „Datenkategorien“ und „Löschfristen“.

- [ ] **Step 1: Failing tests im Paket.** In `record-of-processing.test.ts`, neuer `describe('the Microsoft sign-in data in the record')` mit den Profilen `{ ...VERCEL, microsoftLogin: true }`, `VERCEL` (`false`) und `GENERIC_PROFILE` (`null`):
  - `names the Microsoft account link and the sign-in record as a data category`: bei `true` genau ein Punkt in „Datenkategorien“, der mit `Anmeldung über Microsoft Entra ID: ` beginnt und „Kennung des Kontos bei Microsoft“, „speichert keine Token von Microsoft“, „auch ohne eingeladen zu sein“ und „ohne E-Mail-Adresse“ nennt; bei `null` beginnt er mit `Anmeldung über Microsoft Entra ID (falls eingerichtet): `; bei `false` enthält kein Punkt „Microsoft“. Englisch: `Sign-in through Microsoft Entra ID: ` / `… (if set up): `, „stores no tokens from Microsoft“, „even without being invited“, „without an e-mail address“.
  - `states the periods of the Microsoft sign-in data`: bei `true` enthält „Löschfristen“ `Verknüpfung mit dem Microsoft-Konto: keine eigene Frist; sie bleibt, solange der Benutzer gespeichert ist (siehe „Benutzer der App“)` und `Datensätze des Anmeldevorgangs bei Microsoft (Rücksprungadresse, Prüfwerte, ohne E-Mail-Adresse): ${oauthStateMinutes} Minuten gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf`; bei `null` tragen beide Punkte „ (falls eingerichtet)“ direkt hinter „Microsoft-Konto“ beziehungsweise „bei Microsoft“; bei `false` enthält kein Punkt „Microsoft“. Englisch entsprechend (`Link to the Microsoft account: no period of its own; it stays as long as the user is stored (see "Users of the app")`, `Records of the sign-in flow at Microsoft (return address, check values, without an e-mail address): valid for ${oauthStateMinutes} minutes; the scheduler deletes expired ones at its next run`, Zusatz `(if set up)`).
  - Der bestehende Test `exports the periods the texts are built from` wird um `oauthStateMinutes: 10` ergänzt (er schlägt dadurch rot).
- [ ] **Step 2: Run, see fail** (`vp test run packages/privacy`). Expected: FAIL (Konstante und Texte fehlen).
- [ ] **Step 3: Implement** `oauthStateMinutes` in `SIGN_IN_PERIODS` (Kommentar der Konstante um Better Auth ergänzen), die Bausteine `DATA.microsoft` und `RETENTION.microsoft` (Funktionen von `ifUsed: boolean` je Sprache; die Zahl über `quantity(…, 'minute')`) und ihre Einbindung: `dataSection` hängt die Datenkategorie hinter `DATA.others` und vor die Dateien, `retentionSection` die zwei Fristen hinter die festen Zeilen, jeweils nur bei `profile.microsoftLogin !== false`, mit `ifUsed` bei `null`. Wortlaut der Datenkategorie (deutsch): `Anmeldung über Microsoft Entra ID[ (falls eingerichtet)]: die Kennung des Kontos bei Microsoft und der Umfang der Anmeldung je Benutzer; die App speichert keine Token von Microsoft. Wer die Anmeldung über Microsoft startet, auch ohne eingeladen zu sein, legt kurz einen Datensatz mit Rücksprungadresse und Prüfwerten des Ablaufs an, ohne E-Mail-Adresse`; englisch: `Sign-in through Microsoft Entra ID[ (if set up)]: the identifier of the account at Microsoft and the scope of the sign-in per user; the app stores no tokens from Microsoft. Whoever starts the sign-in through Microsoft, even without being invited, briefly creates a record with the return address and check values of the flow, without an e-mail address`.
- [ ] **Step 4: Run, see pass** (`vp test run packages/privacy`), dann `vp check --fix` und `vp check`. Expected: PASS (inklusive der Tests von #94 und `index.test.ts`), 0/0.
- [ ] **Step 5: Failing test in der App** in `auth.test.ts`, hinter dem Microsoft-Test `restricts the Microsoft provider to the configured tenant` (gleiche `extraEnv`): `keeps the state of a Microsoft sign-in for the period the record names`. `signInSocial` mit `provider: 'microsoft'` aufrufen, dann die `verification`-Zeilen lesen (`db.select().from(verification)`, nur die des Anmeldevorgangs: `identifier` beginnt mit `oauth-state` oder enthält den Wert des `state` aus der URL; Format vorher am echten Datensatz ablesen, nicht raten): `expiresAt` minus `createdAt` ist `SIGN_IN_PERIODS.oauthStateMinutes * 60_000` (Toleranz von einer Sekunde); der `value` ist JSON, dessen Schlüssel alle in der Liste `callbackURL, codeVerifier, errorURL, newUserURL, serverContext, expiresAt, requestSignUp, idTokenNonce, oauthState` stehen und der kein `link` und keinen Text mit `@` enthält. `SIGN_IN_PERIODS` kommt aus `@vereinsbote/privacy`. Dieser Test ist kein Rot-Grün, sondern eine Charakterisierung (Better Auth schreibt den Datensatz schon): er muss sofort grün sein; Beweis seiner Wirkung: `oauthStateMinutes` vorübergehend auf 5 setzen, der Test schlägt fehl; zurücksetzen.
- [ ] **Step 6: Run** `vp test run apps/web/src/server/auth apps/web/src/server/privacy packages/privacy`, dann `vp check`. Expected: PASS, 0/0.
- [ ] **Step 7: Commit** mit `feat(privacy): name the Microsoft sign-in data`.

### Task 4: Doku, Changeset und Prüfungen

**Files:**
- Modify: `docs/agents/privacy.md`, `AGENTS.md`
- Create: `.changeset/drop-microsoft-tokens.md`

**Interfaces:** keine.

- [ ] **Step 1: Doku.** `docs/agents/privacy.md`: im Absatz „The record of processing“ die Datenkategorie „Anmeldung über Microsoft Entra ID“ und die zwei Löschfristen (nur bei eingerichteter oder unbekannter Microsoft-Anmeldung; `SIGN_IN_PERIODS.oauthStateMinutes` und der Test in `auth.test.ts`, der sie an Better Auths feste 10 Minuten bindet); dazu ein Absatz „Provider tokens“: Die App speichert nie Token von Microsoft, die Hooks `account.create.before` und `.update.before` in `auth.ts` nullen sie, die Migration `0035` hat die vorhandenen geleert, die Spalten bleiben, weil Better Auth sie erwartet; Token, die bei Microsoft ausgestellt sind, laufen dort selbst ab, Sicherungen aus der Zeit davor können sie noch enthalten. `AGENTS.md`: an „Credentials only through `encryptSecret` with its associated data.“ den Halbsatz „; the app stores no OAuth tokens of Microsoft (hooks in `auth.ts` null them)“ anhängen. Changeset `drop-microsoft-tokens.md`: `'web': patch`, Englisch: The app no longer stores the tokens Microsoft issues at sign-in; stored ones are deleted on update (tokens already issued expire at Microsoft on their own), and the record of processing names the link to the Microsoft account and the short sign-in record with their periods.
- [ ] **Step 2: Website, E2E und Gates:** `grep` in `apps/docs` und `apps/web/e2e` nach Texten, die die geänderten Listen zählen oder wörtlich nennen (`Datenkategorien`, `Löschfristen`, `Microsoft Entra`), Anpassungen gehören in diesen Task. `vp run --filter docs build` und `vp run --filter web docs:check` (die Seite `privacy/templates` rendert den Eintrag, beide Sprachen). Expected: Exit 0, grün. Das Profil der Doku-Website ist `GENERIC_PROFILE` (`microsoftLogin` `null`): die gebaute Seite enthält die Zeilen mit „falls eingerichtet“.
- [ ] **Step 3: Alles:** `vp check` und `vp test` (ohne PostgreSQL), danach `pnpm check:catalog`. Expected: 0 Fehler, 0 Warnungen; alle Tests grün. Die Tests, die PostgreSQL brauchen, laufen in CI; PGlite deckt die Migration lokal ab. Falls der E2E-Test `privacy.e2e.ts` Listenpunkte des Eintrags zählt, mit Docker (`docker compose -f docker/compose.dev.yml up -d --wait postgres`, `TEST_POSTGRES_URL`) laufen lassen und danach `docker compose down` (ohne `-v`).
- [ ] **Step 4: Commit** mit `docs(privacy): describe the Microsoft sign-in data`, danach `pnpm exec changeset status --since origin/main`. Expected: `web` patch.
