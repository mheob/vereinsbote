# Vereinsbote – Teilplan 6: Rechnungen und Einladungen (Design)

Stand: 2026-12-05 · Status: freigegeben am 2026-12-05

Ergänzt die Spec `2026-11-23-vereinsbote-design.md` (Abschnitte 5, 6.4, 6.6 und 8) für Teilplan 6 des Fahrplans. Wo dieses Dokument von der Spec abweicht, gilt dieses Dokument; die Spec wird im selben Schritt angepasst (siehe 14). Es baut auf den Designs von Teilplan 2 (`…-02-kontakte-design.md`), 3 (`…-03-gestaltung-design.md`), 4 (`…-04-versand-design.md`) und 5 (`…-05-anlaesse-design.md`) und auf dem Code auf, den sie beschreiben: Kontakte und Partner-Import, Vorlagen und Platzhalter, Anlässe, Wellen, Anhänge, Postausgang, Testmail und Versandübersicht.

Markierung **[Claude]** = Vorgabe, die im Gespräch nicht ausdrücklich abgestimmt wurde. Diese Punkte stehen am Ende gesammelt.

---

## 1. Worum es geht und warum

**Rechnungen:** Die Buchhaltung legt jede Rechnung in die Cloud des Vereins: früher meist als PDF und getrennte XRechnung (XML), inzwischen standardmäßig als ZUGFeRD (PDF mit eingebetteter XRechnung), vereinzelt nur als PDF oder nur als XML. Zwei Ehrenamtliche aus den Finanzen laden sie in Outlook als Anhang hoch, schreiben einen Text und schicken sie an genau einen Empfänger. Die Texte sind im Kern immer gleich (Nummer, Betrag, Fälligkeit); bei Sponsoren kommt ein Dank hinzu. Meist geht eine einzelne Rechnung auf einmal raus, selten wenige.

**Einladungen:** Ein Anlass wie „Einladungen“ ist auf Dauer angelegt, jede Veranstaltung ist eine neue Welle (Teilplan 4). Datum und Ort stehen heute im Text der Vorlage; für jede Veranstaltung muss man die Vorlage ändern. Ein Kalendereintrag fehlt.

Teilplan 6 bringt deshalb:

- einen dritten Auslöser des Anlasses, **Rechnung**, mit eigenem, schlankem Ablauf: Dateien ablegen, die App liest die XRechnung aus, schlägt den Partner vor, man bestätigt jede Rechnung einzeln, ergänzt optional einen persönlichen Satz, sieht Vorschau und Testmail und verschickt; **Gutschriften** laufen genauso, in einem eigenen Anlass mit der Belegart „Gutschrift“;
- ein optionales Feld **Rechnungs-E-Mail** am Partner;
- **Termin-Angaben pro Welle** eines manuellen Anlasses, als Platzhalter im Text und optional als angehängter Kalendereintrag (`.ics`).

**Erfolg:** Die Kassiererin lädt die ZUGFeRD-Rechnung an einen Sponsor herunter und zieht sie in den Anlass „Rechnungen“. Die App zeigt Rechnungsnummer, Betrag und Fälligkeit und schlägt den Sponsor vor, dessen Kundennummer in der Rechnung steht. Sie bestätigt ihn, tippt „Vielen Dank für eure Unterstützung beim Sommerfest!“ in den persönlichen Satz, schickt sich eine Testmail und bestätigt. Die Mail geht im Vereins-CD an die Rechnungsadresse des Sponsors, mit der PDF im Anhang, ohne Abmeldelink. Die Veranstaltungs-Zuständige gibt für das Herbstfest Titel, Ort, Beginn und Ende ein; die Einladung nennt sie im Text, und jeder Empfänger kann den Termin mit einem Klick in seinen Kalender übernehmen.

---

## 2. Ziele, Nicht-Ziele, Anti-Ziele

### Ziele

- Auslöser **`invoice`** am Anlass: immer persönlich, Abmeldelink fest aus, nur Partner als Empfänger.
- **Rechnungsablauf:** eine oder mehrere Rechnungen pro Durchgang; Auslesen von XRechnung (UBL, CII) und ZUGFeRD/Factur-X im Browser; Werte von Hand ohne XRechnung; Vorschlag des Partners; Bestätigung pro Rechnung; persönlicher Satz pro Rechnung; Vorschau und Testmail; Versand sofort oder geplant.
- **Gutschriften** als Rechnungs-Anlass mit Belegart „Gutschrift“.
- **Platzhalter** `invoice.*` und **Startvorlagen „Rechnung“ und „Gutschrift“**.
- **XML als Anhang** für Rechnungen; Anhänge pro Mail statt pro Welle.
- **Rechnungs-E-Mail** am Partner (Formular, Partner-Import, Abgleich, Versand).
- **Termin pro Welle** eines manuellen Anlasses mit Platzhaltern `event.*` und optionalem `.ics`-Anhang.

### Nicht-Ziele (für Teilplan 6)

- Rechnungen erstellen, Zahlungseingänge verfolgen, Mahnungen.
- Prüfen, ob eine XRechnung gültig ist (Schematron), oder Versand über Peppol.
- Dateien selbst aus der Cloud holen: das bräuchte Dateirechte über `Mail.Send` und `Mail.Read` hinaus.
- Rechnungen an Mitglieder (Beiträge laufen per Lastschrift, Spec 2).
- Mehrere Rechnungen in einer Mail; weitere Anhänge neben den Rechnungsdateien.
- ZUGFeRD 1.0 (veraltet seit 2019): Eine solche Datei gilt als reine PDF, die Werte trägt man von Hand ein.
- Bedingte Textblöcke (Spec 6.5). Der persönliche Satz ist ein Wert, kein Textblock (6.4).
- Anmeldungen oder Zusagen zu Veranstaltungen (Spec 2); Änderung oder Absage eines verschickten Termins.
- Termine für Anlässe mit Datumsregel oder Rechnung.
- Löschfristen für Rechnungswerte und -dateien (Teilplan 7).

### Anti-Ziele (Fehlschlag, auch wenn technisch alles läuft)

- Eine Rechnung geht an den falschen Partner oder an die falsche Adresse (Spec 2).
- Dieselbe Rechnung geht versehentlich zweimal raus.
- Der Betrag in der Mail weicht unbemerkt von der Rechnung im Anhang ab.
- Eine Gutschrift geht mit dem Text einer Rechnung raus (oder umgekehrt).
- Eine Rechnung trägt einen Abmeldelink, oder eine Abmeldung verhindert eine Rechnung (Spec 6.6).
- Rechnungsnummern, Beträge oder Adressen stehen in Logs, URLs oder Fehlermeldungen.
- Ein Parser für fremde Dateien wird zum Einfallstor (XML-Entitäten, präparierte PDFs).
- Text und Kalendereintrag einer Einladung nennen unterschiedliche Termine.

