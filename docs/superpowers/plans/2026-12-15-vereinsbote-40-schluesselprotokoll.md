# Protokoll der Schlüsselwechsel: Umsetzungsplan

> **Für die Ausführung:** `superpowers:executing-plans` (alles in dieser Sitzung) oder `superpowers:subagent-driven-development`. Die Schritte nutzen Kontrollkästchen (`- [ ]`).

**Ziel:** Ein Abmeldelink, eine Beschwerde und ein Rückläufer aus einer Mail vor einem Schlüsselwechsel treffen den Kontakt unter seinem heutigen Schlüssel (Issue #40).

**Ansatz:** Eine Tabelle `contact_key_changes` am Kontakt (`on delete cascade`) hält den alten Schlüssel; `followKeyChanges` löst einen Schlüssel über den heutigen Schlüssel dieser Kontakte auf, in `unsubscribe`, `recordComplaint` und `markContacts`.

**Technik:** Drizzle (PostgreSQL, PGlite in den Tests), Vite+ (`vp test`, `vp check`).

**Spec:** `docs/superpowers/specs/2026-12-15-vereinsbote-40-schluesselprotokoll-design.md`

## Globale Vorgaben

- Alles, was Code ist, auf Englisch; Texte der Doku in `docs/superpowers` auf Deutsch.
- Importe in `apps/web/src` mit `@/`. Keine Geheimnisse, Adressen oder Schlüssel in Logs oder Fehlern.
- Kontakte verlassen den Server nur über `loadContactAccess`; hier unberührt.
- Eine Migration läuft beim Deploy und muss mit älteren Daten zurechtkommen: nur additiv.
- Mail-Code (`apps/web/src/mail/**`) bleibt unberührt.
- TDD: zuerst der rote Test, gesehen. Testdaten erfunden (`example.org`).
- Ein Changeset (`patch`, Englisch). `README.md`, `AGENTS.md`, `CONTRIBUTING.md` bleiben unverändert (keine neue Konvention).
- Commit mit dem Skill `commit-and-pr` über GitButler; `Closes #40` im PR-Text.

## Review Focus

1. **Alter Schlüssel ohne Halter:** Nach einem Wechsel ohne Kopie hält kein Kontakt den Schlüssel des Links. Der Link trägt ihn trotzdem aus (nie weniger Widersprüche als heute) und zusätzlich den neuen. Test in Task 3.
2. **Mehrere Wechsel, Zyklus:** a nach b nach c und a nach b nach a liefern den heutigen Schlüssel genau einmal. Test in Task 1.
3. **Zwei Halter (Kopie):** Zwei Partner an einer Adresse, einer bekommt eine Nummer: Der alte Link trägt beide aus. Test in Task 3.
4. **Gelöschter Kontakt:** Das Protokoll geht mit ihm; der Link wirkt wie bisher und wirft nichts. Tests in Task 1 und 3.
5. **Schon abgemeldet:** Hat der neue Schlüssel den Widerspruch schon, bleibt `undo` null („bereits abgemeldet“). Test in Task 3.

## Task 1: Tabelle, Migration und das Modul `key-changes`

**Files:**
- Modify: `apps/web/src/server/db/schema/contacts.ts` (Tabelle `contactKeyChanges`, mit der Beziehung zu `contacts`); generierte Migration in `apps/web/drizzle/` mit `vp run --filter web db:generate`
- Create: `apps/web/src/server/contacts/key-changes.ts`
- Test: `apps/web/src/server/contacts/key-changes.test.ts`

**Interfaces:**
- Produces:
  - `recordKeyChange(tx: Db, change: Readonly<{ contactId: string; kind: ContactKind; from: string; to: string }>): Promise<void>`: nichts bei `from === to`; schreibt eine Zeile, ein Wiederholen ändert nichts.
  - `followKeyChanges(tx: Db, keyed: readonly Readonly<{ kind: ContactKind; key: string }>[]): Promise<{ kind: ContactKind; key: string }[]>`: die übergebenen in ihrer Reihenfolge, danach die heutigen Schlüssel der Kontakte, deren Protokoll einen davon als `from_key` nennt, ohne Wiederholung; eine Abfrage je Art.

- [ ] **Step 1: Failing tests** in `key-changes.test.ts` (PGlite, `createTestDb`, `insertContact`): `recordKeyChange` schreibt eine Zeile und tut bei `from === to` nichts; Wiederholen ändert nichts; die Zeile verschwindet, wenn der Kontakt gelöscht wird; `followKeyChanges` liefert ohne Protokoll die Eingabe, liefert nach `a` → `b` für `a` auch den heutigen Schlüssel (`b`), nach `a` → `b` → `c` für `a` genau `c` einmal, nach `a` → `b` → `a` für `a` genau `a` einmal, trennt die Arten, nimmt beide Kontakte, wenn zwei den Schlüssel `a` im Protokoll haben, und fragt je Art einmal.
- [ ] **Step 2: Run** `vp test run apps/web/src/server/contacts/key-changes.test.ts`. Expected: FAIL (Modul fehlt).
- [ ] **Step 3: Implement** die Tabelle (Spalten und Schlüssel wie im Design, Abschnitt 4), `vp run --filter web db:generate` und beide Funktionen. Die heutigen Schlüssel über `join contacts` lesen.
- [ ] **Step 4: Run** den Test und `vp test run apps/web/src/server/db`. Expected: PASS (auch `bundled-migrations.test.ts`, `apply-migrations.test.ts`).

## Task 2: Wechsel eintragen (Formular und Import)

**Files:**
- Modify: `apps/web/src/server/contacts/partners.ts` (`updatePartner`), `apps/web/src/server/contacts/import/partners.ts` (`rekeyTakenOver`)
- Test: `apps/web/src/server/contacts/partners.test.ts`, `apps/web/src/server/contacts/import/partners.test.ts`

**Interfaces:**
- Consumes: `recordKeyChange` aus Task 1.

- [ ] **Step 1: Failing tests:** `updatePartner` trägt `email:<Adresse>` → `nr:<Nummer>` ein, wenn ein Partner eine Kundennummer bekommt, und ändert eine Adresse eines Partners ohne Nummer (`email:a` → `email:b`); ändert er nur den Namen, entsteht keine Zeile. Der Import trägt die Übernahme (Partner ohne Nummer bekommt seine Nummer) ein, ein Import ohne Wechsel nichts.
- [ ] **Step 2: Run** beide Dateien. Expected: FAIL (keine Zeile).
- [ ] **Step 3: Implement:** in `updatePartner` nach `followKey` (`stored.key`, `updated.key`, `contactId`); in `rekeyTakenOver` nach `rekeyContactKey` (`stored.id`, `stored.contactKey`, `to`).
- [ ] **Step 4: Run** beide Dateien. Expected: PASS.

## Task 3: Abmeldung löst den Schlüssel auf (Seite und One-Click)

**Files:**
- Modify: `apps/web/src/server/unsubscribe/unsubscribe.ts` (`unsubscribe`)
- Test: `apps/web/src/server/unsubscribe/unsubscribe.test.ts`, `apps/web/src/server/unsubscribe/one-click.test.ts`

**Interfaces:**
- Consumes: `followKeyChanges` aus Task 1.

- [ ] **Step 1: Failing tests (zuerst der aus dem Issue):** Ein Partner (`email:a`) bekommt die Nummer (`updatePartner`); ein Token mit `email:a` meldet ihn unter `nr:<Nummer>` ab (Widerspruch dort, `undo` gesetzt). Außerdem: ohne Halter des alten Schlüssels bleibt auch dessen Widerspruch (Review Focus 1); die Kopie meldet beide Partner ab (3); mehrere Wechsel (2); der gelöschte Kontakt, der Link wirkt wie bisher (4); hat `nr:<Nummer>` den Widerspruch schon und `email:a` auch, ist `undo` null (5); Rückgängig nimmt beide Widersprüche zurück; das Aktivitätsprotokoll hat einen Eintrag je ausgetragenem Schlüssel; der One-Click (`handleOneClick`) trifft den neuen Schlüssel.
- [ ] **Step 2: Run** beide Dateien. Expected: FAIL (kein Widerspruch unter dem neuen Schlüssel).
- [ ] **Step 3: Implement:** in der Transaktion von `unsubscribe` nach `lockKinds` und `lockTarget` die Kontakte des Tokens durch `followKeyChanges` ersetzen und mit der Liste `optOutAll` aufrufen. Der Rest bleibt.
- [ ] **Step 4: Run** beide Dateien und `vp test run apps/web/src/server/unsubscribe`. Expected: PASS.

## Task 4: Beschwerde und Rückläufer lösen den Schlüssel auf

**Files:**
- Modify: `apps/web/src/server/bounces/bounces.ts` (`optOutOfArea`, `markContacts`, `recordBounce`)
- Test: `apps/web/src/server/bounces/bounces.test.ts`

**Interfaces:**
- Consumes: `followKeyChanges` aus Task 1.

- [ ] **Step 1: Failing tests:** Eine Mail (Eintrag mit `wave_contacts` unter `email:a`), danach der Wechsel auf `nr:<Nummer>`: Eine Beschwerde trägt den Widerspruch des Bereichs unter dem neuen Schlüssel ein (und unter dem alten, wie bisher); ein harter Rückläufer markiert den neuen Schlüssel mit der Adresse der Mail und den alten; ein weicher ändert nichts; ohne Wechsel bleibt alles wie bisher.
- [ ] **Step 2: Run** `vp test run apps/web/src/server/bounces/bounces.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement:** `optOutOfArea` löst nach den Sperren auf; `markContacts` markiert je aufgelöstem Schlüssel; `recordBounce` nimmt vor `markContacts` die Sperren der Arten, in der Reihenfolge von `optOutOfArea` (die Funktion `kindsOf` und `lockImportState` stehen schon in der Datei).
- [ ] **Step 4: Run** die Datei und `vp test run apps/web/src/server/bounces`. Expected: PASS.

## Task 5: PostgreSQL-Test

**Files:**
- Create: `apps/web/src/server/contacts/key-changes.postgres.test.ts` (Aufbau wie `partners.postgres.test.ts`: eigene Datenbank, `TEST_POSTGRES_URL`, `waitForLockWaiters`)

- [ ] **Step 1: Test:** Eine Transaktion hält `lockImportState(tx, 'partner')`, ändert die Kundennummer eines Partners und trägt den Wechsel ein, ohne zu committen; `unsubscribe` mit dem alten Token startet und wartet (`waitForLockWaiters`); nach dem Commit trägt es den neuen Schlüssel aus. Dazu: ein Rückläufer wartet ebenso.
- [ ] **Step 2: Run** mit `docker compose -f docker/compose.dev.yml up -d` und `TEST_POSTGRES_URL` (README, `docs/agents/commands.md`): `vp test run apps/web/src/server/contacts/key-changes.postgres.test.ts`. Expected: PASS. Danach `docker compose -f docker/compose.dev.yml down` (ohne `-v`).

## Task 6: Doku, Vorlage, Changeset, Prüfung

**Files:**
- Modify: `docs/agents/unsubscribe-bounces.md` (Satz „the key chain … is a follow-up“ ersetzen, Auflösung und Grenzen), `docs/agents/contacts.md` (Zeile zu Sperren und Schlüsselwechsel), `docs/agents/privacy.md` (das Protokoll geht mit dem Kontakt), `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md` (Zeile „Offen bleibt der Abmeldelink …“ als erledigt; Nacharbeit #33), `packages/privacy/src/record-of-processing.ts` (Kategorie und Frist, Deutsch und Englisch), `packages/privacy/src/known-limits.ts` falls die Grenze „zwei Halter“ dort hingehört (Datum der Prüfung nachziehen), Handbuch `apps/docs/src/content/docs/handbook/contacts.md` und `en/handbook/contacts.md` (ein Satz: alte Abmeldelinks wirken nach einem Wechsel der Nummer oder Adresse weiter), `.changeset/keep-old-unsubscribe-links.md` (`'web': patch`)
- Test: `packages/privacy/src/index.test.ts` (Struktur beider Sprachen), `vp run --filter docs build`

- [ ] **Step 1:** Doku, Vorlage und Changeset schreiben (beide Sprachen im Gleichschritt).
- [ ] **Step 2:** `vp check` (0 Fehler, 0 Warnungen), `vp test`, `pnpm check:catalog`, `pnpm check:vite-plus`, `vp run --filter docs build`. Expected: alle grün.
- [ ] **Step 3:** E2E nur, wenn eine Seite berührt wurde (hier nicht): kein Lauf.
- [ ] **Step 4:** Commit und PR über den Skill `commit-and-pr`; Auto-fix einschalten; Status #40 auf „In review“.
