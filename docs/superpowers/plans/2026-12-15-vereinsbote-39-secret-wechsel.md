# APP_SECRET wechseln Implementation Plan (#39)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Betreiber wechselt `APP_SECRET`, ohne die Zugangsdaten der Anbindungen neu einzugeben und ohne dass die Abmeldelinks in alten Mails sterben.

**Architecture:** Eine optionale Variable `APP_SECRET_PREVIOUS`, die nur die beiden Stellen nutzen, die ein Abmeldetoken öffnen; ein Befehl `secrets:rekey`, der die zwei verschlüsselten Spalten von `mail_connections` in einer Transaktion vom früheren auf das aktuelle Secret umschreibt.

**Tech Stack:** TypeScript, WebCrypto (`secrets.ts`), Drizzle, PGlite und PostgreSQL für die Tests, `tsx` für den Befehl.

**Spec:** `docs/superpowers/specs/2026-12-15-vereinsbote-39-secret-wechsel-design.md` (bindend, wo der Plan abweicht).

## Global Constraints

- Alles, was Code ist, ist Englisch; Specs und Pläne sind Deutsch; Doku-Seiten Deutsch (du-Form) und Englisch (American spelling), beide im selben Change.
- Kein Secret, keine ID, kein Name in Ausgaben, Logs, Fehlern oder Ereignissen; `EnvError` trägt nur Variablennamen.
- Zugangsdaten nur über `encryptSecret`/`decryptSecret` mit `secretAad('mail_connections', id, '<Spalte>')`.
- TDD: erst der Test, rot sehen, dann der Code. Testdaten erfunden (`example.org`, `.test`).
- Imports in `apps/web/src` mit `@/`. `vp check` mit 0 Fehlern und 0 Warnungen; Lint-Grenzen: `max-statements` 10, `max-params` 3, `no-continue`, `no-await-in-loop` nur mit Begründung, vitest `max-expects` 5.
- Ein Changeset (`'web': minor`, Englisch). README, AGENTS.md und CONTRIBUTING.md aktualisieren (Befehl, Variable).
- Migrationen: keine nötig (kein Schema-Change).

## Review Focus

1. **Falsches altes Secret oder vertauschte Variablen:** Ist nichts mit einem der beiden Schlüssel lesbar (falsches altes Secret), wird nichts geschrieben, und der Befehl endet mit Code 1 und einem Hinweis. Vertauschte Variablen (`APP_SECRET` alt, `APP_SECRET_PREVIOUS` neu) lesen dagegen alles und sehen aus wie ein zweiter Lauf: Der Befehl endet mit Code 0 und weist bei `rekeyed = 0` und `current > 0` auf die mögliche Vertauschung hin. Test in Task 3 und 4 (der Hinweis kam erst durch den Review, siehe Ledger).
2. **Zweiter Lauf:** Ein wiederholter Lauf ändert nichts mehr (`rekeyed` 0). Test in Task 3.
3. **Gespeichert in der Zwischenzeit:** Ein Admin speichert eine Anbindung, während der Befehl läuft: Sein Wert geht nicht verloren (Zeilensperre). PostgreSQL-Test in Task 3.
4. **Webhook-Secret fehlt oder ist schon kaputt:** `null` wird übersprungen und nicht gezählt; ein unlesbarer Wert bleibt unverändert und wird gezählt. Test in Task 3.
5. **Ohne `APP_SECRET_PREVIOUS`:** Abmeldelinks und One-Click verhalten sich wie bisher; ein Token mit einem fremden Secret öffnet nie. Test in Task 2.

---

### Task 1: Die Variable `APP_SECRET_PREVIOUS`

**Files:**
- Modify: `apps/web/src/server/env.ts`, `apps/web/src/server/env.test.ts`, `apps/web/.env.example`, `apps/web/wrangler.jsonc` (Kommentar)

**Interfaces:**
- Produces: `Env.previousAppSecret: Uint8Array | null` (32 Byte oder `null`); `parseRekeyEnv(source: Readonly<Record<string, string | undefined>>): { databaseUrl: string; appSecret: Uint8Array; previousAppSecret: Uint8Array }`, wirft `EnvError` mit den Namen der fehlenden oder ungültigen Variablen aus `DATABASE_URL`, `APP_SECRET`, `APP_SECRET_PREVIOUS`; `APP_SECRET_PREVIOUS` gleich `APP_SECRET` zählt als ungültig (auch in `parseEnv`).