---

## 3. Rahmen

- Alle Regeln aus `AGENTS.md` gelten: Vite+, pnpm-Catalog, neueste stabile Versionen, React Aria Components, `PostForm`, Server-Funktionen mit zod und eigener Autorisierung, `useT`/`translate`, `pageHead`, WCAG 2.2 AA mit axe in E2E, CSP-Fixture, Fehlercodes statt Personendaten in Logs, TDD, erfundene Testdaten, keine binären Fixtures.
- Läuft gleich auf Node, Vercel und Cloudflare Workers. Kein neuer öffentlicher Endpunkt, kein neuer Schritt der Zeitsteuerung.
- Wellen, Einträge, Postausgang, Wiederholung, „unklar“, Stoppen, „Erneut senden“, Rückläufer, Versandübersicht und Tageszusammenfassung kommen aus Teilplan 4 und gelten für Rechnungswellen unverändert. Ein Rechnungsdurchgang ist eine Welle wie jede andere.
- Kontaktzugriff nur über `loadContactAccess`, nie in einer Transaktion.
- Graph begrenzt eine Mail auf rund 2 MB Anhänge (Teilplan 4); Anhänge sind höchstens 4 MiB pro Datei (Vercel-Anfragegröße).
- Größenordnung: wenige Rechnungen im Monat, meist eine pro Durchgang.

---

## 4. Abgestimmte Entscheidungen

Im Gespräch am 2026-12-05 festgelegt:

1. **Bauweise A:** Rechnung als dritter Auslöser des Anlasses (`invoice`) mit eigenem Ablauf; ein Durchgang ist eine Welle, jeder Eintrag trägt seine Rechnungswerte und seine Dateien (5).
2. **Formate:** PDF allein, XML allein, PDF und XML getrennt, ZUGFeRD. ZUGFeRD ist beim Verein der Standard.
3. **Persönlicher Satz pro Rechnung** statt getrennter Anlässe: ein optionales freies Textfeld, als `{{invoice.note}}` in der Vorlage. Ein Anlass „Rechnungen“ mit einer Vorlage reicht.
4. **Rechnungs-E-Mail:** optionales Feld am Partner. Ist es gesetzt, gehen Rechnungen dorthin, sonst an die normale Adresse.
5. **Wenige Rechnungen pro Durchgang:** Jede Rechnung ist ein Abschnitt im Ablauf, keine Tabelle; eine einzelne Rechnung ist ein Bildschirm.
6. **Termin-Platzhalter:** Titel, Ort, Beginn und Ende gibt man pro Welle ein; sie stehen als Platzhalter im Text und optional als `.ics` im Anhang.
7. **Gutschriften kommen mit,** als eigener Anlass (6.1).

Im Gespräch vorgeschlagen und bestätigt: Auslesen im Browser; Termin pro Welle, beim Bestätigen wie CD-Werte eingesetzt; die `.ics` bei jedem Versuch gleich; angehängt wird, was die Buchhaltung lieferte (bei PDF und XML beide); XML als neuer Anhangstyp; Paaren von PDF und XML über den Dateinamen, sonst von Hand; Partner direkt im Ablauf anlegen, wenn keiner passt; Warnung bei schon verschickter Rechnungsnummer; Rechnungen nur an Partner; ein Design, zwei PRs (6a, 6b).

---

## 5. Bauwege

| | **A) dritter Auslöser `invoice` (gewählt)** | B) Modus des manuellen Ablaufs | C) eigene Quelle im Postausgang ohne Welle |
|---|---|---|---|
| Ablauf | eigene Route `/occasions/<id>/invoices` | Rechnungs-Variante in `/occasions/<id>/send` | eigene Route, eigener Preparer |
| Werte pro Mail | Zeile pro Eintrag, wie das Merkbuch der Datumsregeln | wie A | eigene Tabelle |
| Übersicht, Stoppen, Erneut senden, Rückläufer | unverändert aus Teilplan 4 | unverändert | alles doppelt, weil es an der Welle hängt |
| Risiko | ein dritter Ablauf | Empfängerfilter und Auswahl passen nicht zu einer Rechnung, die ihren Empfänger mitbringt; jede Ausnahme im selben Code | doppelter Code, getrennte Fehlerbilder |

**Gewählt: A** (Entscheidung 1). Die Datumsregeln haben den Weg gezeigt: Werte pro Eintrag, ein eigener Auslöser mit eigenen Regeln, der Rest von Teilplan 4 bleibt.

---

## 6. Anlass mit Auslöser Rechnung

### 6.1 Regeln

- `OCCASION_TRIGGERS` wird `manual | dateRule | invoice`. Der Auslöser wird beim Anlegen gewählt und ändert sich nie (wie in Teilplan 5).
- **Belegart** (`documentType`): Ein Rechnungs-Anlass ist entweder für **Rechnungen** (`invoice`) oder für **Gutschriften** (`creditNote`). Sie wird beim Anlegen gewählt und ändert sich nie (Entscheidung 7). **[Claude]** Zuordnung eines Belegs:
  - Gutschrift: UBL `CreditNote`, CII mit Typcode 381, oder ein Beleg mit Zahlbetrag unter null (manche Programme schreiben Korrekturen als Rechnung mit negativem Betrag).
  - Rechnung: jeder andere Beleg mit Zahlbetrag über null.
  - Ein Beleg der anderen Art wird an der Datei abgelehnt („Das ist eine Gutschrift. Verschicke sie über einen Anlass für Gutschriften.“) und lässt sich nicht bestätigen. Bei Werten von Hand gilt die Belegart des Anlasses.
