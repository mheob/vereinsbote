# Vereinsbote – Teilplan 7: Datenschutz-Funktionen – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Vereinsbote hält Daten nicht länger als nötig und hilft bei Auskunft und Dokumentation:
- Ein Admin stellt die Fristen ein, und ein täglicher Schritt der Zeitsteuerung löscht, was abgelaufen ist.
- Verwaiste Sperren, Widersprüche und Rückläufer-Markierungen haben eine Ansicht und eine Frist.
- Wer einen Kontakt pflegt, lädt die Auskunft als HTML-Datei herunter, auch zu einem früheren Kontakt.
- Die Admin-Seite „Datenschutz“ zeigt Verarbeitungsverzeichnis, Auftragsverarbeiter und bekannte Grenzen mit den Werten der Instanz, aus einem Paket, das Teilplan 8 auch auf der Website nutzt.

**Architecture:**
- **Fachlogik in `apps/web/src/server/privacy/`**, getestet mit PGlite.
  - Ein Tick-Schritt `retention` führt eine feste Liste von `RetentionTask`s aus, jede löscht eine Art in Häppchen und meldet, ob sie fertig ist.
  - Ein Merker `retention_day` in `system_state` hält den Vereinstag, an dem alle Aufgaben fertig waren.
- **Wellen** gehen ganz: Speicher-Objekte ihrer Anhänge zuerst, dann die Welle (Kaskade auf Einträge, Empfänger, Rechnungswerte, Anhang-Zeilen), unter einer Sperre aller Einträge der Welle.
- **Verwaiste Einträge** tragen eine Spalte `orphaned_since`. Die erste Aufgabe des Schritts pflegt sie, die letzte löscht nach der Frist unter `lockImportState`.
- **Export:** `collectContactExport` sammelt die Daten nach den Rechten der Person (`loadContactAccess`, außerhalb jeder Transaktion) samt Lücken; `renderContactExport` macht daraus ein HTML-Dokument (rein, ohne Server-Importe). Der Browser speichert es per Blob.
- **Vorlagen:** Paket `packages/privacy` (`@vereinsbote/privacy`), rein und ohne Abhängigkeiten. `privacyDocuments(profile, locale)` liefert strukturierte Dokumente; die App baut das Profil der Instanz auf dem Server und rendert sie mit React.

**Tech Stack:** wie Teilplan 6. Neu: das Workspace-Paket `@vereinsbote/privacy` (nur TypeScript, keine Laufzeit-Abhängigkeit). Keine neue externe Bibliothek.

**Spec:** `docs/superpowers/specs/2026-12-11-vereinsbote-07-datenschutz-design.md`. Es ist verbindlich und gilt vor der Master-Spec `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (Abschnitt 6.8) und vor den Designs der Teilpläne 2–6.

**Fahrplan und Glossar:** `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`, `docs/agents/domain.md`.

**Branches und Issues** (jedes Issue ist Sub-Issue von #41; Branch `<type>/<issue>-<slug>`; PR über `commit-and-pr` mit `Closes #<issue>`):

| PR | Tasks | Issue | Branch |
|---|---|---|---|
| 1 Fristen und Aktivitätsprotokoll | 1–4 | #78 | `feat/78-retention-settings` |
| 2 Versandprotokoll | 5–7 | #79 | `feat/79-send-log-retention` |
| 3 Reste und Logos | 8–9 | #80 | `fix/80-leftover-cleanup` |
| 4 Verwaiste Einträge | 10–11 | #81 | `feat/81-orphaned-entries` |
| 5 Auskunfts-Export | 12–14 | #82 | `feat/82-contact-export` |
| 6 Paket der Vorlagen | 15–16 | #83 | `feat/83-privacy-package` |
| 7 Vorlagen-Seite | 17 | #84 | `feat/84-privacy-page` |

- Vor Task 1 kommt auf dem Branch von PR 1 ein Commit `docs: add design and plan of sub-plan 7` mit Design, Plan und den Änderungen an Spec und Fahrplan aus Design 13.
- **Reihenfolge:** PR 1–5 und 7 bauen aufeinander auf (Migrationen in Folge, gemeinsame Module); sie entstehen als GitButler-Stapel in dieser Reihenfolge. PR 6 ist unabhängig und entsteht als eigener Branch von `main`; PR 7 kommt erst, wenn PR 6 gemergt ist (vorher `but pull`).
- Nach jedem Merge: Fahrplan (Zeile 7, Zeitplan, „Offene Punkte“) nachziehen, Board und Issue auf Done, `main`-CI, Sonar und Release prüfen.

## Global Constraints

- **Grundlage:** Alle Regeln aus `AGENTS.md`, `docs/agents/*.md` und die Global Constraints der Teilpläne 1–6 gelten. Besonders:
  - Vite+ (`vp`), pnpm-Catalog strikt (`workspace:*` für das eigene Paket), neueste stabile Versionen, `@/`-Imports in `apps/web/src`.
  - Alles, was Code ist, ist englisch. Glossar-Ergänzungen: Löschfrist `retention`, Versandprotokoll `sendLog`, verwaist `orphaned`, Auskunft `contactExport`, früherer Kontakt `formerContact`, Verarbeitungsverzeichnis `recordOfProcessing`, Auftragsverarbeiter `processors`, Profil der Instanz `privacyProfile`.
  - Oberflächentexte nur in `de.ts`/`en.ts`, jeder Schlüssel in beiden. **Ausnahme (Design 10.1):** die Texte der Vorlagen im Paket `packages/privacy`.
  - Jede Route mit `pageHead`/`adminPageHead`. Formulare mit `PostForm` und `SubmitButton`. React Aria Components, Fehler am Feld, Ergebnisse in Live-Regionen (`useAnnouncer`).
  - Server-Funktionen mit zod und `requireRequestPrincipal`, Server-Module nur dynamisch in den Handlern, Ablehnungen als Ergebnis, im Browser `settle`.
  - `loadContactAccess` nie in einer Transaktion. Änderungen an Sperren, Widersprüchen und Markierungen unter `lockImportState` mit `bumpStockVersion`. „Heute“ ist `todayInClubZone(now)`.
  - Keine Adressen, Namen, Schlüssel mit Adressen, Rechnungswerte oder Geheimnisse in Logs, URLs, Fehlermeldungen oder im Aktivitätsprotokoll (`details`, `target`). Logs nur über `errorLabel`/`errorLabelWithCause`.
  - Speicher-Objekte vor ihren Zeilen löschen (`ObjectStorage.delete`, ein fehlender Schlüssel ist kein Fehler).
  - Tick-Schritte halten `ctx.deadline` ein und melden `moreWork`.
  - Test-Daten sind erfunden (`example.org`, `.test`). E2E-Dateien importieren `test` aus `e2e/helpers/test.ts`; axe auf jeder neuen Seite, jedem Abschnitt und Dialog; keine CSP-Verletzung. TDD.
- **Fristen (Design 6):**

  | Einstellung | Standard | Bereich |
  |---|---|---|
  | `sendLogMonths` | 6 | 1–24 |
  | `auditLogMonths` | 12 | 3–36 |
  | `orphanMonths` | 12 | 1–36 |

- **Feste Werte:** Merkbuch frühestens 366 Tage plus das Nachholfenster der Datumsregeln (`CATCH_UP_DAYS`, 3 Tage) nach dem Anlassdatum, damit eine Zeile und ein Tag, den der Schritt noch ausführen kann, nie im selben Jahr liegen; Tage der Datumsregeln nach 366 Tagen (der jüngste pro Anlass bleibt); `test_mail_claims` nach 1 Tag; `send_quota_days` nach 7 Vereinstagen; Logos frühestens 1 Tag nach dem Hochladen.
- **Rechte (Design 11):**

  | Was | Wer |
  |---|---|
  | Fristen ändern, Admin-Seite „Datenschutz“ | Admin (`assertAdmin`) |
  | Verwaiste Einträge sehen und löschen | `access.canManage[kind]` |
  | Auskunft herunterladen, auch zu einem früheren Kontakt | `access.canManage[kind]`; Inhalt nach `access.visible[kind]` und `read` pro Bereich |

- **Aktivitätsprotokoll:** neue Aktionen `privacy.settings_changed`, `retention.ran`, `contact.orphan_deleted`, `contact.exported` (in `AuditAction`).

## Entscheidungen dieses Plans

Was das Design dem Builder überlässt (Design 15), hier festgelegt:

