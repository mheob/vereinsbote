# Vereinsbote – Teilplan 5: Automatische Anlässe – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Verein gratuliert automatisch: Ein Anlass bekommt eine Datumsregel (Geburtsdatum oder Eintrittsdatum, „ab X alle N Jahre“ und einzelne Werte), die Mails entstehen am Tag selbst als Welle über den Postausgang aus Teilplan 4, nie doppelt, mit Nachholen bis 3 Tage. Die Zuständigen bekommen sonntags eine Vorschau, stoppen einzelne Mails und erfahren, wem sie anders gratulieren müssen. Die Startseite wird das Dashboard.

**Architecture:**
- **Fachlogik in Modulen ohne Framework**, getestet mit PGlite: `server/date-rules/` (Regel, fällige Tage, Kandidaten, kommende Mails, Schritt der Zeitsteuerung, Stoppen, Vorschau-Mail, Warnungen) und `server/dashboard/`. Reine Rechenmodule (`rule.ts`, `due-days.ts`, `limits.ts`) ohne Server-Importe, damit Formulare sie nutzen können.
- **Automatische Mails sind Wellen** (Design 5.2): Der Schritt `dateRules` legt sie ohne Benutzer an, mit derselben kompilierten Fassung, denselben Einträgen und `wave_contacts` wie `confirmWave`; der `wavePreparer` aus Teilplan 4 verschickt sie und setzt die Anlasswerte aus dem Merkbuch ein.
- **Merkbuch** `date_rule_mails` mit dem eindeutigen Schlüssel (Anlass, Kontaktschlüssel, Jahr) ist der einzige Doppelschutz (Design 8.2); `date_rule_days` hält fest, welche Tage gelaufen, blockiert oder verpasst sind.
- **Vorschau und Dashboard sind Berechnungen** über dieselbe Funktion wie der Schritt (`membersOn`), nie angelegte Einträge (Entscheidung 6).

**Tech Stack:** wie Teilplan 4, ohne neue Abhängigkeit. Uhrzeiten über `@internationalized/date` (schon im Catalog).

**Spec:** `docs/superpowers/specs/2026-11-26-vereinsbote-05-anlaesse-design.md` (verbindlich; gilt vor der Master-Spec `docs/superpowers/specs/2026-11-23-vereinsbote-design.md`, Abschnitte 5, 6.3, 6.10, 7, und vor den Designs der Teilpläne 2–4)
**Fahrplan und Glossar:** `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`
**Branches:**
- **5a (Tasks 1–10):** `feat/date-rules`. Vor Task 1 ein Commit `docs: add design and plan of sub-plan 5` mit Design, Plan und den Änderungen an Spec und Fahrplan aus Design 15 (Spec 5, 6.3, 6.10, 11 Punkt 5; Fahrplan: Teilplan 5 in 5a/5b, Betriebsüberwachung entschieden).
- **5b (Tasks 11–16):** `feat/date-rule-notices`, angelegt von `main`, nachdem 5a gemergt ist.

## Global Constraints

- **Grundlage:** Alle Regeln aus `AGENTS.md` und die Global Constraints der Teilpläne 1–4 gelten unverändert. Für diesen Teilplan besonders:
  - Vite+ (`vp`); pnpm-Catalog strikt; neueste stabile Versionen; `@/`-Imports; alles, was Code ist, englisch (Glossar: `occasion`, `trigger`, `dateRule`, `wave`, `outbox`, `optOut`, `suppression`, `bounce`, `tick`, `responsibles`); sichtbare Texte nur in `de.ts`/`en.ts`, jeder Schlüssel in beiden.
  - Jede Route mit `pageHead`. Formulare mit `PostForm` und `SubmitButton`. React Aria Components, Fehler am Feld, Änderungen in Live-Regionen.
  - Server-Funktionen mit zod, `requireRequestPrincipal`, Ablehnungen als Ergebnis (`{ ok: false, failure }`), Server-Module nur in den Handlern dynamisch importiert, `settle` im Browser.
  - `loadContactAccess` nie in einer Transaktion. „Heute“ ist `todayInClubZone`.
  - Jede E2E-Datei importiert `test` aus `e2e/helpers/test.ts`; axe auf jeder neuen Seite; TDD.
- **Rechte (Design 6.4, 11):**
  - Anlass mit Datumsregel ansehen, kommende Mails, Dashboard-Abschnitt des Bereichs: `read`.
  - Anlegen, ausgeschalteten Anlass ändern: `edit`.
  - Einschalten, Ausschalten, eingeschalteten Anlass ändern, Stoppen, Freigeben, Testmail: `send`.
  - Hinweis-Adresse, Betriebs-Abschnitt des Dashboards: Admin. Die Admin-Rolle allein gibt keinen Zugriff auf Bereiche, also keine Namen.
  - Widerspruch für einen Anlass auf der Kontaktseite: `edit` im Bereich der Kontaktart (wie `setOptOut`).
- **Zahlen (Design):**
  - Regel: Startwert und Schritt je 1–150 (beide gesetzt oder beide leer); einzelne Werte 1–150, höchstens 20, aufsteigend ohne Doppelte; mindestens Startwert oder ein Wert.
  - Uhrzeit `HH:MM` (Europe/Berlin), Standard `08:00`.
  - Nachholen: Tage bis 3 Tage vor heute (`CATCH_UP_DAYS = 3`); älter = verpasst.
  - Sonntags-Vorschau: sonntags ab 08:00 für Montag bis Sonntag der kommenden Woche.
  - Kommende Mails: heute und die nächsten 7 Tage (`UPCOMING_DAYS = 7`).
  - Dashboard: Lauf älter als 1 Stunde = Störung (`TICK_STALE_MS = 3_600_000`); Rückläufer und Verpasste der letzten 30 Tage; „bitte anders gratulieren“ der letzten 7 Tage.
  - 29. Februar gilt in Nicht-Schaltjahren als 28. Februar. Jahre ≥ 1.
- **Nie doppelt, nie an die Falschen:** Schlüssel (Anlass, Kontaktschlüssel, Jahr) eindeutig in `date_rule_mails`; vor jeder Mail prüft der `wavePreparer` wie bisher (Austritt, Sperre, Widerspruch, Markierung, gelöscht). Datumsregel nur auf einem Feld, das der Bereich sieht – beim Speichern und vor jedem Tag.
- **Datenschutz:** Logs nur über `errorLabel`; das Aktivitätsprotokoll nennt Mitglieder über `auditTarget`, nie Namen, Daten oder Jahre. Vorschau- und Warn-Mails nur an Benutzer mit `send` im Bereich und an die Hinweis-Adresse. Testdaten erfunden.
- **Plattform:** Der Schritt nutzt nur die Datenbank und hält `ctx.deadline` ein; keine Unteranfragen an Anbieter. Keine Node-Module, kein `eval`.
- **Sonar-Abdeckung:** Neue Logik in reinen Modulen mit Unit-Tests; Routen, `components/**/*.tsx` und `functions/**` prüft das E2E.
- **Fertig heißt:** `vp check` 0 Fehler und 0 Warnungen; `vp test` grün, mit `TEST_POSTGRES_URL` und `TEST_S3_URL` ebenso; `vp run --filter web e2e` grün; kein E2E-Test sieht eine CSP-Verletzung.
- **Commits:** GitButler, nie `git add`/`git commit`, nie `-s`, **keine `Co-Authored-By`-Zeile**. Jeder Task endet mit:

```bash
but commit -b <branch> -F - <die Dateien aus „Files“ dieses Tasks, inkl. erzeugter Migrationen> <<'EOF'
<type>(<scope>): <beschreibung, höchstens 50 Zeichen, klein, ohne Punkt>
EOF
```

- **Release und Doku:** Je PR ein `minor`-Changeset (`web`). `README.md`, `AGENTS.md` und `CONTRIBUTING.md` ziehen Task 10 (5a) und Task 16 (5b) nach.

## Entscheidungen dieses Plans

Was das Design dem Builder überlässt (Design 17), hier festgelegt:

1. **Module:** `server/date-rules/{limits,rule,due-days,clock,candidates,upcoming,values,compile,step,stop,responsibles,preview-mail,notices,address-cases}.ts`, `server/dashboard/{operations,areas}.ts`. `limits.ts`, `rule.ts`, `due-days.ts` sind importfrei (außer untereinander).
2. **Spalten am Anlass** (`occasions`): `date_field text null` (`'birthDate' | 'entryDate'`), `rule_start int null`, `rule_step int null`, `rule_values int[] not null default '{}'`, `send_time text null` (`HH:MM`), `group_name text null`, `active_since date null` (null = aus). `OCCASION_TRIGGERS = ['manual', 'dateRule']`. Check `occasions_date_rule_check`: `trigger = 'manual'` ⇒ `date_field`, `rule_start`, `rule_step`, `send_time`, `group_name`, `active_since` null und `rule_values = '{}'`; `trigger = 'dateRule'` ⇒ `date_field` und `send_time` gesetzt, `kind = 'personal'`, `(rule_start is null) = (rule_step is null)`, `rule_start is not null or cardinality(rule_values) > 0`.
3. **Merkbuch** `date_rule_mails`: `id uuid pk`, `occasion_id uuid not null → occasions(id) on delete cascade`, `contact_key text not null`, `contact_id uuid null` (kein FK), `year int not null`, `occasion_date date not null`, `years int not null`, `state text not null` (`'mail' | 'stopped' | 'noAddress'`), `reason text null` (bei `noAddress`: `'noEmail' | 'invalidEmail'`), `entry_id uuid null → outbox_entries(id) on delete set null`, `stopped_by_user_id text null → user(id) on delete set null`, `created_at`, `reported_at timestamptz null` (5b: wann eine Warnung den Fall nannte). Unique `(occasion_id, contact_key, year)`; Index auf `entry_id`.
4. **Tage** `date_rule_days`: `occasion_id → occasions(id) on delete cascade`, `day date`, `status text` (`'done' | 'blocked' | 'missed'`), `problem text null` (Code bei `blocked`), `warned_at timestamptz null`, `updated_at`; Primärschlüssel `(occasion_id, day)`.
5. **Welle:** neue Spalte `waves.occasion_day date null` (Anlassdatum automatischer Wellen; null bei manuellen). `request_id` einer automatischen Welle ist eine zufällige UUID; `created_by_user_id` null.
6. **Bereich:** neue Spalte `areas.notice_email text null` (5b, Task 11).
7. **Uhrzeit → Zeitpunkt:** `clubInstant(day, time)` in `server/date-rules/clock.ts` über `toZoned(new CalendarDateTime(…), CLUB_TIME_ZONE, 'compatible')` wie `scheduledInstant` (Teilplan 4).
8. **Tick-Schritte:** `pruneAuthRecords`, `dateRules`, `outbox`, `graphBounces`, `attachmentCleanup`, `staleImportWarning`, `sendingWarnings`, `dateRuleNotices` (5b). `kickSteps` bleibt `[outbox]`.
9. **Kompilieren ohne Benutzer:** `compileFor` in `server/waves/waves.ts` wird zu `compileTemplate(db, template, occasion, appOrigin)` (nimmt den `TemplateRecord`) plus dünner Hülle `compileFor(db, actor, occasion, appOrigin)`; der Schritt lädt die Vorlage über das neu exportierte `loadTemplate(db, id)` aus `server/templates/templates.ts`.
10. **Anlasswerte:** Platzhalter `occasion.years` (Zahl) und `occasion.date` (`formatCalendarDate`-Variante `dateStyle: 'long'`, Sprache `de`, z. B. „12. März 2027“) – Gruppe `occasion`, nur Text, in jeder Vorlage erlaubt, nie in globalen Layouts. Ein manueller Anlass, dessen kompilierte Mail einen Slot `occasion.*` hat, ist ungültig (`occasionValues`).
11. **Adressfehler nach dem Anlegen (5b):** Eintrag `skipped` mit Code `noEmail` oder `invalidEmail`; `failed` mit einem Code aus `ADDRESS_FAILURE_CODES = ['graph.recipient', 'mime.address', 'resend.rejected']` (automatische Mails haben keine Anhänge, also meint `resend.rejected` dort die Adresse); `bounced`.
12. **Routen:** keine neuen. Startseite `/` wird das Dashboard; `/occasions/new` und `/occasions/$occasionId` bekommen die Datumsregel; `/admin/areas` die Hinweis-Adresse; die Kontaktseite die Widersprüche für Anlässe. `/occasions/$occasionId/send` antwortet für Anlässe mit Datumsregel mit „nicht gefunden“.
13. **E2E:** neues Projekt `automatic` (hängt von `sending` ab), Datei `apps/web/e2e/automatic.e2e.ts`. Es importiert eigene, erfundene Mitglieder als CSV mit Daten relativ zum echten heutigen Tag (Komplett-Ersetzen; die Sicherheitsabfrage bei mehr als 20 % weniger Mitgliedern bestätigt der Test) und stößt Läufe mit `runTick` an. Sonntag und Nachholen prüfen Unit- und PGlite-Tests mit eingespeister Uhr.

## Review Focus

1. **Grenzfälle des Kalenders:** Geburtstag am 29. Februar in Schalt- und Nicht-Schaltjahren, Nachholen über den Jahreswechsel (Tag 31.12. am 2.1.), Uhrzeit an den Tagen der Zeitumstellung (02:30 im März gibt es nicht). Erwartet: genau eine Mail am richtigen Tag mit den richtigen Jahren, Zeitpunkt nach `compatible`. Tests in Task 1 und Task 6.
2. **Import zwischen Vorschau und Tag:** Austritt erreicht, Geburtsdatum korrigiert, neues Mitglied, Adresse gelöscht, Mitglied gelöscht. Erwartet: kein Glückwunsch an Ausgetretene, kein zweiter im selben Jahr, Nachzügler am selben Tag bekommen ihn, Adresslose landen in „bitte anders gratulieren“. Tests in Task 6 (und Task 13 für den Fall nach dem Anlegen).
3. **Stoppen gleichzeitig mit dem Anlegen der Welle**, Freigeben nach dem Abbrechen. Erwartet: nie eine gesendete Mail trotz Stopp; freigegeben am selben Tag geht genau eine Mail. Tests in Task 7 (PGlite und PostgreSQL).
4. **Feldschutz geändert, nachdem der Anlass eingeschaltet ist:** Erwartet: keine Welle, Tag `blocked`, eine Warnung; kommende Mails und Dashboard zeigen keine Jahre mehr. Tests in Task 6, Task 13 und Task 14.
5. **Tageslimit am Morgen:** Ein Rundschreiben läuft seit dem Vortag, das Limit ist knapp. Erwartet: Die Einträge des Tages stehen ab dem ersten Lauf nach Mitternacht als `planned` mit Zeitpunkt = Uhrzeit und zählen in `reservedToday`. Test in Task 6.

Die Dateien stehen im Block **Files** jedes Tasks. Tests liegen neben dem Code, E2E unter `apps/web/e2e`.

---

# Teil 5a – Automatik (`feat/date-rules`)

### Task 1: Regel, fällige Tage und Uhrzeit (reine Module)

**Files:**
- Create: `apps/web/src/server/date-rules/limits.ts`, `rule.ts`, `due-days.ts`, `clock.ts`
- Test: `apps/web/src/server/date-rules/rule.test.ts`, `due-days.test.ts`, `clock.test.ts`

**Interfaces:**
- Produces:

```ts
// limits.ts (importfrei)
export const DATE_FIELDS = ['birthDate', 'entryDate'] as const
export type DateField = (typeof DATE_FIELDS)[number]
export const MIN_RULE_YEARS = 1, MAX_RULE_YEARS = 150, MAX_RULE_VALUES = 20
export const CATCH_UP_DAYS = 3, UPCOMING_DAYS = 7
export const DEFAULT_SEND_TIME = '08:00', PREVIEW_TIME = '08:00'
// rule.ts
export interface DateRule { readonly field: DateField; readonly start: number | null; readonly step: number | null; readonly values: readonly number[] }
export type RuleInput = Readonly<{ field: string; start: number | null; step: number | null; values: readonly number[] }>
export function checkRule(input: RuleInput): DateRule | null          // null = ungültig; values sortiert, ohne Doppelte
export function anniversaryOn(fieldDate: string, day: string): number | null   // Jahre ≥ 1, wenn `day` der Jahrestag ist, sonst null
export function ruleMatches(rule: Pick<DateRule, 'start' | 'step' | 'values'>, years: number): boolean
export function monthDaysOf(day: string): readonly string[]           // ['MM-DD'], am 28.02. eines Nicht-Schaltjahrs zusätzlich '02-29'
export function nextAnniversary(fieldDate: string, today: string): { day: string; years: number } | null  // nächster Jahrestag ab heute (für die Vorschau)
export function addDays(day: string, days: number): string
// due-days.ts
export interface DayPlan { readonly due: readonly string[]; readonly missed: readonly string[] }
export function planDays(input: Readonly<{ today: string; activeSince: string; finished: ReadonlySet<string>; latestFinished: string | null }>): DayPlan
// clock.ts
export function isClockTime(text: string): boolean                    // 'HH:MM', 00:00–23:59
export function clubInstant(day: string, time: string): Date
export function isSundayInClubZone(now: Date): boolean
```

- [ ] **Step 1: Write the failing tests**

`rule.test.ts`:
- `checkRule` nimmt `{ field: 'birthDate', start: 30, step: 10, values: [75, 25, 25] }` an und gibt `values: [25, 75]`; lehnt ab: unbekanntes Feld, `start` ohne `step`, `step: 0`, Wert 0 oder 151, 21 Werte, weder Startwert noch Wert.
- `anniversaryOn('1986-03-12', '2026-03-12') === 40`; `anniversaryOn('2026-03-12', '2026-03-12') === null` (Jahre 0); `anniversaryOn('1984-02-29', '2026-02-28') === 42`; `anniversaryOn('1984-02-29', '2028-02-28') === null` und `('1984-02-29', '2028-02-29') === 44`.
- `ruleMatches({ start: 30, step: 10, values: [25, 75] }, n)` wahr für 25, 30, 40, 75, 100, falsch für 20, 29, 35, 76; `{ start: null, step: null, values: [10] }` nur 10.
- `monthDaysOf('2026-02-28')` → `['02-28', '02-29']`; `monthDaysOf('2028-02-28')` → `['02-28']`.
- `nextAnniversary('1986-03-12', '2026-03-13')` → `{ day: '2027-03-12', years: 41 }`.

`due-days.test.ts` (heute `2026-11-29`):
- frisch eingeschaltet heute: `{ due: ['2026-11-29'], missed: [] }`.
- `activeSince: '2026-11-20'`, `latestFinished: '2026-11-25'`, `finished: {…bis 25.}`: `due: ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']`, `missed: []`.
- `latestFinished: '2026-11-20'`: `missed: ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25']`, `due` ab 26.
- heute steht in `finished`: heute bleibt trotzdem in `due` (offen bis Mitternacht); ein vergangener Tag in `finished` nicht.
- nie ein Tag vor `activeSince`; Jahreswechsel: heute `2027-01-02`, `latestFinished: '2026-12-29'` → `due: ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']`.