- Ein Rechnungs-Anlass ist immer **persönlich** (Vorrang beim Tageslimit) und hat **keinen Abmeldelink**; das Formular zeigt beides nicht zur Wahl. Die Vorlage darf `{{unsubscribe.url}}`, `occasion.*` und `event.*` nicht enthalten; Speichern des Anlasses und Bestätigen eines Durchgangs lehnen sonst ab und nennen den Grund.
- Umgekehrt lehnen manuelle Anlässe und Anlässe mit Datumsregel eine Vorlage mit `invoice.*` ab (Speichern und Bestätigen, wie `usesOccasionValues`).
- **[Claude]** Wird die Vorlage später so geändert, dass sie nicht mehr passt, lehnt das Speichern der Vorlage das nicht ab (wie heute bei `occasion.*` in einem manuellen Anlass). Der Rechnungsablauf zeigt das Problem schon beim Öffnen, vor dem ersten Hochladen, und das Bestätigen lehnt ab.
- Vorlage aus dem Bereich, Absender für den Bereich freigegeben, Archivieren statt Löschen, sobald Wellen bestehen: wie bei jedem Anlass (`checkChoices`, `removeOccasion`).
- Der manuelle Ablauf (`/occasions/<id>/send`) zeigt für einen Rechnungs-Anlass die Nicht-gefunden-Seite, der Rechnungsablauf für jeden anderen Anlass.

### 6.2 Rechte

| Aktion | Wer |
|---|---|
| Rechnungs-Anlass ansehen, seine Wellen in der Versandübersicht | `read` im Bereich |
| Anlegen, ändern, archivieren | `edit` im Bereich |
| Rechnungsablauf öffnen, Dateien hochladen, Testmail, bestätigen | `send` im Bereich und Sicht auf Partner (`loadContactAccess`, Basisfelder) |
| Partner im Ablauf anlegen | zusätzlich `edit` im Partner-Bereich; ohne das Recht zeigt der Ablauf einen Hinweis statt der Schaltfläche |
| Rechnungs-E-Mail eines Partners ändern | wer den Partner bearbeiten darf |

### 6.3 Seite des Anlasses

Wie bei einem manuellen Anlass (Teilplan 4): Einstellungen, letzte Wellen, Schaltfläche „Rechnungen versenden“ ab `send`.

### 6.4 Widerspruch und Sperre

- **[Claude]** Ein Widerspruch (für den Bereich oder einen Anlass) hält eine Rechnung **nicht** auf: Eine Rechnung ist keine Werbung, sondern Teil des Vertrags; sie trägt nie einen Abmeldelink (Spec 6.6). Die Kontaktseite bietet Rechnungs-Anlässe bei „Widerspruch für einen Anlass“ nicht an.
- **[Claude]** Die **Sperre** („Keine Mails mehr“) hält auch eine Rechnung auf: Sie steht für Fälle wie eine aufgelöste Firma. Der Ablauf zeigt das an der Rechnung („Für diesen Partner ist ‚Keine Mails mehr‘ gesetzt“) und lässt sie nicht bestätigen.
- Eine Markierung „E-Mail ungültig“ der Adresse, an die die Rechnung ginge, hält sie ebenfalls auf (7.3).

---

## 7. Rechnungs-E-Mail am Partner

### 7.1 Feld

- Neues optionales Feld `invoiceEmail` (Spalte `invoice_email`) nur für Partner; **[Claude]** Basisfeld wie die E-Mail (sichtbar für jeden, der Partner sieht).
- Wird wie jede Adresse über `normalizeEmail` gespeichert und geprüft. Es ist nicht eindeutig und gehört nicht zum Kontaktschlüssel (`email:<address>` bleibt an der normalen Adresse).
- Partnerformular, Partner-Detailseite und Partner-Import (optionale Spalte in der Zuordnung, Leerwert wie bei anderen optionalen Feldern) bekommen das Feld.

### 7.2 Rechnungsadresse

Die **Rechnungsadresse** eines Partners ist `invoiceEmail`, wenn gesetzt, sonst `email`. Rechnungsmails gehen immer an die aktuelle Rechnungsadresse; der Preparer prüft sie vor jeder Mail erneut (wie bei persönlichen Mails).

### 7.3 Rückläufer

- Eine Markierung „E-Mail ungültig“ hängt weiter an Kontaktart, Kontaktschlüssel und Adresse (Teilplan 4, R15). Sie gilt für eine Mail, solange die Adresse dieser Mail die markierte ist: für Rechnungen die Rechnungsadresse, sonst die E-Mail.
- Die Kontaktliste zeigt „E-Mail ungültig“ weiter für die normale Adresse. Die Kontaktseite zeigt eine Markierung der Rechnungs-E-Mail an diesem Feld, mit „Markierung aufheben“ wie bisher.
- **[Claude]** Gleichen sich Rechnungs-E-Mail und E-Mail, ist es dieselbe Markierung (der Schlüssel enthält die Adresse). Markierungen aus Rechnungsmails zählen wie jede andere in der Zahl bei „Versand“, im Dashboard und in der Versandübersicht.
- Prallt die Rechnungs-E-Mail ab, betrifft das nur Rechnungen; prallt die normale Adresse ab und ist keine Rechnungs-E-Mail gesetzt, betrifft es beides.

---

## 8. Der Rechnungsablauf

Route `/occasions/<id>/invoices` (Datei wie beim manuellen Ablauf mit `_`, damit sie nicht im Layout der Seite des Anlasses liegt). Ein Bildschirm, kein Schritt-Assistent.

### 8.1 Dateien ablegen

- Eine Ablagefläche nimmt PDF- und XML-Dateien an (Dateiauswahl und Ziehen, beides per Tastatur erreichbar). Jede Datei wird sofort einzeln hochgeladen (`storeAttachment`, eine Anfrage pro Datei) und im Browser ausgelesen (8.2).
- Aus den Dateien bildet die App **Rechnungen**:
  - eine ZUGFeRD-PDF (mit eingebetteter XRechnung): eine Rechnung, die PDF ist der Anhang;
  - eine PDF und eine XML mit demselben Dateinamen ohne Endung (Groß- und Kleinschreibung egal): eine Rechnung, beide sind Anhänge;
  - jede übrige PDF oder XML: eine eigene Rechnung. Eine Rechnung aus nur einer PDF bietet „XML zuordnen“, eine aus nur einer XML „PDF zuordnen“ (Auswahl unter den übrigen Dateien des Durchgangs).
- **[Claude]** Höchstens 10 Rechnungen pro Durchgang, je Rechnung höchstens eine PDF und eine XML. Der Durchgang hat eine Schaltfläche „Alles verwerfen“, die seine hochgeladenen Dateien entfernt (`removeAttachment`).
- **[Claude]** Nach einem Neuladen beginnt der Ablauf leer; noch nicht bestätigte Dateien sind nicht mehr im Browser (Anhänge werden nie ausgeliefert). Hat der Benutzer noch freie Dateien in diesem Anlass, nennt der Ablauf ihre Zahl mit „Verwerfen“. Sonst entfernt sie die Zeitsteuerung nach einem Tag (`attachmentCleanup`, wie bisher).