1. **Module:**
   - `server/privacy/retention-limits.ts` (importfrei): Grenzen, Standardwerte, `isValidRetentionMonths`, `monthsBefore`.
   - `server/privacy/settings.ts`: Lesen und Speichern der Fristen.
   - `server/privacy/retention-step.ts`: der Tick-Schritt und der Typ `RetentionTask`.
   - Aufgaben: `server/privacy/prune-audit-log.ts`, `prune-waves.ts`, `prune-occasions.ts`, `prune-date-rules.ts`, `prune-processed-ids.ts`, `prune-leftovers.ts`, `prune-logos.ts`, `orphans.ts` (Erkennen, Frist, Ansicht, Löschen).
   - Export: `server/privacy/export-data.ts`, `server/privacy/export-html.ts` (importfrei außer `@/mail/escape`, `@/i18n/translate`).
   - Profil: `server/privacy/profile.ts`.
   - Server-Funktionen: `functions/privacy.ts`. Komponenten: `components/privacy/`.
2. **Schema:**
   - Neue Tabelle `privacy_settings`: `id boolean pk default true` mit Check `id`, `send_log_months integer not null default 6`, `audit_log_months integer not null default 12`, `orphan_months integer not null default 12`, je ein Check auf den Bereich der Tabelle oben.
   - `contact_suppressions`, `contact_opt_outs`, `contact_bounces`: je `orphaned_since timestamp with time zone null`.
   - Je PR mit Schema eine Migration über `vp run --filter web db:generate` (PR 1 ab `0032`, PR 4 danach).
3. **Ablauf des Schritts:** Die Aufgaben laufen in dieser Reihenfolge: `orphanMarks`, `waves`, `archivedOccasions`, `dateRuleMails`, `dateRuleDays`, `auditLog`, `processedIds`, `senderMarkers`, `testMailClaims`, `quotaDays`, `logos`, `orphans`. Jede meldet ihre Löschungen über `ctx.recordDeleted(n)` nach jedem festgeschriebenen Löschen und liefert `{ done }`. Ist eine Aufgabe nicht fertig und die Frist des Ticks erreicht, endet der Lauf mit `moreWork: true`. Eine Aufgabe, die wirft, wird gesammelt; die nächste läuft. Am Ende: ist etwas gelöscht worden, ein Eintrag `retention.ran` mit `details` = Zählungen größer 0 (Schlüssel = Name der Aufgabe); waren alle fertig und fehlerfrei, wird `retention_day` auf heute gesetzt; Fehler werden als `AggregateError` geworfen.
4. **Alter einer Welle:** `greatest(created_at, not_before, stopped_at, max(sent_at der Einträge))` (fehlende Werte zählen nicht) liegt vor `monthsBefore(now, sendLogMonths)`, und kein Eintrag ist `planned` oder `sending`. Gelöscht wird pro Welle in einer Transaktion: Welle `for update`, alle Einträge der Welle `for update`, Bedingung erneut prüfen, Objekte aller Anhänge (`wave_id` = Welle oder `entry_id` in der Welle) löschen, Welle löschen. Ohne Speicher (`ctx.storage === null`) nur Wellen ohne Anhänge.
5. **Bilder finden:** Ein Logo gilt als gezeigt, wenn seine ID in `brand_settings.settings` (`headerLogo.mediaId`, `footerLogo.mediaId`), als Teilzeichenkette in `layouts.html` oder in `waves.compiled::text` vorkommt (`position(id in …) > 0`; die IDs sind 22 zufällige Zeichen).
6. **Verwaist:**
   - Sperre und Widerspruch: kein Kontakt mit derselben Art und demselben `contact_key`.
   - Markierung: kein Kontakt mit derselben Art und demselben `contact_key`, dessen `email` oder `invoice_email` gleich `contact_bounces.email` ist.
   - Das Erkennen (`orphanMarks`) setzt und leert `orphaned_since` mit je einem `update` pro Tabelle, ohne Import-Sperre: Es ändert nur, wann gelöscht werden darf, nicht, wer Mails bekommt.
7. **Export:** Mails eines Kontakts über `wave_contacts` mit (`kind`, `contact_key`) des Kontakts oder `contact_id` = Kontakt; bei einem früheren Kontakt nur über den Schlüssel. Der Text der Datei kommt aus `de.ts` (Schlüssel `export.*`, mit englischem Gegenstück in `en.ts`), gerendert mit `translate('de', …)`.
8. **Paket:** `packages/privacy` mit `package.json` (`"name": "@vereinsbote/privacy"`, `"private": true`, `"type": "module"`, `"exports": { ".": "./src/index.ts" }`), eigenem `tsconfig.json` (erbt `tsconfig.base.json`) und `vite.config.ts` für die Tests; kein Build-Schritt (Vite liest die Quellen). Die Wurzel bekommt `packages/*` in `pnpm-workspace.yaml`, `test.projects` und `test.coverage.include`, und `sonar-project.properties` die Quellen.
9. **E2E:** neues Playwright-Projekt `privacy` mit `dependencies: ['invoices']`, Datei `apps/web/e2e/privacy.e2e.ts`. Es nutzt die Kontakte, den Import und eine verschickte Mail der früheren Projekte. Die Löschfristen selbst prüfen nur die PGlite-Tests (keine simulierte Zeit in E2E).

## Review Focus

1. **Kontakt kommt zurück, während sein Eintrag verwaist ist:** Import bringt das Mitglied zurück, Partner bekommt seine Adresse zurück, Schlüsselwechsel (`rekeyContactKey`) zwischen Erkennen und Löschen. Erwartet: Sperre, Widerspruch und Markierung bleiben, `orphaned_since` wird geleert. Tests in Task 10 (PGlite) und PostgreSQL-Test in Task 10.
2. **Welle in Bewegung:** ein unklarer Eintrag wird gerade erneut gesendet; eine Welle ist vor 7 Monaten angelegt, aber für in 2 Monaten geplant; eine gestoppte Welle mit abgebrochenen Einträgen. Erwartet: Die ersten beiden bleiben, die gestoppte geht 6 Monate nach dem Stopp. Tests in Task 5, PostgreSQL-Test in Task 5.
3. **Frist auf 1 Monat verkürzt:** Der nächste Lauf hat Hunderte Wellen und Tausende Protokolleinträge. Erwartet: Häppchen über mehrere Ticks, kein Tick über seine Frist, `retention_day` erst am Ende, `retention.ran` pro Lauf. Test in Task 3.
4. **Export über Bereichsgrenzen:** Mail aus einem Bereich ohne `read`, geschütztes Feld eines anderen Bereichs, Protokolleintrag zu einem Widerspruch für einen Anlass eines fremden Bereichs, Nummer eines früheren Kontakts, die gerade wieder vergeben ist. Erwartet: Nichts davon in der Datei; die Lückenliste ist für zwei Kontakte derselben Art gleich; die Nummer im Bestand gibt `current`. Tests in Task 12.
5. **Bösartige Werte in der Exportdatei:** Name `</td><script>alert(1)</script>`, Anlass mit `"><img src=x onerror=…>`, Betreff mit `{{` und `<`. Erwartet: alles maskiert, kein `<script`, kein `src=`, kein `href=`, CSP-Meta vorhanden. Test in Task 13.

Die Dateien stehen im Block **Files** jedes Tasks. Tests liegen neben dem Code, E2E unter `apps/web/e2e`.

---

# PR 1 – Fristen und Aktivitätsprotokoll (Issue #78)

### Task 1: Fristen speichern und lesen

**Files:**
- Create: `apps/web/src/server/privacy/retention-limits.ts`, `apps/web/src/server/privacy/settings.ts`
- Modify: `apps/web/src/server/db/schema/` (neue Datei `privacy.ts`, Export in `index.ts`), Migration `apps/web/drizzle/0032_*.sql` und `meta/`
- Modify: `apps/web/src/server/audit/audit.ts` (`'privacy.settings_changed'`, `'retention.ran'`, `'contact.orphan_deleted'`, `'contact.exported'`)
- Test: `retention-limits.test.ts`, `settings.test.ts` (neben dem Code)

**Interfaces:**
- Produces:

```ts
// server/privacy/retention-limits.ts (importfrei)
type RetentionSetting = 'sendLogMonths' | 'auditLogMonths' | 'orphanMonths';
type RetentionMonths = Readonly<Record<RetentionSetting, number>>;
const RETENTION_LIMITS: Readonly<Record<RetentionSetting, Readonly<{ default: number; min: number; max: number }>>>;
const DEFAULT_RETENTION: RetentionMonths; // { sendLogMonths: 6, auditLogMonths: 12, orphanMonths: 12 }
function isValidRetentionMonths(setting: RetentionSetting, months: number): boolean; // ganze Zahl im Bereich
function monthsBefore(now: Date, months: number): Date; // Kalendermonate in UTC, Tag auf Monatsende gekappt
// server/privacy/settings.ts
async function getRetentionMonths(db: Db): Promise<RetentionMonths>; // ohne Zeile: DEFAULT_RETENTION
async function setRetentionMonths(db: Db, actor: Principal, months: RetentionMonths): Promise<void>;
class RetentionMonthsInvalidError extends Error { readonly setting: RetentionSetting }
```