`clock.test.ts`: `clubInstant('2026-07-01', '08:00').toISOString() === '2026-07-01T06:00:00.000Z'`; `('2026-12-01', '08:00')` → `07:00Z`; `('2027-03-28', '02:30')` → `'2027-03-28T01:30:00.000Z'` (übersprungene Stunde, `compatible`); `isClockTime` lehnt `'8:00'`, `'24:00'`, `'08:60'` ab; `isSundayInClubZone(new Date('2026-11-29T23:30:00Z'))` falsch (in Berlin schon Montag).

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/server/date-rules`
Expected: FAIL (Module fehlen)

- [ ] **Step 3: Implement**

`planDays`: `windowStart = addDays(today, -CATCH_UP_DAYS)`; `due` = Tage in `[max(activeSince, windowStart), today − 1]`, die nicht in `finished` sind, dann immer `today`; `missed` = Tage in `[max(activeSince, latestFinished + 1), windowStart − 1]`, die nicht in `finished` sind, höchstens 366. `finished` enthält Tage mit Status `done` oder `missed` (nicht `blocked`). Kalenderrechnung über `@internationalized/date` (`parseDate`, `.add`), nie über `Date` mit Ortszeit.

- [ ] **Step 4: Run tests to verify they pass** – `vp test run apps/web/src/server/date-rules` → PASS

- [ ] **Step 5: Commit** – `feat(date-rules): add rule, due days and clock`

---

### Task 2: Anlass-Platzhalter und Startvorlagen

**Files:**
- Modify: `apps/web/src/mail/placeholders/registry.ts` (Gruppe `occasion`), `apps/web/src/server/templates/allowed-placeholders.ts`, `apps/web/src/server/templates/editor-placeholders.ts`, `apps/web/src/components/editor/preview-source.ts` (`sampleValues`), `apps/web/src/mail/starters/starters.ts`, `apps/web/src/i18n/de.ts`, `en.ts`
- Create: `apps/web/src/server/date-rules/values.ts`, `apps/web/src/mail/starters/birthday.ts`, `anniversary.ts`
- Test: `registry.test.ts`, `allowed-placeholders.test.ts`, `starters.test.ts`, `server/date-rules/values.test.ts`, `components/editor/preview-source.test.ts` (Ergänzungen)

**Interfaces:**
- Produces:

```ts
// registry.ts
export const OCCASION_YEARS_KEY = 'occasion.years', OCCASION_DATE_KEY = 'occasion.date'
type PlaceholderGroup = 'contact' | 'brand' | 'salutation' | 'layout' | 'occasion'
export function usesOccasionValues(mail: CompiledMail): boolean   // ein Slot mit Schlüssel `occasion.*`
// server/date-rules/values.ts (browser-sicher)
export function occasionValues(years: number, day: string): Map<string, string>   // { 'occasion.years': '40', 'occasion.date': '12. März 2027' }
export const SAMPLE_OCCASION_YEARS = 40
// starters.ts
const STARTER_IDS = ['invitation', 'birthday', 'anniversary'] as const
```

- [ ] **Step 1: Write the failing tests**
  - `templatePlaceholders(…)` enthält `occasion.years` und `occasion.date` für jeden Bereich, auch ohne geschützte Felder; `GLOBAL_LAYOUT_KEYS` enthält sie nicht.
  - Die Speicherprüfung (`checkTemplateForSave`) nimmt `{{occasion.years}}` im Text an und lehnt es in einem `href` ab (Kontext `text`).
  - `occasionValues(40, '2027-03-12')` → `occasion.years = '40'`, `occasion.date = '12. März 2027'`.
  - `usesOccasionValues` wahr für eine kompilierte Mail mit `{{occasion.years}}` im Betreff, falsch ohne.
  - `sampleValues(texts)` enthält `occasion.years = '40'` und ein Datum.
  - `starterTemplate('birthday')` und `starterTemplate('anniversary')` bestehen `checkTemplateForSave` in einem Bereich ohne geschützte Felder, nutzen `{{salutation}}` und `{{occasion.years}}` und haben `salutationForm: 'du'`.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/mail apps/web/src/server/templates apps/web/src/server/date-rules/values.test.ts` → FAIL

- [ ] **Step 3: Implement** – Registry-Einträge über `define('occasion.years', 'occasion')`; `templatePlaceholders` nimmt Gruppe `occasion` immer auf; der Editor bietet die Gruppe „Anlass“ an; Startvorlagen auf Deutsch mit Briefanrede, Text „zum {{occasion.years}}. Geburtstag“ bzw. „{{occasion.years}} Jahre Mitglied“ und CD-Name, Name und Betreff im Anlegen-Dialog. Texte `mail.placeholder.occasion.years`, `mail.placeholder.occasion.date`, Gruppen- und Startvorlagen-Namen (de/en).

- [ ] **Step 4: Run tests to verify they pass** → PASS; `vp test -u` nur, falls ein Render-Snapshot bewusst wächst (Diff lesen).

- [ ] **Step 5: Commit** – `feat(templates): add occasion placeholders`

---

### Task 3: Anlass mit Datumsregel (Schema und Server)

**Files:**
- Modify: `apps/web/src/server/db/schema/occasions.ts`, `waves.ts`, `apps/web/src/server/db/schema/index.ts`, `apps/web/src/server/occasions/occasions.ts`, `errors.ts`, `failures.ts`, `limits.ts`, `testing.ts`, `apps/web/src/server/audit/audit.ts` (`occasion.activated`, `occasion.deactivated`), `apps/web/src/server/waves/waves.ts` (`sendableOccasion`, `compileFor`)
- Create: `apps/web/src/server/db/schema/date-rules.ts`, Migration unter `apps/web/drizzle/` (über `vp run --filter web db:generate`)
- Test: `apps/web/src/server/occasions/occasions.test.ts`, `failures.test.ts`, `apps/web/src/server/waves/waves.test.ts` (Ergänzungen)

**Interfaces:**
- Consumes: `checkRule`, `isClockTime`, `DateField` (Task 1); `usesOccasionValues` (Task 2); `areaFieldKeys` (`server/contacts/settings.ts`).
- Produces:

```ts
// occasions.ts
export interface DateRuleInput extends RuleInput { readonly sendTime: string; readonly group: string | null }
interface OccasionInput { name; kind; templateId; senderId; unsubscribe; readonly dateRule: DateRuleInput | null }
interface OccasionRecord extends OccasionInput {
  readonly trigger: 'manual' | 'dateRule'; readonly dateRule: (DateRule & { sendTime: string; group: string | null }) | null
  readonly activeSince: string | null; … (wie bisher)
}
export async function createOccasion(db, actor, areaId, input, appOrigin: string): Promise<{ id: string }>
export async function updateOccasion(db, actor, id, input, version, appOrigin: string): Promise<{ version: number }>
export async function setOccasionActive(db: Db, actor: Principal, id: string, active: boolean, version: number, now: Date): Promise<{ version: number }>
export async function areaSeesField(db: Db, areaId: string, field: DateField): Promise<boolean>
// errors.ts
type OccasionProblem = 'archived' | 'name' | 'senderNotReleased' | 'templateArea' | 'trigger' | 'rule' | 'field' | 'kind' | 'occasionValues'
// waves.ts
export async function compileTemplate(db: Db, template: TemplateRecord, occasion: Pick<OccasionRecord, 'unsubscribe' | 'trigger'>, appOrigin: string): Promise<CompiledTemplate>
type WaveProblem = 'compile' | 'missingBrand' | 'noRecipients' | 'unsubscribe' | 'occasionValues'
// templates.ts: `loadTemplate(db, id)` wird exportiert
```

