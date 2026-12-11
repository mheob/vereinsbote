# Vereinsbote – Teilplan 7: Datenschutz-Funktionen (Design)

Stand: 2026-12-11 · Status: freigegeben am 2026-12-11

Ergänzt die Spec `2026-11-23-vereinsbote-design.md` (Abschnitt 6.8) für Teilplan 7 des Fahrplans. Wo dieses Dokument von der Spec abweicht, gilt dieses Dokument; die Spec wird im selben Schritt angepasst (siehe 13). Es baut auf den Designs von Teilplan 2 bis 6 (`…-02-kontakte-design.md` bis `…-06-rechnungen-design.md`) und auf dem Code auf, den sie beschreiben: Kontakte mit Sperren, Widersprüchen und Rückläufer-Markierungen, Bilder und CD, Wellen mit Postausgang und Anhängen, Datumsregeln mit Merkbuch, Rechnungen und Termine.

Markierung **[Claude]** = Vorgabe, die im Gespräch nicht ausdrücklich abgestimmt wurde. Diese Punkte stehen am Ende gesammelt.

---

## 1. Worum es geht und warum

Der Vereinsbote verarbeitet Daten von Mitgliedern und Partnern: Stammdaten aus dem Import, Adressen in jeder Mail, Rechnungswerte, Sperren und Widersprüche. Heute hält er vieles davon unbegrenzt:

- Keine Welle wird je gelöscht. Mit ihr bleiben Postausgang, Empfänger samt Adressen, Rechnungswerte, Termine und Anhänge stehen. Die Kaskade beim Löschen einer Welle entfernt nur Zeilen, nicht die Dateien im Speicher.
- Das Aktivitätsprotokoll wächst ohne Grenze.
- Sperren, Widersprüche und Rückläufer-Markierungen bleiben stehen, wenn ihr Kontakt den Bestand verlässt (gewollt, damit sie bei einer Rückkehr wieder gelten), aber für immer und ohne dass jemand sie sieht.
- Ersetzte Logos, verarbeitete Rückläufer- und Webhook-IDs, Merker gelöschter Absender, Zähler der Testmails und Tageszähler räumt niemand weg.

Dazu fehlen zwei Pflichten der DSGVO, bei denen die App dem Verein helfen soll: die **Auskunft** nach Art. 15 (welche Daten hat der Verein über mich?) und die **Dokumentation** (Verzeichnis der Verarbeitungstätigkeiten nach Art. 30, Auftragsverarbeiter nach Art. 28).

Teilplan 7 bringt deshalb:

- **Löschfristen**, die ein Admin pro Verein einstellt, und einen Schritt der Zeitsteuerung, der einmal am Tag löscht, was abgelaufen ist;
- eine **Ansicht verwaister Sperren, Widersprüche und Rückläufer-Markierungen** mit eigener Frist;
- einen **Auskunfts-Export** pro Kontakt als lesbares HTML-Dokument;
- die **Datenschutz-Vorlagen** (Verarbeitungsverzeichnis, Auftragsverarbeiter, bekannte Grenzen) in einem eigenen Paket des Monorepos, das die App mit den echten Werten ihrer Instanz zeigt und das Teilplan 8 auf der Doku-Website nutzt.

**Erfolg:** Ein Mitglied fragt per Mail, welche Daten der Verein über es hat. Die Mitgliederverwalterin öffnet den Kontakt, klickt „Auskunft herunterladen“ und leitet die Datei weiter: Stammdaten, Widerspruch gegen Geburtstagsmails, die Einladungen und Rundschreiben der letzten sechs Monate mit Datum, Betreff und Adresse. Was sie nicht sehen darf, nennt die Datei als Lücke. Der Admin öffnet „Datenschutz“, sieht die eingestellten Fristen und druckt den Eintrag fürs Verarbeitungsverzeichnis, in dem schon Vercel, Neon und Microsoft 365 als Auftragsverarbeiter stehen. Mails, die älter als sechs Monate sind, sind mit ihren Anhängen aus der App verschwunden, ohne dass jemand daran denken musste.

---

## 2. Ziele, Nicht-Ziele, Anti-Ziele

### Ziele

- Einstellbare Fristen für Versandprotokoll (Standard 6 Monate), Aktivitätsprotokoll (12 Monate) und verwaiste Einträge (12 Monate) auf einer neuen Admin-Seite „Datenschutz“.
- Ein täglicher Lösch-Schritt der Zeitsteuerung für Wellen samt Anhängen (Speicher-Objekte zuerst), Rechnungswerten und Terminen; archivierte Anlässe ohne Wellen; Merkbuch und Tage der Datumsregeln; Aktivitätsprotokoll; verarbeitete Rückläufer- und Webhook-IDs; Merker gelöschter Absender; Zähler der Testmails und Tageszähler; ersetzte Logos; verwaiste Einträge.
- Eine Ansicht verwaister Sperren, Widersprüche und Rückläufer-Markierungen pro Kontaktart, mit sofortigem Löschen.
- Ein Auskunfts-Export pro Kontakt als HTML-Datei, mit benannten Lücken, auch für frühere Kontakte per Nummer oder Adresse.
- Ein Paket `packages/privacy` mit den Datenschutz-Vorlagen (Deutsch und Englisch) und eine Darstellung in der App mit den Werten der Instanz.

### Nicht-Ziele (für Teilplan 7)