- [ ] **Step 1: Write the failing tests**
  - `isValidRetentionMonths('sendLogMonths', 1|24)` wahr; `0`, `25`, `6.5`, `NaN` falsch; `auditLogMonths` 3–36, `orphanMonths` 1–36.
  - `monthsBefore(new Date('2026-08-31T10:00:00Z'), 6)` ist `2026-02-28T10:00:00Z`; `monthsBefore(new Date('2027-01-15T00:00:00Z'), 1)` ist `2026-12-15T00:00:00Z`.
  - `getRetentionMonths` einer leeren Datenbank gibt `{ sendLogMonths: 6, auditLogMonths: 12, orphanMonths: 12 }`.
  - `setRetentionMonths` als Admin speichert, ein zweiter Aufruf überschreibt; das Protokoll hat `privacy.settings_changed` mit `details` = die drei Werte und dem Admin als Handelndem.
  - Ohne Admin-Rolle: `ForbiddenError`, nichts gespeichert. `sendLogMonths: 25`: `RetentionMonthsInvalidError` mit `setting: 'sendLogMonths'`, nichts gespeichert.
  - Ein Insert mit `audit_log_months = 2` scheitert am Check.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/server/privacy`
Expected: FAIL (Module fehlen)

- [ ] **Step 3: Implement** nach Entscheidung 2; Upsert wie `setStaleImportWeeks`, in einer Transaktion mit `writeAudit`. Dann `vp run --filter web db:generate`.

- [ ] **Step 4: Run tests to verify they pass**: `vp test run apps/web/src/server/privacy` → PASS

- [ ] **Step 5: Commit**: `feat(privacy): store the retention periods`

---

### Task 2: Admin-Seite „Datenschutz“ mit den Fristen

**Files:**
- Create: `apps/web/src/routes/admin/privacy.tsx`, `apps/web/src/functions/privacy.ts`, `apps/web/src/components/privacy/retention-form.tsx`
- Modify: `apps/web/src/components/admin-nav.tsx` (Link nach „CD“), `apps/web/src/i18n/de.ts`, `en.ts`
- Test: E2E in Task 4

**Interfaces:**
- Consumes: `getRetentionMonths`, `setRetentionMonths`, `RetentionMonthsInvalidError`, `RETENTION_LIMITS`, `isValidRetentionMonths` (Task 1).
- Produces:

```ts
// functions/privacy.ts
// Schreibweise `ServerFn<Methode, Eingabe, Ergebnis>` = `createServerFn({ method })` mit zod-Validator
const loadPrivacyPage: ServerFn<GET, void, PrivacyPage>; // nur für Admins (`assertAdmin`)
interface PrivacyPage { retention: RetentionMonths } // PR 7 ergänzt `profile`
const submitRetention: ServerFn<POST, RetentionMonths, Readonly<{ ok: true }> | Readonly<{ ok: false; failure: 'invalid'; setting: RetentionSetting }>>;
```

- [ ] **Step 1: Implement die Seite** nach dem Muster von `routes/admin/contact-settings.tsx` und `stale-weeks-form.tsx`:
  - Route `/admin/privacy`, `head: adminPageHead(context, 'privacy.title')`, Loader nur für Admins.
  - Ein Formular mit drei `NumberField`s (ganze Zahlen, `commitBehavior="validate"`, Grenzen aus `RETENTION_LIMITS`), ein `SubmitButton`; eine Ablehnung des Servers zeigt den Fehler am genannten Feld und fokussiert es.
  - Je Feld eine Beschreibung (`Text slot="description"`): was die Frist umfasst, und „Eine kürzere Frist löscht beim nächsten täglichen Lauf alles, was älter ist.“ (Design 6).
  - Texte (de): Titel „Datenschutz“, Abschnitt „Löschfristen“, Felder „Versandprotokoll (Monate)“, „Aktivitätsprotokoll (Monate)“, „Verwaiste Sperren, Widersprüche und Rückläufer (Monate)“, Hilfen:
    - Versandprotokoll: „Mails mit Empfängern und Adressen, Anhänge, Rechnungswerte und Termine.“
    - Aktivitätsprotokoll: „Wer wann was in der App getan hat.“
    - Verwaist: „Einträge, deren Kontakt nicht mehr im Bestand ist.“
  - Navigation: `admin.navPrivacy` „Datenschutz“ / „Privacy“.

- [ ] **Step 2: Check**: `vp check` → 0 Fehler, 0 Warnungen

- [ ] **Step 3: Commit**: `feat(privacy): add the privacy admin page`

---

### Task 3: Tick-Schritt `retention` mit dem Aktivitätsprotokoll

**Files:**
- Create: `apps/web/src/server/privacy/retention-step.ts`, `apps/web/src/server/privacy/prune-audit-log.ts`
- Modify: `apps/web/src/server/system-state.ts` (`StateKey` `'retention_day'`), `apps/web/src/server/tick/steps.ts` (`retention` nach `attachmentCleanup`), `apps/web/src/server/tick/steps.test.ts`
- Test: `retention-step.test.ts`, `prune-audit-log.test.ts`

**Interfaces:**
- Consumes: `TickStep`, `TickContext` (`server/tick/tick.ts`), `getRetentionMonths`, `monthsBefore`, `getState`/`setState`, `writeAudit`, `todayInClubZone`.
- Produces:

```ts
// server/privacy/retention-step.ts
interface RetentionContext extends TickContext {
  readonly months: RetentionMonths;
  /** Der Vereinstag des Laufs, `YYYY-MM-DD`. */
  readonly today: string;
  /** Meldet soeben festgeschriebene Löschungen; der Schritt summiert sie je Aufgabe, auch wenn die Aufgabe später wirft. */
  readonly recordDeleted: (count: number) => void;
}
interface RetentionTask {
  /** Schlüssel in `retention.ran`, z. B. `auditLog`. */
  readonly name: string;
  /** Löscht ein oder mehrere Häppchen bis `ctx.deadline`; `done`, wenn nichts Fälliges übrig ist. */
  readonly run: (ctx: RetentionContext) => Promise<Readonly<{ done: boolean }>>;
}
function createRetentionStep(tasks: readonly RetentionTask[]): TickStep; // name 'retention'
const retention: TickStep; // createRetentionStep(RETENTION_TASKS)
const RETENTION_TASKS: readonly RetentionTask[]; // Reihenfolge nach Entscheidung 3; PR 1: [auditLogTask]
// server/privacy/prune-audit-log.ts
const auditLogTask: RetentionTask; // name 'auditLog', Häppchen 1000, `at < monthsBefore(now, auditLogMonths)`
```

- [ ] **Step 1: Write the failing tests** (mit `createRetentionStep` und erfundenen Aufgaben, Uhr und Frist über den `TickContext`):
  - Erster Lauf des Tages führt alle Aufgaben aus und setzt `retention_day` auf `todayInClubZone(now)`; ein zweiter Lauf am selben Tag führt keine Aufgabe aus und gibt `{ moreWork: false }`; am nächsten Vereinstag (Wechsel um Mitternacht `Europe/Berlin`) läuft er wieder.
  - Eine Aufgabe mit `done: false` und erreichter Frist: Lauf endet mit `{ moreWork: true }`, folgende Aufgaben laufen nicht, `retention_day` bleibt ungesetzt; der nächste Tick setzt fort.
  - Eine werfende Aufgabe: die übrigen laufen, der Schritt wirft einen `AggregateError`, `retention_day` bleibt ungesetzt.
  - Hat ein Lauf etwas gelöscht: genau ein Eintrag `retention.ran`, `actorUserId: null`, `details` nur mit Zählungen größer 0 (z. B. `{ auditLog: 3 }`); ohne Löschung kein Eintrag.
  - `auditLogTask`: mit `auditLogMonths: 12` gehen Einträge vor `monthsBefore(now, 12)`, ein Eintrag eine Sekunde danach bleibt; mehr als ein Häppchen: `done: false` bis zum Ende, dann `done: true`.
  - `steps.test.ts`: `retention` steht direkt nach `attachment-cleanup`.

- [ ] **Step 2: Run tests to verify they fail**: `vp test run apps/web/src/server/privacy apps/web/src/server/tick` → FAIL

- [ ] **Step 3: Implement** nach Entscheidung 3. Häppchen-Löschen wie `auth/prune.ts` (`delete … where id in (select id … limit n)`), Schleife bis leer oder `deadline`.

- [ ] **Step 4: Run tests to verify they pass**: `vp test run apps/web/src/server/privacy apps/web/src/server/tick` → PASS

- [ ] **Step 5: Commit**: `feat(privacy): delete old audit log entries daily`

---

### Task 4: E2E, Doku, Changeset, PR 1

**Files:**
- Modify: `apps/web/playwright.config.ts` (Projekt `privacy`, Entscheidung 9), Create: `apps/web/e2e/privacy.e2e.ts`
- Create: `docs/agents/privacy.md`; Modify: `AGENTS.md` („Where to look“), `README.md` (Funktionen, Löschfristen), `CONTRIBUTING.md` (E2E-Projekte)
- Create: `.changeset/<name>.md` (`web: minor`)

- [ ] **Step 1: Write the failing E2E test** `privacy.e2e.ts` (Admin-Sitzung `newAdminContext`):
  - „Datenschutz“ in der Navigation öffnen; die Felder zeigen 6, 12, 12.
  - Versandprotokoll auf `25` → Fehler am Feld, nichts gespeichert; auf `3` → Ansage „gespeichert“; nach Neuladen steht `3`. Am Ende wieder `6` (spätere Tests rechnen mit dem Standard).
  - `expectNoA11yViolations` auf der Seite, auch mit Fehler am Feld.

- [ ] **Step 2: Run to verify it fails**: `vp run --filter web e2e -- --project privacy` → FAIL (Projekt fehlt)

- [ ] **Step 3: Implement**
  - Projekt `privacy` eintragen.
  - `docs/agents/privacy.md`: „Read this when you touch retention, the `retention` tick step, orphaned entries, the contact export or `packages/privacy`.“ Inhalt: Fristen und `privacy_settings`; der Schritt (Reihenfolge, Merker, Fehler, `retention.ran`); neue Aufgaben als `RetentionTask` in `RETENTION_TASKS`; Objekte vor Zeilen. Später ergänzt von PR 2–7.
  - `docs/agents/sending.md`: Tick-Reihenfolge um `retention` ergänzen.
  - Changeset: `Add retention periods on a new privacy page; delete old audit log entries daily.`

- [ ] **Step 4: Verify**: `vp check`, `vp test`, `vp run --filter web e2e` → alle grün

- [ ] **Step 5: Commit und PR**: `feat(privacy): add retention settings and e2e`; PR über `commit-and-pr` (Titel `feat(privacy): add retention periods`, `Closes #78`), Auto-fix an.