- [ ] **Step 1: Write the failing tests** (PGlite, `createTestDb()` je Test)
  - `createOccasion` mit `dateRule: { field: 'birthDate', start: 30, step: 10, values: [25, 75], sendTime: '08:00', group: null }` und `kind: 'personal'` legt einen Anlass mit `trigger: 'dateRule'` und `activeSince: null` an.
  - Abgelehnt mit `OccasionInvalidError`: `kind: 'circular'` mit Datumsregel (`kind`), ungültige Regel (`rule`), `sendTime: '8:00'` (`rule`), Bereich sieht `birthDate` der Mitglieder nicht (`field`), manueller Anlass mit einer Vorlage, die `{{occasion.years}}` nutzt (`occasionValues`).
  - `updateOccasion` lehnt den Wechsel `dateRule` ↔ `null` ab (`trigger`); ein eingeschalteter Anlass ändert sich mit `edit` nicht (`ForbiddenError`), mit `send` schon; ein ausgeschalteter mit `edit`.
  - `setOccasionActive(…, true, …)` braucht `send`, setzt `activeSince` auf `todayInClubZone(now)`, protokolliert `occasion.activated`; lehnt einen manuellen Anlass (`trigger`), einen archivierten (`archived`) und ein nicht sichtbares Feld (`field`) ab; `false` setzt `null` und protokolliert `occasion.deactivated`.
  - Archivieren setzt `activeSince` auf `null`.
  - `summarizeWave`/`confirmWave` für einen Anlass mit Datumsregel werfen `OccasionInvalidError('trigger')`; für einen manuellen Anlass mit Anlass-Platzhaltern antworten sie `problem: 'occasionValues'`.
  - Die Check-Constraint lehnt einen manuellen Anlass mit `date_field` und einen `dateRule`-Anlass ohne `send_time` ab (direkter Insert).
  - `occasionFailure` bildet die neuen Probleme auf `{ ok: false, failure: 'invalid', problem }` ab.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/occasions apps/web/src/server/waves/waves.test.ts` → FAIL

- [ ] **Step 3: Implement** – Schema nach Entscheidungen 2–5, Migration erzeugen und lesen; `checkChoices` prüft zusätzlich Art, Regel, Feld (`areaSeesField`: `areaFieldKeys(db, areaId).member.has(field)`) und – für manuelle Anlässe – die Vorlage (`compileTemplate` außerhalb der Transaktion, dann `usesOccasionValues`). `insertOccasion` in `testing.ts` nimmt optional eine Datumsregel. `sendableOccasion` wirft für `trigger === 'dateRule'` `OccasionInvalidError('trigger')`; `loadSendFlowPage` macht daraus „nicht gefunden“. Die Aufrufer in `functions/occasions.ts` geben `env.appUrl.origin` mit.

- [ ] **Step 4: Run tests to verify they pass** – `vp test` → PASS; `vp check` → 0/0

- [ ] **Step 5: Commit** – `feat(occasions): add the date rule trigger`

---

### Task 4: Formular und Seite des Anlasses mit Datumsregel

**Files:**
- Modify: `apps/web/src/components/occasions/occasion-form.tsx`, `occasion-fields.tsx`, `occasion-details.tsx`, `occasion-table.tsx`, `apps/web/src/functions/occasions.ts`, `apps/web/src/routes/occasions/new.tsx`, `$occasionId.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`
- Create: `apps/web/src/components/occasions/date-rule-fields.tsx`, `active-switch.tsx`, `apps/web/src/components/occasions/rule-summary.ts`
- Test: `apps/web/src/components/occasions/rule-summary.test.ts`

**Interfaces:**
- Consumes: Task 3 (`OccasionInput.dateRule`, `setOccasionActive`, `OccasionProblem`), Task 1 (`limits.ts`).
- Produces:

```ts
// rule-summary.ts
export function ruleSummary(rule: DateRule, t: Translate): string   // „Geburtstag: ab 30 alle 10 Jahre, außerdem 25 und 75“
// functions/occasions.ts
export const submitSetOccasionActive  // POST { id: uuid, active: boolean, version: int ≥ 1 } → { ok: true; version } | OccasionFailure
```

- [ ] **Step 1: Write the failing test** – `ruleSummary` für (a) nur Reihe, (b) Reihe und Werte, (c) nur Werte, (d) Eintrittsdatum, de und en.
- [ ] **Step 2: Run** – `vp test run apps/web/src/components/occasions/rule-summary.test.ts` → FAIL
- [ ] **Step 3: Implement**
  - Anlegen: Auswahl „Auslöser“ (manuell / Datumsregel, `RadioGroup`); bei Datumsregel: Feld (Geburtstag / Mitgliedsjubiläum), „ab“ und „alle … Jahre“ (`NumberField`), einzelne Werte (Textfeld, durch Komma getrennt, Fehler am Feld), Uhrzeit (`TimeField` mit `@internationalized/date`), Gruppe (optional, Auswahl aus den Gruppen der Mitglieder wie der Gruppenfilter der Kontaktliste); Art fest „persönlich“ und Abmeldelink vorbelegt „aus“. Ein Satz erklärt: „Der Anlass ist zunächst ausgeschaltet.“
  - Ändern: Auslöser nicht mehr wählbar; ein eingeschalteter Anlass zeigt das Formular nur mit `send` bearbeitbar.
  - Seite: `ruleSummary`, Zustand „ein/aus seit …“, Schalter (`active-switch.tsx`, ab `send`, Ansage in einer Live-Region); Hinweis bei überschneidenden Anlässen (Design 6.1): ein anderer eingeschalteter Anlass desselben Bereichs mit demselben Feld und überschneidender Gruppe (einer ohne Gruppe oder dieselbe) – geliefert vom Loader `loadOccasionPage`.
  - Liste: Spalte „Auslöser“ mit Kurzform.
- [ ] **Step 4: Run** – `vp test`, `vp check` → grün
- [ ] **Step 5: Commit** – `feat(occasions): edit and switch date rule occasions`

---

### Task 5: Kandidaten und kommende Mails

**Files:**
- Create: `apps/web/src/server/date-rules/candidates.ts`, `upcoming.ts`
- Test: `apps/web/src/server/date-rules/candidates.test.ts`, `upcoming.test.ts`

**Interfaces:**
- Consumes: Task 1 (`monthDaysOf`, `anniversaryOn`, `ruleMatches`, `addDays`), Task 3 (`OccasionRecord`), `rowsWithMarks`-Muster und `exclusionOf` aus `server/waves/recipients.ts`.
- Produces:

```ts
// candidates.ts
export type Decision = 'mail' | 'noAddress' | 'excluded'
export interface Candidate { readonly row: SelectedRow; readonly years: number; readonly decision: Decision; readonly reason: ExclusionReason | null }
export async function membersOn(db: Db, occasion: Readonly<OccasionRecord>, day: string): Promise<Candidate[]>
// upcoming.ts
export type UpcomingState = 'coming' | 'sent' | 'stopped' | 'noAddress' | 'notSent'   // Entscheidung R8
export interface UpcomingMail { readonly occasionId: string; readonly occasionName: string; readonly contactId: string; readonly name: string; readonly day: string; readonly year: number; readonly years: number; readonly state: UpcomingState }
export type HiddenOccasion = Readonly<{ id: string; name: string }>   // Entscheidung R25
export type Upcoming<Mail> = Readonly<{ mails: readonly Mail[]; hidden: readonly HiddenOccasion[] }> | Readonly<{ problem: 'field'; hidden: readonly HiddenOccasion[] }>   // Entscheidung R25
export async function upcomingForArea(db: Db, areaId: string, range: Readonly<{ from: string; days: number }>, occasionId?: string): Promise<Upcoming<UpcomingMail>>   // ohne Benutzer (Sonntags-Vorschau)
export async function upcomingMails(db: Db, actor: Principal, areaId: string, range: Readonly<{ from: string; days: number }>, occasionId?: string): Promise<Upcoming<UpcomingMail>>   // `read` im Bereich, dann upcomingForArea
```

`membersOn`: Mitglieder (`kind = 'member'`), deren Feld Monat/Tag aus `monthDaysOf(day)` hat (SQL `to_char(<feld>, 'MM-DD') in (…)`), in der Gruppe des Anlasses (`filterConditions({ group })`), mit den Markierungen von `rowsWithMarks` (Sperre, Rückläufer der aktuellen Adresse, Widersprüche für Anlass und Bereich); dann rein: `years = anniversaryOn`, nur `ruleMatches`; `decision` per `exclusionOf`: `noEmail`/`invalidEmail` → `noAddress`, andere Gründe → `excluded`, sonst `mail`. `rowsWithMarks` wird dafür exportiert (oder eine gemeinsame Hilfsfunktion daraus).

`upcomingMails`: braucht `read` im Bereich; das Feld wird je Anlass geprüft (Entscheidung R25, wie der Schritt nur den Anlass blockiert): die Mails eines Anlasses, dessen Feld der Bereich nicht mehr sieht, fehlen, der Anlass steht stattdessen in `hidden`; sieht der Bereich das Feld keines abgedeckten Anlasses → `{ problem: 'field', hidden }` (so behält die Seite des einen Anlasses ihr Verhalten); für jeden eingeschalteten Anlass des Bereichs (bzw. den einen) und jeden Tag `from … from + days − 1` die Kandidaten außer `excluded`, verbunden mit dem Merkbuch und dem Status des Eintrags (Entscheidung R8): Zeile `stopped` → `stopped`; Zeile `mail` mit Eintrag `cancelled` (auch durch „Welle stoppen“) → `stopped`; Zeile `mail` mit Eintrag `sent`/`bounced` → `sent`; Zeile `mail` mit Eintrag `skipped` (`noEmail`/`invalidEmail`) oder `failed` mit Adress-Code (`graph.recipient`, `mime.address`, `resend.rejected`, `address-cases.ts`) → `noAddress`; Zeile `mail` mit Eintrag `planned`/`sending`, aber das Mitglied hat keine brauchbare Adresse mehr → `noAddress`, sonst `coming`; Zeile `mail` mit Eintrag `failed` (anderer Code) oder `uncertain` oder ohne Eintrag (gelöscht) → `notSent`; Zeile `noAddress` → `noAddress`; ohne Zeile: Kandidat `noAddress` → `noAddress`, sonst `coming`. Namen über `displayName` (Basisfelder); geordnet nach Tag, Anlass, Name (`compareCodePoints`).

- [ ] **Step 1: Write the failing tests** (PGlite)
  - Mitglied geboren `1986-03-12`, Regel ab 30 alle 10: `membersOn(…, '2026-03-12')` → eine `mail` mit `years: 40`; am `2026-03-13` keiner; Mitglied geboren `1991-03-12` (35) nicht.
  - 29.-Februar-Kind erscheint am `2026-02-28`, nicht am `2028-02-28`, aber am `2028-02-29`.
  - Gruppe: nur Mitglieder der Gruppe; Partner nie.
  - Ohne Adresse → `noAddress`; Adresse mit Rückläufer-Markierung → `noAddress` (`invalidEmail`); Sperre, Austritt erreicht, Widerspruch für Anlass oder Bereich → `excluded`.
  - `upcomingMails` ohne `read` → `ForbiddenError`; liefert keinen ausgeschlossenen Kontakt und kein Geburtsdatum (JSON-Prüfung der Antwort auf `1986`); ein gestopptes Merkbuch-Mitglied → `stopped`; Feld nicht sichtbar → `{ problem: 'field', hidden }`; zwei Anlässe, einer mit verborgenem Feld → die Mails des anderen und der verborgene in `hidden` (Entscheidung R25).
- [ ] **Step 2: Run** – `vp test run apps/web/src/server/date-rules` → FAIL
- [ ] **Step 3: Implement** wie oben
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(date-rules): find the members of a day`

---

### Task 6: Schritt `dateRules` der Zeitsteuerung

**Files:**
- Create: `apps/web/src/server/date-rules/compile.ts`, `step.ts`
- Modify: `apps/web/src/server/tick/steps.ts`, `apps/web/src/server/waves/preparer.ts` (Anlasswerte), `apps/web/src/server/waves/waves.ts` (gemeinsames Einfügen von Einträgen exportieren)
- Test: `apps/web/src/server/date-rules/step.test.ts`, `apps/web/src/server/waves/preparer.test.ts`, `apps/web/src/server/tick/steps.test.ts` (Ergänzungen)

**Interfaces:**
- Consumes: Tasks 1, 3, 5; `compileTemplate`, `loadTemplate` (Task 3); `insertEntries`-Logik aus `waves.ts`.
- Produces:

```ts
// compile.ts – einmal je Anlass und Lauf, hängt nicht vom Tag ab (Entscheidung R9)
export type DayProblem = 'field' | 'compile' | 'missingBrand' | 'senderNotReleased'
export type ReadyTemplate = CompiledTemplate & { readonly mail: CompiledMail; readonly problem: null }
export async function checkOccasion(db: Db, occasion: Readonly<OccasionRecord>, appOrigin: string): Promise<{ mail: ReadyTemplate } | { problem: DayProblem }>
// step.ts
export function createDateRulesStep(deps?: Readonly<{ now?: () => Date }>): TickStep   // Schrittname 'date-rules'
export const dateRules: TickStep
export async function runDay(db: Db, occasion: Readonly<OccasionRecord>, day: string, ctx: Readonly<{ now: Date; appOrigin: string }>): Promise<'done' | 'blocked' | 'skipped'>   // skipped: Anlass inzwischen aus, archiviert oder geändert, nichts geschrieben
export async function recordMissed(db: Db, missed: Readonly<{ occasionId: string; days: readonly string[]; now: Date }>): Promise<void>
// preparer.ts: Werte einer automatischen Welle
export async function occasionValuesOfEntry(db: Db, entryId: string): Promise<Map<string, string>>   // leer, wenn kein Merkbuch-Eintrag
// waves.ts
export async function insertWaveEntries(tx: Db, input: Readonly<{ waveId: string; senderId: string; priority: 'personal' | 'group'; notBefore: Date; mails: readonly PlannedMail[] }>): Promise<Map<string, string>>  // contactKey → entryId
```