### 8.2 Auslesen (im Browser)

- **XML:** UBL `Invoice` und `CreditNote` sowie CII `CrossIndustryInvoice` (XRechnung, ZUGFeRD 2.x / Factur-X). Gelesen mit dem `DOMParser` des Browsers. **[Claude]** Eine Datei mit `<!DOCTYPE` wird nicht ausgelesen (keine Entitäten), ebenso eine über 1 MiB; die Rechnung bleibt dann eine Rechnung mit Werten von Hand.
- **ZUGFeRD/Factur-X:** die eingebettete Datei der PDF (`/EmbeddedFiles` bzw. `/AF`, üblich `factur-x.xml`, `zugferd-invoice.xml`, `xrechnung.xml`), dann wie XML. Dafür braucht der Browser eine PDF-Bibliothek; sie lädt nur per dynamischem `import()` beim ersten Auslesen (Regel „schwere Browser-Bibliotheken“ in `AGENTS.md`, CI-Bundle-Check ergänzen). Die Wahl der Bibliothek ist dem Builder überlassen (16), mit diesen Bedingungen: gepflegt, freie Lizenz, kein `eval`/`new Function`, kein Worker aus `blob:` (CSP), liest PDF 1.5+ mit Objekt- und Xref-Streams und Flate-Kompression.
- Gelesen werden (Bezeichnung nach EN 16931):

| Wert | EN 16931 | Verwendung |
|---|---|---|
| Rechnungsnummer | BT-1 | `{{invoice.number}}` |
| Rechnungsdatum | BT-2 | `{{invoice.date}}` |
| Fälligkeit | BT-9 | `{{invoice.dueDate}}` |
| Belegart | Wurzelelement (UBL), Typcode BT-3 (CII) | Zuordnung zu Rechnung oder Gutschrift (6.1) |
| Währung | BT-5 | Format des Betrags |
| Zahlbetrag | BT-115 | `{{invoice.amount}}` |
| Käufer-Name | BT-44 | Anzeige beim Vorschlag, Vorbelegung beim Anlegen eines Partners |
| Käufer-Kennung | BT-46 | Abgleich mit der Kundennummer (8.3) |
| Käufer-E-Mail | BT-49 mit Schema `EM`, sonst BT-58 | Abgleich mit den Adressen (8.3) |

- Fehlt ein Wert oder schlägt das Auslesen fehl, trägt man ihn von Hand ein; die Rechnung nennt den Grund kurz („Keine XRechnung gefunden“, „Datei nicht lesbar“).
- Die gelesenen Werte sind **Vorschläge**. Der Server vertraut ihnen nicht mehr als einer Eingabe von Hand und prüft alles mit zod (8.6).

### 8.3 Partner vorschlagen und bestätigen

- **[Claude]** Vorschlag in dieser Reihenfolge: Partner, deren Kundennummer der Käufer-Kennung (BT-46) gleicht; sonst Partner, deren E-Mail oder Rechnungs-E-Mail der Käufer-E-Mail gleicht (beide über `normalizeEmail`). Mehrere Treffer erscheinen alle zur Wahl.
- Kein Treffer: Suche über die Basisfelder (wie die Empfängersuche des manuellen Ablaufs) oder „Partner anlegen“ mit Firma bzw. Name und Käufer-E-Mail vorbelegt (Partnerformular im Dialog; Rechte 6.2). Ist die Käufer-E-Mail eine andere als die normale Adresse eines gewählten Partners, schlägt der Dialog vor, sie als Rechnungs-E-Mail einzutragen.
- **Bestätigen ist Pflicht** für jede Rechnung, auch beim einzigen Treffer (Spec 6.4). Die bestätigte Rechnung zeigt den Partner (Anzeigename, Kundennummer) und die Rechnungsadresse, an die die Mail gehen wird.
- **[Claude] Warnungen** an der Rechnung (sie halten nicht auf): Die Käufer-E-Mail der Datei gleicht keiner Adresse des gewählten Partners; ein Wert wurde gegenüber der Datei geändert („geändert, in der Datei: …“).
- **Sperre, keine Rechnungsadresse, Markierung „E-Mail ungültig“ der Rechnungsadresse:** halten auf; die Rechnung nennt den Grund.

### 8.4 Werte und persönlicher Satz

- Pro Rechnung: Rechnungsnummer, Rechnungsdatum, Fälligkeit, Betrag mit Währung (vorbelegt aus der Datei, änderbar) und das Feld **„Persönlicher Satz (optional)“** (mehrzeilig).
- Pflicht sind die Werte, deren Platzhalter die Vorlage des Anlasses nutzt, und immer die Rechnungsnummer; der persönliche Satz ist nie Pflicht. **[Claude]** Grenzen: Nummer 1–100 Zeichen, Betrag mit höchstens zwei Nachkommastellen und größer als null, Währung als ISO-4217-Code (vorbelegt `EUR`), persönlicher Satz höchstens 1000 Zeichen.
- **[Claude] Betrag einer Gutschrift:** immer ohne Vorzeichen, als gutgeschriebener Betrag; ein negativer Zahlbetrag aus der Datei wird positiv übernommen. Die Vorlage sagt „wir schreiben … gut“, nicht das Zeichen.
- **Schon verschickt:** Gibt es in einer Welle dieses Anlasses einen Eintrag mit derselben Rechnungsnummer, der nicht abgebrochen oder übersprungen ist, warnt die Rechnung mit dem Datum dieser Welle (hält nicht auf). Zweimal dieselbe Nummer im selben Durchgang lehnt das Bestätigen ab.

### 8.5 Vorschau, Testmail, Bestätigen

- **Vorschau** der gewählten Rechnung mit den Werten des bestätigten Partners (`previewValues`) und der Rechnung, kompiliert im Browser wie im manuellen Ablauf (`useCompiledPreview`, ohne Abmeldelink); dazu die Namen der Anhänge.
- **Testmail** an die eigene Adresse für die gewählte Rechnung, mit ihren Dateien und Werten, „[Test] “ vor dem Betreff, ohne Abmeldelink; Grenzen und Protokoll wie die Testmail aus Teilplan 4 (`TEST_MAILS_PER_HOUR`, `test_mail_claims`, `wave.test_sent`).
- **Versand** sofort oder zu einem geplanten Zeitpunkt (wie im manuellen Ablauf, `scheduledInstant`).
- **Bestätigungsdialog:** „N Rechnungen an N Partner“, mit Liste (Partner, Rechnungsnummer, Rechnungsadresse) und den Warnungen aus 8.3 und 8.4; ein gegenüber der Datei geänderter Wert steht dort noch einmal mit beiden Fassungen. **[Claude]** Der Server bekommt nur die eingegebenen Werte, keine gelesenen und keinen Hash der Datei: Die Warnung gehört dahin, wo der Mensch entscheidet, und das Protokoll nennt ohnehin keine Beträge.

