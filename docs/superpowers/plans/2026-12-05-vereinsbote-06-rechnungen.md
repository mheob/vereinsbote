# Vereinsbote – Teilplan 6: Rechnungen und Einladungen – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Finanzleute ziehen eine Rechnung (ZUGFeRD, PDF, XML oder PDF und XML) in einen Anlass „Rechnungen“ oder „Gutschriften“. Die App liest die XRechnung im Browser aus und schlägt den Partner vor. Man bestätigt ihn, ergänzt einen persönlichen Satz, prüft Vorschau und Testmail und verschickt die Rechnung als Welle über den Postausgang an die Rechnungsadresse des Partners. Für Einladungen gibt man den Termin pro Welle ein. Er steht als Platzhalter im Text und auf Wunsch als `.ics` im Anhang.

**Architecture:**
- **Fachlogik in Modulen ohne Framework**, getestet mit PGlite:
  - `server/invoices/` mit Belegart, Werten, Empfänger, Vorschlag, „schon verschickt“, `confirmInvoices` und der Seite des Ablaufs;
  - `server/events/` (6b) mit Termin, Formaten und `.ics`.
  - Reine Module (`limits.ts`, `document-type.ts`, `values.ts`, `server/contacts/invoice-address.ts`, `server/events/event.ts`, `ics.ts`) haben keine Server-Importe, damit der Browser sie nutzen kann.
- **Ein Rechnungsdurchgang ist eine Welle** (Design 5, Bauweise A):
  - Jeder Eintrag hat eine Zeile in `invoice_entries` mit seinen Werten und eigene Dateien (`attachments.entry_id`).
  - Der `wavePreparer` aus Teilplan 4 erkennt die Rechnungswelle am Auslöser ihres Anlasses. Er füllt `invoice.*` aus der Zeile und hängt die Dateien des Eintrags an, wie er `occasion.*` aus dem Merkbuch füllt.
  - Übersicht, Stoppen, „Erneut senden“, Rückläufer und Tageszusammenfassung bleiben unverändert.
- **Auslesen nur im Browser:**
  - XML mit dem `DOMParser` des Browsers;
  - ZUGFeRD mit `unpdf`, per dynamischem `import()` beim ersten Auslesen.
  - Der Server prüft nur die Signatur der Dateien und die eingegebenen Werte mit zod.
- **Termin (6b):** Die Welle speichert den Termin. Die Werte werden beim Bestätigen wie CD-Werte in die kompilierte Fassung eingesetzt. Die `.ics` entsteht beim Vorbereiten jeder Mail aus dem gespeicherten Termin, Byte für Byte gleich.

**Tech Stack:** wie Teilplan 5. Neu:
- `unpdf` (Laufzeit, nur Browser, dynamisch geladen);
- `@xmldom/xmldom` (nur Entwicklung, `DOMParser` in den Unit-Tests).

**Spec:** `docs/superpowers/specs/2026-12-05-vereinsbote-06-rechnungen-design.md`. Es ist verbindlich und gilt vor der Master-Spec `docs/superpowers/specs/2026-11-23-vereinsbote-design.md` (Abschnitte 5, 6.4, 6.6, 8) und vor den Designs der Teilpläne 2–5.

**Fahrplan und Glossar:** `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md`