Ablauf des Schritts (Design 8):
1. Eingeschaltete, nicht archivierte Anlässe mit Datumsregel; pro Anlass `planDays` mit `finished`/`latestFinished` aus `date_rule_days`; verpasste Tage als `missed` eintragen (`recordMissed`: neu, oder ein `blocked`-Tag, der aus dem Nachholfenster fällt, wird `missed`, behält `problem` und leert `warned_at`; `on conflict do update … where status = 'blocked'`, ein `done`- oder `missed`-Tag bleibt; Entscheidung R9).
2. Einmal je Anlass und Lauf `checkOccasion` (die Prüfungen hängen nicht vom Tag ab); Problem → **alle** fälligen Tage dieses Laufs in einer Anweisung auf `blocked` mit `problem` (bestehendes `warned_at` bleibt; nichts, wenn der Anlass inzwischen aus, archiviert oder geändert ist), weiter mit dem nächsten Anlass (Entscheidung R9). Sonst pro fälligem Tag (ältester zuerst; Frist vor jedem Anlass und Tag prüfen, sonst `moreWork: true`) weiter mit 3.
3. Sonst `membersOn`; außerhalb der Transaktion. In einer Transaktion: den Anlass `for share` halten (wie `holdOccasion`) und abbrechen, wenn er inzwischen aus- oder archiviert ist; Merkbuch-Zeilen für `mail` und `noAddress` (mit `reason`) einfügen (`on conflict do nothing returning`); für die eingefügten `mail`-Zeilen eine Welle (`occasion_day = day`, `created_by_user_id` null, `kind 'personal'`, kompilierte Fassung, Salutation-Texte, Absender) und `insertWaveEntries` mit `notBefore = max(now, clubInstant(day, sendTime))`; `entry_id` in die Zeilen schreiben; `wave.created` mit Akteur null und `{ mails, occasionId }`; `date_rule_days` auf `done` (Problem und `warned_at` leeren).
4. Keine eingefügte `mail`-Zeile → keine Welle, Tag trotzdem `done`.
5. Solange der Tag heute ist (Vereinszeit), wird eine Merkbuch-Zeile `noAddress` desselben Anlasses, Jahres und Mitglieds, dessen Entscheidung jetzt `mail` ist (Adresse am selben Tag nachgetragen), in der Transaktion des Tages zu `mail` mit Eintrag (Bedingung `state = 'noAddress'` und `occasion_date` = heute; `reason` geleert, `reported_at` ebenso geleert (Entscheidung R26: sonst bliebe ein Rückläufer oder eine Ablehnung der Mail, deren Fall am Morgen schon gemeldet war, ohne Warnung; solange die Mail wartet, ist sie kein Fall)); vergangene Tage werden nie neu ausgewertet (Entscheidung R10).

Preparer: `loadSetup` liest `occasion_day`; bei einer automatischen Welle ergänzt `valuesOf` die Werte aus `occasionValuesOfEntry` (gelesen aus `years` und `occasion_date` der Zeile mit `entry_id`).

- [ ] **Step 1: Write the failing tests** (PGlite, eingespeiste Uhr)
  - Lauf am `2026-03-12T00:20+01:00` (Anlass ein seit Vortag, Uhrzeit 08:00): eine Welle mit `occasion_day '2026-03-12'`, ein Eintrag `planned`, `not_before = clubInstant('2026-03-12', '08:00')`, Merkbuch-Zeile `mail` mit `years 40`; `reservedToday` für den Absender zählt 1.
  - Zweiter Lauf am selben Tag: nichts Neues. Neues Mitglied mit heutigem Geburtstag (Import simuliert) → zweite Welle mit nur ihm; ein Lauf am nächsten Tag legt für gestern nichts nach.
  - Korrigiertes Geburtsdatum vom 12.03. auf 14.03. desselben Jahres → am 14.03. keine zweite Mail.
  - Ohne Adresse → Merkbuch `noAddress`, kein Eintrag; Sperre/Austritt/Widerspruch → nichts.
  - Feld nicht mehr sichtbar → keine Welle, alle fälligen Tage `blocked` mit `problem 'field'`; nächster Lauf nach Behebung → `done`; ein `blocked`-Tag, der aus dem Nachholfenster fällt → `missed` mit seinem Problem (R9).
  - Ohne Adresse am Morgen `noAddress`, Adresse am selben Tag nachgetragen → nächster Lauf macht die Zeile zu `mail` mit Eintrag; am Folgetag nicht mehr (R10).
  - Ausgeschaltet oder archiviert → nichts; eingeschaltet heute um 10:00 → heutige Mails mit `not_before = now`; Tage vor dem Einschalten nie.
  - Ausfall: letzter Tag `done` vor 7 Tagen → 3 Tage `missed`, 4 Tage nachgeholt (je eine Welle mit Mitgliedern), alle mit `not_before = now`.
  - Frist abgelaufen → `moreWork: true`, nichts halb angelegt.
  - Preparer: eine Mail mit `{{occasion.years}}` in einer automatischen Welle trägt „40“; eine manuelle Welle ohne Anlasswerte bleibt unverändert.
  - `tickSteps` hat `dateRules` (Schrittname `date-rules`) direkt vor `outbox`.
- [ ] **Step 2: Run** – `vp test run apps/web/src/server/date-rules apps/web/src/server/waves/preparer.test.ts apps/web/src/server/tick` → FAIL
- [ ] **Step 3: Implement** wie oben
- [ ] **Step 4: Run** → PASS; `vp test` gesamt grün
- [ ] **Step 5: Commit** – `feat(date-rules): send the mails of a day`

---

### Task 7: Stoppen und Freigeben

**Files:**
- Create: `apps/web/src/server/date-rules/stop.ts`, `stop.postgres.test.ts`
- Modify: `apps/web/src/server/audit/audit.ts` (`occasion.mail_stopped`, `occasion.mail_released`), `apps/web/src/server/date-rules/failures.ts` (neu, Ablehnungen als Ergebnis)
- Test: `apps/web/src/server/date-rules/stop.test.ts`, `stop.postgres.test.ts`

**Interfaces:**
- Consumes: Task 3, Task 5 (`membersOn`), Task 6 (Merkbuch, Welle).
- Produces:

```ts
export type StopInput = Readonly<{ occasionId: string; contactId: string; year: number }>
export async function stopDateRuleMail(db: Db, actor: Principal, input: StopInput, now: Date): Promise<'stopped' | 'cancelled'>
export async function releaseDateRuleMail(db: Db, actor: Principal, input: StopInput, now: Date): Promise<void>
export class DateRuleMailStateError extends Error { readonly problem: 'tooLate' | 'notStopped' | 'notDue' }
export function dateRuleFailure(error: unknown): DateRuleFailure | null   // gone | tooLate | notStopped | notDue
```

- `stopDateRuleMail` braucht `send`; prüft, dass das Mitglied an einem Tag dieses Jahres ab heute (bis zum Ende des Anlasstages) nach `membersOn` (`memberOn` für einen Kontakt) an der Reihe ist, sonst `notDue` – und nur, solange der Bereich des Anlasses das Feld der Regel sieht (`areaSeesField`), sonst ebenfalls `notDue`, damit die Antwort nichts über ein verborgenes Feld verrät. Ohne Merkbuch-Zeile: Zeile `stopped` anlegen (`on conflict do update set state = 'stopped' … returning entry_id`); mit Eintrag `planned`: den Eintrag in derselben Transaktion `cancelled` setzen (`cancelled`); Eintrag schon `cancelled` (z. B. nach „Welle stoppen“) → `stopped` (Entscheidung R13); Eintrag `sending`/`sent`/andere → `tooLate`, nichts ändern. Protokoll `occasion.mail_stopped` (`auditTarget`, `{ occasionId, year }`).
- `releaseDateRuleMail` braucht `send`; nur `stopped`, deren Eintrag fehlt oder `cancelled` ist, oder eine Zeile `mail`, deren Eintrag ein Stopp der ganzen Welle (`stopWave`) abgebrochen hat (Entscheidung R12), sonst `notStopped`; nur bis zum Ende des Anlasstages (`tooLate`); löscht die Zeile, sodass der nächste Lauf die Mail anlegt; Protokoll `occasion.mail_released`.

- [ ] **Step 1: Write the failing tests**
  - PGlite: Stopp am Sonntag für Mittwoch → Zeile `stopped`, der Lauf am Mittwoch legt keine Mail an; Freigeben am Dienstag → Lauf am Mittwoch legt sie an.
  - Stopp nach dem Anlegen (Eintrag `planned`) → Eintrag `cancelled`; Freigeben am selben Tag → nächster Lauf legt eine neue Welle mit einem Eintrag an; Freigeben am nächsten Tag → `tooLate`.
  - Eintrag `sent` → `tooLate`; Mitglied nicht an der Reihe → `notDue`; `edit` statt `send` → `ForbiddenError`; Kontakt gelöscht → `gone`.
  - PostgreSQL (`describe.skipIf(!TEST_POSTGRES_URL)`, eigene Datenbank): Stopp und `runDay` gleichzeitig, 20 Wiederholungen → nie ein Eintrag `planned` oder `sent` zu einer Zeile `stopped`.
- [ ] **Step 2: Run** – `vp test run apps/web/src/server/date-rules/stop` → FAIL
- [ ] **Step 3: Implement** – Sperrreihenfolge wie `stopWave`: erst die Merkbuch-Zeile (Insert/Update), dann der Eintrag.
- [ ] **Step 4: Run** – auch mit `TEST_POSTGRES_URL` → PASS
- [ ] **Step 5: Commit** – `feat(date-rules): stop and release single mails`

---