---

# PR 2 – Versandprotokoll (Issue #79)

### Task 5: Abgelaufene Wellen löschen

**Files:**
- Create: `apps/web/src/server/privacy/prune-waves.ts`
- Modify: `apps/web/src/server/privacy/retention-step.ts` (`RETENTION_TASKS`)
- Test: `prune-waves.test.ts`, `prune-waves.postgres.test.ts`

**Interfaces:**
- Consumes: `RetentionTask`, `RetentionContext` (Task 3), `attachmentStorageKey` (`server/attachments/attachments.ts`), `setUpWaveClub`, `confirmTestWave`, `insertWave` (`server/waves/testing.ts`), `createMemoryStorage`.
- Produces:

```ts
// server/privacy/prune-waves.ts
async function expiredWaveIds(db: Db, cutoff: Date, options: Readonly<{ withFiles: boolean; limit: number }>): Promise<string[]>;
/** `deleted`, oder `kept`, wenn die Welle inzwischen nicht mehr abgelaufen ist oder fehlt. */
async function deleteExpiredWave(db: Db, storage: ObjectStorage | null, waveId: string, cutoff: Date): Promise<'deleted' | 'kept'>;
const wavesTask: RetentionTask; // name 'waves', Häppchen 20 Wellen
```

- [ ] **Step 1: Write the failing tests** (Uhr `now`, `sendLogMonths: 6`, `cutoff = monthsBefore(now, 6)`):
  - Eine Welle, deren Einträge vor 7 Monaten gesendet wurden, mit einem Anhang der Welle, einer Rechnungsdatei an einem Eintrag, einer Zeile `invoice_entries`, `wave_contacts` und einem Termin: nach `wavesTask` sind Welle, Einträge, Empfänger, Rechnungswerte und Anhang-Zeilen weg, beide Objekte im Speicher gelöscht.
  - Bleiben: eine Welle mit Eintrag `planned`; eine mit `sending`; eine vor 7 Monaten angelegte mit `not_before` in 2 Monaten; eine, deren letzter Eintrag vor 5 Monaten gesendet wurde.
  - Eine vor 8 Monaten angelegte, vor 7 Monaten gestoppte Welle mit Einträgen `cancelled` geht; vor 5 Monaten gestoppt, bleibt sie.
  - Einträge `uncertain` und `failed` halten eine abgelaufene Welle nicht.
  - Eine Rückläufer-Markierung an einem Eintrag der Welle und eine Merkbuch-Zeile bleiben, ihr `entry_id` ist `null`.
  - Ein Speicher, dessen `delete` wirft: die Welle bleibt mit allen Zeilen; die Aufgabe wirft (die nächste Welle wird trotzdem versucht).
  - `storage: null`: eine Welle mit Anhang bleibt, eine ohne Anhang geht.
  - Mehr Wellen als ein Häppchen: `done: false`, nach weiteren Läufen `done: true`.
  - **PostgreSQL** (`prune-waves.postgres.test.ts`, `TEST_POSTGRES_URL`): `deleteExpiredWave` gleichzeitig mit `resendUncertain` desselben Eintrags; entweder ist die Welle weg und `resendUncertain` meldet den Eintrag als weg, oder der Eintrag ist `planned` und die Welle bleibt.

- [ ] **Step 2: Run tests to verify they fail**: `vp test run apps/web/src/server/privacy/prune-waves.test.ts` → FAIL

- [ ] **Step 3: Implement** nach Entscheidung 4. `wavesTask` vor `auditLogTask` in `RETENTION_TASKS` (Reihenfolge Entscheidung 3).

- [ ] **Step 4: Run tests to verify they pass**: `vp test run apps/web/src/server/privacy` (und mit `TEST_POSTGRES_URL`) → PASS

- [ ] **Step 5: Commit**: `feat(privacy): delete expired waves with their files`

---

### Task 6: Archivierte Anlässe, Merkbuch, verarbeitete IDs

**Files:**
- Create: `apps/web/src/server/privacy/prune-occasions.ts`, `prune-date-rules.ts`, `prune-processed-ids.ts`
- Modify: `apps/web/src/server/privacy/retention-step.ts`
- Test: je eine `*.test.ts`

**Interfaces:**
- Produces:

```ts
const archivedOccasionsTask: RetentionTask; // name 'archivedOccasions'
const dateRuleMailsTask: RetentionTask;     // name 'dateRuleMails'
const dateRuleDaysTask: RetentionTask;      // name 'dateRuleDays'
const processedIdsTask: RetentionTask;      // name 'processedIds' (processed_reports und webhook_events)
```

- [ ] **Step 1: Write the failing tests**
  - Archivierter Anlass ohne Wellen geht, mit seinen Widersprüchen für diesen Anlass, Merkbuch-Zeilen und Tagen; Protokoll `occasion.deleted` mit `actorUserId: null`, `target: 'occasion:<id>'`, `details: { areaId }`. Archiviert mit Welle: bleibt. Aktiv ohne Wellen: bleibt.
  - Merkbuch (`today` = `2027-06-30`, `sendLogMonths: 6`): eine Zeile mit `occasion_date` `2026-06-25` und `created_at` vor 12 Monaten geht; mit `occasion_date` `2026-06-26` bleibt (innerhalb von 366 Tagen plus `CATCH_UP_DAYS`); eine mit altem Anlassdatum, aber `created_at` vor 3 Monaten bleibt. Über den Jahreswechsel (`today` = `2027-01-03`): die Zeile vom `2026-01-01` bleibt, solange der `2026-12-31` noch nachgeholt werden kann; ein auf den 31. Dezember berichtigtes Datum gibt keine zweite Mail.
  - Nach dem Löschen plant der Schritt der Datumsregeln für dasselbe Jahr keine zweite Mail (die Zeile des laufenden Jahres ist nie betroffen; Test über `dateRules` mit einem Mitglied, das dieses Jahr schon eine Mail bekam).
  - Tage: Zeilen älter als 366 Tage gehen, außer dem jüngsten Tag pro Anlass.
  - `processed_reports` mit `processed_at` und `webhook_events` mit `received_at` vor `monthsBefore(now, sendLogMonths)` gehen, jüngere bleiben.