**Branches:**
- **6a (Tasks 1–10, Issue #26):** `feat/invoices`.
  - Vor Task 1 kommt ein Commit `docs: add design and plan of sub-plan 6`.
  - Er enthält Design, Plan und die Änderungen an Spec und Fahrplan aus Design 14:
    - Spec 5: Auslöser „Rechnung“, Rechnungs-E-Mail, Anhänge pro Mail;
    - Spec 6.4: Rechnungen und Einladungen;
    - Fahrplan: Teilplan 6 in 6a/6b, Punkte für Teilplan 7.
- **6b (Tasks 11–13, Issue #27):** `feat/events`, angelegt von `main`, nachdem 6a gemergt ist.

## Global Constraints

- **Grundlage:** Alle Regeln aus `AGENTS.md` und die Global Constraints der Teilpläne 1–5 gelten unverändert. Besonders:
  - Vite+ (`vp`), pnpm-Catalog strikt, neueste stabile Versionen, `@/`-Imports.
  - Alles, was Code ist, ist englisch. Glossar-Ergänzungen: Rechnung `invoice`, Gutschrift `creditNote`, Belegart `documentType`, Rechnungs-E-Mail `invoiceEmail`, Rechnungsadresse `invoiceAddress`, persönlicher Satz `invoice.note`, Termin `event`.
  - Sichtbare Texte stehen nur in `de.ts`/`en.ts`, jeder Schlüssel in beiden.
  - Jede Route mit `pageHead`. Formulare mit `PostForm` und `SubmitButton`. React Aria Components, Fehler am Feld, Änderungen in Live-Regionen.
  - Server-Funktionen mit zod und `requireRequestPrincipal`. Ablehnungen als Ergebnis. Server-Module werden nur in den Handlern dynamisch importiert. Im Browser `settle`.
  - `loadContactAccess` nie in einer Transaktion. „Heute“ ist `todayInClubZone`.
  - E2E-Dateien importieren `test` aus `e2e/helpers/test.ts`. axe auf jeder neuen Seite, jedem Abschnitt und Dialog. TDD.
- **Rechte (Design 6.2):**

| Aktion | Wer |
|---|---|
| Rechnungs-Anlass ansehen, seine Wellen in der Versandübersicht | `read` im Bereich |
| Anlegen, ändern, archivieren | `edit` |
| Ablauf öffnen, hochladen, Vorschlag, Testmail, bestätigen | `send` im Bereich und `loadContactAccess(…).canList` |
| Partner im Ablauf anlegen | zusätzlich `canManage.partner` |
| Rechnungs-E-Mail ändern | wer den Partner bearbeiten darf |
| Termin (6b) | wie der manuelle Ablauf (`send`) |

  Die Admin-Rolle allein gibt nichts.
- **Zahlen (Design):**
  - Höchstens 10 Rechnungen pro Durchgang, je eine PDF und eine XML.
  - Freie Dateien in Rechnungs-Anlässen: höchstens 20 und 40 MiB (`41_943_040`) pro Anlass **und Benutzer**. Jede Datei höchstens 4 MiB (`4_194_304`). Manuelle Anlässe behalten 5 Dateien und 20 MiB pro Anlass.
  - XML auslesen nur bis 1 MiB (`1_048_576`) und ohne `<!DOCTYPE`.
  - Rechnungsnummer 1–100 Zeichen.
  - Betrag `^\d{1,12}(?:\.\d{1,2})?$` und größer als null.
  - Währung `^[A-Z]{3}$`, vorbelegt `EUR`.
  - Persönlicher Satz höchstens 1000 Zeichen.
  - Start der Welle nicht in der Vergangenheit und höchstens ein Jahr voraus.
  - Termin (6b): Titel und Ort je 1–200 Zeichen, Beginn höchstens zwei Jahre voraus, Ende nach Beginn (ganztägig: am oder nach dem Beginn).
- **Nie an den Falschen, nie doppelt:**
  - Jede Rechnung braucht einen bestätigten Partner.
  - `confirmInvoices` nimmt nur freie Dateien dieses Anlasses, die der Benutzer selbst hochgeladen hat.
  - Ein zweites Bestätigen mit demselben Schlüssel gibt dieselbe Welle (`existing`) oder `stale`.
  - Der Preparer prüft vor jeder Mail die aktuelle Rechnungsadresse, Sperre und Markierung.
  - Widersprüche halten Rechnungen nicht auf (Design 6.4).
- **Datenschutz:**
  - Logs nur über `errorLabel`.
  - Das Protokoll nennt nie Rechnungsnummern, Beträge, Adressen oder Termin-Angaben (`wave.created` mit `{ occasionId, mails }` wie bisher).
  - Rechnungsdateien bleiben private Objekte unter `attachments/<id>`.
  - Testdaten erfunden. Test-PDFs und -XMLs entstehen im Test, keine binären Fixtures.
- **Plattform:** Kein neuer öffentlicher Endpunkt, kein neuer Tick-Schritt. Keine Node-Module im Browser, kein `eval`/`new Function`. `unpdf` nur per dynamischem `import()` hinter `import.meta.env.SSR && import.meta.env.PROD`. Der CI-Bundle-Check kennt `unpdf` und `pdfjs`.
- **Sonar-Abdeckung:** Neue Logik in reinen Modulen mit Unit-Tests (auch der Zustand des Rechnungsablaufs, `invoice-draft.ts`). Routen, `*.tsx` und `functions/**` prüft das E2E.
- **Fertig heißt:**
  - `vp check` mit 0 Fehlern und 0 Warnungen;
  - `vp test` grün, auch mit `TEST_POSTGRES_URL` und `TEST_S3_URL`;
  - `vp run --filter web e2e` grün, kein E2E-Test sieht eine CSP-Verletzung;
  - `pnpm check:catalog`, `pnpm check:vite-plus` und `pnpm cve` grün.
- **Commits:**
  - Jeder Task endet mit einem Commit über den Skill `commit-and-pr`.
  - Er committet über GitButler auf den Branch des Teils, nur die Dateien aus „Files“ dieses Tasks, mit erzeugten Migrationen.
  - **Keine `Co-Authored-By`-Zeile.** Die Nachricht wird danach mit `pnpm exec commitlint` geprüft.
- **Release und Doku:** Je PR ein `minor`-Changeset (`web`). `README.md`, `AGENTS.md` und `CONTRIBUTING.md` zieht Task 10 (6a) bzw. Task 13 (6b) nach.

## Entscheidungen dieses Plans

Was das Design dem Builder überlässt (Design 16), hier festgelegt:

1. **Module:**
   - `server/invoices/{limits,document-type,values,recipient,suggest,sent-numbers,confirm,flow-page}.ts`
   - `server/contacts/invoice-address.ts`
   - `components/invoices/read/{invoice-xml,zugferd,pairing,read-invoice-file,testing}.ts`
   - `components/invoices/invoice-draft.ts` (reiner Zustand des Ablaufs)
   - die Komponenten unter `components/invoices/`
   - die Funktionen in `functions/invoices.ts`
   - 6b: `server/events/{event,ics}.ts`
   - Importfrei (außer untereinander): `limits.ts`, `document-type.ts`, `invoice-address.ts`. `event.ts` importiert nur `@internationalized/date`.
2. **Schema:**
   - `contacts.invoice_email text null`; Check `contacts_invoice_email_kind_check`: `kind = 'partner' or invoice_email is null`. Nicht eindeutig, nicht im `contact_key`.
   - `occasions.document_type text null` (`'invoice' | 'creditNote'`). `OCCASION_TRIGGERS = ['manual', 'dateRule', 'invoice']`.
   - Der Check des Auslösers wird dreiteilig:
     - `manual`: wie bisher, dazu `document_type is null`;
     - `dateRule`: wie bisher, dazu `document_type is null`;
     - `invoice`: `document_type is not null`, `kind = 'personal'`, `unsubscribe = false`, alle Spalten der Datumsregel leer, `rule_values = '{}'`.
   - `occasions_trigger_check` bekommt `'invoice'`.
   - `attachments.entry_id uuid null → outbox_entries(id) on delete cascade` mit Index `attachments_entry_idx`.
   - Check `attachments_entry_wave_check`: `entry_id is null or wave_id is not null`.
   - Der Typ-Check bekommt `'application/xml'`.
   - Neue Tabelle `invoice_entries`:
     - `entry_id uuid pk → outbox_entries(id) on delete cascade`
     - `occasion_id uuid not null → occasions(id) on delete cascade`
     - `number text not null`
     - `invoice_date date null`, `due_date date null`
     - `amount numeric(14,2) null` (Drizzle `mode: 'string'`), `currency text null`
     - `note text not null default ''`
     - Checks: `(amount is null) = (currency is null)`, `amount > 0`, `currency ~ '^[A-Z]{3}$'`
     - Index `(occasion_id, number)`
   - 6b: `waves.event jsonb null` (`$type<WaveEvent>()`).
   - Je Task eine Migration über `vp run --filter web db:generate` (ab `0027`).
3. **PDF-Bibliothek `unpdf`** (MIT, ohne Abhängigkeiten, gepflegt; Exporte `.` und `./pdfjs`). Sie bündelt einen Build von pdf.js für serverlose Umgebungen, der ohne Worker im eigenen Thread läuft, also ohne `blob:`-Worker.
   - pdf.js liest PDF 1.5+ mit Objekt- und Xref-Streams und Flate.
   - `getDocumentProxy(bytes, { isEvalSupported: false })` und `getAttachments()` liefern die eingebetteten Dateien.
   - `isEvalSupported: false` schaltet das einzige `new Function` von pdf.js ab (Glyphen). Fonts liest der Ablauf nie.
   - Größe: rund 1 MB, geladen erst beim ersten Auslesen einer PDF.
   - **Pflichtprüfung:** Das E2E (Task 10) lädt eine ZUGFeRD-PDF unter der echten CSP; die CSP-Fixture darf nichts melden.
   - **Ausweichweg:** Meldet sie eine Verletzung oder lädt `unpdf` unter Workers/Vite nicht, wird `@cantoo/pdf-lib` genommen (MIT, reines JS, liest `/EmbeddedFiles` über `PDFDocument.load` und den Namensbaum). Das gilt dann als Entscheidung im Ledger, mit Catalog-Kommentar.
4. **XML:**
   - Im Browser `new DOMParser()` mit `'application/xml'`.
   - In Unit-Tests `@xmldom/xmldom` (Dev-Abhängigkeit, MIT, ohne Abhängigkeiten).
   - `readInvoiceXml(text, parser)` nimmt den Parser über eine schmale Schnittstelle (`parseFromString`, `getElementsByTagNameNS`, `textContent`, `getAttribute`).
   - Vor dem Parsen: Größe ≤ 1 MiB (UTF-8-Bytes), kein `<!DOCTYPE` (ohne Groß-/Kleinschreibung). Ein `parsererror`-Element gilt als unlesbar.
5. **Leerer persönlicher Satz:**
   - `Part` bekommt die Art `{ kind: 'section'; index: number; parts: readonly Part[] }`.
   - Der Compiler setzt um einen Textbaustein-Absatz, der nach `trim` nur aus `{{invoice.note}}` (mit oder ohne Fallback; Entscheid R15 der Abschluss-Korrektur: ein leerer Slot lässt den Abschnitt auch mit leerem Fallback weg, ein Fallback-Text füllt ihn) besteht, die Marker `U+E000 [<index> U+E001` und `U+E000 ]<index> U+E001` um die gerenderte Zeile. Dasselbe gilt für einen `placeholderLine`-Baustein mit diesem Schlüssel und leerem Suffix.
   - `splitParts` macht daraus einen Abschnitt.
   - `fillMail` lässt den Abschnitt in HTML und Nur-Text weg, wenn der Wert des Slots nach `stripMarkers` und `trim` leer ist.
   - Vorschau und Versand nutzen beide `fillMail`.
   - Ältere kompilierte Fassungen haben keine Abschnitte und bleiben gültig.
6. **Optional und mehrzeilig:**
   - Der Slot von `invoice.note` ist nie Pflicht: `OPTIONAL_SLOT_KEYS` in der Registry, `slotValues` zählt ihn nie als fehlend.
   - In HTML setzt `fillMail` für Schlüssel aus `MULTILINE_SLOT_KEYS` erst `escapeHtml`, dann `\r\n`/`\r` → `\n` → `<br>`. Nur-Text behält die Zeilenumbrüche.
7. **Gruppen-Slots:** `mail/render/occasion-slots.ts` wird zu `mail/render/group-slots.ts` mit `usesGroupValues(mail, group)`. `usesOccasionValues` entfällt, die Aufrufer werden umgestellt, `AGENTS.md` wird nachgezogen.
8. **Probleme einer Vorlage** (`TemplateProblem` in `compile-template.ts`):
   - `invoiceValues`: `invoice.*` in einem manuellen Anlass oder einem mit Datumsregel.
   - `occasionValues`: wie bisher, jetzt auch im Rechnungs-Anlass.
   - 6b: `eventValues` (`event.*` mit Datumsregel oder Rechnung) und `eventMissing` (manuelle Welle ohne Termin, Vorlage mit `event.*`).
   - `unsubscribe` deckt `{{unsubscribe.url}}` im Rechnungs-Anlass ab (`unsubscribe = false`).
9. **Rechnungsadresse:**
   - `invoiceAddressOf({ email, invoiceEmail })` gibt `invoiceEmail ?? email`, normalisiert, oder `null`.
   - Empfänger, Sperre und Markierung liest `invoiceRecipients` in einer Abfrage. Der Join der Markierung geht auf `coalesce(contacts.invoice_email, contacts.email)`, Kontaktart und Kontaktschlüssel.
   - `exclusionOf` und `contactsWithMarks` bleiben, wie sie sind (manuelle Wellen).
10. **Preparer:**
    - `loadSetup` liest den Auslöser des Anlasses mit (`WaveSetup.wave.trigger`).
    - Bei `invoice` geht er den Rechnungsweg `prepareInvoice`.
    - `loadFiles` liest nur Dateien mit `entry_id is null`; der Rechnungsweg liest die Dateien des Eintrags pro Mail.
    - Fehlt die Zeile in `invoice_entries`, scheitert der Eintrag mit dem neuen Code `invoiceGone`. Er bekommt Texte in `outbox.code.*`.
11. **Ablauf und Funktionen:**
    - Route `routes/occasions/$occasionId_.invoices.tsx` (URL `/occasions/<id>/invoices`).
    - Hochladen und Entfernen über die bestehenden `uploadAttachment` und `removeAttachment` (`functions/waves.ts`). `storeAttachment` entscheidet nach Auslöser über XML und Grenzen.
    - Neu in `functions/invoices.ts`: `loadInvoiceFlow`, `suggestInvoicePartners`, `searchInvoicePartners`, `loadInvoiceRecipient`, `checkInvoiceNumbers`, `sendInvoiceTestMail`, `confirmInvoices`, `discardOwnInvoiceFiles`.
    - Partner anlegen über das bestehende `submitPartner` mit dem neuen Feld `invoiceEmail`.
12. **Schlüssel des Ablaufs:** `currentFlowRequestId` aus `flow-key.ts` unverändert (Benutzer, Anlass, neueste Welle). `stale` nach Design 8.6.
13. **Betrag:**
    - Im Formular ein React-Aria-`NumberField` mit `formatOptions: { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }`.
    - An den Server geht der Betrag als Zeichenkette mit Punkt (`value.toFixed(2)`).
    - Format in der Mail: `Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`, dann `' €'` für `EUR`, sonst `' ' + currency`. Das geschützte Leerzeichen hält den Betrag beim Umbruch zusammen.
14. **Datumswerte:** `invoice.date`, `invoice.dueDate` (und 6b `event.*`) mit dem Formatierer von `occasion.date`. `server/date-rules/values.ts` exportiert ihn dafür als `longGermanDate(day)`.
15. **Versandübersicht:** `listEntries` liefert `invoiceNumber: string | null` (Left Join `invoice_entries`). Die Tabelle zeigt die Spalte „Belegnummer“ nur, wenn ein Eintrag eine hat. 6b: `listWaves` liefert `eventTitle: string | null`.
16. **E2E:**
    - Neues Projekt `invoices` in `apps/web/playwright.config.ts`, hängt von `automatic` ab, Datei `apps/web/e2e/invoices.e2e.ts`.
    - Die Test-PDFs baut `buildZugferdPdf` aus `@/components/invoices/read/testing` (die E2E-Dateien importieren schon über `@/`).
    - Rechnungen schickt der Admin-Benutzer Alex Admin im Partner-Bereich „Finanzen“. Er hat dort seit `contacts` die Stufe `edit`.
    - Der Test hebt ihn auf `send` und gibt den Graph-Absender aus `sending` für „Finanzen“ frei. Er legt in „Finanzen“ Vorlagen aus „Rechnung“ und „Gutschrift“ und die Anlässe „Rechnungen“ und „Gutschriften“ an.
    - So sieht Alex die Partner und darf sie im Ablauf anlegen. Den Hinweis ohne Recht prüft der Unit-Test von `loadInvoiceFlowPage` (`mayCreatePartner`).
    - 6b ergänzt `sending` um eine Einladung mit Termin.
17. **Tests der Bibliotheken:**
    - `testing.ts` baut PDFs als Text mit Xref-Tabelle: unkomprimiert und mit `FlateDecode` über `fflate.zlibSync`, mit `/Names /EmbeddedFiles` und `/AF`.
    - Dazu eine PDF ohne eingebettete Datei und eine abgeschnittene PDF.
    - `unpdf` läuft in den Unit-Tests unter Node; der Guard greift dort nicht (`PROD` fehlt).

## Review Focus

1. **Dieselbe Rechnung zweimal:** Doppelklick, zwei Tabs, Neuladen nach dem Bestätigen, Bestätigen während ein Kollege löscht. Erwartet: Nie zwei Wellen mit denselben Dateien. Der zweite Klick bekommt `existing`, der andere Tab `stale`, ein gelöschtes File lehnt ab. Tests in Task 7 (PGlite und PostgreSQL).
2. **Betrag in Mail und Anhang weichen ab:** Wert von Hand geändert, Gutschrift mit negativem Zahlbetrag, Betrag mit Tausendertrennern, fremde Währung. Erwartet: Die Mail zeigt genau den bestätigten Wert. Der Dialog nennt jede Änderung mit beiden Fassungen. Eine Gutschrift trägt nie ein Minus. Tests in Task 2, Task 5 und Task 9 (`invoice-draft.test.ts`).
3. **Fremde Dateien:** XML mit `DOCTYPE` oder Entitäten, XML über 1 MiB, UTF-8 mit BOM, eine PDF mit `.xml`-Endung, eine PDF ohne oder mit fremder eingebetteter XML, eine beschädigte PDF. Erwartet: Nichts wird mit `DOCTYPE` geparst. Die Rechnung bleibt eine mit Werten von Hand und nennt den Grund. Der Server lehnt falsche Signaturen ab. Tests in Task 4 und Task 5.
4. **Partner ändert sich zwischen Bestätigen und Versand:** Rechnungs-E-Mail gelöscht oder geändert, Sperre gesetzt, Adresse abgeprallt, Partner gelöscht, Widerspruch gesetzt. Erwartet: Die Mail geht an die aktuelle Rechnungsadresse oder wird mit `deleted`/`suppressed`/`noEmail`/`invalidEmail` übersprungen. Ein Widerspruch hält nicht auf. Tests in Task 8.
5. **Persönlicher Satz:** leer, nur Leerzeichen, mehrzeilig mit `\r\n`, mit `{{contact.firstName}}` oder `<b>` darin, neben anderem Text im Absatz. Erwartet: Ein leerer Absatz entfällt. Ein Platzhalter bleibt Text, HTML wird maskiert, Zeilenumbrüche werden `<br>`. Tests in Task 2.

Die Dateien stehen im Block **Files** jedes Tasks. Tests liegen neben dem Code, E2E unter `apps/web/e2e`.

---

# Teil 6a – Rechnungen (`feat/invoices`, Issue #26)

### Task 1: Rechnungs-E-Mail am Partner

**Files:**
- Modify: `apps/web/src/server/db/schema/contacts.ts`, Migration `apps/web/drizzle/0027_*.sql` und `meta/`.
- Modify: `apps/web/src/server/contacts/fields.ts` (`'invoiceEmail'` in `ContactField` und in `PARTNER_FIELDS` nach `'email'`, ungeschützt).
- Create: `apps/web/src/server/contacts/invoice-address.ts`.
- Modify: `apps/web/src/server/contacts/partners.ts` (Eingabe, Speichern, `loadPartner`), `apps/web/src/server/contacts/contacts.ts` (`ContactDetail.invoiceEmail`, `invoiceEmailBounce`), `apps/web/src/server/bounces/bounces.ts` (`clearBounce` mit Adresse).
- Modify: `apps/web/src/server/contacts/import/mapping.ts` (Kopfzeilen `rechnungs-e-mail`, `rechnungsadresse`, `rechnungs-email`, `invoice email`, `invoice e-mail`), `import/values.ts`, `import/partners.ts`.
- Modify: `apps/web/src/components/contacts/partner-form.tsx`, `partner-input.ts`, `contact-details.tsx`, `bounce-section.tsx`, `apps/web/src/functions/contacts.ts` (zod; `submitClearBounce` mit `field`).
- Modify: `apps/web/src/i18n/de.ts`, `en.ts`.
- Test: `invoice-address.test.ts`, `partners.test.ts`, `import/mapping.test.ts`, `import/values.test.ts`, `import/partners.test.ts`, `contacts.test.ts` (Markierung), `partner-input.test.ts`.

**Interfaces:**
- Produces:

```ts
// server/contacts/invoice-address.ts (importfrei)
export function invoiceAddressOf(c: Readonly<{ email: string | null; invoiceEmail: string | null }>): string | null // invoiceEmail ?? email, trim+lowercase, '' → null
// server/contacts/contacts.ts
interface ContactDetail { /* … */ readonly invoiceEmail: string | null; readonly invoiceEmailBounce: Readonly<{ at: string; canClear: boolean }> | null }
// server/bounces/bounces.ts – bisher nur die Markierung der E-Mail
async function clearBounce(db: Db, actor: Principal, contactId: string, field: 'email' | 'invoiceEmail' = 'email'): Promise<void>
```

- [ ] **Step 1: Write the failing tests**
  - `invoiceAddressOf({ email: 'a@x.test', invoiceEmail: null }) === 'a@x.test'`.
  - `({ email: 'a@x.test', invoiceEmail: ' Rechnung@X.test ' }) === 'rechnung@x.test'`.
  - `({ email: null, invoiceEmail: null }) === null`.
  - `savePartner` speichert `invoiceEmail` normalisiert, lehnt eine ungültige Adresse am Feld ab (`invalid: 'invoiceEmail'`) und lässt den `contact_key` (`email:<address>`) unverändert, wenn nur `invoiceEmail` sich ändert.
  - Ein Mitglied mit `invoice_email` scheitert am Check (Insert in PGlite wirft).
  - Import:
    - Die Kopfzeile `Rechnungs-E-Mail` wird automatisch `invoiceEmail` zugeordnet.
    - Ein Leerwert leert das Feld.
    - Eine ungültige Adresse ist ein Zeilenfehler wie bei `email`.
    - Gleiche `invoiceEmail` bei zwei Partnern ist erlaubt.
  - `loadContact` eines Partners mit Markierung an der Rechnungs-E-Mail gibt `invoiceEmailBounce` und `bounce: null`. Gleichen sich beide Adressen, tragen beide Felder dieselbe Markierung.
  - `clearBounce(…, 'invoiceEmail')` löscht nur die Markierung der Rechnungs-E-Mail und schreibt `contact.bounce_cleared`; ohne Rechnungs-E-Mail ändert es nichts. Die Rechte bleiben die von `canClearBounce`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/server/contacts apps/web/src/components/contacts`
Expected: FAIL (`invoiceEmail` unbekannt)

- [ ] **Step 3: Implement**
  - Spalte `invoiceEmail: text('invoice_email')` mit dem Check aus Entscheidung 2, dann `vp run --filter web db:generate`.
  - Normalisieren über `normalizeEmail`, Länge wie `email` (254).
  - Die Markierung der Rechnungs-E-Mail liest `bounceMarkOf` mit der Adresse `invoiceEmail`; `canClearBounce` wie bisher.
  - Die Kontaktliste bleibt bei der normalen Adresse.
  - Texte: „Rechnungs-E-Mail (optional)“, Hilfe „Rechnungen gehen an diese Adresse, sonst an die E-Mail.“

- [ ] **Step 4: Run tests to verify they pass**: `vp test run apps/web/src/server/contacts apps/web/src/components/contacts` → PASS

- [ ] **Step 5: Commit**: `feat(contacts): add an invoice e-mail to partners`

---

### Task 2: Platzhalter `invoice.*`, leerer Satz, Startvorlagen

**Files:**
- Create: `apps/web/src/server/invoices/limits.ts`, `values.ts`.
- Modify: `apps/web/src/mail/placeholders/registry.ts` (Gruppe `invoice`, `OPTIONAL_SLOT_KEYS`, `MULTILINE_SLOT_KEYS`).
- Move: `apps/web/src/mail/render/occasion-slots.ts` → `group-slots.ts` (und Test).
- Modify: `apps/web/src/mail/render/parts.ts`, `compile.ts`, `fill.ts`, `render-blocks.tsx`.
- Modify: `apps/web/src/server/date-rules/values.ts` (`longGermanDate`), `apps/web/src/server/waves/compile-template.ts`, `apps/web/src/server/occasions/occasions.ts` (Aufrufer von `usesOccasionValues`).
- Modify: `apps/web/src/server/templates/editor-placeholders.ts` (Gruppe `invoice`), `apps/web/src/components/editor/preview-source.ts` (`sampleValues` mit `SAMPLE_INVOICE`).
- Create: `apps/web/src/mail/starters/invoice.ts`, `credit-note.ts`.
- Modify: `apps/web/src/mail/starters/starters.ts`.
- Modify: `apps/web/src/i18n/de.ts`, `en.ts` (Beschriftungen neutral: „Belegnummer“, „Belegdatum“, „Fälligkeit“, „Betrag“, „Persönlicher Satz“; Gruppe „Beleg“).
- Test: `values.test.ts`, `limits.test.ts`, `parts.test.ts`, `compile.test.ts`, `fill.test.ts`, `group-slots.test.ts`, `editor-placeholders.test.ts`, `render.snapshot.test.tsx`, `starters.test.ts`.

**Interfaces:**
- Produces:

```ts
// server/invoices/limits.ts (importfrei)
export const DOCUMENT_TYPES = ['invoice', 'creditNote'] as const
export type DocumentType = (typeof DOCUMENT_TYPES)[number]
export const MAX_INVOICES_PER_RUN = 10, MAX_INVOICE_NUMBER_LENGTH = 100, MAX_INVOICE_NOTE_LENGTH = 1000
export const MAX_INVOICE_XML_READ_BYTES = 1_048_576
export const INVOICE_MAX_FREE_FILES = 20, INVOICE_MAX_FREE_BYTES = 41_943_040
export const DEFAULT_CURRENCY = 'EUR'
export function isAmount(text: string): boolean     // /^\d{1,12}(?:\.\d{1,2})?$/u und Number(text) > 0
export function isCurrency(text: string): boolean   // /^[A-Z]{3}$/u
export interface InvoiceValuesInput {
  readonly number: string; readonly date: string | null; readonly dueDate: string | null   // YYYY-MM-DD
  readonly amount: string | null; readonly currency: string | null; readonly note: string
}
// server/invoices/values.ts (browser-tauglich)
export const INVOICE_KEYS = { number: 'invoice.number', date: 'invoice.date', dueDate: 'invoice.dueDate', amount: 'invoice.amount', note: 'invoice.note' } as const
export const SAMPLE_INVOICE: InvoiceValuesInput  // RE-2027-0042, 2027-03-12, 2027-03-26, '1234.56' EUR, 'Vielen Dank für eure Unterstützung beim Sommerfest!'
export function formatInvoiceAmount(amount: string, currency: string): string
export function invoiceValues(values: Readonly<InvoiceValuesInput>): Map<string, string> // nur gesetzte Werte; invoice.note immer
// mail/placeholders/registry.ts
type PlaceholderGroup = 'contact' | 'brand' | 'salutation' | 'layout' | 'occasion' | 'invoice'
export const OPTIONAL_SLOT_KEYS: ReadonlySet<string>   // {'invoice.note'}
export const MULTILINE_SLOT_KEYS: ReadonlySet<string>  // {'invoice.note'}
// mail/render/parts.ts
type Part = { kind: 'text'; value: string } | { kind: 'slot'; index: number } | { kind: 'section'; index: number; parts: readonly Part[] }
export function sectionMarkers(index: number): readonly [open: string, close: string]
// mail/render/group-slots.ts
export function usesGroupValues(mail: CompiledMail, group: 'occasion' | 'invoice'): boolean   // 6b: | 'event'
// server/date-rules/values.ts
export function longGermanDate(day: string): string   // '2027-03-12' → '12. März 2027'
// server/waves/compile-template.ts
type TemplateProblem = 'compile' | 'missingBrand' | 'occasionValues' | 'invoiceValues' | 'unsubscribe'
```

- [ ] **Step 1: Write the failing tests**
  - `formatInvoiceAmount('1234.56', 'EUR') === '1.234,56 €'`.
  - `('0.5', 'USD') === '0,50 USD'`.
  - `('1234567.8', 'EUR') === '1.234.567,80 €'`.
  - `isAmount` nimmt `'0.01'`, `'999999999999.99'` an und lehnt `'0'`, `'0.00'`, `'-1'`, `'1,5'`, `'1.234'`, `'1e3'` ab.
  - `invoiceValues({ number: 'RE-1', date: null, dueDate: '2027-03-26', amount: null, currency: null, note: '' })` hat genau `invoice.number = 'RE-1'`, `invoice.dueDate = '26. März 2027'`, `invoice.note = ''`.
  - Kompilieren und Füllen einer Vorlage mit einem Absatz nur aus `{{invoice.note}}` zwischen zwei Absätzen:
    - Wert `''` oder `'  '`: weder HTML noch Nur-Text enthalten den Absatz; zwischen den Nachbarn bleibt genau der Abstand wie ohne den Baustein.
    - Wert `'Danke!\r\nBis bald'`: HTML enthält `Danke!<br>Bis bald`, Nur-Text `Danke!\nBis bald`.
    - Wert `'{{contact.firstName}} <b>'`: HTML enthält `{{contact.firstName}} &lt;b&gt;`.
    - `invoice.note` fehlt in der Werte-Map: `fillMail` gibt `ok: true` (nicht `missing`).
  - Absatz `Hinweis: {{invoice.note}}` mit leerem Wert: Der Absatz bleibt, nur der Wert ist leer.
  - Kompilierte Fassung ohne Abschnitte aus einem älteren Snapshot füllt unverändert (bestehende Tests bleiben grün).
  - `compileTemplate` meldet `invoiceValues` für eine Vorlage mit `{{invoice.number}}` bei `trigger: 'manual'` und `'dateRule'`. Den Auslöser `invoice` testet Task 3.
  - `editorPlaceholders` hat die Gruppe `invoice` mit allen fünf Schlüsseln; `allowedLayoutPlaceholders('global', …)` enthält keinen `invoice.*`.
  - Startvorlagen „Rechnung“ und „Gutschrift“ bestehen `saveTemplate` in einem Bereich ohne geschützte Felder und kompilieren ohne Abmeldelink.
  - Snapshots: „Rechnung“ mit Satz, „Rechnung“ ohne Satz (Absatz fehlt), „Gutschrift“.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/mail apps/web/src/server/invoices apps/web/src/server/templates apps/web/src/server/waves/compile-template.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement**
  - Abschnitte nach Entscheidung 5: Der `MARKER`-Regex erkennt `[`/`]` vor der Zahl (`/(?<edge>[[\]]?)(?<index>\d+)/gu`, linear). `splitParts` baut die Verschachtelung mit einem Stapel.
  - `fill.ts`: `join` rekursiv. Ein Abschnitt wird nur ausgegeben, wenn `values[index].trim() !== ''`.
  - Text der Startvorlagen (deutsch, Inhalt, kein UI-Text):
    - **„Rechnung“:** Betreff `Rechnung {{invoice.number}}`. Überschrift, Anredezeile, Absatz „anbei erhaltet ihr unsere Rechnung {{invoice.number}} vom {{invoice.date}} über {{invoice.amount}}. Bitte überweist den Betrag bis zum {{invoice.dueDate}}.“, Absatz nur `{{invoice.note}}`, Gruß mit `{{brand.name}}`.
    - **„Gutschrift“:** Betreff `Gutschrift {{invoice.number}}`. Absatz „anbei erhaltet ihr unsere Gutschrift {{invoice.number}} vom {{invoice.date}}. Wir schreiben euch {{invoice.amount}} gut.“, Absatz nur `{{invoice.note}}`, Gruß.
  - Die Startvorlagen erscheinen im Dialog „Neue Vorlage“ wie die bestehenden.

- [ ] **Step 4: Run tests to verify they pass** – wie Step 2 → PASS; bestehende Snapshots unverändert, neue nur hinzugefügt (`vp test -u` nur für die neuen, Diff lesen).

- [ ] **Step 5: Commit**: `feat(mail): add invoice placeholders and starters`

---

### Task 3: Auslöser Rechnung am Anlass

**Files:**
- Modify: `apps/web/src/server/db/schema/occasions.ts` (Auslöser, `documentType`, Checks), Migration `0028_*`.
- Modify: `apps/web/src/server/occasions/limits.ts`, `occasions.ts`, `rights.ts` (unverändert prüfen), `errors.ts`.
- Modify: `apps/web/src/server/waves/waves.ts` (`assertSendsByHand` lehnt `invoice` ab).
- Modify: `apps/web/src/server/contacts/contacts.ts` (`openOccasions` ohne Rechnungs-Anlässe), `apps/web/src/server/contacts/suppressions.ts` (`setOccasionOptOut` lehnt Rechnungs-Anlass als `gone` ab).
- Modify: `apps/web/src/functions/occasions.ts`, `apps/web/src/components/occasions/occasion-form.tsx`, `occasion-fields.tsx`, `occasion-details.tsx`, `apps/web/src/routes/occasions/$occasionId.tsx` (Schaltfläche „Rechnungen versenden“ ab `send`).
- Modify: `apps/web/src/i18n/de.ts`, `en.ts`.
- Test: `occasions.test.ts`, `waves.test.ts`, `suppressions.test.ts`, `contacts.test.ts`, `compile-template.test.ts`.

**Interfaces:**
- Consumes: `DocumentType` (Task 2), `TemplateProblem` mit `invoiceValues` (Task 2).
- Produces:

```ts
// server/db/schema/occasions.ts
const OCCASION_TRIGGERS = ['manual', 'dateRule', 'invoice'] as const
// server/occasions/occasions.ts
interface OccasionInput { /* … */ readonly dateRule: DateRuleInput | null; readonly documentType: DocumentType | null } // documentType ≠ null ⇒ Auslöser invoice
interface OccasionRecord { /* … */ readonly documentType: DocumentType | null }
// OccasionInvalidError-Codes neu: 'trigger' (dateRule und documentType zugleich, oder Belegart geändert)
```

- [ ] **Step 1: Write the failing tests**
  - `createOccasion` mit `documentType: 'invoice'` speichert `trigger = 'invoice'`, `kind = 'personal'`, `unsubscribe = false`, auch wenn die Eingabe `kind: 'circular'` oder `unsubscribe: true` sagt.
  - Mit `dateRule` und `documentType` zugleich: `OccasionInvalidError('trigger')`.
  - `updateOccasion` mit anderer `documentType`: `OccasionInvalidError('trigger')`.
  - Der Check der Datenbank lehnt `trigger = 'invoice'` mit `document_type is null` und `trigger = 'manual'` mit `document_type = 'invoice'` ab.
  - Speichern lehnt ab:
    - eine Vorlage mit `{{invoice.number}}` im manuellen Anlass (`invoiceValues`);
    - eine mit `{{occasion.years}}` im Rechnungs-Anlass (`occasionValues`);
    - eine mit `{{unsubscribe.url}}` im Rechnungs-Anlass (`unsubscribe`).
  - Die Startvorlage „Rechnung“ im Rechnungs-Anlass speichert. `compileTemplate` mit `trigger: 'invoice'` meldet für sie kein Problem, für eine Vorlage mit `{{occasion.date}}` `occasionValues`.
  - `summarizeWave` und `confirmWave` für einen Rechnungs-Anlass lehnen mit `trigger` ab.
  - `loadSendFlowPage` gibt für ihn „nicht gefunden“.
  - `openOccasions` enthält keinen Rechnungs-Anlass. `setOccasionOptOut` auf einen Rechnungs-Anlass ändert nichts und gibt `gone`.
  - Rechte: Anlegen mit `edit`, Ansehen mit `read`. Admin ohne Bereichsrecht: `ForbiddenError`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/server/occasions apps/web/src/server/waves apps/web/src/server/contacts`
Expected: FAIL

- [ ] **Step 3: Implement**
  - Schema nach Entscheidung 2, dann `db:generate`. Bestehende Zeilen haben `document_type` null.
  - `assertNoOccasionValues` wird `assertTemplateFits(db, areaId, input, appOrigin)`: Sie kompiliert mit dem Auslöser der Eingabe und wirft `OccasionInvalidError(problem)` für `occasionValues`, `invoiceValues` und `unsubscribe`.
  - Formular:
    - Die Wahl des Auslösers bekommt „Rechnungen“ und „Gutschriften“ (Belegart). Nach dem Anlegen ist sie nur Anzeige.
    - Für Rechnungs-Anlässe blendet das Formular „Art“ und „Abmeldelink“ aus und zeigt „Persönlich, ohne Abmeldelink“.
  - Seite des Anlasses: „Rechnungen versenden“ verlinkt `/occasions/<id>/invoices` (Route folgt in Task 9; bis dahin Not-found).

- [ ] **Step 4: Run tests to verify they pass** – wie Step 2 → PASS

- [ ] **Step 5: Commit**: `feat(occasions): add the invoice trigger`

---

### Task 4: XML-Anhänge und Dateien pro Eintrag

**Files:**
- Modify: `apps/web/src/server/db/schema/attachments.ts` (`entryId`, Typ `application/xml`, Checks, Index), Migration `0029_*`.
- Modify: `apps/web/src/server/attachments/limits.ts` (`ATTACHMENT_TYPES` + `'application/xml'`), `signature.ts` (`sniffAttachmentType(bytes, { xml })`, `safeFileName` für `.xml`), `attachments.ts` (`storeAttachment`, `assertRoom`).
- Modify: `apps/web/src/server/sending/transport.ts` (`AttachmentType` + `'application/xml'`).
- Modify: `apps/web/src/server/waves/preparer.ts` (`loadFiles` nur `entry_id is null`).
- Test: `signature.test.ts`, `attachments.test.ts`, `preparer.test.ts`, `mime.test.ts` (XML-Teil), `resend.test.ts` (`content_type`).

**Interfaces:**
- Consumes: `INVOICE_MAX_FREE_FILES`, `INVOICE_MAX_FREE_BYTES` (Task 2), Auslöser `invoice` (Task 3).
- Produces:

```ts
// server/attachments/signature.ts
export function sniffAttachmentType(bytes: Uint8Array, options?: Readonly<{ xml: boolean }>): AttachmentType | null
// XML: gültiges UTF-8 (fatal), optional BOM, nach Leerraum '<?xml' oder '<', kein '<!DOCTYPE' (ohne Groß-/Kleinschreibung); nur mit xml: true
// server/attachments/attachments.ts – AttachmentInvalidError-Codes unverändert ('count' | 'total' | 'size' | 'type')
```

- [ ] **Step 1: Write the failing tests**
  - `sniffAttachmentType` mit `{ xml: true }` erkennt:
    - `<?xml version="1.0"?><Invoice/>`, mit BOM und führendem Zeilenumbruch → `application/xml`;
    - `<!DOCTYPE x><x/>` → `null`;
    - ungültiges UTF-8 (`0xC3 0x28`) → `null`.
  - Ohne Option gibt dieselbe XML `null`; eine PDF bleibt `application/pdf`.
  - `storeAttachment`:
    - XML in einem manuellen Anlass: `AttachmentInvalidError('type')`.
    - Im Rechnungs-Anlass speichert sie mit Name `rechnung.xml`.
    - Im Rechnungs-Anlass lehnt die 21. freie Datei desselben Benutzers mit `count` ab. Eine Datei eines zweiten Benutzers geht noch.
    - Summe über 40 MiB pro Benutzer: `total`.
    - Manueller Anlass: weiter 5 Dateien und 20 MiB pro Anlass.
    - Eine PDF mit dem Namen `rechnung.xml` wird als `application/pdf` gespeichert, mit einem Namen auf `.pdf`.
  - `attachmentCleanup` entfernt eine freie Rechnungsdatei nach einem Tag wie jede andere; eine mit `wave_id` und `entry_id` bleibt.
  - Der DB-Check lehnt `entry_id` ohne `wave_id` ab.
  - Preparer: Eine Welle mit einer Wellendatei und einer Datei mit `entry_id` hängt jeder Mail nur die Wellendatei an.
  - MIME: Ein XML-Anhang hat `Content-Type: application/xml`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/server/attachments apps/web/src/server/waves/preparer.test.ts apps/web/src/server/sending`
Expected: FAIL

- [ ] **Step 3: Implement**
  - `assertRoom(tx, occasionId, actor, size)` liest den Auslöser unter der bestehenden `for update`-Sperre des Anlasses.
  - Bei `invoice` zählt sie nur `created_by_user_id = actor.userId` und prüft gegen die Rechnungsgrenzen; sonst wie bisher.
  - `checkedType(bytes, xml)` übergibt `xml = trigger === 'invoice'`.
  - `deleteFreeAttachment` und `attachmentCleanup` bleiben (frei = `wave_id is null`).

- [ ] **Step 4: Run tests to verify they pass** – wie Step 2 → PASS

- [ ] **Step 5: Commit**: `feat(attachments): add xml files and entry files`

---

### Task 5: Rechnungen im Browser auslesen

**Files:**
- Modify: `pnpm-workspace.yaml` (Catalog `unpdf`, `@xmldom/xmldom`), `apps/web/package.json` (`unpdf` in `dependencies`, `@xmldom/xmldom` in `devDependencies`, beide `catalog:`), `pnpm-lock.yaml`.
- Modify: `.github/workflows/ci.yml` (Bundle-Check: `-iname 'unpdf*' -o -iname 'pdf.mjs*'`, Regex um `unpdf|pdfjs-dist`).
- Create: `apps/web/src/server/invoices/document-type.ts`.
- Create: `apps/web/src/components/invoices/read/invoice-xml.ts`, `zugferd.ts`, `pairing.ts`, `read-invoice-file.ts`, `testing.ts`.
- Test: `document-type.test.ts`, `invoice-xml.test.ts`, `zugferd.test.ts`, `pairing.test.ts`, `read-invoice-file.test.ts`.

**Interfaces:**
- Consumes: `MAX_INVOICE_XML_READ_BYTES`, `DocumentType` (Task 2).
- Produces:

```ts
// components/invoices/read/invoice-xml.ts
export interface XmlParser { parseFromString(text: string, type: 'application/xml'): XmlDocumentLike } // XmlDocumentLike: schmale Struktur
export interface ReadInvoice {
  readonly root: 'ublInvoice' | 'ublCreditNote' | 'cii'
  readonly number: string | null; readonly date: string | null; readonly dueDate: string | null   // Daten YYYY-MM-DD
  readonly typeCode: string | null; readonly currency: string | null
  readonly payable: string | null                         // Dezimal mit Punkt, darf negativ sein
  readonly buyerName: string | null; readonly buyerId: string | null; readonly buyerEmail: string | null
}
export type XmlReadFailure = 'doctype' | 'tooLarge' | 'unreadable' | 'notInvoice'
export function readInvoiceXml(text: string, parser: XmlParser): { ok: true; invoice: ReadInvoice } | { ok: false; reason: XmlReadFailure }
// components/invoices/read/zugferd.ts
export const EMBEDDED_XML_NAMES = ['factur-x.xml', 'zugferd-invoice.xml', 'xrechnung.xml'] as const
export async function embeddedInvoiceXml(bytes: Uint8Array): Promise<{ ok: true; xml: string } | { ok: false; reason: 'noXml' | 'unreadable' }>
// components/invoices/read/pairing.ts
export interface DroppedFile { readonly id: string; readonly name: string; readonly type: 'application/pdf' | 'application/xml' }
export interface PairedFiles { readonly pdf: DroppedFile | null; readonly xml: DroppedFile | null }
export function pairFiles(files: readonly DroppedFile[]): PairedFiles[]   // gleicher Name ohne Endung (ohne Groß-/Kleinschreibung), Reihenfolge des Ablegens
// components/invoices/read/read-invoice-file.ts
export type FileReading = { ok: true; invoice: ReadInvoice; source: 'xml' | 'embedded' } | { ok: false; reason: XmlReadFailure | 'noXml' }
export async function readInvoiceFile(file: Readonly<{ bytes: Uint8Array; type: DroppedFile['type'] }>, parser: XmlParser): Promise<FileReading>
// server/invoices/document-type.ts (importfrei)
export type DocumentKind = 'invoice' | 'creditNote'
export function documentKindOf(read: Readonly<Pick<ReadInvoice, 'root' | 'typeCode' | 'payable'>>): DocumentKind
export function fitsDocumentType(type: DocumentType, kind: DocumentKind): boolean
export function unsignedAmount(payable: string): string   // '-12.50' → '12.50'
// components/invoices/read/testing.ts (nur Tests und E2E)
type XmlValues = Partial<Omit<ReadInvoice, 'root'>>   // fehlende Werte: erfundene Vorgaben (RE-2027-0042, 1234.56 EUR, K-100, buch@firma.example)
export function ublInvoiceXml(values?: XmlValues): string; export function ublCreditNoteXml(values?: XmlValues): string
export function ciiInvoiceXml(values?: XmlValues): string   // typeCode Vorgabe '380'
export function buildZugferdPdf(xml: string | null, options?: Readonly<{ compress?: boolean; name?: string }>): Uint8Array
```

Die Pfade zum Auslesen (Präfixe: UBL `cbc`/`cac`, CII `rsm`/`ram`/`udt`, je mit ihrem Namensraum aus EN 16931):

| Wert | UBL (`Invoice`/`CreditNote`) | CII (`rsm:CrossIndustryInvoice`) |
|---|---|---|
| BT-1 | `cbc:ID` (Kind der Wurzel) | `rsm:ExchangedDocument/ram:ID` |
| BT-2 | `cbc:IssueDate` | `rsm:ExchangedDocument/ram:IssueDateTime/udt:DateTimeString` (Format 102, `YYYYMMDD`) |
| BT-3 | `cbc:InvoiceTypeCode` / `cbc:CreditNoteTypeCode` | `rsm:ExchangedDocument/ram:TypeCode` |
| BT-5 | `cbc:DocumentCurrencyCode` | `…/ram:ApplicableHeaderTradeSettlement/ram:InvoiceCurrencyCode` |
| BT-9 | `cbc:DueDate`, sonst `cac:PaymentMeans/cbc:PaymentDueDate` | `…/ram:SpecifiedTradePaymentTerms/ram:DueDateDateTime/udt:DateTimeString` |
| BT-115 | `cac:LegalMonetaryTotal/cbc:PayableAmount` | `…/ram:SpecifiedTradeSettlementHeaderMonetarySummation/ram:DuePayableAmount` |
| BT-44 | `cac:AccountingCustomerParty/cac:Party/cac:PartyLegalEntity/cbc:RegistrationName` | `…/ram:BuyerTradeParty/ram:Name` |
| BT-46 | `…/cac:Party/cac:PartyIdentification/cbc:ID` | `…/ram:BuyerTradeParty/ram:ID`, sonst `ram:GlobalID` |
| BT-49 (`EM`) | `…/cac:Party/cbc:EndpointID[@schemeID='EM']` | `…/ram:BuyerTradeParty/ram:URIUniversalCommunication/ram:URIID[@schemeID='EM']` |
| BT-58 | `…/cac:Party/cac:Contact/cbc:ElectronicMail` | `…/ram:BuyerTradeParty/ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID` |

- [ ] **Step 1: Write the failing tests** (Parser im Test: `new (await import('@xmldom/xmldom')).DOMParser()`)
  - `readInvoiceXml(ublInvoiceXml({ number: 'RE-1', payable: '1234.56', currency: 'EUR', buyerId: 'K-100', buyerEmail: 'buch@firma.test' }))` gibt genau diese Werte und `root: 'ublInvoice'`.
  - Die CII-Variante mit `IssueDateTime 20270312` gibt `date: '2027-03-12'`, auch mit BOM (`'﻿'`) und Leerraum vor `<?xml`.
  - Käufer-E-Mail:
    - BT-49 mit `schemeID="EM"` gewinnt vor BT-58;
    - BT-49 mit `schemeID="0088"` wird ignoriert, dann gilt BT-58.
  - Fehlende Werte sind `null`, ein ungültiges Datum `20271399` ist `null`.
  - Abgelehnt:
    - `<!DOCTYPE …>` mit Entität → `doctype` (der Parser wird nicht aufgerufen: Spy);
    - 1 MiB + 1 Byte → `tooLarge`;
    - `<html/>` → `notInvoice`;
    - `<Invoice` (abgeschnitten) → `unreadable`.
  - `documentKindOf`:
    - UBL `CreditNote` → `creditNote`;
    - CII `381` → `creditNote`;
    - CII `380` mit `payable: '-50.00'` → `creditNote`;
    - CII `380` mit `'50.00'` → `invoice`.
  - `fitsDocumentType('invoice', 'creditNote') === false`; `unsignedAmount('-50.00') === '50.00'`.
  - `embeddedInvoiceXml`:
    - `buildZugferdPdf(ciiInvoiceXml())` (unkomprimiert) und mit `compress: true` liefern genau die XML;
    - mit Name `ZUGFeRD-invoice.xml` (Groß-/Kleinschreibung) ebenso;
    - `buildZugferdPdf(null)` → `noXml`;
    - die ersten 200 Bytes einer PDF → `unreadable`.
  - `pairFiles`:
    - `[a.pdf, A.XML, b.pdf, c.xml]` → `[{a.pdf, A.XML}, {b.pdf, null}, {null, c.xml}]`;
    - zwei PDFs gleichen Namens → zwei Rechnungen.
  - `readInvoiceFile` einer PDF ohne XML → `noXml`, einer XML-Datei → `source: 'xml'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `vp test run apps/web/src/components/invoices apps/web/src/server/invoices`
Expected: FAIL

- [ ] **Step 3: Implement**
  - Abhängigkeiten über den Catalog in der neuesten Version, die `minimumReleaseAge` (1440) erfüllt. Danach `pnpm install`, `pnpm check:catalog` und `pnpm cve`.
  - `zugferd.ts` lädt `unpdf` per `await import('unpdf')` erst im Aufruf, davor `if (import.meta.env.SSR && import.meta.env.PROD) throw new Error('browser only')` wie `read-sheet.ts`.
  - `getDocumentProxy(bytes, { isEvalSupported: false })`, dann `getAttachments()`. Zuerst die Namen aus `EMBEDDED_XML_NAMES` (ohne Groß-/Kleinschreibung), sonst die erste `.xml`.
  - Dekodieren mit `new TextDecoder('utf-8')`; Größe prüft `readInvoiceXml`. `destroy()` im `finally`.
  - Der Parser darf keine Entitäten auflösen: `readInvoiceXml` prüft `DOCTYPE` vor `parseFromString`.
  - `testing.ts` schreibt eine minimale PDF 1.7 als Text: Katalog mit `/Names << /EmbeddedFiles … >>` und `/AF`, Filespec, EmbeddedFile-Stream; bei `compress` mit `/Filter /FlateDecode` über `zlibSync` aus `fflate`. Die Xref-Tabelle trägt die berechneten Byte-Offsets.
  - CI: den Bundle-Check um `unpdf` und `pdfjs` erweitern, mit Kommentar wie bei Tiptap.

- [ ] **Step 4: Run tests to verify they pass** – wie Step 2 → PASS; dazu `vp run --filter web build:node`, `build:vercel` und `build:cloudflare`, dann die Bundle-Prüfung aus `ci.yml` lokal (kein Treffer).

- [ ] **Step 5: Commit**: `feat(invoices): read xrechnung and zugferd in the browser`

---

### Task 6: Empfänger, Vorschlag und „schon verschickt“

**Files:**
- Create: `apps/web/src/server/invoices/recipient.ts`, `suggest.ts`, `sent-numbers.ts`, `testing.ts` (Anlass und Partner für Tests).
- Test: `recipient.test.ts`, `suggest.test.ts`, `sent-numbers.test.ts`.

**Interfaces:**
- Consumes: `invoiceAddressOf` (Task 1), Auslöser `invoice` (Task 3), `insertWave` (`server/waves/testing.ts`), `insertOccasion` (`server/occasions/testing.ts`).
- Produces:

```ts
// server/invoices/recipient.ts (ohne Rechteprüfung; Aufrufer prüfen)
export type InvoiceBlock = 'suppressed' | 'noEmail' | 'invalidEmail'
export interface InvoiceRecipient { readonly contact: ContactRow; readonly address: string | null; readonly block: InvoiceBlock | null }
export async function invoiceRecipients(db: Db, contactIds: readonly string[]): Promise<Map<string, InvoiceRecipient>> // nur Partner; gelöschte fehlen
// server/invoices/suggest.ts
export interface PartnerChoice { readonly contactId: string; readonly displayName: string; readonly customerNumber: string | null; readonly email: string | null; readonly invoiceEmail: string | null; readonly address: string | null; readonly block: InvoiceBlock | null }
export interface PartnerSuggestion extends PartnerChoice { readonly matchedBy: 'customerNumber' | 'email' }
export async function invoiceOccasion(db: Db, actor: Principal, occasionId: string): Promise<OccasionRecord> // send, invoice, nicht archiviert, canList; sonst Not-found/Forbidden
export async function suggestPartners(db: Db, actor: Principal, occasionId: string, buyer: Readonly<{ id: string | null; email: string | null }>): Promise<PartnerSuggestion[]>
export async function searchInvoicePartners(db: Db, actor: Principal, occasionId: string, search: string): Promise<PartnerChoice[]> // Basisfelder, höchstens 20
export async function partnerChoice(db: Db, actor: Principal, occasionId: string, contactId: string): Promise<PartnerChoice | null>
// server/invoices/sent-numbers.ts
export async function sentInvoiceNumbers(db: Db, occasionId: string, numbers: readonly string[]): Promise<Map<string, Date>> // Nummer → Zeitpunkt der neuesten Welle mit Eintrag nicht cancelled/skipped
```

- [ ] **Step 1: Write the failing tests**
  - `invoiceRecipients`:
    - Partner mit `invoiceEmail` → `address` = Rechnungs-E-Mail.
    - Markierung an der normalen Adresse bei gesetzter Rechnungs-E-Mail → `block: null`.
    - Markierung an der Rechnungs-E-Mail → `invalidEmail`.
    - Ohne Rechnungs-E-Mail mit Markierung der E-Mail → `invalidEmail`.
    - Sperre → `suppressed`.
    - Keine Adresse → `noEmail`.
    - Widerspruch für den Bereich und den Anlass → `block: null`.
    - Ein Mitglied fehlt in der Map.
  - `suggestPartners`:
    - `buyer.id = 'K-100'` findet den Partner mit Kundennummer `K-100` (`matchedBy: 'customerNumber'`), auch wenn ein anderer die Käufer-E-Mail hat (dann nur der erste).
    - Ohne Treffer über die Nummer finden sich alle Partner, deren `email` oder `invoiceEmail` der Käufer-E-Mail gleicht (`' Buch@Firma.TEST '` normalisiert), sortiert nach Anzeigename.
    - Ohne `send`: `ForbiddenError`.
    - Für einen manuellen Anlass: `OccasionNotFoundError`.
  - `searchInvoicePartners('firma')` findet über Firma, Name, Kundennummer und E-Mail, nie über geschützte Felder, höchstens 20.
  - `sentInvoiceNumbers`:
    - Ein `sent`-Eintrag mit `RE-1` in einer Welle des Anlasses → `RE-1` mit der Zeit der Welle.
    - Ein `cancelled` und ein `skipped` zählen nicht.
    - Dieselbe Nummer in einem anderen Anlass zählt nicht.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/invoices` → FAIL

- [ ] **Step 3: Implement**
  - `invoiceRecipients` ist eine Abfrage:
    - `contacts` mit `kind = 'partner'` und `id in (…)`;
    - Left Join `contactSuppressions` über `suppressionOfContact`;
    - Left Join `contactBounces` auf Art, Schlüssel und `coalesce(invoice_email, email)`.
  - `ContactRow` so, wie `rowsWithMarks` es liest (dieselbe Spaltenauswahl wiederverwenden: die Auswahl wird aus `recipients.ts` exportiert).
  - `suggest.ts` lädt `loadContactAccess` vor jeder Abfrage, nie in einer Transaktion.

- [ ] **Step 4: Run tests to verify they pass** → PASS

- [ ] **Step 5: Commit**: `feat(invoices): suggest partners and check recipients`

---

### Task 7: `confirmInvoices`

**Files:**
- Create: `apps/web/src/server/db/schema/invoices.ts` (Tabelle `invoice_entries`; Verweise auf `outboxEntries` und `occasions` nur lazy über `references(() => …)`), Modify: `apps/web/src/server/db/schema/index.ts`, Migration `0030_*`.
- Modify: `apps/web/src/server/waves/waves.ts`:
  - Export von `holdOccasion`, `waveOfRequest`, `senderOf` und den Typen `WaveSender`, `WaveAttachment`.
  - `WaveAttachment` bekommt `createdByUserId`.
  - `graphTooLarge` wird zu `mailTooLargeForGraph(sender, mail, files, link, now)` und von beiden genutzt.
- Create: `apps/web/src/server/invoices/confirm.ts`.
- Test: `confirm.test.ts`, `confirm.postgres.test.ts`.

**Interfaces:**
- Consumes: `invoiceOccasion`, `invoiceRecipients` (Task 6), `compileFor`/`compileTemplate` (Task 2), `insertWaveEntries`, `FlowWave` (`server/waves/waves.ts`), `isAmount`, `isCurrency`, Grenzen (Task 2), `invoiceValues` (Task 2), `usesGroupValues`.
- Produces:

```ts
// server/invoices/confirm.ts
export interface InvoiceItem { readonly contactId: string; readonly attachmentIds: readonly string[]; readonly values: InvoiceValuesInput }
export interface InvoiceConfirmation { readonly occasionId: string; readonly requestId: string; readonly notBefore: Date | null; readonly invoices: readonly InvoiceItem[] }
export type InvoiceRefusal =
  | { readonly reason: 'template'; readonly problem: TemplateProblem }
  | { readonly reason: 'recipient'; readonly index: number; readonly block: InvoiceBlock | 'gone' }
  | { readonly reason: 'files'; readonly index: number }          // nicht frei, fremd, falscher Typ, zwei gleichen Typs, keine Datei
  | { readonly reason: 'values'; readonly index: number; readonly keys: readonly string[] } // ungültig oder von der Vorlage genutzt und leer
  | { readonly reason: 'duplicateNumber'; readonly indexes: readonly number[] }
  | { readonly reason: 'graphTooLarge'; readonly index: number }
  | { readonly reason: 'schedule' | 'stale' | 'count' }
export type ConfirmedInvoices = FlowWave | { readonly refused: InvoiceRefusal }
export async function confirmInvoices(db: Db, actor: Principal, input: Readonly<InvoiceConfirmation>, appOrigin: string, now: Date): Promise<ConfirmedInvoices>
// server/waves/waves.ts
export function mailTooLargeForGraph(sender: WaveSender, mail: CompiledMail | null, files: readonly Pick<WaveAttachment, 'name' | 'size' | 'type'>[], link: string | null, now: Date): boolean
```

- [ ] **Step 1: Write the failing tests** (PGlite, Speicher als In-Memory-`ObjectStorage` wie in `attachments.test.ts`)
  - Zwei Rechnungen an zwei Partner:
    - eine Welle (`kind 'personal'`, `unsubscribe false`) mit zwei Einträgen (Priorität `personal`, `not_before` = jetzt);
    - je eine `wave_contacts`-Zeile mit `email` = Rechnungsadresse;
    - je eine `invoice_entries`-Zeile mit Nummer, Datum, Betrag `'1234.56'`, Währung, Satz;
    - die Dateien mit `wave_id` und `entry_id` ihres Eintrags;
    - ein Protokolleintrag `wave.created` mit `{ mails: 2, occasionId }` und ohne Nummer oder Betrag.
  - Zweiter Aufruf mit demselben `requestId` und denselben Dateien → dieselbe Welle, `existing: true`, keine neuen Zeilen.
  - Derselbe `requestId` mit anderen Dateien → `stale`; die Dateien bleiben frei.
  - Jede Ablehnung schreibt nichts (Anzahl Wellen, Einträge, `invoice_entries` unverändert; Dateien frei):
    - archivierter Anlass (`OccasionInvalidError('archived')`);
    - Vorlage mit `{{occasion.years}}` → `template`/`occasionValues`;
    - Vorlage nutzt `{{invoice.dueDate}}`, Rechnung 1 ohne Fälligkeit → `values` mit `index 1`, `keys ['invoice.dueDate']`;
    - Betrag `'0'`, Währung `'eur'`, Satz mit 1001 Zeichen, Nummer mit 101 Zeichen → `values`;
    - Partner gesperrt → `recipient`/`suppressed`; Partner ohne Adresse → `noEmail`; ein Mitglied → `gone`;
    - Datei eines anderen Benutzers, Datei eines anderen Anlasses, zwei PDFs in einer Rechnung, Rechnung ohne Datei → `files`;
    - zweimal `RE-1` → `duplicateNumber` mit `[0, 1]`;
    - Graph-Absender und Dateien über `GRAPH_REQUEST_LIMIT_BYTES` → `graphTooLarge`;
    - `notBefore` in der Vergangenheit oder über ein Jahr → `schedule`;
    - 0 oder 11 Rechnungen → `count`.
  - Gutschrift-Anlass: Betrag wird so gespeichert, wie er kommt (immer positiv, `isAmount`).
  - Rechte: ohne `send` `ForbiddenError`; Admin ohne Bereichsrecht `ForbiddenError`.
  - `confirm.postgres.test.ts` (`describe.skipIf(!TEST_POSTGRES_URL)`): `deleteFreeAttachment` einer Rechnungsdatei gleichzeitig mit `confirmInvoices`. Entweder hängt die Datei am Eintrag und ihr Objekt existiert, oder `confirmInvoices` gibt `files` und legt nichts an. 20 Wiederholungen.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/invoices/confirm.test.ts` → FAIL

- [ ] **Step 3: Implement**
  - Prüfen vor der Transaktion (Reihenfolge wie Design 8.6):
    - `invoiceOccasion`;
    - `compileFor` mit Auslöser `invoice`, `unsubscribe false`; Problem → `template`;
    - Werte mit den Hilfen aus `limits.ts` und den von der Vorlage genutzten Schlüsseln (`mail.slots`);
    - `invoiceRecipients`;
    - freie Dateien des Anlasses (`freeAttachments`) mit `createdByUserId = actor.userId`;
    - Graph-Größe je Rechnung mit `mailTooLargeForGraph`;
    - Nummern, Start.
  - Gibt es zum `requestId` schon eine Welle (`waveOfRequest`):
    - Tragen ihre Einträge genau die angefragten Datei-IDs (Mengengleichheit über alle Einträge), ist sie die Antwort mit `existing: true`;
    - sonst `stale`.
  - Transaktion:
    - `holdOccasion` (`for share`, Version);
    - Welle einfügen (`on conflict do nothing` auf `request_id`; Konflikt → wie oben `existing` oder `stale`);
    - Dateien `for update` sperren und nur freie eigene Dateien des Anlasses nehmen (fehlt eine → Abbruch mit `files`);
    - `insertWaveEntries` mit einer `PlannedMail` je Rechnung (`address` = Rechnungsadresse, ein Kontakt);
    - pro Eintrag `invoice_entries` und `update attachments set wave_id, entry_id`;
    - `wave.created`.
  - Die gespeicherte kompilierte Fassung ist die aus `compileTemplate` (deutsch, ohne Abmeldelink).

- [ ] **Step 4: Run tests to verify they pass** – auch `TEST_POSTGRES_URL=… vp test run apps/web/src/server/invoices` → PASS

- [ ] **Step 5: Commit**: `feat(invoices): confirm invoices as a wave`

---

### Task 8: Preparer und Testmail für Rechnungen

**Files:**
- Modify: `apps/web/src/server/waves/preparer.ts` (`WaveSetup.wave.trigger`, `prepareInvoice`, `entryFiles`).
- Modify: `apps/web/src/server/waves/test-mail.ts`, `test-mail-content.ts` (`TestMailInput.invoice`).
- Modify: `apps/web/src/components/sending/overview-texts.ts` und `de.ts`/`en.ts` (`outbox.code.invoiceGone`).
- Test: `preparer.test.ts` (neuer `describe('invoice entries')`), `test-mail.test.ts`, `overview-texts.test.ts` (läuft unverändert mit).

**Interfaces:**
- Consumes: `invoiceRecipients` (Task 6), `invoiceValues` (Task 2), `invoice_entries` und `attachments.entry_id` (Task 4, 7).
- Produces:

```ts
// server/waves/test-mail.ts
type TestMailInput = Readonly<{ occasionId: string; contactId: string; attachmentIds: readonly string[]; invoice?: InvoiceValuesInput }>
// Rechnungs-Anlass: invoice Pflicht (sonst OccasionInvalidError('trigger')), contactId muss ein Partner sein, Werte = previewValues + invoiceValues
```

- [ ] **Step 1: Write the failing tests** (Einträge über `confirmInvoices` aus Task 7 anlegen)
  - Die Mail geht an die Rechnungs-E-Mail und enthält `Rechnung RE-1` im Betreff, `1.234,56 €` und den Satz. Anhänge sind genau die Dateien des Eintrags in Hochlade-Reihenfolge. `listUnsubscribe` ist `null`.
  - Zwei Einträge einer Welle bekommen jeweils nur ihre eigenen Dateien.
  - Nach dem Bestätigen geändert:
    - Rechnungs-E-Mail gelöscht → Mail an die normale Adresse;
    - Rechnungs-E-Mail geändert → an die neue;
    - Partner gelöscht → `skip` `deleted`;
    - Sperre → `suppressed`;
    - beide Adressen leer → `noEmail`;
    - Markierung der Rechnungsadresse → `invalidEmail`;
    - Markierung nur der normalen Adresse bei gesetzter Rechnungs-E-Mail → Mail geht;
    - Widerspruch für Bereich und Anlass → Mail geht.
  - Objekt einer Datei im Speicher gelöscht → `fail` `attachmentMissing`.
  - `invoice_entries`-Zeile gelöscht → `fail` `invoiceGone`.
  - Zweimal vorbereitet → Byte-gleiche Mail (Betreff, HTML, Text, Anhänge).
  - Ein Eintrag einer manuellen Welle im selben Lauf bleibt unverändert (bestehende Tests grün).
  - Testmail:
    - Im Rechnungs-Anlass mit `invoice` geht sie an die eigene Adresse mit `[Test] Rechnung RE-1` und den Dateien.
    - Ohne `invoice` → `OccasionInvalidError('trigger')`.
    - Mit einem Mitglied als `contactId` → `ContactNotFoundError`.
    - Sie zählt in `test_mail_claims`.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/waves` → FAIL

- [ ] **Step 3: Implement**
  - `prepareWith` verzweigt bei `setup.wave.trigger === 'invoice'` zu `prepareInvoice(setup, db, entry, ctx)`:
    - Zeile lesen;
    - ersten aufgezeichneten Kontakt lesen (`recordedContacts`);
    - `invoiceRecipients` für ihn: fehlt → `deleted`, `block` → Skip mit dem Code;
    - `entryFiles(db, entry.id, ctx.storage)` (wie `loadFiles`, Bedingung `entry_id = entry.id`);
    - `valuesOf(setup, contact, invoiceValues(row))`, `fillMail`;
    - `outgoingMail` mit `address`, `link: null`.
  - `loadSetup` liest den Auslöser über einen Join auf `occasions` (Welle ohne Anlass → `manual`).

- [ ] **Step 4: Run tests to verify they pass** → PASS

- [ ] **Step 5: Commit**: `feat(invoices): send invoice mails and test mails`

---

### Task 9: Rechnungsablauf (Route, Funktionen, Oberfläche)

**Files:**
- Create: `apps/web/src/server/invoices/flow-page.ts`, `apps/web/src/functions/invoices.ts`.
- Create: `apps/web/src/routes/occasions/$occasionId_.invoices.tsx`.
- Create: `apps/web/src/components/invoices/invoice-draft.ts`, `invoice-flow.tsx`, `file-drop.tsx`, `invoice-card.tsx`, `partner-picker.tsx`, `create-partner-dialog.tsx`, `invoice-values-fields.tsx`, `invoice-preview.tsx`, `confirm-invoices-dialog.tsx`, `invoice-messages.ts`.
- Modify: `apps/web/src/components/contacts/partner-form.tsx` (Felder für den Dialog wiederverwendbar), `apps/web/src/i18n/de.ts`, `en.ts`.
- Test: `invoice-draft.test.ts`, `invoice-messages.test.ts`, `flow-page.test.ts`.

**Interfaces:**
- Consumes: alles aus Task 2–8; `useCompiledPreview` (`unsubscribe: 'without'`), `scheduledInstant`, `ScheduleField`, `settle`, `PostForm`, `SubmitButton`, `uploadAttachment`/`removeAttachment` (`functions/waves.ts`), `submitPartner`.
- Produces:

```ts
// server/invoices/flow-page.ts
export interface InvoiceFlowPage {
  readonly occasion: Readonly<{ id: string; name: string; areaId: string; documentType: DocumentType }>
  readonly requestId: string
  readonly template: SendFlowTemplate                  // Quelle für useCompiledPreview, wie loadSendFlowPage
  readonly problem: TemplateProblem | null             // beim Öffnen sichtbar (Design 6.1)
  readonly requiredKeys: readonly string[]             // genutzte invoice.*-Schlüssel ohne invoice.note
  readonly ownFreeFiles: number                        // freie Dateien des Benutzers in diesem Anlass (Hinweis „Verwerfen“)
  readonly mayCreatePartner: boolean                   // canManage.partner
  readonly senderProvider: 'graph' | 'resend'
}
export async function loadInvoiceFlowPage(db: Db, actor: Principal, occasionId: string, env: Env, now: Date): Promise<InvoiceFlowPage>
// components/invoices/invoice-draft.ts (rein)
export interface InvoiceDraft {
  readonly key: string; readonly files: PairedFiles; readonly reading: FileReading | 'pending' | null
  readonly partner: PartnerChoice | null; readonly suggestions: readonly PartnerSuggestion[]
  readonly values: InvoiceValuesInput; readonly fromFile: Partial<InvoiceValuesInput>   // gelesene Werte zum Vergleich
  readonly sentAt: string | null                                                        // „schon verschickt“
}
export type DraftWarning = { kind: 'buyerEmail' } | { kind: 'changed'; key: keyof InvoiceValuesInput; fromFile: string } | { kind: 'sent'; at: string }
export type DraftBlock = { kind: 'otherDocumentType' } | { kind: 'recipient'; block: InvoiceBlock } | { kind: 'missing'; keys: readonly string[] } | { kind: 'invalid'; keys: readonly string[] } | { kind: 'noPartner' } | { kind: 'duplicateNumber' }
export function draftsFromFiles(previous: readonly InvoiceDraft[], files: readonly DroppedFile[]): InvoiceDraft[]  // pairFiles, behält Stand bestehender Rechnungen
export function applyReading(draft: InvoiceDraft, reading: FileReading, documentType: DocumentType): InvoiceDraft  // Werte vorbelegen; Gutschrift unsignedAmount
export function warningsOf(draft: InvoiceDraft): DraftWarning[]
export function blocksOf(drafts: readonly InvoiceDraft[], index: number, ctx: Readonly<{ documentType: DocumentType; requiredKeys: readonly string[] }>): DraftBlock[]
export function confirmationOf(drafts: readonly InvoiceDraft[]): readonly InvoiceItem[] | null   // null, solange eine Rechnung blockiert ist
```

- [ ] **Step 1: Write the failing tests**
  - `draftsFromFiles` bildet aus `[a.pdf, a.xml]` eine Rechnung. Eine später abgelegte `b.pdf` hängt eine zweite an, ohne die Werte der ersten zu verlieren. Mehr als `MAX_INVOICES_PER_RUN` Rechnungen werden nicht angelegt (die Komponente zeigt den Hinweis).
  - `applyReading`:
    - Gutschrift mit `payable: '-50.00'` im Gutschrift-Anlass → `values.amount === '50.00'`.
    - Dieselbe im Rechnungs-Anlass → Block `otherDocumentType`.
    - Fehlende Währung → `EUR`.
  - `warningsOf`:
    - Betrag gegenüber der Datei geändert → `changed` mit `fromFile: '1234.56'`.
    - Käufer-E-Mail keiner Adresse des Partners gleich → `buyerEmail`.
    - `sentAt` gesetzt → `sent`.
  - `blocksOf`:
    - fehlende Pflichtwerte nach `requiredKeys` (Nummer immer);
    - ungültiger Betrag;
    - Partner mit `block` → `recipient`;
    - zwei Rechnungen mit derselben Nummer → bei beiden `duplicateNumber`.
  - `confirmationOf` ist `null`, solange eine blockiert ist. Sonst trägt es pro Rechnung die IDs ihrer PDF und XML.
  - `loadInvoiceFlowPage`:
    - zeigt `problem: 'occasionValues'` für eine Vorlage mit `{{occasion.date}}`;
    - zählt `ownFreeFiles` nur des Benutzers;
    - lehnt einen manuellen Anlass mit Not-found ab;
    - `requiredKeys` der Startvorlage „Rechnung“ = `['invoice.amount', 'invoice.date', 'invoice.dueDate', 'invoice.number']`.
  - `invoice-messages`: jede `InvoiceRefusal` und jeder `DraftBlock` hat einen Text in beiden Sprachen.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/components/invoices apps/web/src/server/invoices/flow-page.test.ts` → FAIL

- [ ] **Step 3: Implement**
  - Server-Funktionen mit zod:
    - IDs als UUID bzw. Medien-ID;
    - Werte nach `limits.ts`;
    - `notBefore` als ISO-Zeitpunkt oder null;
    - höchstens `MAX_INVOICES_PER_RUN` Rechnungen.
  - `confirmInvoices` stößt bei „sofort“ `kickRun` an wie `confirmWave` und gibt `FlowWave` oder die Ablehnung zurück.
  - `checkInvoiceNumbers` ruft `sentInvoiceNumbers`.
  - `discardOwnInvoiceFiles` entfernt alle freien eigenen Dateien des Anlasses über `removeAttachment`.
  - Die Route gibt Not-found ohne `send`, für gelöschte, archivierte und Nicht-Rechnungs-Anlässe. `pageHead(context, 'invoices.title')`.
  - Oberfläche (ein Bildschirm, Design 8):
    - Ablagefläche über React Aria `DropZone` und `FileTrigger`, `.pdf,.xml`; jede Datei sofort hochladen und auslesen (`readInvoiceFile` mit `new DOMParser()`).
    - Pro Rechnung ein `section` mit Überschrift „Rechnung 1“ und dem Dateinamen:
      - Status des Auslesens;
      - Vorschläge mit „Bestätigen“, Suche, „Partner anlegen“ (Dialog mit Firma/Name und Käufer-E-Mail vorbelegt) oder der Hinweis ohne Recht;
      - bei einem gewählten Partner, dessen E-Mail nicht der Käufer-E-Mail gleicht, mit `mayCreatePartner` „Als Rechnungs-E-Mail eintragen“: Der Partnerdialog öffnet mit dieser Rechnungs-E-Mail und speichert über `submitPartner` mit der Version des Partners;
      - bestätigter Partner mit Rechnungsadresse;
      - Werte und „Persönlicher Satz (optional)“;
      - Warnungen und Blöcke als Text an der Rechnung;
      - „XML zuordnen“ / „PDF zuordnen“.
    - Darunter: Vorschau der gewählten Rechnung mit Anhangsnamen und „Testmail an mich“, Versandzeitpunkt (`ScheduleField`), „Bestätigen …“ öffnet den Dialog „N Rechnungen an N Partner“ mit Liste und Warnungen (geänderte Werte mit beiden Fassungen), „Alles verwerfen“.
    - Änderungen der Zahl und der Warnungen in einer Live-Region.
    - Nach dem Bestätigen `navigate` zur Seite des Anlasses mit `waveNotice` im History-State.
  - Texte in `de.ts`/`en.ts`, darunter die aus Design 6.1 („Das ist eine Gutschrift. Verschicke sie über einen Anlass für Gutschriften.“), 6.4, 8.2 („Keine XRechnung gefunden“, „Datei nicht lesbar“) und 8.6 (`stale`).

- [ ] **Step 4: Run tests to verify they pass** – wie Step 2 → PASS; `vp check` 0/0

- [ ] **Step 5: Commit**: `feat(invoices): add the invoice flow`

---

### Task 10: Versandübersicht, E2E `invoices`, Doku, Changeset

**Files:**
- Modify: `apps/web/src/server/waves/overview.ts` (`invoiceNumber`), `apps/web/src/components/sending/entry-table.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`.
- Modify: `apps/web/playwright.config.ts` (Projekt `invoices`), Create: `apps/web/e2e/invoices.e2e.ts`.
- Modify: `README.md`, `AGENTS.md`, `CONTRIBUTING.md`.
- Create: `.changeset/<name>.md` (`web: minor`).
- Test: `overview.test.ts`.

**Interfaces:**
- Consumes: alles aus 6a; `messagesTo`, `messageDetails` (`e2e/helpers/mailpit.ts`), `newUserContext(…, 'eva')`, `runTick`, `expectNoA11yViolations`, `cspViolationsReported`.

- [ ] **Step 1: Write the failing tests**
  - `listEntries` einer Rechnungswelle gibt `invoiceNumber: 'RE-1'`, einer manuellen Welle `null`; der Betrag steht nirgends in der Antwort.
  - `invoices.e2e.ts` (Alex Admin in „Finanzen“, Graph-Absender aus `sending`, Entscheidung 16):
    1. Alex auf `send` in „Finanzen“ heben, den Absender für „Finanzen“ freigeben, Vorlagen aus „Rechnung“ und „Gutschrift“ speichern, Anlässe „Rechnungen“ und „Gutschriften“ anlegen.
    2. Dem Partner aus `contacts` eine Rechnungs-E-Mail `buchhaltung@partner.example` geben.
    3. `buildZugferdPdf(ciiInvoiceXml({ buyerId: <Kundennummer>, payable: '1234.56' }), { compress: true })` als Datei ablegen.
    4. Werte (`RE-2027-0042`, `1.234,56`) und der Vorschlag erscheinen; bestätigen.
    5. Satz „Vielen Dank für eure Unterstützung beim Sommerfest!“, Testmail, Bestätigen, `runTick`.
    6. In Mailpit genau eine Mail an `buchhaltung@partner.example` mit PDF-Anhang, ohne `List-Unsubscribe`, mit `1.234,56` und dem Satz.
    - Zweiter Test: `rechnung-7.pdf` und `rechnung-7.xml` werden eine Rechnung mit zwei Anhängen (Werte aus der XML).
    - Dritter Test: Eine XML mit unbekannter Kundennummer und Käufer-E-Mail zeigt keinen Vorschlag. „Partner anlegen“ legt ihn an, und die Rechnung lässt sich bestätigen.
    - Vierter Test: Eine Gutschrift-XML im Anlass „Rechnungen“ zeigt die Ablehnung und lässt sich nicht bestätigen. Im Anlass „Gutschriften“ zeigt sie den Betrag ohne Minus.
    - axe auf Ablauf, Dialogen und Seite; keine CSP-Verletzung beim Laden von `unpdf`.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/waves/overview.test.ts` → FAIL; `vp run --filter web e2e -- --project invoices` → FAIL

- [ ] **Step 3: Implement**
  - Übersicht nach Entscheidung 15.
  - Projekt `invoices` mit `dependencies: ['automatic']`, `testMatch: 'invoices.e2e.ts'`.
  - Doku:
    - `AGENTS.md`: Glossar, Abschnitte „Invoices“ (Auslöser, Ablauf, Preparer, `invoice_entries`, Rechnungsadresse, Widerspruch hält nicht auf), `attachments.entry_id` und XML, Heavy-Libraries mit `unpdf`, `group-slots.ts`, E2E-Projekt `invoices`.
    - `README.md`: Funktionen, CI-Bundle-Check.
    - `CONTRIBUTING.md`: E2E-Projekte.
  - Changeset: `Add invoices and credit notes: read XRechnung and ZUGFeRD in the browser, suggest the partner, send to the invoice e-mail.`

- [ ] **Step 4: Run tests to verify they pass** – `vp check`, `vp test` (auch mit `TEST_POSTGRES_URL` und `TEST_S3_URL`), `vp run --filter web e2e` → alle grün

- [ ] **Step 5: Commit**: `feat(invoices): show invoice numbers and add e2e`; danach PR über `commit-and-pr` (Titel `feat(invoices): add invoices and credit notes`, `Closes #26`, Labels, Auto-fix an).

---

# Teil 6b – Termine (`feat/events`, Issue #27)

### Task 11: Termin, Formate und `.ics`

**Files:**
- Create: `apps/web/src/server/events/event.ts`, `ics.ts`.
- Test: `event.test.ts`, `ics.test.ts`.

**Interfaces:**
- Consumes: `clubInstant` (`server/date-rules/clock.ts`), `longGermanDate` (Task 2).
- Produces:

```ts
// server/events/event.ts
export const MAX_EVENT_TEXT_LENGTH = 200, MAX_EVENT_YEARS_AHEAD = 2
export interface WaveEvent { readonly title: string; readonly location: string; readonly allDay: boolean; readonly start: string; readonly end: string; readonly ics: boolean } // start/end 'YYYY-MM-DDTHH:MM' (Uhr des Vereins) oder 'YYYY-MM-DD' (ganztägig, end = letzter Tag)
export type EventProblem = 'title' | 'location' | 'start' | 'end' | 'range'
export function checkEvent(input: Readonly<WaveEvent>, today: string): { ok: true; event: WaveEvent } | { ok: false; problem: EventProblem } // trim, Längen, Format, Ende nach Beginn, Beginn ≤ heute + 2 Jahre
export const EVENT_KEYS = { title: 'event.title', location: 'event.location', start: 'event.start', end: 'event.end' } as const
export const SAMPLE_EVENT: WaveEvent  // 'Sommerfest', 'Vereinsheim, Am Sportplatz 1', 2027-06-12T18:00 bis 2027-06-12T23:00, ics true
export function eventValues(event: Readonly<WaveEvent>): Map<string, string>
// server/events/ics.ts
export const ICS_CONTENT_TYPE = 'text/calendar; charset=utf-8; method=PUBLISH'
export function icsOf(event: Readonly<WaveEvent>, meta: Readonly<{ waveId: string; host: string; stamp: Date }>): string
export function icsFileName(title: string): string   // bereinigt, höchstens 100 Zeichen, '.ics'; leer → 'termin.ics'
```

- [ ] **Step 1: Write the failing tests**
  - `eventValues` mit Uhrzeit: `event.start === 'Samstag, 12. Juni 2027, 18:00 Uhr'`.
  - Ganztägig `2027-06-12` bis `2027-06-13`: `event.start === 'Samstag, 12. Juni 2027'`, `event.end === 'Sonntag, 13. Juni 2027'`. Eintägig: `end` = `start`.
  - `checkEvent` lehnt ab:
    - Titel leer oder mit 201 Zeichen (`title`);
    - Ende vor Beginn (`end`), ganztägig Ende = Beginn ist gültig;
    - Beginn mehr als zwei Jahre nach `today` (`range`);
    - `'2027-02-30T10:00'` (`start`).
  - `icsOf` enthält:
    - CRLF-Zeilen `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//Vereinsbote//DE`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`, `BEGIN:VEVENT`;
    - `UID:<waveId>@verein.test`, `DTSTAMP:20270501T080000Z`;
    - `DTSTART:20270612T160000Z` und `DTEND:20270612T210000Z` (Sommerzeit);
    - im Winter `DTSTART:20271212T170000Z`;
    - ganztägig `DTSTART;VALUE=DATE:20270612` und `DTEND;VALUE=DATE:20270614` (exklusiv);
    - `SUMMARY`, `LOCATION`, kein `ORGANIZER`, kein `ATTENDEE`.
  - Am 28. März 2027 `02:30` gilt `compatible` → `DTSTART:20270328T013000Z`.
  - Maskierung: `Fest; Grill, Musik\Tanz` + Zeilenumbruch → `Fest\; Grill\, Musik\\Tanz\n`.
  - Faltung: Keine Zeile ist länger als 75 Oktette. Eine Zeile mit Umlauten wird nie mitten in einem UTF-8-Zeichen gefaltet. Fortsetzungen beginnen mit einem Leerzeichen.
  - Zweimal `icsOf` mit denselben Werten ist byte-gleich.
  - `icsFileName('Sommerfest / 2027')` → `'Sommerfest 2027.ics'`.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/server/events` → FAIL

- [ ] **Step 3: Implement**
  - Datumsrechnung über `@internationalized/date` (`parseDate`, `parseDateTime`, `.add`), nie über `Date` mit Ortszeit.
  - Wochentag mit `Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'UTC' })`.
  - UTC-Zeitpunkte über `clubInstant(day, time)`.

- [ ] **Step 4: Run tests to verify they pass** → PASS

- [ ] **Step 5: Commit**: `feat(events): add event values and ics`

---

### Task 12: Termin in Welle, Kompilieren, Preparer und Testmail

**Files:**
- Modify: `apps/web/src/server/db/schema/waves.ts` (`event jsonb null`), Migration.
- Modify: `apps/web/src/mail/placeholders/registry.ts` (Gruppe `event`), `apps/web/src/mail/render/compile.ts` (`CompileOptions.fixed`), `group-slots.ts` (`'event'`).
- Modify: `apps/web/src/server/templates/editor-placeholders.ts`, `apps/web/src/components/editor/preview-source.ts` (`SAMPLE_EVENT`).
- Modify: `apps/web/src/server/waves/compile-template.ts` (`CompileSettings.event`, Probleme `eventValues`, `eventMissing`), `waves.ts` (`WaveSummaryInput.event`, Speichern, Graph-Größe mit `.ics`), `preparer.ts` (`.ics` anhängen), `test-mail.ts`/`test-mail-content.ts` (`TestMailInput.event`).
- Modify: `apps/web/src/server/occasions/occasions.ts` (`assertTemplateFits`: `eventValues` für Datumsregel und Rechnung), `apps/web/src/server/sending/transport.ts` (`AttachmentType` + `typeof ICS_CONTENT_TYPE`).
- Modify: `apps/web/src/mail/starters/invitation.ts` (`{{event.title}}`, `{{event.start}}`, `{{event.location}}` statt eckiger Klammern), `apps/web/src/i18n/de.ts`, `en.ts` (Beschriftungen „Termin: Titel/Ort/Beginn/Ende“, Gruppe „Termin“).
- Test: `compile.test.ts`, `compile-template.test.ts`, `waves.test.ts`, `preparer.test.ts`, `test-mail.test.ts`, `occasions.test.ts`, `editor-placeholders.test.ts`, `render.snapshot.test.tsx`, `starters.test.ts`.

**Interfaces:**
- Consumes: `WaveEvent`, `checkEvent`, `eventValues`, `icsOf`, `icsFileName`, `ICS_CONTENT_TYPE` (Task 11).
- Produces:

```ts
// mail/render/compile.ts
interface CompileOptions { readonly unsubscribe: boolean; readonly fixed?: ReadonlyMap<string, string> } // Schlüssel in fixed werden wie CD-Werte eingesetzt (stripMarkers), sonst Slots
// server/waves/compile-template.ts
interface CompileSettings { readonly trigger: OccasionTrigger; readonly unsubscribe: boolean; readonly event: WaveEvent | null }
type TemplateProblem = … | 'eventValues' | 'eventMissing'
// server/waves/waves.ts
interface WaveSummaryInput { /* … */ readonly event: WaveEvent | null }  // geprüft mit checkEvent; Problem → refused 'event'
type WaveRefusal = WaveProblem | 'graphTooLarge' | 'scheduleOutOfRange' | 'event'
// server/waves/test-mail.ts
type TestMailInput = Readonly<{ …; event?: WaveEvent }>
```

- [ ] **Step 1: Write the failing tests**
  - `compileMail` mit `fixed` = `eventValues(SAMPLE_EVENT)` setzt den Titel ins HTML. Die kompilierte Fassung hat keinen Slot `event.*`. Ein Titel mit `U+E000` verliert ihn. `<b>` wird maskiert.
  - Ohne `fixed` bleiben `event.*` Slots.
  - `compileTemplate`:
    - manuell, Vorlage mit `{{event.start}}`, `event: null` → `eventMissing`;
    - mit Termin kein Problem;
    - Datumsregel oder Rechnung mit `event.*` → `eventValues`.
  - Speichern eines Anlasses mit Datumsregel oder Rechnung und einer Vorlage mit `{{event.title}}`: `OccasionInvalidError('eventValues')`. Ein manueller Anlass speichert sie.
  - `confirmWave`:
    - mit Termin speichert `waves.event` und die kompilierte Fassung mit den Werten;
    - Vorlage mit `event.*` ohne Termin → `refused: 'eventMissing'`;
    - ungültiger Termin → `refused: 'event'`;
    - nichts geschrieben.
  - Preparer:
    - `event.ics = true` → jede Mail hat als letzten Anhang `{ filename: 'Sommerfest.ics', contentType: ICS_CONTENT_TYPE }` mit `UID:<waveId>@<host von APP_URL>`, `DTSTAMP` aus `waves.created_at`;
    - zwei Vorbereitungen byte-gleich;
    - `ics = false` → kein Anhang.
  - Graph-Größe zählt die `.ics` (Probe mit Anhang der echten Länge).
  - Testmail mit `event` zeigt den Termin und trägt die `.ics`.
  - Editor: Gruppe `event` mit Beispielwerten; nie in globalen Layouts.
  - Startvorlage „Einladung“ besteht die Speicherprüfungen. Snapshot „Einladung“ mit `SAMPLE_EVENT` (bewusste Änderung, Diff lesen).

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/mail apps/web/src/server` → FAIL

- [ ] **Step 3: Implement**
  - `resolverFor` nimmt `fixed` vor `brandValues`.
  - `missingBrandKeys` bleibt bei `brand.*`.
  - `summarizeWave` meldet `eventMissing` als Problem, damit der Ablauf es vor dem Dialog zeigt.
  - `loadSetup` liest `waves.event` und `waves.created_at`.

- [ ] **Step 4: Run tests to verify they pass** → PASS

- [ ] **Step 5: Commit**: `feat(events): add event placeholders and ics to waves`

---

### Task 13: Termin-Abschnitt im Ablauf, Übersicht, E2E, Doku, Changeset

**Files:**
- Create: `apps/web/src/components/sending/event-section.tsx`, `event-input.ts`.
- Modify: `apps/web/src/components/sending/attachment-step.tsx`, `send-flow.tsx`, `preview-step.tsx`, `confirm-dialog.tsx`, `apps/web/src/components/preview/use-compiled-preview.ts` (Option `fixed`, an `compileMail` durchgereicht), `apps/web/src/functions/waves.ts` (zod für `event`), `apps/web/src/server/waves/overview.ts` (`eventTitle`), `apps/web/src/components/sending/wave-table.tsx`, `apps/web/src/i18n/de.ts`, `en.ts`.
- Modify: `apps/web/e2e/templates.e2e.ts` (Betreff der Startvorlage), `apps/web/e2e/sending.e2e.ts` (Termin bei Wellen aus „Sommerfest“, neuer Test mit `.ics`).
- Modify: `README.md`, `AGENTS.md`, `CONTRIBUTING.md`; Create: `.changeset/<name>.md` (`web: minor`).
- Test: `event-input.test.ts`, `overview.test.ts`.

**Interfaces:**
- Consumes: `WaveEvent`, `checkEvent`, `MAX_EVENT_TEXT_LENGTH` (Task 11); `WaveSummaryInput.event`, `TestMailInput.event` (Task 12); `useCompiledPreview` mit `fixed`.
- Produces:

```ts
// components/sending/event-input.ts (rein)
export interface EventDraft { readonly used: boolean; readonly title: string; readonly location: string; readonly allDay: boolean; readonly start: CalendarDateTime | CalendarDate | null; readonly end: CalendarDateTime | CalendarDate | null; readonly ics: boolean }
export function eventOf(draft: EventDraft, today: string): { event: WaveEvent | null } | { problem: EventProblem }  // used false → null
export function eventRequired(mail: CompiledMail | null): boolean   // usesGroupValues(mail, 'event')
```

- [ ] **Step 1: Write the failing tests**
  - `eventOf` mit `used: false` → `{ event: null }`.
  - Ganztägig mit `CalendarDate`-Werten → `start: '2027-06-12'`.
  - Mit Uhrzeit → `'2027-06-12T18:00'`.
  - Ende vor Beginn → `problem: 'end'`.
  - `ics: true` ohne Termin ist nicht möglich (Kontrollkästchen nur mit `used`).
  - `listWaves` gibt `eventTitle: 'Sommerfest'` für eine Welle mit Termin, sonst `null`.
  - E2E (`sending`):
    - Die bestehenden Wellen aus „Sommerfest“ bekommen einen Termin (die Kopie stammt aus der neuen Startvorlage).
    - Neuer Test: Einladung mit Termin „Herbstfest“, Ort, Beginn, Ende, „Kalendereintrag (.ics) anhängen“. In Mailpit nennt der Text „Herbstfest“ und den Beginn in langer Form; der Anhang ist eine `.ics` mit `SUMMARY:Herbstfest` und `METHOD:PUBLISH`.
    - Ohne Termin bei einer Vorlage mit `event.*` zeigt der Ablauf den Hinweis und bestätigt nicht.
    - axe auf dem Abschnitt.

- [ ] **Step 2: Run tests to verify they fail** – `vp test run apps/web/src/components/sending apps/web/src/server/waves/overview.test.ts` → FAIL; `vp run --filter web e2e -- --project sending` → FAIL

- [ ] **Step 3: Implement**
  - Abschnitt „Termin“ im Schritt „Anhänge“:
    - Kontrollkästchen „Termin angeben“ (Pflicht und vorgewählt, wenn `eventRequired`);
    - Titel, Ort, „ganztägig“, Beginn und Ende als React Aria `DatePicker` mit `granularity` `minute` bzw. `day`;
    - „Kalendereintrag (.ics) anhängen“;
    - Fehler am Feld.
  - Vorschau und Testmail nutzen den Termin. Der Bestätigungsdialog nennt ihn. Die Versandübersicht zeigt den Titel.
  - Doku:
    - `AGENTS.md`: Termin pro Welle, `fixed`, `.ics`-Regeln, Startvorlage „Einladung“ mit `event.*`;
    - `README.md` und `CONTRIBUTING.md` nachziehen.
  - Changeset: `Add event details per wave as placeholders and an optional calendar attachment (.ics).`

- [ ] **Step 4: Run tests to verify they pass** – `vp check`, `vp test` (mit `TEST_POSTGRES_URL` und `TEST_S3_URL`), `vp run --filter web e2e` → alle grün

- [ ] **Step 5: Commit**: `feat(events): add the event section to the send flow`; danach PR über `commit-and-pr` (Titel `feat(events): add event placeholders and calendar attachment`, `Closes #27`, Labels, Auto-fix an). Nach dem Final Review: `docker compose -f docker/compose.dev.yml down` (ohne `-v`).