### 8.6 Was das Bestätigen tut

Eine Server-Funktion `confirmInvoices` (Rechte 6.2), Eingabe pro Rechnung: Partner-ID, die IDs ihrer Dateien, die Werte, der persönliche Satz; dazu der Schlüssel des Ablaufs (`requestId`, abgeleitet wie im manuellen Ablauf, `flow-key.ts`) und der Startzeitpunkt.

- Prüft vor jeder Zeile: Anlass lebt, Auslöser `invoice`, nicht archiviert; Vorlage kompiliert ohne Abmeldelink und ohne `occasion.*`/`event.*`; jeder genutzte `invoice.*`-Platzhalter hat einen Wert; Partner existiert, ist ein Partner, keine Sperre, Rechnungsadresse vorhanden und nicht markiert; Dateien sind freie Dateien dieses Anlasses, **[Claude]** die der Benutzer selbst hochgeladen hat (eine Rechnungsdatei gehört zu genau einem Durchgang; die Datei eines Kollegen lässt sich so weder versehentlich noch mit einer gebauten Anfrage einem anderen Partner anhängen), vom Typ PDF oder XML, je Rechnung höchstens eine pro Typ; Graph-Größe pro Mail (`graphRequestBytes` mit den Dateien dieser Rechnung); Rechnungsnummern im Durchgang verschieden; Start nicht in der Vergangenheit und höchstens ein Jahr voraus.
- **[Claude] Zweite Bestätigung mit demselben Schlüssel:** Zwei Tabs, die vor einer Bestätigung geöffnet wurden, teilen den Schlüssel. Gibt es zum Schlüssel schon eine Welle, antwortet `confirmInvoices` nur dann mit dieser Welle (`existing`), wenn ihre Einträge genau die angefragten Dateien tragen (derselbe Durchgang, ein zweiter Klick). Sonst antwortet es `stale` („Inzwischen wurde ein anderer Durchgang bestätigt. Bitte lade die Seite neu.“) und legt nichts an; die Dateien dieses Tabs bleiben frei.
- Dann eine Transaktion wie `confirmWave`: Anlass `for share`, Welle mit `request_id` (`on conflict do nothing`, eine zweite Bestätigung desselben Ablaufs bekommt die Welle, siehe oben), pro Rechnung ein Eintrag über `insertWaveEntries` (Priorität persönlich) mit seinem Kontakt in `wave_contacts` (Adresse = Rechnungsadresse), seiner Zeile mit den Rechnungswerten und seinen Dateien (unter derselben Zeilensperre wie bei `confirmWave`, nur freie Dateien dieses Anlasses), `wave.created` (`wave:<id>`, `{ occasionId, mails }`).
- Ein Durchgang „sofort“ stößt den Postausgang an (`kickRun`), wie eine manuelle Welle.
- Danach zeigt die Seite des Anlasses den Hinweis zur Welle einmal (`waveNotice` im History-State).

### 8.7 Versand einer Rechnungsmail

- Der Preparer erkennt einen Rechnungs-Eintrag an seiner Zeile mit Rechnungswerten. Er prüft den Kontakt erneut: gelöscht, Sperre, keine Rechnungsadresse, Markierung der Rechnungsadresse → übersprungen mit dem Code wie bisher (`deleted`, `suppressed`, `noEmail`, `invalidEmail`). Widersprüche zählen nicht (6.4). Die Mail geht an die aktuelle Rechnungsadresse.
- Werte: `sendingValues` des Kontakts plus die Rechnungswerte der Zeile; Dateien: die des Eintrags (nicht die der Welle). Fehlt eine Datei im Speicher: `attachmentMissing` wie bisher.
- Deterministisch wie jeder Preparer: dieselbe Zeile ergibt dieselbe Mail (Resend-Idempotenz, Teilplan 4).

---

## 9. Platzhalter und Startvorlage „Rechnung“

- Neue Gruppe `invoice` in der Platzhalter-Registry, nur im Text: `invoice.number`, `invoice.date`, `invoice.dueDate`, `invoice.amount`, `invoice.note`.
- **Formate** (Mails an Kontakte sind deutsch): Daten deutsch lang wie `occasion.date` („12. März 2027“); Betrag deutsch mit Tausenderpunkt und Komma, `EUR` als „€“ dahinter („1.234,56 €“), andere Währungen mit ihrem Code („1.234,56 USD“). `invoice.note` wird wie jeder Wert maskiert; Zeilenumbrüche werden in HTML zu Zeilenumbrüchen, im Nur-Text bleiben sie.
- **Leerer persönlicher Satz:** Besteht ein Textbaustein-Absatz nur aus `{{invoice.note}}` und ist der Wert leer, entfällt der ganze Absatz in HTML und Nur-Text. Steht der Platzhalter mit anderem Text im Absatz, wird er nur leer ersetzt. Das ist kein bedingter Textblock: Es gibt keine Bedingung in der Vorlage, nur keinen leeren Absatz.
- In jeder Vorlage erlaubt; der Editor zeigt Beispielwerte. Erlaubt nur für Rechnungs-Anlässe (6.1). Nie in globalen Layouts (wie `occasion.*`).
- Die kompilierte Fassung der Welle hat Slots für `invoice.*`; der Preparer füllt sie aus der Zeile des Eintrags (wie `occasion.*` aus dem Merkbuch).
- **Startvorlage „Rechnung“:** im Code, deutsch, mit Briefanrede, Rechnungsnummer, Betrag, Fälligkeit, einem Absatz nur mit `{{invoice.note}}` und Gruß mit `{{brand.name}}`; ohne Abmeldelink; besteht die Speicherprüfungen in jedem Bereich. Den Text schreibt der Builder.
- **Startvorlage „Gutschrift“:** ebenso, mit Gutschriftnummer (`{{invoice.number}}`), Datum, gutgeschriebenem Betrag und persönlichem Satz, ohne Fälligkeit.
- Die Platzhalter heißen für beide Belegarten `invoice.*`; der Editor beschriftet sie neutral („Belegnummer“, „Belegdatum“, „Betrag“, „Fälligkeit“, „Persönlicher Satz“).

---

## 10. Anhänge pro Mail und XML