### Task 8: Vorschau, Testmail und kommende Mails auf der Seite des Anlasses

**Files:**
- Create: `apps/web/src/functions/date-rules.ts`, `apps/web/src/components/occasions/automatic-preview.tsx`, `upcoming-list.tsx`, `apps/web/src/server/date-rules/preview.ts`
- Modify: `apps/web/src/server/waves/test-mail.ts`, `test-mail-content.ts` (Anlasswerte), `apps/web/src/routes/occasions/$occasionId.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`
- Test: `apps/web/src/server/date-rules/preview.test.ts`, `apps/web/src/server/waves/test-mail.test.ts` (Ergänzungen)

**Interfaces:**
- Consumes: Tasks 2, 5, 7; `previewValues`, `searchRecipients`, `useCompiledPreview`, `TestMailButton`-Muster aus Teilplan 4.
- Produces:

```ts
// preview.ts
export async function automaticPreviewValues(db: Db, actor: Principal, occasionId: string, contactId: string, today: string): Promise<Record<string, string>>  // previewValues + occasionValues(nextAnniversary)
// test-mail.ts: TestMailInput.attachmentIds bleibt; bei trigger 'dateRule' muss es [] sein, die Werte bekommen occasionValues(nextAnniversary)
// functions/date-rules.ts
export const loadUpcoming            // GET { areaId, occasionId? } → Upcoming<UpcomingMail> (Entscheidung R25)
export const submitStopDateRuleMail  // POST StopInput → { ok: true; result } | DateRuleFailure
export const submitReleaseDateRuleMail
// failures.ts: stopDateRuleMailResult / releaseDateRuleMailResult – ein Jahr außer Reichweite (vor dem Vereinsjahr oder nach dem nächsten) ist `notDue`, bevor etwas gelesen wird; zod nimmt `year` als ganze Zahl 1–9999
export const loadAutomaticPreview    // GET { occasionId, contactId } → { values }
export const submitAutomaticTestMail // POST { occasionId, contactId } → TestMailResult
```

- [ ] **Step 1: Write the failing tests**
  - `automaticPreviewValues` für ein Mitglied geboren `1986-03-12` am `2026-03-13` → `occasion.years '41'`, `occasion.date '12. März 2027'`; nur Mitglieder (Partner → `ContactNotFoundError`), nur mit `read`.
  - Testmail für einen Anlass mit Datumsregel: geht an die eigene Adresse, Betreff mit „[Test] “, enthält „41“; mit `attachmentIds` ≠ [] abgelehnt; zählt gegen `TEST_MAILS_PER_HOUR`.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** – Seite: Vorschau mit Mitgliedersuche (nur Mitglieder), Testmail-Knopf ab `send`, Liste der kommenden Mails dieses Anlasses (`upcoming-list.tsx`, Tabelle mit Spaltenköpfen; Knöpfe Stoppen/Freigeben ab `send` mit Ansage in einer Live-Region; nach der Aktion neu laden), letzte Wellen mit Link zur Versandübersicht.
- [ ] **Step 4: Run** – `vp test`, `vp check` → grün
- [ ] **Step 5: Commit** – `feat(occasions): preview and test date rule mails`

---

### Task 9: Widerspruch für einen Anlass auf der Kontaktseite

**Files:**
- Modify: `apps/web/src/server/contacts/suppressions.ts` (`setOccasionOptOut`), `apps/web/src/server/contacts/contacts.ts` (`ContactDetail.occasionOptOuts`, Auswahl der Anlässe), `apps/web/src/functions/contacts.ts` (`submitOccasionOptOut`), `apps/web/src/components/contacts/suppression-panel.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`
- Test: `apps/web/src/server/contacts/suppressions.test.ts`, `contacts.test.ts` (Ergänzungen)

**Interfaces:**
- Produces:

```ts
export async function setOccasionOptOut(db: Db, principal: Principal, input: Readonly<{ contactId: string; occasionId: string; optedOut: boolean }>): Promise<void>
// ContactDetail
readonly occasionOptOuts: readonly Readonly<{ occasionId: string; occasionName: string; areaName: string; archived: boolean; at: string }>[]
readonly occasionChoices: readonly Readonly<{ id: string; name: string; areaName: string }>[]   // nicht archivierte Anlässe; nur mit `edit` im Bereich der Kontaktart
```

- [ ] **Step 1: Write the failing tests**
  - `setOccasionOptOut` mit `edit` im Bereich der Kontaktart legt `scope 'occasion'` an, protokolliert `contact.opted_out` mit `{ occasionId }`, erhöht die Bestandsversion; Wiederholung ändert nichts; Aufheben löscht und protokolliert `contact.opt_out_removed`; ohne Recht → `ForbiddenError`; unbekannter oder archivierter Anlass beim Setzen → `UnknownOccasionError` (neu in `server/contacts/errors.ts`), Aufheben eines archivierten geht.
  - Ein Import desselben Mitglieds lässt den Widerspruch bestehen; `membersOn` schließt das Mitglied aus (`optedOutOccasion`).
  - `getContact` liefert `occasionOptOuts` und `occasionChoices` (letztere leer ohne `edit`).
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** – wie `setOptOut` (`lockImportState` über `loadManagedContact`, `bumpStockVersion`, `writeAudit`); Panel: Liste der Widersprüche für Anlässe mit „aufheben“ und Auswahl „Widerspruch für einen Anlass hinzufügen“ (`ComboBox` mit Anlass und Bereich).
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(contacts): opt out of single occasions`

---

### Task 10: E2E `automatic`, Doku und Changeset (5a)

**Files:**
- Create: `apps/web/e2e/automatic.e2e.ts`, `.changeset/<name>.md` (`minor`)
- Modify: `apps/web/playwright.config.ts` (Projekt `automatic`, `dependencies: ['sending']`), `README.md`, `AGENTS.md`, `CONTRIBUTING.md`

- [ ] **Step 1: Write the E2E tests** (seriell; `newAdminContext`; Eva mit `send` im Bereich „Mitglieder“)
  - Mitglieder-Import (CSV, erfunden): Mitglied A geboren heute vor 40 Jahren mit Adresse, B heute vor 40 Jahren ohne Adresse, C morgen vor 30 Jahren, D heute vor 35 Jahren; Sicherheitsabfrage bestätigen.
  - Anlass mit Datumsregel aus der Startvorlage „Geburtstag“ anlegen (ab 30 alle 10, Uhrzeit 00:00), Seite zeigt „ausgeschaltet“; Vorschau mit A zeigt „40“; Testmail kommt in Mailpit an die eigene Adresse; einschalten.
  - `runTick` → genau eine Mail an A in Mailpit mit „40“ im Text; ein zweiter `runTick` schickt nichts.
  - Kommende Mails auf der Seite zeigen C (morgen); Stoppen → „gestoppt“, Freigeben → „kommt“.
  - Kontaktseite von D: Widerspruch für den Anlass setzen und aufheben.
  - axe auf Formular, Seite und Kontaktseite.
- [ ] **Step 2: Run** – `docker compose -f docker/compose.dev.yml up -d`, dann `vp run --filter web e2e` → grün, keine CSP-Verletzung
- [ ] **Step 3: Doku** – README: Schritt `dateRules`, Datumsregel, E2E-Projekt; AGENTS: Absatz „Date rules“ (Merkbuch als einziger Doppelschutz, Welle nach Mitternacht mit Zeitpunkt = Uhrzeit, `membersOn` als gemeinsame Quelle, Rechte, Platzhalter `occasion.*`, Widerspruch für Anlässe), Reihenfolge der Tick-Schritte, Projektliste der E2E; CONTRIBUTING entsprechend. Changeset (englisch): „Occasions can send automatically by a date rule…“.
- [ ] **Step 4: Run** – `vp check`, `vp test` (auch mit `TEST_POSTGRES_URL`, `TEST_S3_URL`), `pnpm exec changeset status --since=origin/main` → grün
- [ ] **Step 5: Commit** – `test(date-rules): cover automatic occasions end to end`

---

# Teil 5b – Vorschau, Warnungen, Dashboard (`feat/date-rule-notices`)

### Task 11: Zuständige und Hinweis-Adresse

**Files:**
- Modify: `apps/web/src/server/db/schema/areas.ts` (`notice_email`), `apps/web/src/server/areas/areas.ts`, `apps/web/src/server/audit/audit.ts` (`area.notice_email_changed`), `apps/web/src/functions/areas.ts`, `apps/web/src/routes/admin/areas.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`, Migration
- Create: `apps/web/src/server/date-rules/responsibles.ts`
- Test: `apps/web/src/server/areas/areas.test.ts`, `apps/web/src/server/date-rules/responsibles.test.ts`

**Interfaces:**
- Produces:

```ts
export async function setAreaNoticeEmail(db: Db, actor: Principal, areaId: string, email: string | null): Promise<void>   // Admin; normalizeEmail; ungültig → AreaNoticeEmailInvalidError
export async function areaResponsibles(db: Db, areaId: string): Promise<Recipient[]>   // aktive Benutzer mit `send` im Bereich (ihre Sprache) + Hinweis-Adresse ('de', Name ''), ohne doppelte Adressen
```

- [ ] **Step 1: Write the failing tests** – Admin setzt und leert die Adresse (normalisiert, Protokoll ohne Adresse: `{ set: true }`); Nicht-Admin → `ForbiddenError`; `areaResponsibles` liefert nur `send`-Benutzer mit Status `active`, nicht `read`/`edit`, nicht deaktivierte, und die Hinweis-Adresse einmal, auch wenn ein Benutzer dieselbe hat.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** – Seite „Bereiche“: Feld „Adresse für Hinweise (optional)“ pro Bereich mit dem Satz „Diese Adresse bekommt die Vorschau und Warnungen des Bereichs, mit Namen.“
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(areas): add a notice address per area`

---

### Task 12: Sonntags-Vorschau