- [ ] **Step 2: Run tests to verify they fail**: `vp test run apps/web/src/server/privacy` → FAIL

- [ ] **Step 3: Implement**. Archivierte Anlässe: `for update` auf die Zeile, Wellen erneut zählen, löschen, `writeAudit` wie `logOccasion` ohne Handelnden.

- [ ] **Step 4: Run tests to verify they pass** → PASS

- [ ] **Step 5: Commit**: `feat(privacy): prune occasions, logbook and processed ids`

---

### Task 7: Doku, Changeset, PR 2

**Files:** `docs/agents/privacy.md`, `docs/agents/occasions-waves.md` (abgelaufene Wellen, archivierte Anlässe), `docs/agents/date-rules.md` (Merkbuch), `docs/agents/invoices.md` (Rechnungswerte gehen mit der Welle, Warnung „schon verschickt“ reicht so weit), `docs/agents/unsubscribe-bounces.md` (Rückläufer zu gelöschten Einträgen), `README.md`; `.changeset/<name>.md` (`web: minor`).

- [ ] **Step 1: Docs und Changeset**: `Delete waves with their attachments, invoice values and events once the send log period has passed; prune archived occasions, the date rule logbook and processed bounce ids.`
- [ ] **Step 2: Verify**: `vp check`, `vp test` (auch mit `TEST_POSTGRES_URL` und `TEST_S3_URL`), `vp run --filter web e2e` → grün
- [ ] **Step 3: Commit und PR**: `docs(privacy): describe the send log retention`; PR (Titel `feat(privacy): delete the send log after its period`, `Closes #79`), Auto-fix an.

---

# PR 3 – Reste und Logos (Issue #80)

### Task 8: Merker gelöschter Absender, Zähler

**Files:**
- Modify: `apps/web/src/server/sending/senders.ts` (`deleteSender`), `apps/web/src/server/bounces/graph-step.ts` (Export von `markerKey`)
- Create: `apps/web/src/server/privacy/prune-leftovers.ts`
- Modify: `apps/web/src/server/privacy/retention-step.ts`
- Test: `senders.test.ts`, `prune-leftovers.test.ts`

**Interfaces:**
- Produces:

```ts
// server/bounces/graph-step.ts
function markerKey(senderId: string): StateKey; // jetzt exportiert
// server/privacy/prune-leftovers.ts
const senderMarkersTask: RetentionTask;  // name 'senderMarkers'
const testMailClaimsTask: RetentionTask; // name 'testMailClaims', at < now − 1 Tag
const quotaDaysTask: RetentionTask;      // name 'quotaDays', day < today − 7 Tage
```

- [ ] **Step 1: Write the failing tests**
  - `deleteSender` löscht `graph_bounces_since:<id>` in derselben Transaktion; scheitert das Löschen (`SenderInUseError`), bleibt der Merker.
  - `senderMarkersTask`: ein Merker eines nicht vorhandenen Absenders geht, der eines vorhandenen bleibt; andere Schlüssel (`last_tick`, `date_rule_preview:…`) bleiben.
  - `testMailClaimsTask`: Anspruch vor 25 Stunden geht, vor 23 Stunden bleibt.
  - `quotaDaysTask` (`today` = `2026-12-11`): Tag `2026-12-03` geht, `2026-12-04` bleibt.

- [ ] **Step 2–4:** Fail → Implement → Pass (`vp test run apps/web/src/server/privacy apps/web/src/server/sending/senders.test.ts`)

- [ ] **Step 5: Commit**: `fix(privacy): remove leftover sender markers and counters`

---

### Task 9: Logos, Doku, Changeset, PR 3

**Files:**
- Create: `apps/web/src/server/privacy/prune-logos.ts`; Modify: `retention-step.ts`, `apps/web/src/server/brand/brand.ts` (Kommentar „A replaced logo stays …“ auf die Frist verweisen)
- Modify: `docs/agents/privacy.md`, `docs/agents/media.md`, `README.md`; `.changeset/<name>.md` (`web: patch`)
- Test: `prune-logos.test.ts`

**Interfaces:**
- Consumes: `mediaStorageKey` (`server/media/ids.ts`), `saveBrand`, `pngBytes`.
- Produces: `const logosTask: RetentionTask; // name 'logos'`

- [ ] **Step 1: Write the failing tests**
  - Ein Logo, das vor 2 Tagen hochgeladen und im CD durch ein anderes ersetzt wurde, geht (Objekt und Zeile).
  - Bleiben: ein Logo im CD (Kopf oder Fuß); eins in `layouts.html`; eins in `waves.compiled` einer gesendeten und einer geplanten Welle; eins, das vor 2 Stunden hochgeladen und noch nicht gespeichert wurde; ein Bild der Bildersammlung, das nichts nutzt.
  - Ein Speicher, der beim Löschen wirft: die Zeile bleibt, die Aufgabe wirft.
  - Löschen unter der Sperre der CD-Zeile: ein gleichzeitiges `saveBrand` mit diesem Logo scheitert mit `UnknownLogoError` oder findet das Logo, nie ein CD mit fehlendem Logo (PGlite: nacheinander in beiden Reihenfolgen).

- [ ] **Step 2–4:** Fail → Implement nach Entscheidung 5 (Objekt vor Zeile, in einer Transaktion mit `select … from brand_settings for update`) → Pass

- [ ] **Step 5: Commit und PR**: `fix(privacy): delete replaced logos no mail shows`; Changeset `Delete leftover sender markers, old counters and replaced logos that no brand, layout or stored wave shows.`; `vp check`, `vp test`, `vp run --filter web e2e` grün; PR (Titel `fix(privacy): clean up leftovers and replaced logos`, `Closes #80`), Auto-fix an.

---

# PR 4 – Verwaiste Einträge (Issue #81)

### Task 10: Erkennen und Frist

**Files:**
- Modify: `apps/web/src/server/db/schema/contacts.ts` (`orphanedSince` an `contactSuppressions`, `contactOptOuts`), `bounces.ts` (`contactBounces`), Migration `0033_*.sql`
- Create: `apps/web/src/server/privacy/orphans.ts`; Modify: `retention-step.ts`
- Test: `orphans.test.ts`, `orphans.postgres.test.ts`

**Interfaces:**
- Consumes: `lockImportState`, `bumpStockVersion` (`server/contacts/import-state.ts`), `insertContact`, `setUpClub`.
- Produces:

```ts
// server/privacy/orphans.ts
const orphanMarksTask: RetentionTask; // name 'orphanMarks', zählt nie
const orphansTask: RetentionTask;     // name 'orphans'
/** SQL-Bedingungen nach Entscheidung 6, geteilt von Erkennen, Frist, Ansicht und Löschen. */
function orphanedSuppression(): SQL; function orphanedOptOut(): SQL; function orphanedBounce(): SQL;
```

- [ ] **Step 1: Write the failing tests**
  - Mitglied mit Sperre, Widerspruch (Bereich) und Markierung wird gelöscht → nach `orphanMarksTask` tragen alle drei `orphaned_since = now`; ein zweiter Lauf ändert den Zeitpunkt nicht.
  - Das Mitglied kommt per `insertContact` zurück → der nächste Lauf leert `orphaned_since` bei allen drei.
  - Partner mit Markierung an `alt@example.org` bekommt die Adresse `neu@example.org` → die Markierung ist verwaist; Rechnungs-E-Mail `alt@example.org` → nicht verwaist.
  - `orphansTask` (`orphanMonths: 12`): verwaist seit 13 Monaten → gelöscht, Bestandsversion der Art steigt; seit 11 Monaten → bleibt; `orphaned_since` gesetzt, aber der Kontakt ist inzwischen zurück (noch nicht neu markiert) → bleibt.
  - Migration: bestehende Zeilen haben `orphaned_since = null`, der erste Lauf setzt jetzt (volle Frist ab dem Update).
  - **PostgreSQL:** `orphansTask` gleichzeitig mit einem Import, der das Mitglied zurückbringt: Die Sperre bleibt.

- [ ] **Step 2–4:** Fail → Implement (`orphanMarksTask` als erste, `orphansTask` als letzte Aufgabe; `db:generate`) → Pass