- `attachments` bekommt eine optionale Zuordnung zu einem **Eintrag** (`entry_id`, Kaskade mit dem Eintrag). Eine Datei hängt entweder an einer Welle (manueller Anlass, wie bisher) oder an einem Eintrag (Rechnung); vor dem Bestätigen an keinem von beiden (frei).
- Neuer Typ `application/xml`, **nur in Rechnungs-Anlässen**. **[Claude]** Erkennung auf dem Server ohne XML-Parser: gültiges UTF-8 (optional mit BOM), nach Leerraum beginnt der Inhalt mit `<?xml` oder `<`, kein `<!DOCTYPE`. Der Name behält die Endung `.xml`.
- **[Claude] Grenzen in Rechnungs-Anlässen:** höchstens 20 freie Dateien und 40 MiB pro Anlass **und Benutzer** (zehn Rechnungen mit PDF und XML; liegengebliebene Dateien eines Kollegen sperren niemanden), jede Datei höchstens 4 MiB wie bisher. Manuelle Anlässe behalten 5 Dateien und 20 MiB pro Anlass.
- `deleteFreeAttachment`, `attachmentCleanup` und die Sperrregeln (`for update`, nur freie Dateien) gelten für Rechnungsdateien wie für alle anderen. „Frei“ heißt weiter `wave_id` leer: `confirmInvoices` setzt `wave_id` **und** `entry_id`, damit Aufräumen, Löschen und die Sperre einer Datei unverändert bleiben.
- Der Preparer liest die Dateien eines Rechnungs-Eintrags pro Mail (`entry_id`). Die Dateien, die eine Welle allen ihren Mails anhängt, liest er weiter einmal pro Lauf (`startRun`), aber nur die ohne `entry_id`; sonst bekäme jede Rechnungsmail die Dateien aller Rechnungen der Welle.
- **Transporte:** `AttachmentType` (`server/sending/transport.ts`) wird um `application/xml` und (6b) `text/calendar` erweitert. MIME (und damit Graph) und Resend (`content_type`) reichen den Typ schon durch. Die Prüfung der Datenbank bekommt `application/xml`; `.ics` wird nie gespeichert.

---

## 11. Termin pro Welle (6b)

### 11.1 Eingabe

- Im manuellen Ablauf (`/occasions/<id>/send`) bekommt der Schritt „Anhänge“ einen Abschnitt **„Termin“**: Titel, Ort, Beginn, Ende und „ganztägig“. Beginn und Ende sind Datum und Uhrzeit auf der Uhr des Vereins (`CalendarDateTime`, `Europe/Berlin`), ganztägig nur Daten. Ende nach Beginn (ganztägig: Ende am oder nach dem Beginn).
- **[Claude]** Pflicht sind alle vier Angaben, sobald der Abschnitt genutzt wird; Pflicht ist der Abschnitt, sobald die Vorlage einen `event.*`-Platzhalter enthält.
- Kontrollkästchen **„Kalendereintrag (.ics) anhängen“**, nur mit ausgefülltem Termin.
- **[Claude]** Grenzen: Titel und Ort je höchstens 200 Zeichen, Beginn nicht mehr als zwei Jahre voraus.

### 11.2 Platzhalter

- Neue Gruppe `event`, nur im Text: `event.title`, `event.location`, `event.start`, `event.end`.
- **[Claude] Formate:** mit Uhrzeit „Samstag, 12. Juni 2027, 18:00 Uhr“; ganztägig „Samstag, 12. Juni 2027“, für `event.end` der letzte Tag (bei einem eintägigen Termin derselbe wie `event.start`).
- Die Werte gelten für alle Mails der Welle: **[Claude]** Sie werden beim Bestätigen wie CD-Werte in die kompilierte Fassung eingesetzt (kein Slot pro Mail). Die Welle speichert den Termin (für die `.ics` und die Versandübersicht).
- In jeder Vorlage erlaubt; der Editor zeigt Beispielwerte. Ein Anlass mit Datumsregel oder Rechnung lehnt eine Vorlage mit `event.*` ab; eine manuelle Welle ohne Termin lehnt sie ab (wie ein fehlender CD-Pflichtwert). Nie in globalen Layouts.
- Vorschau und Testmail im manuellen Ablauf zeigen die eingegebenen Werte; die Testmail trägt die `.ics` mit.
- **[Claude]** Die Startvorlage „Einladung“ (Teilplan 3) bekommt `{{event.title}}`, `{{event.start}}` und `{{event.location}}` statt der Angaben in eckigen Klammern. Bestehende Vorlagen, die aus ihr kopiert wurden, bleiben, wie sie sind. Eine Welle aus einer neuen Kopie braucht dann einen Termin; E2E-Tests, die aus „Einladung“ versenden, geben ihn ein.

### 11.3 Die `.ics`

- RFC 5545, `METHOD:PUBLISH`, ein `VEVENT` mit `UID` aus der ID der Welle und dem Host von `APP_URL`, `DTSTAMP` aus dem Zeitpunkt der Welle, `SUMMARY`, `LOCATION`, `DTSTART`/`DTEND` (mit Uhrzeit als UTC-Zeitpunkte, ganztägig als `VALUE=DATE` mit exklusivem Ende), Maskierung von Komma, Semikolon, Backslash und Zeilenumbruch, Zeilenfaltung nach 75 Oktetten. Kein `ORGANIZER`, kein `ATTENDEE`: Ohne sie zeigen Mailprogramme keine Zu- und Absage-Knöpfe.
- Erzeugt beim Vorbereiten jeder Mail aus dem gespeicherten Termin, ohne Speicherobjekt; dieselbe Welle ergibt Byte für Byte dieselbe Datei. Anhang `text/calendar; charset=utf-8; method=PUBLISH`, Name aus dem Titel (bereinigt, `.ics`).
- Zählt bei der Graph-Größe mit (wenige hundert Bytes).
- **[Claude]** Ein gewöhnlicher Anhang, kein `text/calendar`-Teil im Mailtext: Ein solcher Teil macht die Mail in Outlook und Gmail zu einer Einladung mit Zu- und Absage. Outlook, Apple Mail und Gmail bieten bei einem `.ics`-Anhang das Übernehmen in den Kalender an.

---

## 12. Rechte, Protokoll, Sicherheit und Datenschutz