- [ ] **Step 1: Failing tests** in `env.test.ts`: `parseEnv` ohne die Variable gibt `previousAppSecret` `null`; mit einem gültigen Wert die 32 Byte; ungültig (zu kurz, kein Base64) und gleich `APP_SECRET` werfen `EnvError` mit `variables` `['APP_SECRET_PREVIOUS']` und ohne den Wert in der Nachricht; ein leerer Wert zählt als nicht gesetzt. `parseRekeyEnv` liefert alle drei Werte, und wirft für jede fehlende Variable mit genau ihrem Namen (in der Reihenfolge `DATABASE_URL`, `APP_SECRET`, `APP_SECRET_PREVIOUS`).
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/env.test.ts`). Expected: FAIL (Feld und Funktion fehlen).
- [ ] **Step 3: Implement** die Variable im Schema (optional, `toSecretBytes`), in `VARIABLE_ORDER` hinter `APP_SECRET`, die Prüfung „gleich `APP_SECRET`“ als eigene Funktion wie `misplacedSentryDsn` in der Liste der Verstöße von `parseEnv`, `Env.previousAppSecret` und `parseRekeyEnv`. `.env.example` und der Kommentar in `wrangler.jsonc` nennen die Variable (leer, mit einem Satz Zweck).
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/env.test.ts`), dann `vp check`. Expected: PASS, 0 Fehler, 0 Warnungen.

### Task 2: Abmeldelinks öffnen mit dem früheren Secret

**Files:**
- Modify: `apps/web/src/server/unsubscribe/token.ts`, `apps/web/src/functions/unsubscribe.ts` (`openToken`), `apps/web/src/server/unsubscribe/one-click.ts` (`handleOneClick`)
- Test: `apps/web/src/server/unsubscribe/token.test.ts`, `apps/web/src/server/unsubscribe/one-click.test.ts`

**Interfaces:**
- Consumes: `Env.previousAppSecret` (Task 1), `deriveUnsubscribeKey`, `openUnsubscribe`.
- Produces: `openUnsubscribeForEnv(env: Readonly<Pick<Env, 'appSecret' | 'previousAppSecret'>>, token: string): Promise<UnsubscribePayload | null>`: erst der aktuelle, dann der frühere Schlüssel; jeder Fehlschlag ist `null` wie bei `openUnsubscribe`.

- [ ] **Step 1: Failing tests:** in `token.test.ts` öffnet ein mit dem Secret A versiegeltes Token mit `{ appSecret: B, previousAppSecret: A }`, mit `{ appSecret: A, previousAppSecret: null }` und mit `{ appSecret: A, previousAppSecret: B }`; es öffnet nicht mit `{ appSecret: B, previousAppSecret: null }` und nicht mit `{ appSecret: B, previousAppSecret: C }` (`null`). In `one-click.test.ts` meldet ein Aufruf mit einem Token des früheren Secrets ab (200, Widerspruch eingetragen) und ein Token eines fremden Secrets bleibt 404. Review Focus 5 steckt hier.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/unsubscribe`). Expected: FAIL (Funktion fehlt).
- [ ] **Step 3: Implement** `openUnsubscribeForEnv` in `token.ts` (die Schlüssel der Reihe nach ableiten und öffnen, beim ersten Treffer zurückgeben); `openToken` und `handleOneClick` rufen sie mit dem Env auf, statt den Schlüssel selbst abzuleiten. Die Seite öffnet weiter keine Datenbank.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/unsubscribe`), `vp check`. Expected: PASS, 0/0.

### Task 3: Zugangsdaten neu verschlüsseln

**Files:**
- Create: `apps/web/src/server/sending/rekey-secrets.ts`
- Test: `apps/web/src/server/sending/rekey-secrets.test.ts`, `apps/web/src/server/sending/rekey-secrets.postgres.test.ts` (Vorbild `contacts/key-changes.postgres.test.ts`)

**Interfaces:**
- Consumes: `deriveSecretsKey`, `encryptSecret`, `decryptSecret`, `SecretDecryptError`, `secretAad`, `mailConnections`; Test-Helfer wie `graphConnection`/`resendConnection` in `sending/testing.ts` oder eigene Zeilen.
- Produces: `rekeyConnectionSecrets(db: Db, keys: Readonly<{ from: CryptoKey; to: CryptoKey }>): Promise<RekeyResult>` mit `type RekeyResult = Readonly<{ rekeyed: number; current: number; unreadable: number }>`; zählt je Wert, nicht je Zeile; `null` wird übersprungen; läuft in einer Transaktion mit `for update` je Zeile.

