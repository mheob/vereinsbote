# Protokoll der Schlüsselwechsel: Design

Stand: 2026-12-15. Issue #40 („Keep unsubscribe links working after a contact key change“), Nacharbeit aus Teilplan 4 und 5, Entscheidung R22. Teil der Nacharbeit vor der Veröffentlichung (#33). Der Entwurf wurde am 2026-12-15 im Gespräch genehmigt.

## 1. Anlass

Ein Abmeldelink trägt Art und Schlüssel jedes Kontakts seiner Mail (`nr:<Nummer>` oder `email:<Adresse>`), versiegelt, ohne Ablauf. Ändert sich der Schlüssel eines Partners danach (er bekommt eine Kundennummer, eine neue Nummer oder eine neue Adresse), folgen Sperren, Widersprüche und Markierungen dem Wechsel (`rekeyContactKey`, `copyContactKey`), der Link nicht: Er trägt Widerspruch unter dem alten Schlüssel ein, den kein Kontakt mehr hat. Die Person bleibt im Verteiler, obwohl sie sich abgemeldet hat. Dasselbe gilt für die Schlüssel in `wave_contacts`, die ein Rückläufer (`markContacts`) und eine Beschwerde (`recordComplaint`) lesen.

## 2. Ziele, Nicht-Ziele

Ziele:

- Ein alter Link meldet den Kontakt unter seinem heutigen Schlüssel ab, auch nach mehreren Wechseln, auch über One-Click.
- Beschwerde und Rückläufer einer Mail aus der Zeit vor dem Wechsel treffen den heutigen Schlüssel.
- Rückgängig, Aktivitätsprotokoll und „Du bist bereits abgemeldet“ arbeiten mit den aufgelösten Schlüsseln.
- Nie weniger Widersprüche als heute: Der Schlüssel des Links wird weiter ausgetragen.

Nicht-Ziele:

- Kein Zeitpunkt im Token. Der Link bleibt so, wie er ist; alte Links öffnen weiter.
- Die Auskunft (Art. 15) behält ihre genannte Grenze („Mails vor einem Wechsel können fehlen“). Die bekannten Grenzen der App nennen zusätzlich, dass die Datei die früheren Nummern und Adressen aus dem Protokoll nicht listet.
- Mitglieder: Ihre Nummer ändert sich nie (der Import führt sie über die Nummer). Die Tabelle trägt die Art trotzdem, damit eine spätere Änderung nichts umbaut.

## 3. Ansätze

- **Freie Tabelle mit Frist** (der Wortlaut des Issues: ein Protokoll der Wechsel, nicht an den Kontakt gebunden). Braucht eine Aufbewahrungsfrist und eine Aufgabe im Aufräumlauf, eine Zeile im Verzeichnis der Verarbeitungstätigkeiten und eine Auflösung über mehrere Schritte (rekursive Abfrage mit Zyklen). Nach der Frist gilt ein alter Link wieder wie heute: eine Abmeldung läuft still ins Leere.
- **Protokoll am Kontakt (gewählt).** Jede Zeile gehört zu einem Kontakt (`contact_id`, `on delete cascade`) und nennt den alten Schlüssel. Aufgelöst wird über den heutigen Schlüssel des Kontakts, nicht über eine Kette: Mehrere Wechsel und Zyklen brauchen keine Rekursion. Die Zeilen leben genau so lange wie der Kontakt, also ohne Uhr; eine Abmeldung aus einer alten Mail geht nicht nach einer Frist verloren. Keine neue Aufgabe im Aufräumlauf.

## 4. Design

**Tabelle** `contact_key_changes` (`schema/contacts.ts`): `contact_id` (Fremdschlüssel auf `contacts`, `on delete cascade`), `kind`, `from_key`, `to_key`, `changed_at`; Primärschlüssel (`contact_id`, `from_key`, `to_key`); Index auf (`kind`, `from_key`). `to_key` ist der Schlüssel zum Zeitpunkt des Wechsels (das Protokoll); aufgelöst wird immer über den heutigen Schlüssel des Kontakts.

**Eintragen** (`contacts/key-changes.ts`, `recordKeyChange(tx, { contactId, kind, from, to })`; nichts bei `from === to`; ein Wiederholen ändert nichts). Aufgerufen an den zwei Stellen, an denen sich der Schlüssel eines Kontakts ändert:

- `updatePartner` (Formular), nach `followKey`.
- `rekeyTakenOver` (Import: ein Partner ohne Nummer bekommt seine Kundennummer).