- **Rechte:** Tabelle 6.2; Termin wie der manuelle Ablauf (`send`).
- **Aktivitätsprotokoll:** Anlass angelegt/geändert/archiviert wie bisher; `wave.created` mit `{ occasionId, mails }`; Testmail `wave.test_sent`; Partner angelegt/geändert wie bisher (`auditTarget`). **Nie** Rechnungsnummern, Beträge, Adressen oder Termin-Angaben im Protokoll.
- **Logs und Fehlercodes:** nur Codes über `errorLabel`; neue Ablehnungen und Überspringgründe bekommen Texte (`outbox.code.<code>`, `overview-texts.test.ts`).
- **Parser:** XML und PDF werden nur im Browser ausgelesen; der Server prüft nur Signatur und Form der Dateien (10) und die Werte mit zod. Kein `DOCTYPE`, keine Entitäten, Größengrenzen (8.2).
- **Kein Wert wird erneut gelesen:** Rechnungswerte, persönlicher Satz und Termin-Angaben sind Werte im Sinne der Mail-Regeln (`stripMarkers`, `escapeHtml`, `cleanHeaderText`); ein Platzhalter darin bleibt Text.
- **Speicher:** Rechnungsdateien sind private Objekte unter `attachments/<id>` wie alle Anhänge; nie ausgeliefert.
- **Datenschutz:** Rechnungswerte liegen pro Eintrag und gehen mit dem Eintrag (Kaskade); Aufbewahrung und Löschfrist kommen in Teilplan 7 (14).
- **Versandübersicht:** Einträge einer Rechnungswelle zeigen zusätzlich die Rechnungsnummer (nur für Benutzer mit `read` im Bereich), nie den Betrag. Wellen mit Termin zeigen den Titel.

---

## 13. Lieferung

Ein Design, zwei Pull Requests, jeder mit lauffähiger, getesteter Software und eigenem Changeset (`minor`):

- **6a – Rechnungen:**
  - Auslöser `invoice` mit Belegart Rechnung oder Gutschrift und Regeln (6), Rechnungs-E-Mail am Partner (7), Anhänge pro Eintrag und XML (10).
  - Rechnungsablauf mit Auslesen im Browser, Vorschlag, Bestätigen, Vorschau, Testmail und `confirmInvoices` (8); Preparer für Rechnungs-Einträge.
  - Platzhalter `invoice.*`, Regel für den leeren persönlichen Satz, Startvorlagen „Rechnung“ und „Gutschrift“ (9).
  - Rechnungsnummer in der Versandübersicht.
- **6b – Termine:**
  - Termin im manuellen Ablauf, Platzhalter `event.*`, `.ics` im Preparer und in der Testmail (11); Startvorlage „Einladung“ mit `event.*`.

README, AGENTS (Glossar: Rechnung `invoice`, Gutschrift `creditNote`, Belegart `documentType`, Rechnungs-E-Mail `invoiceEmail`, Rechnungsadresse, persönlicher Satz `invoice.note`, Termin `event`) und CONTRIBUTING werden in jedem PR mitgezogen. E2E bekommt ein neues Playwright-Projekt **`invoices`** (abhängig von `automatic`, nutzt dessen Graph-Absender und die Partner aus `contacts`); 6b ergänzt das Projekt `sending` oder `invoices` um eine Einladung mit Termin.

---

## 14. Änderungen an Spec und Fahrplan

Im selben Schritt wie dieses Design:

- **Spec 5:** Auslöser „Rechnung“ als dritte Möglichkeit; Partner-Feld Rechnungs-E-Mail; Anhänge einer Rechnung gehören zur einzelnen Mail.
- **Spec 6.4 (Rechnungen):** eigener Ablauf; Gutschriften in eigenen Anlässen; Formate (PDF, XML, PDF und XML, ZUGFeRD 2.x); Auslesen im Browser; Werte Nummer, Datum, Fälligkeit, Betrag (Käufer-E-Mail und Kundennummer nur für den Vorschlag); persönlicher Satz; Rechnungsadresse; Widerspruch hält Rechnungen nicht auf, die Sperre schon.
- **Spec 6.4 (Einladungen):** Termin pro Welle mit Platzhaltern; `.ics` ohne Zu- und Absage.
- **Fahrplan:** Teilplan 6 in zwei PRs (6a, 6b); „Platzhalter `invoice.*`, Startvorlage Rechnung“ (aus Teilplan 3) und „Rechnung erzwingt Abmeldelink aus, nutzt die Anhänge“ (aus Teilplan 4) als erledigt markieren, sobald gemergt; für Teilplan 7: Löschfrist für Rechnungswerte und Rechnungsdateien mit dem Versandprotokoll, Termine der Wellen.

---

## 15. Tests (Pflicht)

- **Unit:**
  - Auslesen: UBL `Invoice`, UBL `CreditNote`, CII mit Typcode 380 und 381; jede Quelle der Käufer-E-Mail (BT-49 `EM`, BT-58); fehlende Werte; `DOCTYPE` und Übergröße abgelehnt; Datei, die keine Rechnung ist.
  - Belegart: Gutschrift (`CreditNote`, 381, negativer Betrag) und Rechnung werden zugeordnet; ein Beleg der anderen Art wird im jeweiligen Anlass abgelehnt; der Betrag einer Gutschrift wird ohne Vorzeichen übernommen.
  - ZUGFeRD: im Test gebaute PDFs mit eingebetteter XML (unkomprimiert und mit Flate), ohne eingebettete Datei, beschädigt. Keine binären Fixtures: Die Test-PDFs entstehen im Test als Text bzw. mit `fflate`.
  - Paaren über den Dateinamen; Vorschlag nach Kundennummer, dann E-Mail und Rechnungs-E-Mail; mehrere Treffer.
  - Formate von `invoice.*` und `event.*` (Betrag mit Tausenderpunkt, andere Währung, ganztägig, Zeitumstellung).
  - Leerer persönlicher Satz: Absatz entfällt in HTML und Nur-Text; mit anderem Text nur leer; Zeilenumbrüche; Maskierung (ein Platzhalter im Satz bleibt Text).
  - `.ics`: Felder, Maskierung, Zeilenfaltung, ganztägig, Zeitumstellung, Byte-gleich bei gleicher Welle.
  - Snapshots: Startvorlage „Rechnung“ mit und ohne persönlichen Satz; „Gutschrift“; „Einladung“ mit `event.*`.