- [ ] **Step 5: Commit**: `feat(privacy): track and expire orphaned entries`

---

### Task 11: Ansicht, Löschen, Link, E2E, PR 4

**Files:**
- Modify: `apps/web/src/server/privacy/orphans.ts`, `apps/web/src/functions/privacy.ts`
- Create: `apps/web/src/routes/contacts/orphans.tsx`, `apps/web/src/components/privacy/orphan-table.tsx`
- Modify: `apps/web/src/routes/contacts/index.tsx` (Link mit Anzahl für `access.canManage[kind]`), `i18n/de.ts`, `en.ts`, `apps/web/e2e/privacy.e2e.ts`
- Modify: `docs/agents/privacy.md`, `docs/agents/contacts.md`, `README.md`; `.changeset/<name>.md` (`web: minor`)
- Test: `orphans.test.ts`

**Interfaces:**
- Produces:

```ts
// server/privacy/orphans.ts
type OrphanRef =
  | { readonly type: 'suppression'; readonly contactKey: string }
  | { readonly type: 'optOut'; readonly id: string }
  | { readonly type: 'bounce'; readonly contactKey: string; readonly email: string };
type OrphanEntry =
  | { readonly type: 'suppression' }
  | { readonly type: 'areaOptOut'; readonly areaName: string }
  | { readonly type: 'occasionOptOut'; readonly occasionName: string; readonly areaName: string }
  | { readonly type: 'bounce'; readonly email: string };
interface OrphanRow {
  readonly ref: OrphanRef;
  /** Nummer ohne `nr:` oder die Adresse eines `email:`-Schlüssels. */
  readonly key: Readonly<{ type: 'number' | 'email'; value: string }>;
  readonly entry: OrphanEntry;
  readonly createdAt: string;
  readonly orphanedSince: string | null;
  /** `YYYY-MM-DD`: `orphanedSince` plus `orphanMonths`; null, solange nicht erfasst. */
  readonly deletesOn: string | null;
}
interface OrphanPage { readonly rows: readonly OrphanRow[]; readonly total: number; readonly page: number; readonly pageSize: 100 }
async function listOrphans(db: Db, principal: Principal, kind: ContactKind, page: number): Promise<OrphanPage>; // ForbiddenError ohne canManage
async function orphanCount(db: Db, principal: Principal, kind: ContactKind): Promise<number | null>; // null ohne canManage
/** Löscht, was noch verwaist ist; gibt die Zahl der gelöschten Einträge. Höchstens 100 Refs. */
async function deleteOrphans(db: Db, principal: Principal, kind: ContactKind, refs: readonly OrphanRef[]): Promise<number>;
// functions/privacy.ts
const loadOrphans: ServerFn<POST, { kind: ContactKind; page: number }, OrphanPage>;
const submitOrphanDeletion: ServerFn<POST, { kind: ContactKind; refs: OrphanRef[] }, { ok: true; deleted: number }>;
```

- [ ] **Step 1: Write the failing tests**
  - `listOrphans` listet live verwaiste Einträge der Art (auch ohne `orphaned_since`), nicht die der anderen Art, nicht die mit Kontakt; `deletesOn` = Datum von `orphanedSince` plus 12 Monate in der Vereinszeitzone.
  - Ohne `edit` im Bereich der Art: `ForbiddenError` (Admin ohne Bereichsrecht ebenso); `orphanCount` gibt `null`.
  - `deleteOrphans` löscht unter `lockImportState`, erhöht die Bestandsversion einmal, schreibt pro Eintrag `contact.orphan_deleted` mit `target` aus `auditTargetsOfKeys` (`member:4711`, bei `email:`-Schlüssel kein Ziel) und `details: { entry: 'suppression' | 'areaOptOut' | 'occasionOptOut' | 'bounce', areaId? , occasionId? }`, ohne Adresse.
  - Ein Ref, dessen Kontakt inzwischen zurück ist, wird nicht gelöscht (Zählung 0). Mehr als 100 Refs: zod lehnt ab.
- [ ] **Step 2: Run tests to verify they fail** → FAIL
- [ ] **Step 3: Implement**
  - Route `/contacts/orphans` mit `validateSearch` wie die Kontaktliste (nur `kind`), Seiten über `loadOrphans` per POST.
  - Tabelle mit Spalten Schlüssel, Eintrag, angelegt, verwaist seit („noch nicht erfasst“), gelöscht ab; pro Zeile „Löschen“, über der Tabelle „Alle angezeigten löschen“; beide mit Bestätigungsdialog; Ergebnis als Ansage, Fokus auf die Überschrift.
  - Kontaktliste: Link „Verwaiste Einträge (N)“ neben „Partner anlegen“, nur bei `N > 0`.
  - E2E: ein Mitglied mit Sperre (aus `contacts`) per Import entfernen (Fixture ohne diese Zeile) → Link erscheint, Eintrag in der Liste, „Löschen“ bestätigen → Liste leer; axe auf Seite und Dialog.
  - Doku und Changeset: `Show orphaned suppressions, opt-outs and bounce marks, and delete them after their period or by hand.`
- [ ] **Step 4: Verify**: `vp check`, `vp test` (mit `TEST_POSTGRES_URL`), `vp run --filter web e2e` → grün
- [ ] **Step 5: Commit und PR**: `feat(privacy): list and delete orphaned entries`; PR (Titel `feat(privacy): handle orphaned suppressions and opt-outs`, `Closes #81`), Auto-fix an.

---

# PR 5 – Auskunfts-Export (Issue #82)

### Task 12: Daten der Auskunft sammeln

**Files:**
- Create: `apps/web/src/server/privacy/export-data.ts`
- Test: `export-data.test.ts`

**Interfaces:**
- Consumes: `loadContactAccess`, `getFieldAreas`, `listCustomFields`, `contactKey`, `auditTarget` (`server/contacts/`), `getRetentionMonths`, `normalizeEmail`, `canAccessArea`, `CompiledMail`/`Part` (`mail/render/`).
- Produces:

```ts
type ExportSubject =
  | { readonly by: 'contact'; readonly contactId: string }
  | { readonly by: 'key'; readonly kind: ContactKind; readonly number: string | null; readonly email: string | null };
interface ExportMail {
  readonly at: string; // sent_at, sonst not_before
  readonly occasionName: string; readonly areaName: string;
  readonly subject: string; // subjectWithNames
  readonly email: string; readonly status: EntryStatus;
  readonly invoice: Readonly<{ number: string; amount: string | null; currency: string | null; dueDate: string | null; files: readonly string[] }> | null;
  readonly event: Readonly<{ title: string; start: string }> | null;
}
interface ContactExport {
  readonly kind: ContactKind;
  readonly former: boolean;
  readonly clubName: string | null;
  readonly createdOn: string; // todayInClubZone
  readonly retention: RetentionMonths;
  /** Null bei einem früheren Kontakt. */
  readonly fields: readonly Readonly<{ label: Readonly<{ field: FieldKey } | { custom: string }>; value: string }>[] | null;
  readonly suppression: Readonly<{ at: string }> | null;
  readonly optOuts: readonly Readonly<{ at: string; areaName: string; occasionName: string | null }>[];
  readonly bounces: readonly Readonly<{ at: string; email: string; source: 'graph' | 'resend' }>[];
  readonly mails: readonly ExportMail[];
  readonly logbook: readonly Readonly<{ occasionName: string; year: number; state: 'mail' | 'stopped' | 'noAddress' }>[];
  readonly audit: readonly Readonly<{ at: string; action: AuditAction }>[];
  readonly gaps: Readonly<{ fields: readonly Readonly<{ name: Readonly<{ field: FieldKey } | { custom: string }>; areaNames: readonly string[] }>[]; areaNames: readonly string[] }>;
}
type ExportResult =
  | { readonly ok: true; readonly data: ContactExport }
  | { readonly ok: false; readonly failure: 'gone' | 'nothing' | 'invalid' }
  | { readonly ok: false; readonly failure: 'current'; readonly contactId: string };
function subjectWithNames(compiled: CompiledMail): string; // Text unverändert, Slot als `{{<key>}}`, Abschnitt mit seinen Teilen
async function collectContactExport(db: Db, principal: Principal, subject: ExportSubject, now: Date): Promise<ExportResult>; // ForbiddenError ohne canManage[kind]
```