Beide stehen schon in der Transaktion unter der Sperre `lockImportState('partner')`. Die Spalte `contact_key` ist erzeugt; jede neue Stelle, die `email` oder `customer_number` eines Partners ändert, muss `recordKeyChange` aufrufen. Ein Test pro Stelle sichert das ab.

**Auflösen** (`followKeyChanges(tx, keyed)`, `keyed` = Art und Schlüssel): liefert die übergebenen Kontakte in ihrer Reihenfolge, danach den heutigen Schlüssel jedes Kontakts, dessen Protokoll einen der Schlüssel als `from_key` nennt, ohne Wiederholung. Eine Abfrage je Art (ein Token nennt bis zu etwa 180 Nummern). Der übergebene Schlüssel bleibt immer dabei: Bei einer Kopie hält ihn ein anderer Partner noch, und ein Kontakt, der aus dem Bestand verschwand und zurückkommt, behält seinen Widerspruch wie bisher.

Aufgerufen:

- `unsubscribe` (Seite und One-Click enden beide dort): in der Transaktion nach `lockKinds` und `lockTarget`, vor `optOutAll`. Alles danach (`made`, `optOutIds`, Rückgängig-Wert, Aktivitätsprotokoll, „bereits abgemeldet“) arbeitet mit der aufgelösten Liste.
- `recordComplaint` über `optOutOfArea`, nach den Sperren der Arten.
- `markContacts` (Rückläufer): je aufgelöstem Schlüssel eine Markierung mit der Adresse der Mail. `recordBounce` nimmt dafür die Sperren der Arten wie `recordComplaint`, in derselben Reihenfolge (erst der Eintrag, dann die Sperren), damit ein gleichzeitiger Wechsel entweder vorher fertig ist oder die Markierung mitnimmt.

**Aktivitätsprotokoll:** Ein Eintrag je ausgetragenem Schlüssel (`auditTargetsOfKeys`). Hält kein Kontakt den Schlüssel des Links mehr (Wechsel ohne Kopie), hat sein Eintrag kein Ziel, wie schon heute bei einem entfernten Kontakt.

## 5. Datenschutz und Aufbewahrung

Das Protokoll hält alte Nummern und Adressen (`email:<Adresse>`) eines Kontakts. Zweck: einen Abmeldelink aus einer Mail vor dem Wechsel zu beachten (Art. 6 Abs. 1 lit. c DSGVO, Widersprüche beachten). Aufbewahrung: so lange wie der Kontakt; mit ihm gelöscht (`on delete cascade`). Das Verzeichnis der Verarbeitungstätigkeiten (`packages/privacy`) nennt es unter den Kategorien und den Fristen, auf Deutsch und Englisch. Nicht im Protokoll: Namen, andere Felder.

## 6. Grenzen (in `docs/agents/unsubscribe-bounces.md`)

- Ein Link trägt keine Zeit. Hält nach einem Wechsel jemand anderes den alten Schlüssel (ein neu vergebener Schlüssel, oder ein zweiter Partner an derselben Adresse), meldet jeder Link mit diesem Schlüssel beide ab, den früheren Halter unter seinem heutigen Schlüssel und den jetzigen. Das gilt für jeden Link und jede Beschwerde mit dem Schlüssel, auch aus einer Mail, die lange nach dem Wechsel an den jetzigen Halter ging, und es endet erst, wenn der frühere Halter gelöscht ist. Ein Widerspruch zu viel ist der sichere Fehler; ein Bearbeiter hebt ihn auf der Kontaktseite auf, die nächste Abmeldung des jetzigen Halters setzt ihn aber wieder. (Überprüft im Review der Umsetzung; eine Zeit im Token nur für neue Mails wäre ein eigener Schritt.)
- Wird der Kontakt gelöscht, gilt ein alter Link wieder wie bisher: Er trägt den Widerspruch unter dem alten Schlüssel ein.

## 7. Tests

Zuerst die Bedingung des Issues: Ein alter Token meldet unter dem neuen Schlüssel ab. Dann: mehrere Wechsel und Zyklus (a nach b nach a), die Kopie (zwei Halter), Art getrennt, gelöschter Kontakt, Rückgängig, „bereits abgemeldet“ (`undo: null`), One-Click, Beschwerde und Rückläufer einer Mail vor dem Wechsel, `recordKeyChange` beim Formular und beim Import, und ein PostgreSQL-Test: eine Abmeldung wartet auf die Sperre eines laufenden Wechsels und trifft danach den neuen Schlüssel.