- [ ] **Step 1: Failing tests** (PGlite), je mit eigenen Zeilen, die unter einem alten Schlüssel versiegelt sind: (a) Graph (nur Secret) und Resend (Secret und Webhook-Secret) werden neu verschlüsselt, das Ergebnis zählt `rekeyed` 3; danach lesen alle drei mit dem neuen Schlüssel und der `secretAad` ihrer Spalte, nicht mehr mit dem alten; (b) ein zweiter Lauf: `rekeyed` 0, `current` 3, Geheimtexte unverändert; (c) ein Wert, den keiner der beiden Schlüssel liest, bleibt byte-gleich und zählt `unreadable`; die lesbaren daneben werden trotzdem umgeschrieben; (d) ein fremdes `secretAad` (ein Geheimtext in die Zeile eines anderen kopiert) zählt `unreadable`; (e) das Ergebnis hat nur die drei Zahlen, und `version` und `updated_at` bleiben. PostgreSQL-Test (`describe.skipIf`): Eine offene Transaktion, die `rekeyConnectionSecrets` aufgerufen hat und noch nicht committet, hält die Zeile; ein gleichzeitiges `updateConnection` (neues Secret) wartet (`waitForLockWaiters`) und sein Wert steht nach beiden Läufen in der Zeile.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/sending/rekey-secrets.test.ts`). Expected: FAIL (Modul fehlt).
- [ ] **Step 3: Implement** `rekeyConnectionSecrets` in `rekey-secrets.ts`; je Zeile und Spalte ein kleiner Helfer `rekeyValue(ciphertext, aad, keys): Promise<{ outcome: 'current' | 'rekeyed' | 'unreadable'; ciphertext: string }>`, damit `max-statements` hält. Probe: erst `to`, dann `from`.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/sending`; PostgreSQL: `TEST_POSTGRES_URL=postgres://vereinsbote:vereinsbote@localhost:5432/vereinsbote vp test run apps/web/src/server/sending/rekey-secrets.postgres.test.ts` mit den Dev-Diensten), `vp check`. Expected: PASS, 0/0. Das Sperr-Gate einmal beweisen: ohne `for update` schlägt der PostgreSQL-Test fehl.

### Task 4: Der Befehl `secrets:rekey`

**Files:**
- Create: `apps/web/src/server/sending/rekey-run.ts`, `apps/web/src/server/sending/rekey-cli.ts`
- Modify: `apps/web/package.json` (Skript `"secrets:rekey": "tsx src/server/sending/rekey-cli.ts"`, alphabetisch hinter `screenshots`)
- Test: `apps/web/src/server/sending/rekey-run.test.ts`

**Interfaces:**
- Consumes: `parseRekeyEnv` (Task 1), `rekeyConnectionSecrets` (Task 3), `openPgDb`.
- Produces: `runRekey(source: Readonly<Record<string, string | undefined>>, io: Readonly<{ log: (message: string) => void; error: (message: string) => void }>, open?: (url: string) => DbHandle): Promise<number>`; liefert den Exit-Code. `rekey-cli.ts` ruft sie mit `process.env` und `console` auf, wie `migrate-vercel-cli.ts`.

- [ ] **Step 1: Failing tests** (PGlite-Handle statt `openPgDb`, das Handle hat `db` und `end`): (a) mit gültiger Umgebung und zwei Zeilen: Code 0, genau eine Zeile `Re-encrypted 3 secrets, 0 already used the new secret, 0 could not be read with either secret.`; (b) `unreadable` 1 neben lesbaren: Code 0 und der Hinweis, die Zugangsdaten auf der Seite der Anbindung neu einzutragen; (c) nichts lesbar (Review Focus 1): Code 1, kein Wert geändert, Hinweis auf `APP_SECRET_PREVIOUS`; (d) fehlende oder ungültige Variable: Code 1 und die Meldung nennt nur den Namen; (e) in keiner Ausgabe steht ein Secret, eine Zeilen-ID oder ein Name (alle Ausgaben des Tests durchsuchen); (f) `end` wird auch bei einem Fehler aufgerufen.
- [ ] **Step 2: Run, see fail** (`vp test run apps/web/src/server/sending/rekey-run.test.ts`). Expected: FAIL (Modul fehlt).
- [ ] **Step 3: Implement** `runRekey` (Env prüfen, Schlüssel mit `deriveSecretsKey` ableiten, `rekeyConnectionSecrets`, Zahlen ausgeben, `end` im `finally`) und `rekey-cli.ts`.
- [ ] **Step 4: Run, see pass** (`vp test run apps/web/src/server/sending`), `vp check`. Expected: PASS, 0/0.

### Task 5: Doku, Changeset, Abschluss

**Files:**
- Modify: `apps/docs/src/content/docs/operations/security.md` und `.../en/operations/security.md` (Abschnitt „Ein neues `APP_SECRET`“ mit dem Ablauf aus Spec §4, den Folgen und der Grenze von `APP_SECRET_PREVIOUS`), `apps/docs/src/content/docs/install/environment-variables.md` und die englische Seite (Tabellenzeile, der Warnkasten), `README.md`, `AGENTS.md` (Befehlstabelle), `CONTRIBUTING.md`, `docs/agents/sending.md` (Zugangsdaten und Neu-Verschlüsseln), `docs/agents/unsubscribe-bounces.md` (Token öffnet auch mit dem früheren Secret), `docs/agents/commands.md`, `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md` (Zeile „Ein Werkzeug, das die Zugangsdaten …“ auf erledigt)
- Create: `.changeset/rotate-app-secret.md` (`'web': minor`, Englisch)

- [ ] **Step 1:** Doku, Fahrplan und Changeset schreiben; die beiden Sprachen sagen dasselbe.
- [ ] **Step 2:** `vp check`, `vp test` (mit `TEST_POSTGRES_URL` und den Dev-Diensten), `pnpm check:catalog`, `pnpm check:vite-plus`, `vp run --filter docs build`. Expected: alles grün; Docker danach `docker compose -f docker/compose.dev.yml down` (ohne `-v`). E2E ist nicht nötig (keine Seite der App berührt).