- [ ] **Step 1: Write the failing tests**
  - Kontakt mit sichtbaren und unsichtbaren geschützten Feldern (eins nur „Finanzen“ zugeordnet), Sperre, Widerspruch (Bereich und Anlass), Markierung, Mails aus „Mitglieder“ (`read`) und „Finanzen“ (kein Recht), einer Merkbuch-Zeile und Protokolleinträgen: `fields` ohne das Finanzen-Feld; `mails` nur aus „Mitglieder“; `gaps.fields` nennt das Finanzen-Feld mit „Finanzen“; `gaps.areaNames` nennt „Finanzen“.
  - Die Lückenliste ist für zwei Kontakte derselben Art gleich, auch wenn nur einer Mails aus „Finanzen“ hat.
  - `fields` eines Partners enthält Gruppen, Schlagworte und Rechnungs-E-Mail; Zusatzfelder mit ihrem Namen.
  - Ein Protokolleintrag `contact.opted_out` mit `occasionId` eines Anlasses aus „Finanzen“ fehlt; ein `contact.updated`, dessen `details.fields` das Finanzen-Feld nennt, fehlt; `contact.suppressed` steht drin, ohne Handelnden.
  - Eine Mail vor einem Neu-Import (andere `contact_id`, gleicher Schlüssel) ist dabei; eine Mail an einen anderen Kontakt mit gleicher Adresse nicht.
  - Rechnungsmail: Nummer, Betrag, Währung, Fälligkeit, Dateinamen; Welle mit Termin: Titel und Beginn.
  - `subjectWithNames`: `[{text 'Alles Gute zum '}, {slot 0 → occasion.years}, {text '. Geburtstag'}]` → `Alles Gute zum {{occasion.years}}. Geburtstag`.
  - Früherer Kontakt: `{ by: 'key', kind: 'member', number: '4711' }` nach Löschen per Import gibt `fields: null`, Mails, Sperre, Merkbuch; eine Nummer im Bestand gibt `failure: 'current'` mit der ID; eine unbekannte Nummer `nothing`; ein Partner mit `email: ' Alt@Example.org '` wird über `email:alt@example.org` gefunden; weder Nummer noch Adresse oder beides: `invalid`.
  - Ohne `edit` im Bereich der Art: `ForbiddenError`, auch für einen Admin ohne Bereichsrecht; unbekannte Kontakt-ID: `gone`.
- [ ] **Step 2–4:** Fail → Implement (Zugriff zuerst laden, dann lesen; keine Transaktion nötig) → Pass
- [ ] **Step 5: Commit**: `feat(privacy): collect the data of a contact export`

---

### Task 13: HTML-Datei der Auskunft

**Files:**
- Create: `apps/web/src/server/privacy/export-html.ts`; Modify: `i18n/de.ts`, `en.ts` (`export.*`)
- Test: `export-html.test.ts`

**Interfaces:**
- Consumes: `ContactExport` (Task 12), `escapeHtml` (`@/mail/escape`), `translate`.
- Produces: `function renderContactExport(data: ContactExport): Readonly<{ fileName: string; html: string }>`

- [ ] **Step 1: Write the failing tests**
  - Das Dokument beginnt mit `<!doctype html>`, hat `lang="de"`, ein `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`, kein `<script`, kein `src=`, kein `href=`; CSS im `<style>` mit `@media print`.
  - Abschnitte als `<h2>` in der Reihenfolge von Design 9.2; Tabellen mit `<th scope="col">`; ein früherer Kontakt hat keinen Abschnitt „Stammdaten“, aber einen Satz dazu.
  - Review Focus 5: Name `</td><script>alert(1)</script>`, Anlass `"><img src=x onerror=alert(1)>` und Betreff mit `{{` und `<` erscheinen maskiert.
  - Lücken-Abschnitt nennt Felder mit Bereichen und „falls belegt“, die Bereiche ohne Recht und die Grenze des Schlüsselwechsels.
  - `fileName`: `auskunft-mitglied-2026-12-11.html` bzw. `auskunft-partner-…`; nie Name, Nummer oder Adresse.
- [ ] **Step 2–4:** Fail → Implement (Feldbezeichnungen über die vorhandenen Schlüssel der Kontaktfelder, Status über `outbox.status.*`, Aktionen über neue `export.action.<action>` für die Aktionen mit Kontakt-Ziel) → Pass
- [ ] **Step 5: Commit**: `feat(privacy): render the contact export as html`

---

### Task 14: Knopf, Dialog, Funktionen, E2E, PR 5

**Files:**
- Modify: `apps/web/src/functions/privacy.ts`
- Create: `apps/web/src/components/privacy/save-file.ts`, `export-button.tsx`, `former-export-dialog.tsx`
- Modify: `apps/web/src/components/contacts/contact-details.tsx` (Knopf bei `contact.canManage`), `apps/web/src/routes/contacts/index.tsx` (Dialog-Knopf bei `access.canManage[kind]`), `i18n`, `apps/web/e2e/privacy.e2e.ts`
- Modify: `docs/agents/privacy.md`, `docs/agents/contacts.md`, `README.md`; `.changeset/<name>.md` (`web: minor`)

**Interfaces:**
- Produces:

```ts
// functions/privacy.ts – beide POST, beide schreiben `contact.exported`
type ExportDownload = Readonly<{ ok: true; fileName: string; html: string }> | Readonly<{ ok: false; failure: 'gone' | 'nothing' | 'invalid' }> | Readonly<{ ok: false; failure: 'current'; contactId: string }>;
const downloadContactExport: ServerFn<POST, { contactId: string }, ExportDownload>;
const downloadFormerContactExport: ServerFn<POST, { kind: ContactKind; number: string | null; email: string | null }, ExportDownload>;
// components/privacy/save-file.ts
function saveHtmlFile(fileName: string, html: string): void; // Blob 'text/html;charset=utf-8', Objekt-URL, <a download>, revoke
```

- [ ] **Step 1: Write the failing E2E tests** in `privacy.e2e.ts`:
  - Kontaktseite eines Mitglieds, das in `sending` eine Mail bekam: „Auskunft herunterladen“ → `page.waitForEvent('download')`; Datei `auskunft-mitglied-<heute>.html` enthält Name, Betreff der Mail und keine Felder, die der Benutzer nicht sieht.
  - Kontaktliste: „Auskunft zu einem früheren Kontakt“ → Dialog; die Nummer des in Task 11 entfernten Mitglieds → Download mit seiner Sperre; eine Nummer im Bestand → Hinweis mit Link zur Kontaktseite; eine unbekannte Nummer → „Zu dieser Angabe liegen keine Daten vor.“
  - axe auf Kontaktseite und Dialog; keine CSP-Verletzung beim Speichern.
- [ ] **Step 2: Run to verify it fails**: `vp run --filter web e2e -- --project privacy` → FAIL
- [ ] **Step 3: Implement**
  - Funktionen: Zugriff wie Task 12, dann `renderContactExport`, dann `writeAudit` (`contact.exported`, `target` = `auditTarget` bzw. aus dem Schlüssel wie `auditTargetsOfKeys`, `details: { former: true }` beim früheren Kontakt). Die Eingaben nur im POST-Body; zod: Nummer 1–50 Zeichen, Adresse über `normalizeEmail` und die vorhandene Prüfung, genau eins von beiden.
  - Dialog (React Aria `Dialog`): Art (bei Rechten für beide Arten), Nummer oder bei Partnern Adresse, Fehler am Feld.
  - Doku: Export in `docs/agents/privacy.md` und `contacts.md`; README Funktionen.
  - Changeset: `Download a contact's data as an HTML file (Art. 15 GDPR), also for a former contact by number or address.`
- [ ] **Step 4: Verify**: `vp check`, `vp test`, `vp run --filter web e2e` → grün
- [ ] **Step 5: Commit und PR**: `feat(privacy): download a contact export`; PR (Titel `feat(privacy): export a contact's data`, `Closes #82`), Auto-fix an.

---

# PR 6 – Paket der Vorlagen (Issue #83)

### Task 15: Paket, Profil und Auftragsverarbeiter

**Files:**
- Modify: `pnpm-workspace.yaml` (`packages/*`), `vite.config.ts` (`test.projects`, `test.coverage.include`), `sonar-project.properties` (`sonar.sources`, `sonar.tests`), `apps/web/package.json` (`"@vereinsbote/privacy": "workspace:*"`)
- Create: `packages/privacy/package.json`, `tsconfig.json`, `vite.config.ts`, `src/index.ts`, `src/profile.ts`, `src/document.ts`, `src/processors.ts`, `src/sources.md`
- Test: `packages/privacy/src/processors.test.ts`

**Interfaces:**
- Produces:

```ts
// packages/privacy/src/profile.ts
type PrivacyLocale = 'de' | 'en';
interface PrivacyProfile {
  /** Je Feld: null = unbekannt, das allgemeine Profil nennt dann alle Möglichkeiten („falls genutzt“). */
  readonly platform: 'vercel' | 'cloudflare' | 'node' | null;
  readonly database: 'neon' | 'postgres' | null;
  readonly storage: 'vercelBlob' | 'r2' | 's3' | 'none' | null;
  readonly mail: readonly ('graph' | 'resend')[] | null;
  readonly microsoftLogin: boolean | null;
  readonly heartbeat: boolean | null;
  readonly retention: Readonly<{ sendLogMonths: number; auditLogMonths: number; orphanMonths: number }> | null;
  /** Bezeichnungen der Datenfelder in der Sprache des Dokuments. */
  readonly fields: Readonly<{ member: readonly string[]; partner: readonly string[] }> | null;
}
const GENERIC_PROFILE: PrivacyProfile; // alles null
// packages/privacy/src/document.ts
type Inline = string | Readonly<{ gap: string }>; // gap: was der Verein selbst einträgt
type Paragraph = readonly Inline[];
interface Section { readonly heading: string; readonly paragraphs: readonly Paragraph[]; readonly list?: readonly Paragraph[]; readonly table?: Readonly<{ columns: readonly string[]; rows: readonly (readonly Paragraph[])[] }> }
interface PrivacyDocument { readonly id: 'recordOfProcessing' | 'processors' | 'knownLimits'; readonly title: string; readonly asOf: string; readonly intro: readonly Paragraph[]; readonly sections: readonly Section[] }
// packages/privacy/src/index.ts
function privacyDocuments(profile: PrivacyProfile, locale: PrivacyLocale): readonly PrivacyDocument[]; // Reihenfolge recordOfProcessing, processors, knownLimits
```

- [ ] **Step 1: Research** die Fakten der Auftragsverarbeiter auf den Seiten der Anbieter (Firma und Sitz, Region/Ort der Daten, Link zum Auftragsverarbeitungsvertrag, Grundlage einer Drittlandübermittlung): Vercel, Cloudflare (Workers, R2 mit EU-Gerichtsbarkeit), Neon (Region Frankfurt), Microsoft (Exchange Online, Entra ID), Resend. Jede Angabe mit URL und Abrufdatum in `src/sources.md`; `asOf` = Abrufdatum. Unklares wird eine Lücke, keine Vermutung.
- [ ] **Step 2: Write the failing tests**
  - `vercel` + `neon` + `vercelBlob` + `['graph']` + `microsoftLogin: true` → Tabelle der Auftragsverarbeiter: Vercel, Neon, Microsoft (eine Zeile, Zwecke Versand und Anmeldung); kein Cloudflare, kein Resend.
  - `cloudflare` + `r2` + `['resend']` → Cloudflare (Hosting und Dateien), Neon, Resend.
  - `node` + `postgres` + `s3` → Hosting und Datenbank als Lücke, S3-Anbieter als Lücke.
  - `node` + `postgres` + `none` → keine Zeile für einen Dateispeicher.
  - `mail: ['resend']` + `microsoftLogin: true` → Microsoft mit dem Zweck Anmeldung allein (Design 16.18); `['graph', 'resend']` → beide.
  - `heartbeat: true` → Zeile mit Lücke für den Dienst; `false` → keine.
  - `GENERIC_PROFILE` → alle Anbieter mit „falls genutzt“ / „if used“.
  - `de` und `en` haben dieselbe Struktur (gleiche IDs, Zahl der Abschnitte, Spalten, Zeilen).
- [ ] **Step 3–4:** Implement (Workspace-Einbindung nach Entscheidung 8, `pnpm install`, `pnpm check:catalog`) → `vp test run packages/privacy` PASS
- [ ] **Step 5: Commit**: `feat(privacy): add the privacy templates package`

---

### Task 16: Verzeichnis und Grenzen, Doku, PR 6

**Files:**
- Create: `packages/privacy/src/record-of-processing.ts`, `src/known-limits.ts`; Modify: `src/index.ts`
- Modify: `README.md`, `AGENTS.md` (Abschnitt Monorepo: `packages/`, Ausnahme der Texte), `CONTRIBUTING.md` (Aufbau des Repos), `docs/agents/privacy.md`, `docs/agents/stack.md`; `.changeset/<name>.md` (`--empty`)
- Test: `record-of-processing.test.ts`, `known-limits.test.ts`

- [ ] **Step 1: Write the failing tests**
  - Verzeichnis: Abschnitte nach Design 10.2 (Verantwortlicher als Lücke, Zweck, Rechtsgrundlagen „zum Prüfen“, betroffene Personen, Datenkategorien aus `profile.fields` bzw. allgemein, Empfänger verweisen auf die Auftragsverarbeiter, Drittland, Löschfristen mit `profile.retention` bzw. Standard „6/12/12 Monate, einstellbar“, Maßnahmen).
  - Grenzen: die Import-Vorschau, die Postfächer der Empfänger und der Gesendet-Ordner, Logos nach der Frist, der Export nach den Rechten.
  - Jedes Dokument hat im Intro den Satz „keine Rechtsberatung“ bzw. „not legal advice“.
- [ ] **Step 2–4:** Fail → Implement → `vp test run packages/privacy` PASS; `vp check`, `vp test` grün
- [ ] **Step 5: Commit und PR**: `feat(privacy): write the record of processing and limits`; PR (Titel `feat(privacy): add the privacy templates`, `Closes #83`), Auto-fix an.

---

# PR 7 – Vorlagen-Seite (Issue #84)

### Task 17: Profil der Instanz, Darstellung, Drucken, E2E

**Files:**
- Create: `apps/web/src/server/privacy/profile.ts`, `apps/web/src/components/privacy/privacy-document.tsx`
- Modify: `apps/web/src/functions/privacy.ts` (`PrivacyPage.profile`), `apps/web/src/routes/admin/privacy.tsx`, `apps/web/src/routes/admin/route.tsx` und `apps/web/src/routes/__root.tsx` (Rahmen und Navigation `print:hidden`), `i18n`, `apps/web/e2e/privacy.e2e.ts`
- Modify: `docs/agents/privacy.md`, `README.md`, Fahrplan (Teilplan 8: Website nutzt `GENERIC_PROFILE`); `.changeset/<name>.md` (`web: minor`)
- Test: `profile.test.ts`

**Interfaces:**
- Consumes: `privacyDocuments`, `PrivacyProfile` (Task 15), `getRetentionMonths`, `platformName()`, `Env`.
- Produces:

```ts
// server/privacy/profile.ts
async function instanceProfile(db: Db, env: Env, platform: PlatformName, locale: Locale): Promise<PrivacyProfile>;
```

- [ ] **Step 1: Write the failing tests**
  - `vercel` → `database: 'neon'`, `storage: 'vercelBlob'` mit `blobToken`, sonst `'none'`; `cloudflare` → `'neon'`, `'r2'`; `node` mit `databaseUrl` auf `….neon.tech` → `'neon'`, sonst `'postgres'`; `s3` gesetzt → `'s3'`.
  - `mail` aus den Arten der angelegten Anbindungen, sortiert, ohne Doppelte; `microsoftLogin`, `heartbeat` als Wahrheitswerte.
  - `fields` mit den Bezeichnungen in `locale` (eingebaute Felder und Zusatzfelder).
  - `JSON.stringify(profile)` enthält weder `databaseUrl` noch `heartbeatUrl` noch ein Geheimnis.
- [ ] **Step 2: Run tests to verify they fail** → FAIL
- [ ] **Step 3: Implement**
  - Seite: unter den Fristen die drei Dokumente (`<h2>` Titel, `<h3>` Abschnitte, Tabellen mit `<th scope="col">`), Lücken als `<mark>` mit dem Text „[bitte ergänzen: …]“ / „[please fill in: …]“, Stand-Datum; Knopf „Drucken“ (`globalThis.print()`); Druck blendet Navigation, Formular und Knopf aus.
  - E2E: die Seite zeigt „Microsoft“ (Testinstanz mit Graph) und keine Lücke bei der Datenbank, wenn sie Neon ist, sonst die Lücke; Druck-Knopf vorhanden; axe.
  - Changeset: `Show the record of processing, the processors and the known limits for this instance on the privacy page, ready to print.`
- [ ] **Step 4: Verify**: `vp check`, `vp test`, `vp run --filter web e2e` → grün
- [ ] **Step 5: Commit und PR**: `feat(privacy): show the privacy templates`; PR (Titel `feat(privacy): show the privacy templates of the instance`, `Closes #84`), Auto-fix an.