- Export als PDF (Issue #77, nach v1) oder als Excel.
- Eine Zusammenfassung gelöschter Wellen (Statistik): Eine abgelaufene Welle verschwindet ganz (Entscheidung 4).
- Löschen einzelner Versandeinträge eines Kontakts auf Wunsch (Art. 17) vor Ablauf der Frist. Der Kontakt selbst verschwindet wie bisher über Import oder „Partner löschen“; seine Einträge im Versandprotokoll gehen mit der Frist.
- Eine Ansicht des Aktivitätsprotokolls.
- Fristen für Benutzer der App (eingeladene, deaktivierte Benutzer) und für Bilder der Bildersammlung: Diese löscht weiter nur ein Mensch.
- Eine Warnung beim Löschen eines Bildes der Bildersammlung, das gespeicherte Wellen noch zeigen. Das ist kein Datenschutz-Thema; es gehört zur Nacharbeit vor der Veröffentlichung (#33).
- Die Doku-Website selbst (Teilplan 8). Teilplan 7 liefert ihr das Paket.
- Rechtsberatung. Die Vorlagen sind Vorlagen und sagen das.

### Anti-Ziele (Fehlschlag, auch wenn technisch alles läuft)

- Eine Sperre oder ein Widerspruch verschwindet, während der Kontakt im Bestand ist, und jemand bekommt Mails, der widersprochen hat.
- Eine geplante oder laufende Mail verliert ihre Welle, ihre Anhänge oder ihre Bilder.
- Ein Mitglied bekommt dieselbe Geburtstagsmail zweimal im Jahr, weil das Merkbuch zu früh gelöscht wurde.
- Dateien bleiben im Speicher liegen, obwohl ihre Zeilen weg sind (oder umgekehrt Zeilen ohne Dateien).
- Der Export zeigt Felder oder Mails, die die exportierende Person nicht sehen darf, oder verrät über seine Lückenliste, dass es zu diesem Kontakt Daten in einem fremden Bereich gibt.
- Die exportierte Datei führt beim Öffnen Code aus oder lädt etwas aus dem Netz.
- Der Lösch-Schritt scheitert still, und niemand merkt, dass nichts mehr gelöscht wird.
- Adressen, Namen, Rechnungsnummern oder Schlüssel mit Adressen stehen in Logs, URLs oder Fehlermeldungen.

---

## 3. Rahmen

- Es gelten `AGENTS.md` und die Dateien in `docs/agents/` (Server-Funktionen mit zod und `requireRequestPrincipal`, Ablehnungen als Ergebnis, `loadContactAccess` nie in einer Transaktion, Import-Sperre bei Änderungen an Sperren und Widersprüchen, `todayInClubZone`, `errorLabel`, Migrationen verträglich mit alten Daten, Cloudflare ohne `pg` und `nodemailer`, WCAG 2.2 AA mit axe in E2E).
- Tick-Schritte respektieren das Zeitbudget und setzen beim nächsten Tick fort; Speicher-Objekte werden vor ihren Zeilen gelöscht, ein Fehler im Speicher lässt die Zeile stehen (Muster `deleteFreeAttachment`).
- Der Zeitplan sieht Teilplan 7 vom 2026-12-11 bis 2026-12-17 vor; die Veröffentlichung ist am 2027-01-03.

---

## 4. Abgestimmte Entscheidungen

1. **Fristen (#42, entschieden am 2026-12-11):** Versandprotokoll mit Empfängerdaten 6 Monate, Aktivitätsprotokoll 12 Monate, beide pro Verein einstellbar. Anhänge samt Speicher-Objekten gehen mit dem Versandprotokoll.
2. **Rechnungen (#42):** Rechnungswerte (`invoice_entries`) und Rechnungsdateien gehen mit dem Versandprotokoll, ohne eigene Frist. Die App ist kein Rechnungsarchiv; die Dateien kommen aus der Buchhaltung, die sie gesetzlich aufbewahrt. Die Warnung vor doppelten Rechnungsnummern reicht deshalb nur so weit zurück wie die Frist.
3. **Export-Umfang:** Der Export enthält nur, was die exportierende Person sehen darf, und nennt die Lücken. Der Feldschutz pro Bereich bleibt ohne Ausnahme.
4. **Export-Form:** ein lesbares HTML-Dokument; ein PDF kommt später (#77).
5. **Vorlagen:** in der App (Admin-Seite „Datenschutz“ mit den Werten der Instanz) und auf der Doku-Website (Teilplan 8); die gemeinsame Logik liegt als Paket im Monorepo.
6. **Abgelaufene Wellen** werden ganz gelöscht (keine Zusammenfassung).
7. **Lieferung:** möglichst kleine, sinnvoll geschnittene Pull Requests; jeder bekommt vorher sein Issue (Sub-Issue von #41).
8. **Bestätigt im Rückblick (2026-12-11):** Wählbare Bereiche der Fristen, Merkbuch mindestens ein Jahr, technische Reste, Logos nur, wenn nichts sie mehr zeigt, Bilder der Bildersammlung bleiben, verwaiste Einträge mit Ansicht und 12 Monaten Frist, Export-Knopf auf der Kontaktseite, Vorlagen im Paket `packages/privacy`.
9. **Auskunft für frühere Kontakte:** Auch wer nicht mehr im Bestand ist, bekommt eine Auskunft: per Mitgliedsnummer, Kundennummer oder (Partner ohne Nummer) Adresse, dieselbe Datei ohne Stammdaten (9.4).

---

## 5. Bauwege

**Abgelaufene Wellen:**

- **Ganz löschen (gewählt):** Die Welle geht mit allem, was an ihr hängt; die Versandübersicht zeigt nur noch die Frist. Passt genau zu „Versandprotokoll 6 Monate“; Übersicht und Startseite kommen schon heute mit Anlässen ohne Wellen zurecht.
- **Zusammenfassung behalten:** Datum, Anlass und Zählungen bleiben. Verworfen: neue Spalten und Sonderfälle in Übersicht und Wellenseite, und der gespeicherte Mailtext müsste trotzdem weg, sonst halten seine Bilder ewig. Statistik ist kein Ziel der App.

**Vorlagen:**

- **Paket mit strukturierten Daten (gewählt):** Abschnitte, Tabellen und Texte pro Sprache als TypeScript-Daten aus einer reinen Funktion über ein Profil der Instanz; React in der App und Astro auf der Website stellen sie dar. Typsicher, ohne Markdown-Renderer.
- **Markdown mit Lücken:** einfacher zu schreiben, aber die App bräuchte einen Markdown-Renderer und füllt Lücken über Textersetzung. Verworfen.
- **Nur Texte für die Website:** der Verein müsste selbst wissen, welche Anbieter er nutzt. Verworfen (Entscheidung 5).

**Verwaiste Einträge erkennen:**

- **Täglich in der Zeitsteuerung (gewählt):** Eine Stelle vergleicht die Schlüssel mit dem Bestand und merkt sich, seit wann ein Eintrag verwaist ist. Ein Tag Verzug ist bei Fristen von Monaten unerheblich.
- **Bei jedem Schreiben:** Import, Partner löschen, Schlüsselwechsel und Partner bearbeiten müssten es jeweils selbst pflegen. Verworfen: fünf Stellen statt einer.

**Löschen:** ein eigener Tick-Schritt nach dem Muster von `attachmentCleanup` und `pruneAuthRecords`. Datenbank-Jobs (z. B. `pg_cron`) scheiden aus: nicht auf allen Plattformen verfügbar, und Speicher-Objekte kann die Datenbank nicht löschen.

---

## 6. Einstellungen und Admin-Seite „Datenschutz“

- **[Claude]** Eine neue Einstellungszeile (eine Zeile wie `contact_settings`) mit drei Fristen in Monaten:

  | Frist | Standard | wählbar |
  |---|---|---|
  | Versandprotokoll (Wellen mit Postausgang, Empfängern, Anhängen, Rechnungswerten, Terminen) | 6 | 1–24 |
  | Aktivitätsprotokoll | 12 | 3–36 |
  | Verwaiste Sperren, Widersprüche und Rückläufer-Markierungen | 12 | 1–36 |

  Fehlt die Zeile, gelten die Standardwerte.
- **[Claude]** Eine neue Admin-Seite „Datenschutz“ (`/admin/privacy`, Navigation der Verwaltung) zeigt zuerst die Fristen als Formular (`PostForm`, `SubmitButton`, Fehler am Feld). Nur Admins ändern sie, wie das Alter alter Importe. Jede Änderung kommt ins Aktivitätsprotokoll (`privacy.settings_changed` mit den neuen Werten).
- **[Claude]** Das Formular sagt bei jeder Frist in einem Satz, was sie bedeutet, und dass eine kürzere Frist beim nächsten täglichen Lauf alles löscht, was älter ist. Keine zusätzliche Bestätigung.
- Ab PR 7 (12) zeigt dieselbe Seite die Datenschutz-Vorlagen (10.3).

---

## 7. Der Lösch-Schritt der Zeitsteuerung

### 7.1 Ablauf

- **[Claude]** Ein neuer Tick-Schritt `retention` direkt nach `attachmentCleanup` (Reihenfolge der Spec: senden, Rückläufer, löschen, warnen).
- **[Claude]** Er läuft **einmal pro Vereinstag** (`todayInClubZone`): Ein Merker in `system_state` hält den Tag, an dem ein Lauf alles erledigt hat. Bis dahin setzt jeder Tick fort, wo der letzte aufgehört hat; danach tut der Schritt bis zum nächsten Vereinstag nichts.
- Er arbeitet die Arten unten in fester Reihenfolge ab, jede in Häppchen, und stoppt an der Frist des Ticks (`moreWork`).
- Ein Fehler bei einer Art hält die anderen nicht auf. Am Ende wirft der Schritt die gesammelten Fehler (wie `attachmentCleanup`), der Merker des Tages wird dann nicht gesetzt: Der Tick zählt als fehlgeschlagen, das Dashboard zeigt es, und der nächste Tick versucht es erneut. So scheitert das Löschen nicht still.
- **[Claude]** Jeder Lauf, der etwas gelöscht hat, schreibt einen Eintrag ins Aktivitätsprotokoll (`retention.ran`, ohne Benutzer) mit den Zählungen pro Art, ohne Namen, Adressen oder Schlüssel. Das belegt, dass die Fristen wirken.

### 7.2 Wellen (Versandprotokoll)

- **[Claude]** Eine Welle ist abgelaufen, wenn
  - keiner ihrer Einträge mehr `planned` oder `sending` ist, und
  - ihr letzter Zeitpunkt länger als die Frist zurückliegt: der späteste aus Anlage, frühester Versandzeit (`not_before`), Stopp und Versand ihrer Einträge.

  Einträge `uncertain` oder `failed` halten eine Welle nicht; nach Ablauf der Frist ist ihre Entscheidung hinfällig.
- Pro Welle: erst die Speicher-Objekte aller Anhänge der Welle und ihrer Einträge (`attachments.wave_id`, `attachments.entry_id`) löschen, dann die Welle. Die Kaskade nimmt Postausgang, Empfänger (`wave_contacts`), Rechnungswerte (`invoice_entries`) und Anhang-Zeilen mit; der Termin steht an der Welle. Rückläufer-Markierungen und Merkbuch behalten ihre Zeilen (`entry_id` wird `null`).
- Scheitert das Löschen eines Objekts, bleibt die Welle mit allen Zeilen stehen und kommt am nächsten Tag wieder dran. Ohne Speicher bleiben Wellen mit Anhängen stehen; Wellen ohne Anhänge gehen trotzdem.
- **Folgen, die so gewollt sind:**
  - Versandübersicht und Wellenseite zeigen nur noch die Frist.
  - Die Warnung vor schon verschickten Rechnungsnummern reicht so weit zurück wie die Frist (Entscheidung 2).
  - Ein Rückläufer oder ein Webhook-Ereignis zu einer gelöschten Mail findet keinen Eintrag mehr und bewirkt nichts.
  - Abmeldelinks hängen nicht am Eintrag (Design Teilplan 4) und wirken weiter.

### 7.3 Archivierte Anlässe

Ein Anlass mit Wellen wird heute beim Löschen nur archiviert und danach nie gelöscht. **[Claude]** Hat ein archivierter Anlass keine Wellen mehr, löscht der Schritt ihn wie das Löschen eines Anlasses ohne Wellen (Kaskade auf Widersprüche für diesen Anlass, Merkbuch und Tage der Datumsregel; `occasion.deleted` ohne Benutzer). Archiviert wird ein Anlass nur über „Löschen“; der Schritt vollendet also, was jemand wollte.

### 7.4 Merkbuch und Tage der Datumsregeln

- Das Merkbuch (`date_rule_mails`) sorgt dafür, dass ein Mitglied höchstens eine Mail eines Anlasses im Jahr bekommt; die Warnungen über verpasste Tage schauen bis zu 366 Tage zurück. **[Claude]** Eine Zeile geht deshalb erst, wenn ihr Anlassdatum mehr als 366 Tage zurückliegt **und** sie älter als die Frist des Versandprotokolls ist.
- **[Claude]** Die Tage der Datumsregeln (`date_rule_days`) gehen nach 366 Tagen, außer dem jüngsten Tag pro Anlass (die Zeitsteuerung braucht ihn, um weiterzuzählen). Sie tragen keine Personendaten; es ist Aufräumen.

### 7.5 Aktivitätsprotokoll

Einträge, die älter als die Frist sind, werden gelöscht, in Häppchen.

### 7.6 Technische Reste

- **[Claude]** Verarbeitete Rückläufer (`processed_reports`) und Webhook-Ereignisse (`webhook_events`) gehen nach der Frist des Versandprotokolls: Solange ein Eintrag existiert, verhindern sie, dass eine Wiederholung eine entfernte Markierung zurückbringt; danach gibt es keinen Eintrag mehr, den eine Wiederholung treffen könnte.
- `deleteSender` löscht den Merker `graph_bounces_since:<senderId>` mit. **[Claude]** Der Schritt löscht außerdem Merker, deren Absender es nicht mehr gibt (Altlasten).
- **[Claude]** Ansprüche der Testmails (`test_mail_claims`) nach einem Tag (sie zählen eine rollende Stunde), Tageszähler (`send_quota_days`) nach sieben Vereinstagen (sie zählen nur heute).

### 7.7 Bilder

- **Logos (Bilder des CD):** Ein ersetztes oder entferntes Logo bleibt heute als Datei, damit verschickte Mails ihren Kopf behalten. **[Claude]** Der Schritt löscht ein Bild des CD, wenn es älter als ein Tag ist (ein gerade hochgeladenes, noch nicht gespeichertes Logo bleibt) und
  - die gespeicherten CD-Einstellungen es nicht nennen,
  - kein Layout es zeigt, und
  - keine gespeicherte Welle es zeigt (die kompilierte Mail enthält die URL `/media/<id>.<ext>`; geplante Wellen zählen mit).

  Erst das Objekt, dann die Zeile.
- **Bilder der Bildersammlung** bleiben, bis ein Mensch sie löscht: Ein Bild, das noch in keiner Vorlage steckt, ist Material für später, kein Rest. Das Löschen bleibt sofort möglich (z. B. das Foto einer Person auf deren Wunsch).
- Ein Logo lebt also so lange, wie eine Welle im Versandprotokoll es zeigt. Mails in den Postfächern der Empfänger zeigen danach kein Logo mehr; das steht in den bekannten Grenzen (10.2).

### 7.8 Verwaiste Einträge

Erkennen und Löschen beschreibt 8. Im Schritt kommt das Erkennen zuerst, das Löschen zuletzt.

---

## 8. Verwaiste Sperren, Widersprüche und Rückläufer-Markierungen

### 8.1 Erkennen

- Sperren (`contact_suppressions`), Widersprüche (`contact_opt_outs`) und Rückläufer-Markierungen (`contact_bounces`) hängen an Kontaktart und `contact_key`, nicht am Kontakt. Sie bleiben, wenn der Kontakt den Bestand verlässt, damit sie bei einer Rückkehr wieder gelten (Design Teilplan 2).
- **Verwaist** ist ein Eintrag, wenn kein Kontakt dieser Art den Schlüssel hat. **[Claude]** Eine Rückläufer-Markierung ist auch verwaist, wenn es den Kontakt gibt, aber keine seiner Adressen (E-Mail, Rechnungs-E-Mail) die markierte ist: Dann wirkt sie ohnehin nicht mehr.
- Jede der drei Tabellen bekommt eine Spalte „verwaist seit“. Der Lösch-Schritt setzt sie einmal am Tag für neu verwaiste Einträge auf jetzt und leert sie, wenn der Kontakt zurück ist.
- **[Claude]** Die Migration lässt die Spalte leer; der erste Lauf nach dem Deploy markiert alle heute verwaisten Einträge mit diesem Tag. Bestehende Einträge bekommen also die volle Frist ab dem Update, nichts verschwindet überraschend.

### 8.2 Frist

Einträge, die länger als die Frist verwaist sind, löscht der Schritt. Vor dem Löschen prüft er unter der Import-Sperre der Kontaktart (`lockImportState`), dass der Schlüssel immer noch keinen Kontakt hat, und erhöht die Bestandsversion wie jede Änderung an Sperren und Widersprüchen. Ein Kontakt, der zwischen Markieren und Löschen zurückkommt, behält so seine Sperre.

### 8.3 Ansicht

- **[Claude]** Eine Seite „Verwaiste Einträge“ pro Kontaktart (`/contacts/orphans`, die URL trägt nur die Art, wie die Kontaktliste). Sehen und löschen darf, wer Sperren und Widersprüche dieser Art pflegen darf: `edit` im Bereich der Kontaktart (`canManage`). Die Kontaktliste verlinkt sie für diese Benutzer, mit Anzahl.
- Sie listet die Einträge live (kein Kontakt hat den Schlüssel bzw. die Adresse), seitenweise:
  - Schlüssel: Mitgliedsnummer, Kundennummer oder bei Partnern ohne Nummer die Adresse (ein Basisfeld);
  - Art des Eintrags: Sperre, Widerspruch für Bereich X, Widerspruch für Anlass Y, Rückläufer an Adresse Z;
  - angelegt am, verwaist seit (leer, solange der tägliche Lauf ihn noch nicht erfasst hat), gelöscht ab.
- **[Claude]** Löschen pro Eintrag und „alle angezeigten löschen“, jeweils mit Rückfrage; unter der Import-Sperre mit derselben Prüfung wie 8.2. Protokoll pro Eintrag (`contact.orphan_deleted`, Ziel wie `auditTargetsOfKeys`: `member:<nr>`, `partner:<nr>` oder keins bei einem Adress-Schlüssel; Details: Art des Eintrags, Bereich oder Anlass).

---

## 9. Auskunfts-Export

### 9.1 Wer und wo

- Ein Knopf „Auskunft herunterladen“ auf der Kontaktseite, für Benutzer mit `edit` im Bereich der Kontaktart (Spec 6.8).
- Eine Server-Funktion liefert den Dateinamen und das HTML als Ergebnis (`gone`, wenn der Kontakt weg ist); der Browser speichert es als Datei. Es gibt keine Download-URL; die Kontakt-ID geht per POST wie bei jeder Server-Funktion.
- Jeder Export kommt ins Aktivitätsprotokoll (`contact.exported`, Ziel `auditTarget` des Kontakts).
- Für Kontakte, die nicht mehr im Bestand sind, gibt es einen zweiten Einstieg (9.4).

### 9.2 Inhalt

**[Claude]** Die Datei ist auf Deutsch, wie alle Mails an Kontakte (Kontakte haben keine Sprache). Sie enthält, was die exportierende Person sehen darf (Entscheidung 3):

1. **Kopf:** Name des Vereins (aus dem CD, sonst leer), Datum der Auskunft, Kontaktart, ein kurzer Satz, wofür der Verein diese App nutzt, und die eingestellten Fristen.
2. **Stammdaten:** alle Felder der Art, die die Person sieht (Basisfelder, sichtbare geschützte Felder, Zusatzfelder), mit Bezeichnung und Wert; Gruppen, Schlagworte, Rechnungs-E-Mail.
3. **Sperre, Widersprüche, Rückläufer:** Sperre mit Datum; Widersprüche mit Bereich oder Anlass und Datum; Rückläufer-Markierungen mit Adresse, Datum und Quelle.
4. **Versandprotokoll:** jede Mail an den Kontakt aus Wellen in Bereichen, in denen die Person `read` hat: Datum (gesendet oder geplant), Anlass, Bereich, Betreff, Adresse, Status; bei Rechnungen Nummer, Betrag und Fälligkeit und die Namen der Rechnungsdateien; bei einer Welle mit Termin dessen Titel und Beginn.
   - Mails eines Kontakts findet der Export über Art und Schlüssel in `wave_contacts` (die Mail vor einem Neu-Import gehört dazu) oder über die Kontakt-ID.
   - **[Claude]** Der Betreff erscheint wie in der Welle gespeichert, Platzhalter als ihr Name (z. B. „Alles Gute zum {{occasion.years}}. Geburtstag“). Die eingesetzten Werte speichert die App nicht pro Mail; die heutigen Werte einzusetzen, könnte falsch sein.
5. **Automatische Mails:** die Einträge des Merkbuchs (Anlass, Jahr, Stand: geplant, gesendet, gestoppt, keine Adresse) aus Bereichen mit `read`.
6. **Protokoll:** **[Claude]** Einträge des Aktivitätsprotokolls mit dem Kontakt als Ziel (z. B. Sperre gesetzt, Widerspruch aufgehoben), mit Datum und Bezeichnung, ohne die handelnde Person. Sie folgen denselben Rechten wie der Rest: Ein Eintrag zu einem Widerspruch für einen Anlass eines Bereichs ohne `read` fehlt; ein Eintrag, dessen Details geschützte Felder nennen, die die Person nicht sieht, fehlt ebenso.
7. **Nicht enthalten:** **[Claude]** Damit die Lückenliste nichts über diesen Kontakt verrät, nennt sie unabhängig vom Kontakt
   - alle geschützten Felder der Art, die die Person nicht sieht (Name und Bereiche), mit „falls belegt“;
   - alle Bereiche, in denen die Person kein `read` hat: Mails und Merkbuch-Einträge aus ihnen sind nicht enthalten.

   Dazu ein Satz, wer den Rest liefern kann (Benutzer mit Rechten in diesen Bereichen), und die Grenze, dass Mails vor einem Wechsel des Kontaktschlüssels (z. B. ein Partner bekommt eine Kundennummer) nicht gefunden werden, wenn die Kontakt-ID nicht mehr passt.

### 9.3 Datei

- Ein einzelnes HTML-Dokument mit `lang="de"`, eingebettetem CSS (auch für den Druck) und einer Content-Security-Policy im Dokument, die nichts nachlädt und kein Skript zulässt.
- Jeder Wert wird maskiert; nichts aus den Daten wird als HTML gelesen.
- Gegliedert mit Überschriften und Tabellen mit Kopfzellen, damit es mit Screenreader und im Druck funktioniert.
- **[Claude]** Dateiname mit Art und Datum, z. B. `auskunft-mitglied-2026-12-11.html`; keine Namen oder Adressen im Dateinamen.

### 9.4 Auskunft zu einem früheren Kontakt

Ein ausgetretenes Mitglied oder ein gelöschter Partner hat keine Kontaktseite mehr, die App hält aber noch Daten über ihn: Mails im Versandprotokoll, verwaiste Sperren, Widersprüche und Rückläufer-Markierungen, Merkbuch-Einträge und Protokolleinträge (Entscheidung 9).

- **[Claude]** Die Kontaktliste bietet Benutzern mit `edit` im Bereich einer Art einen Knopf „Auskunft zu einem früheren Kontakt“. Ein Dialog fragt Art und Mitgliedsnummer bzw. Kundennummer oder (Partner ohne Nummer) Adresse; die Eingabe geht per POST an eine Server-Funktion, nie in eine URL oder ein Log.
- Aus der Eingabe entsteht der Kontaktschlüssel (`nr:<nummer>` bzw. `email:<adresse>` über `normalizeEmail`). Die Datei ist dieselbe wie in 9.2, ohne Stammdaten, mit allem, was am Schlüssel hängt: Mails (über `wave_contacts`), Sperre, Widersprüche, Rückläufer-Markierungen, Merkbuch, Protokolleinträge (Ziel `<art>:<nummer>`), mit denselben Rechten und Lücken.
- **[Claude]** Hat ein Kontakt im Bestand diesen Schlüssel, entsteht keine Datei: Der Dialog verweist auf seine Kontaktseite. Findet die App nichts, sagt der Dialog „Zu dieser Angabe liegen keine Daten vor“; auch das ist eine Antwort auf die Anfrage.
- Protokoll: `contact.exported` mit dem Ziel aus dem Schlüssel (`member:<nr>`, `partner:<nr>`, keins bei einer Adresse) und `{ former: true }`.

---

## 10. Datenschutz-Vorlagen

### 10.1 Paket `packages/privacy`

- Ein neues Workspace-Paket (`pnpm-workspace.yaml` bekommt `packages/*`), privat, ohne Laufzeit-Abhängigkeiten, nur TypeScript, das im Browser, auf Workers, unter Node und in Astro läuft.
- Eine reine Funktion bekommt ein **Profil** und eine Sprache (`de`, `en`) und liefert strukturierte Dokumente: Titel, Einleitung, Abschnitte mit Absätzen und Tabellen. Stellen, die der Verein selbst füllen muss (Verantwortlicher, Datenschutzbeauftragter, Hosting bei Docker), sind als Lücken markiert, damit jede Darstellung sie hervorheben kann.
- **Profil:** Plattform (Vercel, Cloudflare, Node/Docker), Datenbank (Neon oder eigenes PostgreSQL), Dateispeicher (Vercel Blob, R2, S3, keiner), Versandwege (Graph, Resend), Anmeldung über Microsoft eingerichtet (`MS_LOGIN_*`), Heartbeat-URL gesetzt, die drei Fristen. **[Claude]** Dazu die Datenfelder der Kontaktarten (eingebaute und Zusatzfelder mit Namen), damit die Datenkategorien zum Verein passen. Ein **allgemeines Profil** nennt alle Möglichkeiten mit „falls genutzt“; die Website nutzt es.
- **[Claude]** Texte der Vorlagen liegen im Paket, nicht in `apps/web/src/i18n/`: Sie sind Inhalt für zwei Apps, keine Oberfläche. `AGENTS.md` nennt diese Ausnahme.

### 10.2 Inhalt

- **Eintrag fürs Verarbeitungsverzeichnis (Art. 30):** Verantwortlicher (Lücke), Bezeichnung und Zweck (E-Mail-Kommunikation mit Mitgliedern und Partnern: Glückwünsche, Einladungen, Rundschreiben, Rechnungen; Anmeldung der Benutzer), Rechtsgrundlagen als Vorschlag zum Prüfen, Kategorien betroffener Personen (Mitglieder, Partner, Benutzer), Datenkategorien (aus dem Profil), Empfänger (die Auftragsverarbeiter), Übermittlung in Drittländer, Löschfristen (aus dem Profil), technische und organisatorische Maßnahmen (Verschlüsselung der Zugangsdaten, Rechte pro Bereich und Feld, Anmeldung ohne Passwort, Speicherung in der EU, Protokoll, Fristen).
- **Liste der Auftragsverarbeiter (Art. 28):** pro Dienst des Profils Anbieter, Zweck, Daten, Ort bzw. Region, Vertrag (Link zum Auftragsverarbeitungsvertrag des Anbieters) und Grundlage einer Drittlandübermittlung. Kandidaten: Vercel, Cloudflare, Neon, ein S3-Anbieter (Lücke), Microsoft (Exchange Online über Graph und/oder Entra ID für die Anmeldung), Resend, der Dienst hinter der Heartbeat-URL (Lücke). Die Fakten (Firma, Sitz, Regionen, Vertragslinks) werden beim Schreiben aus den Seiten der Anbieter belegt; die Vorlage nennt ihr Stand-Datum.
- **Bekannte Grenzen:**
  - die Import-Vorschau kann verraten, ob ein geschützter Wert, den der Importierende nicht sehen darf, einem geratenen Wert in der Datei gleicht (der Kontakt zählt als geändert oder nicht); das folgt aus wahrheitsgemäßen Zahlen, und der Importierende darf diese Werte ohnehin überschreiben (Fahrplan, aus Teilplan 2);
  - verschickte Mails liegen in den Postfächern der Empfänger und im Gesendet-Ordner des Absenders (Graph) außerhalb der Fristen der App; ihre Logos und Bilder verschwinden mit den Fristen;
  - der Auskunfts-Export enthält nur, was die exportierende Person sehen darf (9.2).
- Jede Vorlage sagt, dass sie keine Rechtsberatung ist und vom Verein geprüft und ergänzt werden muss.

### 10.3 In der App

- Die Admin-Seite „Datenschutz“ (6) zeigt unter den Fristen die drei Vorlagen, gefüllt mit dem Profil dieser Instanz, in der Sprache des Benutzers.
- **[Claude]** Das Profil stellt der Server zusammen: Plattform aus der Build-Konstante, Datenbank (auf Vercel und Cloudflare Neon; unter Node an der Adresse erkannt, ohne sie auszugeben), Speicher aus der Konfiguration, Versandwege aus den angelegten Anbindungen, Heartbeat-URL gesetzt oder nicht (nie die URL), Fristen und Felder aus der Datenbank.
- Ein Knopf „Drucken“; ein Druck-Stylesheet blendet Rahmen, Navigation und Formular aus. Lücken sind auf dem Bildschirm und im Druck deutlich markiert.

### 10.4 Auf der Website

Teilplan 8 stellt dieselben Dokumente mit dem allgemeinen Profil auf die Doku-Website (Deutsch und Englisch). Teilplan 7 liefert dafür nur das Paket und seine Tests.

---

## 11. Rechte, Protokoll, Sicherheit

- **Rechte:**

  | Was | Wer |
  |---|---|
  | Fristen ändern, Vorlagen ansehen | Admin |
  | Verwaiste Einträge sehen und löschen | `edit` im Bereich der Kontaktart |
  | Auskunft herunterladen, auch zu einem früheren Kontakt | `edit` im Bereich der Kontaktart; Inhalt nach den Rechten der Person (9.2) |

- **Aktivitätsprotokoll:** `privacy.settings_changed`, `retention.ran`, `contact.orphan_deleted`, `contact.exported`, `occasion.deleted` (vom Schritt, ohne Benutzer). Nie Adressen, Namen oder Rechnungswerte.
- **Logs:** nur Codes über `errorLabel`; ein Fehler beim Löschen eines Objekts nennt die Art (Anhang, Logo), nie Schlüssel oder Adressen.
- **Export:** nur aus Daten, die `loadContactAccess` freigibt (außerhalb einer Transaktion geladen), maskiert, ohne Skript und ohne Nachladen.

---

## 12. Lieferung

Ein Design, sieben kleine Pull Requests, jeder mit eigenem Issue (Sub-Issue von #41), lauffähiger, getesteter Software und eigenem Changeset:

| PR | Inhalt | braucht |
|---|---|---|
| 1 | Einstellung der Fristen, Admin-Seite „Datenschutz“ mit Formular, Tick-Schritt `retention` (täglich, Merker, Protokoll) mit dem Aktivitätsprotokoll als erster Art | – |
| 2 | Versandprotokoll: Wellen mit Anhängen (Objekte zuerst), Rechnungswerten und Terminen; archivierte Anlässe ohne Wellen; Merkbuch und Tage; `processed_reports`, `webhook_events` | 1 |
| 3 | Reste: Merker gelöschter Absender (`deleteSender` und Schritt), Ansprüche der Testmails, Tageszähler, Logos | 1 |
| 4 | Verwaiste Einträge: Spalten, Erkennen, Frist, Ansicht mit Löschen, Link in der Kontaktliste | 1 |
| 5 | Auskunfts-Export von der Kontaktseite und zu einem früheren Kontakt (Kontaktliste) | 1 |
| 6 | Paket `packages/privacy` mit Profil, allgemeinem Profil und Inhalten (de, en) | – |
| 7 | Vorlagen auf der Admin-Seite „Datenschutz“ mit dem Profil der Instanz, Drucken | 1, 6 |

- **[Claude]** Changesets: `minor` für 1, 2, 4, 5 und 7; `patch` für 3; `--empty` für 6 (das Paket ist intern, die Wirkung kommt mit 7).
- README, AGENTS und CONTRIBUTING werden in jedem PR mitgezogen, wo er sie berührt; PR 1 legt `docs/agents/privacy.md` an (Fristen, Lösch-Schritt, verwaiste Einträge, Export, Paket) und verlinkt es in `AGENTS.md`; PR 6 beschreibt `packages/` in README, AGENTS und CONTRIBUTING.
- **[Claude]** E2E bekommt ein neues Playwright-Projekt **`privacy`** (hinter den Projekten, deren Daten es nutzt): Fristen speichern, verwaiste Einträge, Export, Vorlagen-Seite.

---

## 13. Änderungen an Spec und Fahrplan

Im selben Schritt wie dieses Design:

- **Spec 6.8:** Fristen mit Standardwerten und Bereichen, auch für verwaiste Einträge; Rechnungswerte und -dateien mit dem Versandprotokoll; abgelaufene Wellen ganz gelöscht; Export als HTML mit benannten Lücken und nach den Rechten der Person; Doku-Vorlagen im Paket, in der App und auf der Website. Entscheidung 9 und 10 in Abschnitt 11 als bestätigt bzw. ergänzt.
- **Fahrplan:** Zeile 7 mit den sieben PRs; die Punkte „Teilplan 7“ unter „Offene Punkte“ als erledigt markieren, sobald ihr PR gemergt ist; für Teilplan 8: die Website nutzt `packages/privacy` mit dem allgemeinen Profil; für die Nacharbeit (#33): Warnung beim Löschen eines Bildes der Bildersammlung, das gespeicherte Wellen noch zeigen.

---

## 14. Tests (Pflicht)

- **Unit:**
  - Paket: jedes Profil (Vercel, Cloudflare, Node mit und ohne S3, nur Graph, nur Resend, beide, mit und ohne Heartbeat) liefert die passenden Auftragsverarbeiter; das allgemeine Profil nennt alle; beide Sprachen haben dieselbe Struktur; Lücken sind markiert.
  - Export: Maskierung (ein Wert mit `<script>`, Anführungszeichen, Platzhalter-Klammern), CSP im Dokument, Lückenliste unabhängig vom Kontakt, Betreff mit Platzhaltern als Namen.
  - Grenzen der Fristen (zod, geteilt mit dem Formular).
- **Datenbank (PGlite):**
  - Fristen: Standard ohne Zeile, Speichern nur als Admin, Protokoll.
  - Lösch-Schritt: einmal pro Vereinstag; Fortsetzen nach der Frist des Ticks; ein Fehler bei einer Art lässt die anderen laufen und setzt den Merker nicht; `retention.ran` mit Zählungen.
  - Wellen: eine abgelaufene Welle geht mit Einträgen, Empfängern, Rechnungswerten und Anhängen (Objekte im Test-Speicher gelöscht); eine Welle mit geplantem oder sendendem Eintrag, eine geplante Welle in der Zukunft und eine jüngere Welle bleiben; ein scheiterndes Objekt lässt die Welle mit allen Zeilen stehen; Markierungen und Merkbuch behalten ihre Zeilen.
  - Archivierter Anlass ohne Wellen geht, mit Wellen bleibt er; ein aktiver Anlass ohne Wellen bleibt.
  - Merkbuch: eine Zeile innerhalb von 366 Tagen bleibt auch nach der Frist; eine Geburtstagsmail wird nach dem Löschen nicht doppelt geplant; der jüngste Tag pro Anlass bleibt.
  - Aktivitätsprotokoll, `processed_reports`, `webhook_events`, Merker gelöschter Absender (auch über `deleteSender`), Ansprüche der Testmails, Tageszähler: jeweils Grenze der Frist.
  - Logos: ein ersetztes Logo geht; eins im CD, in einem Layout, in einer gespeicherten (auch geplanten) Welle oder jünger als ein Tag bleibt; Bilder der Bildersammlung bleiben.
  - Verwaiste Einträge: Markieren und Zurücknehmen; Rückläufer-Markierung an einer alten Adresse ist verwaist; Löschen nach der Frist; ein Kontakt, der vor dem Löschen zurückkommt, behält Sperre und Widerspruch; Ansicht und Löschen nur mit `edit` im Bereich der Art; Bestandsversion steigt.
  - Export: Rechte (`edit` nötig, Admin ohne Bereichsrecht nichts); geschützte Felder eines fremden Bereichs und Mails aus Bereichen ohne `read` fehlen und stehen in der Lückenliste; Mail vor einem Neu-Import gefunden; Rechnungswerte und Termin; Protokoll `contact.exported`; ein gelöschter Kontakt gibt `gone`.
  - Auskunft zu einem früheren Kontakt: Mails, verwaiste Einträge, Merkbuch und Protokoll am Schlüssel; ein Schlüssel im Bestand verweist auf die Kontaktseite; nichts gefunden gibt „keine Daten“; Adresse wird normalisiert; Rechte wie beim Export; Protokoll mit `former`.
  - Profil der Instanz: kein Geheimnis und keine URL im Ergebnis.
- **PostgreSQL (`*.postgres.test.ts`):** Löschen verwaister Einträge gleichzeitig mit einem Import, der den Kontakt zurückbringt: Die Sperre bleibt. Löschen einer Welle gleichzeitig mit „erneut senden“ eines unklaren Eintrags: entweder ist die Welle weg oder der Eintrag geplant und die Welle bleibt.
- **E2E (Projekt `privacy`):**
  - Fristen ändern und wiederfinden.
  - Ein Kontakt verschwindet per Import; seine Sperre erscheint als verwaist und lässt sich löschen.
  - Auskunft herunterladen: Die Datei enthält Stammdaten und die Mail aus einem früheren Projekt und keine Felder, die der Benutzer nicht sieht.
  - Auskunft zu einem früheren Kontakt: Mitgliedsnummer des per Import entfernten Kontakts eingeben, die Datei enthält seine Mail und seine Sperre.
  - Vorlagen-Seite zeigt Auftragsverarbeiter der Testinstanz; Drucken-Knopf vorhanden.
  - axe auf allen neuen Seiten und Dialogen; die CSP-Fixture sieht keine Verletzung (auch beim Speichern der Exportdatei).

---

## 15. Dem Builder überlassen

- Datenbankschema im Detail (Tabelle der Fristen, Spalten „verwaist seit“), Namen der Server-Funktionen, Häppchengrößen, Reihenfolge der Arten im Schritt (Erkennen verwaister Einträge zuerst, ihr Löschen zuletzt).
- Wie der Schritt Bilder in Layouts und gespeicherten Wellen findet (z. B. Textsuche nach `/media/<id>.` in den gespeicherten Inhalten), solange geplante Wellen mitzählen.
- Aufbau der Exportdatei und der Vorlagen-Seite, Texte (de/en für die Oberfläche, Deutsch für die Datei), Gestaltung der Lücken.
- Aufbau des Pakets (Typen, Exporte, Testaufbau im Monorepo) und wie das Profil gebaut wird.
- Wie Wellen ohne Speicher behandelt werden, solange keine Datei ohne Zeile und keine Zeile ohne Datei entsteht.

---

## 16. [Claude]-Entscheidungen zur Prüfung

1. Fristen wählbar: Versandprotokoll 1–24, Aktivitätsprotokoll 3–36, verwaiste Einträge 1–36 Monate; ohne Einstellung gelten 6, 12 und 12.
2. Fristen stellt nur ein Admin ein, auf der neuen Seite „Datenschutz“; kein zusätzlicher Bestätigungsschritt beim Verkürzen.
3. Der Lösch-Schritt läuft einmal pro Vereinstag nach `attachmentCleanup`, setzt bei Zeitmangel fort, sammelt Fehler und schreibt `retention.ran` mit Zählungen.
4. Eine Welle ist abgelaufen, wenn nichts mehr geplant oder in Versand ist und ihr letzter Zeitpunkt älter als die Frist ist; unklare und fehlgeschlagene Einträge halten sie nicht.
5. Archivierte Anlässe ohne Wellen löscht der Schritt.
6. Merkbuch: frühestens 366 Tage nach dem Anlassdatum und nach der Frist des Versandprotokolls; Tage der Datumsregeln nach 366 Tagen außer dem jüngsten.
7. `processed_reports` und `webhook_events` mit der Frist des Versandprotokolls; Ansprüche der Testmails nach einem Tag; Tageszähler nach sieben Tagen; Merker gelöschter Absender sofort.
8. Logos gehen, wenn sie älter als ein Tag sind und weder CD noch Layout noch eine gespeicherte Welle sie zeigt; Bilder der Bildersammlung löscht nur ein Mensch.
9. Verwaist heißt: kein Kontakt der Art mit dem Schlüssel; bei Rückläufer-Markierungen auch keine passende Adresse. Erkannt einmal am Tag; bestehende Einträge bekommen die volle Frist ab dem Update.
10. Ansicht verwaister Einträge unter `/contacts/orphans` für `edit` im Bereich der Art, Löschen pro Eintrag und für alle angezeigten.
11. Exportdatei auf Deutsch; Betreff mit Platzhaltern als Namen; Protokolleinträge ohne handelnde Person; Lückenliste nennt alle unsichtbaren Felder und alle Bereiche ohne `read`, unabhängig vom Kontakt.
12. Mails eines Kontakts über Art und Schlüssel oder Kontakt-ID; Mails vor einem Schlüsselwechsel können fehlen (als Grenze in der Datei).
13. Dateiname ohne Namen oder Adressen.
14. Vorlagen-Texte im Paket statt in `i18n/`; das Profil nennt auch die Felder der Kontaktarten; Datenbank unter Node an der Adresse erkannt, ohne sie auszugeben.
15. Sieben PRs mit den Changesets aus 12; E2E-Projekt `privacy`.
16. Auskunft zu einem früheren Kontakt: Knopf an der Kontaktliste, Dialog mit Art und Nummer oder Adresse; ein Schlüssel im Bestand verweist auf die Kontaktseite; ohne Treffer „keine Daten“ statt einer Datei.
17. Protokolleinträge im Export nach denselben Rechten gefiltert wie Mails und Felder.
18. Microsoft steht als Auftragsverarbeiter auch, wenn nur die Anmeldung über Microsoft eingerichtet ist.