**Files:**
- Create: `apps/web/src/server/date-rules/preview-mail.ts`, `preview-content.ts` (Inhalt der Mail), `notices.ts` (Schritt `dateRuleNotices`, Name `date-rule-notices`, ruft die Teile auf), `apps/web/src/server/mail/notice-delivery.ts` (gemeinsame Zustellung `deliverNotice` mit `WARNING_RETRY_MS`, auch für `warnings.ts` und `stale-import.ts`)
- Modify: `apps/web/src/server/system-state.ts` (`StateKey`: `` `date_rule_preview:${string}` ``, `'date_rule_preview_retry'`), `apps/web/src/server/tick/steps.ts`, `apps/web/src/server/audit/audit.ts` (`date_rules.preview_sent`), `apps/web/src/i18n/de.ts`, `en.ts`
- Test: `apps/web/src/server/date-rules/preview-mail.test.ts`, `notices.test.ts`

**Interfaces:**
- Consumes: Task 5 (`upcomingDetails`: wie `upcomingForArea`, dazu Kontaktschlüssel und Grund, nur auf dem Server), Task 11 (`areaResponsibles`), `getImportFreshness`, `tickMailer`, `deliverNotice` (`claim → send → log → giveBack`, aus `warnings.ts` herausgelöst).
- Produces:

```ts
export interface PreviewMarker { readonly named: readonly string[] }   // `${occasionId}|${contactKey}|${year}` der als „bitte anders gratulieren“ Genannten; seit Task 13 in preview-marker.ts
export async function sendSundayPreviews(ctx: TickContext, mailer: SystemMailer): Promise<{ moreWork: boolean }>
// preview-content.ts; PreviewItem = Pick<UpcomingDetail, 'day' | 'noticeName' | 'occasionName' | 'reason' | 'state' | 'years'>
// notice-name.ts (Entscheidung R27): Vorschau und Adress-Warnungen nennen ein Mitglied beim Namen der Person, sonst der Organisation, sonst „Mitglied 123“ (übersetzt), nie bei der Adresse; die Seiten behalten `displayName`
export type NoticeName = Readonly<{ name: string }> | Readonly<{ memberNumber: string }>
export function noticeNameOf(parts: Pick<NameParts, 'firstName' | 'lastName' | 'memberNumber' | 'organization'>): NoticeName
export function noticeNameText(locale: Locale, noticeName: NoticeName): string
export function previewMail(input: Readonly<{ locale: Locale; name: string; areaName: string; week: UpcomingRange; mails: readonly PreviewItem[]; hidden: readonly string[]; stale: boolean; link: string }>): Pick<SystemMail, 'subject' | 'content'>   // hidden: Namen der Anlässe, deren Feld der Bereich nicht mehr sieht (Entscheidung R25)
export function createDateRuleNoticesStep(deps?: Readonly<{ mailer?: (ctx: TickContext) => SystemMailer; parts?: readonly NoticePart[] }>): TickStep   // name 'date-rule-notices'; ein Teil liefert { moreWork }
```

- [ ] **Step 1: Write the failing tests**
  - Sonntag `2026-11-29T08:05+01:00`: pro Bereich mit eingeschaltetem Datumsregel-Anlass eine Mail an jeden Zuständigen in seiner Sprache mit den Mails `2026-11-30` bis `2026-12-06`, gestoppte gekennzeichnet, Abschnitt „bitte anders gratulieren“, Knopf zur Startseite (`APP_URL`); Marker `date_rule_preview:<areaId>:2026-11-29` mit den Genannten; Protokoll mit `{ mails, otherwise }` ohne Namen.
  - Zweiter Lauf am Sonntag: nichts. Sonntag 07:50: nichts. Montag: nichts (keine Nachlieferung). Woche ohne Mails: Marker gesetzt, keine Mail.
  - Alter Import (`getImportFreshness(…).stale`): Mail enthält den Hinweis.
  - Ohne Systemabsender (`MailerNotConfiguredError`): Marker zurückgegeben, Wiederholung nach `WARNING_RETRY_MS` (Wartezeit pro Bereich unter `date_rule_preview_retry`); Protokoll-Fehler: Marker zurückgegeben.
  - Feld des Bereichs nicht sichtbar: keine Jahre in der Mail, stattdessen der Hinweis auf das Problem.
  - Entscheidung R25: Die Vorschau prüft das Feld je Anlass. Sie listet die Mails der Anlässe, deren Feld der Bereich sieht, nennt die anderen Anlässe mit Namen („Die Mails von „…“ nennt diese Vorschau nicht …“) und behauptet nie, dass keine Mail rausgeht; das Protokoll zählt `{ mails, otherwise, hidden }`. Eine Woche ohne Mails geht nur raus, wenn ein Anlass verborgen ist.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** – `previewMail` als `SystemMailContent` (Überschrift, ein Absatz pro Tag mit Zeilen „Name – Anlass, 40 Jahre“, Absatz „Bitte anders gratulieren“, Knopf); `dateRuleNotices` als letzter Tick-Schritt.
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(date-rules): send the sunday preview`

---

### Task 13: Warnungen an die Zuständigen

**Files:**
- Create: `apps/web/src/server/date-rules/day-warnings.ts` (blockierte und verpasste Tage), `warning-content.ts` (Inhalt der drei Warnungen), `preview-marker.ts` (Marker der Vorschau, rein, gegen einen Import-Zyklus aus `preview-mail.ts` herausgelöst)
- Modify: `apps/web/src/server/date-rules/address-cases.ts` (in Task 12 mit `addressReasonOf` angelegt), `apps/web/src/server/date-rules/notices.ts`, `apps/web/src/server/mail/notice-delivery.ts` (`deliverEach`, `waitInMap`), `apps/web/src/server/system-state.ts` (`'date_rule_warning_retry'`), `apps/web/src/server/audit/audit.ts` (`date_rules.problem_warned`, `date_rules.missed_warned`, `date_rules.address_warned`), `apps/web/src/i18n/de.ts`, `en.ts`, `apps/web/src/components/sending/overview-texts.ts` (falls ein neuer Code entsteht)
- Test: `apps/web/src/server/date-rules/address-cases.test.ts`, `notices.test.ts` (Ergänzungen)

**Interfaces:**
- Consumes: Task 6 (`date_rule_days`, Merkbuch), Task 11, Task 12 (Marker).
- Produces:

```ts
export const ADDRESS_FAILURE_CODES: readonly string[]   // ['graph.recipient', 'mime.address', 'resend.rejected']
export type AddressCaseReason = 'noEmail' | 'invalidEmail' | 'rejected' | 'bounced'
export interface AddressCase { readonly rowId: string; readonly areaId: string; readonly occasionId: string; readonly occasionName: string; readonly contactId: string | null; readonly name: string; readonly day: string; readonly reason: AddressCaseReason; readonly reportedAt: Date | null }
export async function addressCases(db: Db, where: Readonly<{ areaId?: string; since?: string; unreported?: boolean }>): Promise<AddressCase[]>
export async function warnAddressCases(ctx: TickContext, mailer: SystemMailer): Promise<{ moreWork: boolean }>
// day-warnings.ts
export async function warnBlockedDays(ctx: TickContext, mailer: SystemMailer): Promise<{ moreWork: boolean }>
export async function warnMissedDays(ctx: TickContext, mailer: SystemMailer): Promise<{ moreWork: boolean }>
```

- `addressCases`: Merkbuch-Zeilen `noAddress` (Grund aus `reason`) und Zeilen `mail`, deren Eintrag `skipped` mit `noEmail`/`invalidEmail`, `failed` mit einem Code aus `ADDRESS_FAILURE_CODES` oder `bounced` ist.
- `warnAddressCases`: ungemeldete Fälle pro Bereich, auch archivierter Anlässe (Entscheidung R23); Fälle `noEmail`/`invalidEmail`, die der Marker des Sonntags ihrer Woche nennt (`previewSundayOf`), nur als gemeldet markieren, Ablehnung und Rückläufer trotzdem melden (Entscheidung R20); Fälle eines Anlasses, dessen Bereich das Feld der Regel nicht mehr sieht, nur als gemeldet markieren, ohne Mail und auch später nie, wenn das Feld zurückkommt (Entscheidung R22); sonst eine Mail pro Bereich und Lauf an `areaResponsibles` mit Namen (`noticeNameOf`: Person, sonst Organisation, sonst Mitgliedsnummer, nie die Adresse; Entscheidung R27), Anlass, Tag und Grund; danach `reported_at` setzen (Merker zuerst wie bei der Tageszusammenfassung: `reported_at` in einer Anweisung beanspruchen, bei Fehlschlag zurücksetzen).
- `warnBlockedDays`: `date_rule_days` `blocked` mit `warned_at` null, nicht archivierter Anlässe (Entscheidung R23) → eine Mail an die Zuständigen pro Anlass und Tag (Grund als Text), bei `missingBrand` zusätzlich an `activeAdmins`; `warned_at` setzen.
- `warnMissedDays`: `missed` mit `warned_at` null, nicht archivierter Anlässe (Entscheidung R23) → eine Mail pro Anlass mit der Zahl der betroffenen Mitglieder (`unhandledMembers`: `membersOn` je Tag außer `excluded` und ohne Zeile im Merkbuch für Anlass und Jahr, Entscheidung R11) und Link zur Startseite; ein Tag ohne solche Mitglieder wird nur als gewarnt markiert, ohne Mail und Protokoll (Entscheidung R21); sieht der Bereich das Feld nicht, ohne Zahl.

- [ ] **Step 1: Write the failing tests**
  - Fall am Tag ohne Adresse, nicht am Sonntag genannt → eine Warnung mit Namen; am Sonntag genannt → keine Warnung, aber `reported_at` gesetzt.
  - Eintrag `failed` mit `graph.recipient` → Fall `rejected`; mit `missing:contact.firstName` → kein Fall; `bounced` zwei Tage nach dem Tag → Warnung; jeder Fall genau einmal.
  - Blockierter Tag → eine Warnung an die Zuständigen, `missingBrand` auch an die Admins; zweiter Lauf → keine.
  - Verpasste Tage → eine Warnung pro Anlass mit Zahl; keine Namen im Protokoll.
  - Ohne Zuständige und ohne Hinweis-Adresse: nichts gesendet, Fälle bleiben ungemeldet.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** wie oben; `notices.ts` ruft Vorschau, blockierte, verpasste und Adress-Fälle nacheinander und prüft die Frist dazwischen.
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(date-rules): warn the responsibles`