- **Datenbank (PGlite):**
  - `confirmInvoices`: Welle mit einem Eintrag pro Rechnung, Zeile mit Werten, Dateien am Eintrag; zweite Bestätigung desselben Ablaufs gibt dieselbe Welle; jede Ablehnung aus 8.6 schreibt nichts.
  - Rechte (Tabelle 6.2), Admin ohne Bereichsrecht darf nichts.
  - Regeln aus 6.1 in beide Richtungen (Vorlage mit `invoice.*` im manuellen Anlass, mit `unsubscribe.url` oder `event.*` im Rechnungs-Anlass).
  - Preparer: Rechnungsadresse statt E-Mail; Widerspruch hält nicht auf; Sperre, fehlende Adresse und Markierung der Rechnungsadresse überspringen; Markierung der normalen Adresse hält eine Rechnung an die Rechnungs-E-Mail nicht auf; Dateien des Eintrags.
  - Rechnungs-E-Mail: Formular, Import (Spalte, Leerwert), Normalisierung; Schlüsselwechsel bewegt nichts Neues.
  - Warnung „schon verschickt“; doppelte Nummer im Durchgang.
  - XML als Anhang nur in Rechnungs-Anlässen; Grenzen 20 Dateien / 40 MiB; Aufräumen freier Rechnungsdateien.
  - Termin: manuelle Welle mit `event.*` ohne Termin wird abgelehnt; mit Termin speichert die Welle ihn.
- **PostgreSQL (`*.postgres.test.ts`):** Löschen einer freien Rechnungsdatei gleichzeitig mit `confirmInvoices`: entweder ist die Datei am Eintrag oder das Bestätigen lehnt ab, nie ein Eintrag mit fehlender Datei.
- **E2E (Projekt `invoices`, gegen Nachbau-Server und Mailpit):**
  - Rechnungs-Anlass aus der Startvorlage anlegen; eine im Test gebaute ZUGFeRD-PDF ablegen; Werte und Vorschlag erscheinen; bestätigen, persönlicher Satz, Testmail, Versand; in Mailpit genau eine Mail an die Rechnungs-E-Mail des Partners mit der PDF, ohne `List-Unsubscribe`, mit Betrag und Satz.
  - PDF und XML getrennt mit gleichem Namen werden eine Rechnung mit zwei Anhängen.
  - Partner im Ablauf anlegen, wenn keiner passt.
  - Einladung mit Termin (6b): Text nennt den Termin, Anhang `.ics` in Mailpit.
  - axe auf allen neuen Seiten, Abschnitten und Dialogen; die CSP-Fixture sieht keine Verletzung (auch beim dynamischen Laden der PDF-Bibliothek).

---

## 16. Dem Builder überlassen

- Datenbankschema im Detail (Tabelle der Rechnungswerte pro Eintrag, `attachments.entry_id`, Termin an der Welle, `contacts.invoice_email`), Namen der Server-Funktionen außer `confirmInvoices`.
- Wahl der PDF-Bibliothek nach den Bedingungen in 8.2, mit Begründung im Plan (Pflege, Größe, Lizenz, CSP).
- Aufbau des Rechnungsablaufs und des Termin-Abschnitts, Texte (de/en), Startvorlagen.
- Wie der Preparer Rechnungs-Einträge erkennt und wie die Zählungen der Versandübersicht Rechnungswellen behandeln.
- Wie die Regel für den leeren Absatz im Renderer sitzt (Kompilieren oder Füllen), solange Vorschau und Versand dieselbe Logik nutzen.

---

## 17. [Claude]-Entscheidungen zur Prüfung

1. Widerspruch (Bereich, Anlass) hält eine Rechnung nicht auf; Rechnungs-Anlässe stehen nicht in der Auswahl „Widerspruch für einen Anlass“; die Sperre hält auf.
2. Rechnungs-E-Mail ist ein Basisfeld, nicht eindeutig, nicht Teil des Kontaktschlüssels.
3. Höchstens 10 Rechnungen pro Durchgang, je eine PDF und eine XML; freie Rechnungsdateien bis 20 Stück und 40 MiB pro Anlass und Benutzer; ein Durchgang nimmt nur eigene Dateien.
4. Nach einem Neuladen beginnt der Ablauf leer; freie Dateien des Benutzers lassen sich verwerfen, sonst räumt die Zeitsteuerung nach einem Tag auf.
5. XML mit `DOCTYPE` oder über 1 MiB wird nicht ausgelesen; Erkennung von XML auf dem Server ohne Parser.
6. Zusätzlicher Wert `invoice.date` (Rechnungsdatum, BT-2); Käufer-E-Mail kein Platzhalter.
7. Vorschlag zuerst über die Kundennummer (BT-46), dann über E-Mail und Rechnungs-E-Mail.
8. Warnungen (halten nicht auf): Käufer-E-Mail passt nicht zum gewählten Partner; Wert gegenüber der Datei geändert; Rechnungsnummer schon verschickt.
9. Grenzen der Werte: Nummer 1–100 Zeichen, Betrag mit zwei Nachkommastellen, ISO-4217-Währung, persönlicher Satz bis 1000 Zeichen.
10. Leerer persönlicher Satz: Absatz nur aus `{{invoice.note}}` entfällt.
11. Rechnungsnummer (nicht der Betrag) in der Versandübersicht.
12. ZUGFeRD 1.0 nicht unterstützt.
13. Termin: alle vier Angaben Pflicht, ganztägig möglich, Titel und Ort bis 200 Zeichen, höchstens zwei Jahre voraus.
14. `event.start` und `event.end` als lange deutsche Angabe mit Wochentag und Uhrzeit.
15. Termin-Werte beim Bestätigen wie CD-Werte eingesetzt; `.ics` mit UTC-Zeitpunkten, ohne Organisator und Teilnehmer.
16. Startvorlage „Einladung“ bekommt `event.*` statt eckiger Klammern.
17. E2E-Projekt `invoices` hinter `automatic`.
18. Zweite Bestätigung mit demselben Schlüssel: `existing` nur bei denselben Dateien, sonst `stale`.
19. Eine später unpassende Vorlage zeigt der Rechnungsablauf beim Öffnen; das Speichern der Vorlage lehnt nicht ab.
20. Gleiche Rechnungs- und normale Adresse teilen eine Markierung; Markierungen aus Rechnungsmails zählen überall mit.
21. Der Server bekommt nur die eingegebenen Werte; geänderte Werte zeigt der Bestätigungsdialog.
22. `.ics` als gewöhnlicher Anhang, kein Kalenderteil im Mailtext.
23. Gutschrift = UBL `CreditNote`, CII 381 oder negativer Zahlbetrag; Betrag einer Gutschrift ohne Vorzeichen; Beleg der anderen Art wird abgelehnt; Platzhalter für beide Belegarten `invoice.*` mit neutralen Beschriftungen.