---

### Task 14: Daten des Dashboards

**Files:**
- Create: `apps/web/src/server/dashboard/operations.ts`, `areas.ts`
- Modify (Entscheidung R16): `apps/web/src/server/date-rules/upcoming.ts`, `stop.ts`, `candidates.ts`
- Test: `apps/web/src/server/dashboard/operations.test.ts`, `areas.test.ts`, `apps/web/src/server/date-rules/upcoming.test.ts`, `stop.test.ts`

**Interfaces:**
- Consumes: `getLastTick`, `sendingNotice`, `getImportFreshness`, `getImportState(db, 'partner')` (`lastConfirmedAt`), `hasSystemSender`, `listBounces`/`bounceCount`-Muster, Tasks 5, 6, 13.
- Produces:

```ts
// operations.ts (Admins)
export const TICK_STALE_MS = 3_600_000
export interface OperationsOverview {
  readonly lastTick: Readonly<{ at: string | null; stale: boolean; failedSteps: readonly string[] }>
  readonly heartbeat: boolean
  readonly outbox: Readonly<{ planned: number; due: number; sending: number; uncertain: number; failed: number; bounced30d: number }>
  readonly sending: SendingNotice | null
  readonly noSystemSender: boolean
  readonly imports: Readonly<{ members: ImportFreshness; partners: Readonly<{ lastImportAt: string | null }> }>
}
export async function operationsOverview(db: Db, actor: Principal, env: Env, now: Date): Promise<OperationsOverview>   // nur Admins (assertAdmin)
// areas.ts (pro Bereich ab read)
export interface AreaDashboard {
  readonly areaId: string; readonly name: string; readonly canSend: boolean
  readonly automatic: Readonly<{
    upcoming: Upcoming<UpcomingMail>   // Entscheidung R25
    otherwise: readonly OtherwiseCase[]   // kommende 7 Tage und letzte 7 Tage; OtherwiseCase = Pick<AddressCase, 'contactId' | 'day' | 'name' | 'occasionId' | 'occasionName' | 'reason'>, mit Grund, ohne Kontaktschlüssel
    missed: readonly Readonly<{ occasionName: string; day: string; name: string; years: number }>[]   // letzte 30 Tage
    problems: readonly Readonly<{ occasionName: string; day: string; problem: DayProblem }>[]
  }> | null   // null ohne Anlass mit Datumsregel
  readonly sending: Readonly<{ uncertain: number; failed: number; bounces: number }>
}
export async function areaDashboards(db: Db, actor: Principal, now: Date): Promise<AreaDashboard[]>
```

- **Entscheidung R16:** Eine Mail, die das Merkbuch geplant hat (Zeile `mail`, Eintrag `planned`), geht raus, auch wenn die Regel das Mitglied nicht mehr findet (Gruppe oder Datum geändert). Die kommenden Mails (`upcomingDetails`) führen sie deshalb mit Tag und Jahren der Zeile (ohne ausgeschlossene oder gelöschte Mitglieder), und `dueDayOf` nimmt ihren Tag zum Stoppen an (`plannedDayOf`), solange der Bereich das Feld sieht.
- **Entscheidung R24:** Der letzte Lauf ist `last_tick`, und den schreiben nur die Läufe der Zeitsteuerung (Cron) und die von Hand gestarteten (`POST /api/tick`). Der Kick „sofort“ (`kickRun`) nimmt die Sperre wie jeder Lauf, schreibt `last_tick` aber nicht (`runTick` mit `record: false`), damit er eine stehende Zeitsteuerung und die fehlgeschlagenen Schritte ihres letzten Laufs nicht verdeckt.
- **Entscheidung R28:** Der Stopp einer Mail nach Entscheidung R16 (das Mitglied passt nicht mehr zur Regel) ist endgültig: Freigeben löscht die Zeile, aber der nächste Lauf findet das Mitglied nicht, also kommt die Mail nicht zurück. Keine Codeänderung, nur die Doku.
- **Entscheidung R29:** Der Rahmen (`loadFrameInfo`) lädt keinen Versandzustand mehr (`noSystemSender`, `sendingNotice`); den zeigt der Betriebs-Abschnitt der Startseite. Die `router.invalidate()`-Aufrufe der Versandseiten bleiben: Sie laden die Daten der Seite selbst neu. `preview-mail.ts` nimmt `PREVIEW_TIME` aus `limits.ts`.

- [ ] **Step 1: Write the failing tests**
  - `operationsOverview`: Nicht-Admin → `ForbiddenError`; letzter Lauf vor 61 Minuten → `stale: true`; nie → `at: null, stale: true`; Schritt mit Fehler → in `failedSteps`; Zählungen des Postausgangs (fällig = `planned` mit `not_before ≤ now`); `heartbeat` aus `env.heartbeatUrl`; enthält keine Adresse und keinen Namen (JSON-Prüfung).
  - Entscheidung R16: geplante Mail nach Gruppenwechsel erscheint in den kommenden Mails und lässt sich stoppen.
  - `areaDashboards`: nur Bereiche mit Recht; Admin ohne Bereichsrecht → leer; Bereich ohne Datumsregel-Anlass → `automatic: null`; Feld nicht sichtbar → `upcoming: { problem: 'field', hidden }` und keine Jahre in `missed`/`otherwise`; zwei Anlässe, einer mit verborgenem Feld → die kommenden Mails des anderen und der verborgene in `hidden`, über der Liste genannt (Entscheidung R25); „bitte anders gratulieren“ enthält Kommende ohne Adresse und Adress-Fälle der letzten 7 Tage; `missed` nur 30 Tage; `canSend` nach Stufe.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** – je Bereich nacheinander, `loadContactAccess` vor allem anderen und nie in einer Transaktion.
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** – `feat(dashboard): load the dashboard data`

---

### Task 15: Startseite als Dashboard

**Files:**
- Modify: `apps/web/src/routes/index.tsx`, `apps/web/src/components/occasions/upcoming-list.tsx` (`withOccasion`), `upcoming-texts.ts`, `apps/web/src/i18n/de.ts`, `en.ts`
- Create: `apps/web/src/components/dashboard/operations-section.tsx`, `area-section.tsx`, `dashboard-parts.tsx`, `dashboard-texts.ts`
- Test: `apps/web/src/components/dashboard/dashboard-texts.test.ts`, `apps/web/src/components/occasions/upcoming-texts.test.ts`

**Interfaces:**
- Consumes: Task 14, Task 8 (`upcoming-list.tsx`, Stoppen/Freigeben), Task 13.
- Produces: `loadHome` liefert `{ areas, brandSetup, now, operations: OperationsOverview | null, dashboards: AreaDashboard[] }` (`now`: der Zeitpunkt, zu dem die Daten gelesen wurden). `UpcomingList` bekommt `withOccasion`: Auf der Startseite nennt die Tabelle den Anlass jeder Mail (als Link), und die Knöpfe heißen „Mail „{Anlass}“ an {Name} am {Tag} stoppen“ bzw. „… freigeben“; die Seite des Anlasses bleibt ohne.

- [ ] **Step 1: Write the failing test** – `dashboard-texts.ts`: Text für das Alter des letzten Laufs („vor 5 Minuten“, „noch nie“), für Problem-Codes (`field`, `compile`, `missingBrand`, `senderNotReleased`) und Gründe (`noEmail`, `invalidEmail`, `rejected`, `bounced`), de und en.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
  - Betriebs-Abschnitt (Admins): letzter Lauf (Störung deutlich, mit Hinweis auf die Heartbeat-URL, wenn keine gesetzt ist), Postausgang, Anbindungen, fehlender Systemabsender, Alter der Importe, Link „Absender“; die bisherigen Hinweise der Startseite gehen darin auf.
  - Pro Bereich: kommende Mails (`upcoming-list.tsx` mit `withOccasion`), „bitte anders gratulieren“, „verpasst“, „Probleme“, „Versand“ mit Link zur Versandübersicht; leere Listen sagen „nichts“. Überschriften pro Abschnitt, Tabellen mit Spaltenköpfen.
  - Nach Stoppen/Freigeben `router.invalidate({ filter: (match) => match.routeId === '/' })`: nur der Loader der Startseite läuft neu, der Rahmen (`loadFrame`) nicht; die Navigation bleibt.
- [ ] **Step 4: Run** – `vp test`, `vp check` → grün
- [ ] **Step 5: Commit** – `feat(dashboard): turn the start page into a dashboard`

---

### Task 16: E2E, Doku und Changeset (5b)

**Files:**
- Modify: `apps/web/e2e/automatic.e2e.ts`, `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md` (Teilplan 5 erledigt markieren)
- Create: `.changeset/<name>.md` (`minor`)

- [ ] **Step 1: Write the E2E tests**
  - Admin trägt die Hinweis-Adresse des Bereichs „Mitglieder“ ein (axe auf „Bereiche“).
  - Startseite für Eva: kommende Mail von C, Stoppen und Freigeben; „bitte anders gratulieren“ zeigt B; Abschnitt „Versand“.
  - Startseite für den Admin: Betriebs-Abschnitt mit dem letzten Lauf (nach `runTick`), ohne Namen von Mitgliedern.
  - Warnung „bitte anders gratulieren“ für B kommt nach `runTick` in Mailpit an Eva und an die Hinweis-Adresse.
  - axe auf der Startseite für beide; keine CSP-Verletzung.
- [ ] **Step 2: Run** – `vp run --filter web e2e` → grün
- [ ] **Step 3: Doku** – README (Dashboard, Sonntags-Vorschau, Hinweis-Adresse, Schritt `dateRuleNotices`), AGENTS (Absatz „Dashboard“ und „Date rule notices“, Tick-Reihenfolge, Systemmails), CONTRIBUTING; Fahrplan: Teilplan 5 erledigt, Punkte aus 3 und 4 und die Nacharbeit „Widersprüche für einen Anlass“ markiert. Changeset (englisch).
- [ ] **Step 4: Run** – `vp check`, `vp test` (mit `TEST_POSTGRES_URL`, `TEST_S3_URL`), Changeset-Status → grün
- [ ] **Step 5: Commit** – `test(dashboard): cover the dashboard end to end`
