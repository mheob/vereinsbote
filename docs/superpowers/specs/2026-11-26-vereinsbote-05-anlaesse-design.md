# Vereinsbote – Teilplan 5: Automatische Anlässe (Design)

Stand: 2026-11-26 · Status: freigegeben am 2026-11-26

Ergänzt die Spec `2026-11-23-vereinsbote-design.md` (Abschnitte 5, 6.3, 6.10 und 7) für Teilplan 5 des Fahrplans. Wo dieses Dokument von der Spec abweicht, gilt dieses Dokument; die Spec wird im selben Schritt angepasst (siehe 15). Es baut auf den Designs von Teilplan 2 (`…-02-kontakte-design.md`), 3 (`…-03-gestaltung-design.md`) und 4 (`…-04-versand-design.md`) und auf dem Code auf, den sie beschreiben: Anlässe, Wellen, Postausgang, Systemmails, Warnungen und Zeitsteuerung.

Markierung **[Claude]** = Vorgabe, die im Gespräch nicht ausdrücklich abgestimmt wurde. Diese Punkte stehen am Ende gesammelt.

---

## 1. Worum es geht und warum

Der Verein gratuliert heute gar nicht: Von Hand ist es zu aufwendig, und es besteht das Risiko, jemanden zu vergessen (Spec 1). Künftig soll der Vereinsbote den Mitgliedern **ab dem 30. Geburtstag alle zehn Jahre** gratulieren, dazu zu **besonderen Jahren wie 25 oder 75**, und zu **Mitgliedsjubiläen ab 10 Jahren**. Partner bekommen diese Art von Mail nicht.

Teilplan 5 macht aus dem Anlass aus Teilplan 4 einen automatischen: Er bekommt als zweiten Auslöser eine **Datumsregel**. Die Mails entstehen am Tag selbst und laufen über den Postausgang aus Teilplan 4. Die Zuständigen sehen vorher, was kommt, können einzelne Mails stoppen und erfahren, wem sie anders gratulieren müssen. Die Startseite wird zum Dashboard, das den Betrieb und die Automatik zeigt.

**Erfolg:** Am Sonntag bekommt die Zuständige des Bereichs „Mitglieder“ eine Mail mit den Glückwünschen der kommenden Woche. Sie stoppt einen, weil sie von einem Todesfall weiß, der noch nicht im Export steht, und notiert sich zwei Mitglieder ohne E-Mail-Adresse für einen Anruf. Am Montag um 8 Uhr gehen die Mails raus, jede genau einmal, keine an ein ausgetretenes Mitglied. Fällt die Zeitsteuerung aus, sieht das der Admin auf der Startseite.

---

## 2. Ziele, Nicht-Ziele, Anti-Ziele

### Ziele

- Auslöser **Datumsregel** am Anlass: Geburtsdatum oder Eintrittsdatum, „ab X alle N Jahre“ und/oder einzelne Werte, Uhrzeit, optionaler Gruppenfilter, Ein/Aus.
- **Automatischer Versand:** am Tag eine Welle pro Anlass über den Postausgang aus Teilplan 4; nie doppelt; Nachholen verpasster Tage bis 3 Tage.
- **Platzhalter** `{{occasion.years}}` und `{{occasion.date}}`; **Startvorlagen** „Geburtstag“ und „Jubiläum“.
- **Vorschau und Testmail** auf der Seite des Anlasses mit einem echten Mitglied.
- **Sonntags-Vorschau** an die Zuständigen; **Stoppen und Freigeben** einzelner Mails.
- **„Bitte anders gratulieren“** in Vorschau-Mail, Dashboard und Warn-Mail.
- **Hinweis-Adresse** pro Bereich.
- **Dashboard** auf der Startseite: Betrieb für Admins, Automatik und Versand pro Bereich.
- **Widerspruch für einen einzelnen Anlass** auf der Kontaktseite.

### Nicht-Ziele (für Teilplan 5)

- Partner als Empfänger einer Datumsregel; Zusatzfelder vom Typ Datum als Feld einer Regel.
- Einbau von Sentry oder Better Stack (Entscheidung 1): Better Stack nutzt die vorhandene `HEARTBEAT_URL` (Anleitung Teilplan 8), Sentry wird ein eigener Teilplan vor dem Release.
- Briefe (Spec 6.3).
- Bedingte Textblöcke (Spec 6.5). Unterschiedliche Texte entstehen über getrennte Anlässe mit eigener Regel bzw. eigener Gruppe.
- Freigabe vor dem Versand: Automatische Mails gehen, solange niemand sie stoppt.
- Manueller Versand eines Anlasses mit Datumsregel.
- Löschfristen (Teilplan 7).

### Anti-Ziele (Fehlschlag, auch wenn technisch alles läuft)

- Glückwunsch an ein ausgetretenes, gesperrtes oder verstorbenes Mitglied (Spec 2).
- Zwei Glückwünsche desselben Anlasses an dasselbe Mitglied im selben Jahr, egal wie oft die Zeitsteuerung läuft oder ob ein Import das Datum korrigiert.
- Ein neu eingeschalteter Anlass verschickt Glückwünsche zu Tagen, die vor dem Einschalten lagen.
- Die Automatik fällt still aus (Zeitsteuerung steht, Vorlage ungültig, Feld nicht mehr sichtbar, verpasste Tage), und niemand merkt es.
- Ein Mitglied ohne nutzbare Adresse wird still übergangen.
- Vorschau-Mail oder Dashboard zeigen das Alter oder ein Datum in einem Bereich, der das Feld nicht sieht.
- Die Zuständigen werden mit Mails überschwemmt.

---

## 3. Rahmen

- Alle Regeln aus `AGENTS.md` gelten: Vite+, pnpm-Catalog, neueste stabile Versionen, React Aria Components, `PostForm`, Server-Funktionen mit zod und eigener Autorisierung, `useT`/`translate`, `pageHead`, WCAG 2.2 AA mit axe in E2E, CSP-Fixture, Fehlercodes statt Personendaten in Logs, TDD, erfundene Testdaten.
- Läuft gleich auf Node, Vercel und Cloudflare Workers. Der neue Schritt der Zeitsteuerung arbeitet nur mit der Datenbank (keine Unteranfragen an Anbieter) und hält das Zeitbudget des Laufs ein.
- Kontaktzugriff nur über `loadContactAccess`, nie in einer Transaktion. „Heute“ ist `todayInClubZone` (Europe/Berlin).
- Wellen, Einträge, erneute Prüfung vor dem Versand (`wavePreparer`), Versandübersicht, Rückläufer und Abmelden kommen aus Teilplan 4 und bleiben, wie sie sind; Teilplan 5 legt nur Wellen ohne Benutzer an.
- Systemmails (Sonntags-Vorschau, Warnungen) gehen über `createSystemMailer` und folgen dem Muster der Warnungen aus Teilplan 4: Merker in `system_state` zuerst, dann die Mails, dann das Aktivitätsprotokoll; scheitert das Protokoll, wird der Merker zurückgegeben.
- Größenordnung: 300–1.000 Mitglieder; mit den Regeln des Vereins grob 100–200 automatische Mails im Jahr, an etwa jedem zweiten oder dritten Tag eine.

---

## 4. Abgestimmte Entscheidungen

Im Gespräch am 2026-11-26 festgelegt:

1. **Betriebsüberwachung:** Teilplan 5 bringt nur das Dashboard. Better Stack (Heartbeat) läuft über die vorhandene `HEARTBEAT_URL`, die Anleitung kommt in Teilplan 8. Sentry wird ein eigener kleiner Teilplan vor dem Release (CSP-Freigabe, Bereinigung personenbezogener Daten auf drei Plattformen, Auftragsverarbeiter).
2. **Regel:** „ab X alle N Jahre“ plus einzelne Werte. Der Verein nutzt: Geburtstag ab 30 alle 10 Jahre, dazu besondere Jahre wie 25 oder 75; Jubiläen ab 10 Jahren.
3. **Nur Mitglieder;** Felder Geburtsdatum und Eintrittsdatum.
4. **Die Startseite wird das Dashboard;** jeder sieht die Abschnitte, für die er Rechte hat.
5. **Vorschau wöchentlich, jeden Sonntag,** für die kommende Woche (Montag bis Sonntag).
6. **Bauweg A:** Die Mails entstehen erst am Tag selbst; Sonntags-Mail und Dashboard berechnen die kommenden Mails aus den Kontaktdaten (5.1).
7. **Scheitern an der Adresse nach dem Anlegen** (Anbieter lehnt die Adresse ab, harter Rückläufer, Adresse fällt vor dem Versand weg) gehört ebenfalls zu „bitte anders gratulieren“: Liste im Dashboard und Warn-Mail mit Namen an die Zuständigen, auch nach dem Tag (9.4).
8. **Widerspruch für einen einzelnen Anlass auf der Kontaktseite** (Nacharbeit aus Teilplan 4) kommt in 5a: sehen, setzen und aufheben (6.6).

Im Gespräch vorgeschlagen und bestätigt („passt“): Sonntags-Mail um 08:00, ohne Mail, wenn nichts ansteht; Empfänger sind die Benutzer mit `send` im Bereich und optional eine Hinweis-Adresse des Bereichs, jeder in seiner Sprache; der Link führt zur Startseite, wo man ab `send` einzelne Mails stoppt (nur für dieses Jahr) und wieder freigibt; eine eigene Warn-Mail am Tag für Mitglieder, die nach der Sonntags-Mail ausfallen; Uhrzeit pro Anlass (Standard 08:00); ein neuer Anlass mit Datumsregel ist zunächst ausgeschaltet; Nachholen nur für Tage nach dem Einschalten; Vorschau und Testmail auf der Seite des Anlasses; die Inhalte des Dashboards (10); Platzhalter `{{occasion.years}}` und `{{occasion.date}}`; optionaler Gruppenfilter; Art immer „persönlich“, Abmeldelink vorbelegt „aus“; Doppelschutz pro Anlass, Mitglied und Jahr.

---

## 5. Bauwege

### 5.1 Wann aus Anlässen Mails werden

| | **A) am Tag selbst (gewählt)** | B) am Sonntag einplanen |
|---|---|---|
| Ablauf | Ein Schritt der Zeitsteuerung legt am Tag eine Welle pro Anlass an; Vorschau und Dashboard sind Berechnungen | Die Sonntags-Mail legt die Mails der Woche als geplante Einträge an |
| Stoppen | eigener Merkeintrag (Anlass, Mitglied, Jahr); danach Abbrechen des Eintrags | Abbrechen des Eintrags |
| Datenstand | immer aktuell: neue Mitglieder, Austritte, korrigierte Daten und Vorlagenänderungen bis zum Tag selbst wirken; Werte und Prüfung vor dem Versand bis zur Mail | Vorlage am Sonntag festgelegt; jeder Import muss gegen die geplanten Einträge abgeglichen werden |
| Risiko | Die Vorschau ist eine Vorhersage | Abgleich ist mehr Code und eine Quelle für „falsche Mail an die falsche Person“ (die Prüfung vor dem Versand prüft nur, ob jemand angeschrieben werden darf, nicht, ob noch Geburtstag ist) |

**Gewählt: A** (Entscheidung 6). Weniger Code, und die Daten sind immer aktuell; das passt zum Anti-Ziel „kein Glückwunsch an Ausgetretene“.

### 5.2 Verworfen: eigener Versandweg ohne Wellen

Ein eigener Postausgang für automatische Mails würde Versandübersicht, Rückläufer, Abmelden, Stoppen und die erneute Prüfung vor dem Versand aus Teilplan 4 doppelt bauen. Automatische Mails sind deshalb Wellen wie die manuellen, nur ohne Benutzer.

---

## 6. Anlass mit Datumsregel

### 6.1 Felder

Ein Anlass bekommt den Auslöser **`dateRule`** neben `manual` (Teilplan 4, Design 9). Name, Vorlage, Absender und Abmeldelink bleiben wie bisher. Dazu:

- **Feld:** Geburtsdatum oder Eintrittsdatum (Entscheidung 3).
- **Regel:** „ab X alle N Jahre“ (Startwert X ≥ 1, Schritt N ≥ 1; N = 1 heißt jedes Jahr) und/oder **einzelne Werte** (z. B. 25, 75). Mindestens eines von beiden. **[Claude]** Werte von 1 bis 150, höchstens 20 einzelne Werte; doppelte Werte werden zusammengelegt.
- **Uhrzeit** (Europe/Berlin), Standard 08:00. Die Mails gehen mit dem ersten Lauf ab dieser Uhrzeit (bis zu einem Takt später).
- **Gruppe** (optional): nur Mitglieder dieser Gruppe. **[Claude]** Eine Gruppe, wie der Gruppenfilter der Kontaktliste; unterschiedliche Texte pro Abteilung entstehen über getrennte Anlässe.
- **Ein/Aus:** Ein neuer Anlass ist ausgeschaltet. Das Einschalten merkt sich den Tag (`aktiv seit`); nachgeholt wird nur ab diesem Tag (8.3).
- **Fest:** Art „persönlich“ (eine Mail pro Mitglied, Vorrang beim Tageslimit), Kontaktart Mitglied. Der Abmeldelink ist vorbelegt mit „aus“ (wie bei allen persönlichen Anlässen) und frei änderbar.

Der Auslöser wird beim Anlegen gewählt und lässt sich danach nicht ändern **[Claude]**: Ein manueller Anlass mit Wellen hat eine andere Geschichte als ein automatischer. Archivierte Anlässe sind immer aus.

**[Claude] Überschneidende Anlässe:** Zwei Anlässe auf demselben Feld (z. B. „Geburtstag Fußball“ und „Geburtstag Tennis“ über Gruppen) sind erlaubt; ein Mitglied in beiden Gruppen bekommt dann zwei Mails, je eine pro Anlass. Das Formular weist darauf hin, wenn ein anderer eingeschalteter Anlass desselben Bereichs dasselbe Feld nutzt und sich die Gruppen überschneiden (einer ohne Gruppe oder dieselbe Gruppe).

### 6.2 Anlassdatum und Jahre

- Für einen Tag D bekommen eine Mail: Mitglieder, deren Feld Monat und Tag von D hat. **29. Februar:** In Nicht-Schaltjahren gilt er als 28. Februar (Spec 6.3).
- **Jahre** = Jahr von D minus Jahr des Feldes. Die Mail entsteht nur, wenn die Jahre mindestens 1 sind und die Regel treffen: gleich einem einzelnen Wert, oder mindestens X und (Jahre − X) durch N teilbar.
- **Anlassdatum** ist D.

### 6.3 Sichtbarkeit des Feldes

Geburts- und Eintrittsdatum sind geschützte Felder (Teilplan 2). Ein Anlass mit Datumsregel ist nur erlaubt, wenn sein Bereich das Feld der Mitglieder sieht (`areaFieldKeys`). Das prüft das Speichern (Ablehnung mit Grund, kein Fehler), und **[Claude]** der Schritt der Zeitsteuerung prüft es vor jedem Tag noch einmal: Hat ein Admin die Feldzuordnung inzwischen geändert, entsteht keine Welle, und die Zuständigen werden gewarnt (9.5). So tragen weder Mails noch Vorschau noch Dashboard ein Alter in einen Bereich, der das Feld nicht sieht.

### 6.4 Rechte

- Ansehen ab `read`, Anlegen und Ändern ab `edit` (wie Teilplan 4).
- **[Claude] Einschalten ab `send`:** Es löst Versand aus wie das Bestätigen einer Welle. Aus demselben Grund ändert ein **eingeschalteter** Anlass seine Einstellungen (Feld, Regel, Uhrzeit, Gruppe, Vorlage, Absender, Abmeldelink) nur mit `send`; ausgeschaltet genügt `edit`. Ausschalten ab `send`. Die Vorlage selbst bleibt ein eigenes Objekt, das `edit` ändern darf (Teilplan 3).
- Der manuelle Versand (`/occasions/<id>/send`) gibt es für Anlässe mit Datumsregel nicht; die Seite antwortet mit „nicht gefunden“.

### 6.5 Seite des Anlasses

- Einstellungen wie oben, verständlich formuliert: „Geburtstag: ab 30 alle 10 Jahre, außerdem 25 und 75“.
- **Vorschau** der Mail mit einem echten Mitglied (Suche wie im manuellen Versand, nur Mitglieder, nur im Bereich sichtbare Felder) mit den Anlasswerten seines nächsten Anlasses; **Testmail** an sich selbst ab `send`, mit denselben Regeln wie in Teilplan 4 (Vorsatz „[Test]“, höchstens 20 pro Stunde, wirkungsloser Abmeldelink, nur an die eigene Adresse).
- **Kommende Mails** dieses Anlasses (die nächsten 7 Tage) mit Stoppen/Freigeben, wie auf dem Dashboard (9.2).
- Letzte Wellen mit Link zur Versandübersicht.

### 6.6 Widerspruch für einen einzelnen Anlass auf der Kontaktseite

Bisher setzt nur der Abmeldelink einen Widerspruch für einen Anlass; auf der Kontaktseite gibt es nur den für einen Bereich (Teilplan 2) und die Sperre. Sagt ein Mitglied „bitte keine Geburtstagsmails“, bliebe nur der Widerspruch für den ganzen Bereich (dann auch keine Einladungen) oder die Sperre. Deshalb (Entscheidung 8):

- Die Kontaktseite zeigt die Widersprüche für einzelne Anlässe (Anlass und Bereich) neben denen für Bereiche.
- **[Claude]** Setzen und Aufheben mit denselben Rechten wie der Widerspruch für einen Bereich: `edit` im Bereich der Kontaktart (`setOptOut`). Zur Wahl stehen alle nicht archivierten Anlässe mit Name und Bereich (wie heute alle Bereiche); ein Widerspruch für einen archivierten Anlass wird gezeigt und lässt sich aufheben.
- Wie bisher über `lockImportState`, `bumpStockVersion` und das Aktivitätsprotokoll (`contact.opted_out` bzw. `contact.opt_out_removed` mit `{ occasionId }`); der Widerspruch hängt am Kontaktschlüssel und überlebt jeden Import.

---

## 7. Platzhalter und Startvorlagen

- **`{{occasion.years}}`**: die Jahre als Zahl, z. B. „40“ (der Text schreibt „zum {{occasion.years}}. Geburtstag“). **`{{occasion.date}}`**: das Anlassdatum, **[Claude]** deutsch lang („12. März 2027“), weil Mails an Kontakte deutsch sind.
- Neue Gruppe „Anlass“ in der Platzhalter-Registry, nur im Text (nie in Attributen). **[Claude]** In jeder Vorlage erlaubt: Die Werte entstehen nur für einen Anlass mit Datumsregel, und dessen Bereich muss das Feld sehen (6.3). Der Editor zeigt sie mit Beispielwerten (40, ein Datum).
- **Wert festgehalten:** Jahre und Anlassdatum werden beim Anlegen der Welle pro Mail gespeichert; der Postausgang setzt sie beim Füllen ein. So bleibt die Mail bei jeder Wiederholung gleich (Idempotenz-Schlüssel bei Resend, Teilplan 4).
- **[Claude] Manueller Anlass mit Anlass-Platzhaltern:** Er hätte keine Werte. Speichern eines manuellen Anlasses mit einer solchen Vorlage und Bestätigen einer manuellen Welle lehnen ab und nennen den Grund (wie ein fehlender CD-Pflichtwert: lieber keine Welle als lauter fehlgeschlagene Mails).
- **Startvorlagen** „Geburtstag“ und „Jubiläum“ (Fahrplan, Teilplan 3): im Code, deutsch, mit Briefanrede, `{{occasion.years}}` und CD-Werten; sie bestehen die Speicherprüfungen in jedem Bereich. Den Text schreibt der Builder.

---

## 8. Automatischer Versand

### 8.1 Schritt der Zeitsteuerung

Ein neuer Schritt **vor** dem Postausgang (Spec 7: erst Datumsregeln, dann Postausgang), damit fällige Mails im selben Lauf rausgehen. Er nimmt jeden eingeschalteten, nicht archivierten Anlass mit Datumsregel und jeden fälligen Tag D (8.3), ältesten zuerst.

**[Claude] Welle schon in der Nacht, Versand zur Uhrzeit:** Die Welle des Tages entsteht mit dem ersten Lauf nach Mitternacht; ihre Einträge tragen als Zeitpunkt die Uhrzeit des Anlasses. Grund: Die Reserve des Tageslimits (Teilplan 4, Design 8.3; `reservedToday` in `server/sending/quota.ts`) zählt nur persönliche Einträge, die schon geplant sind. Entstünde die Welle erst um 08:00, könnte ein Rundschreiben vom Vortag oder ein „sofort“ um 07:00 ein knappes Limit (z. B. Resend Free) vorher aufbrauchen, und die Glückwünsche warteten bis zum nächsten Tag. Werte und Prüfung vor dem Versand bleiben trotzdem bis zur Mail aktuell (Schritt 4); nur die Vorlage ist ab Mitternacht festgelegt.

1. **Prüfen:** Bereich sieht das Feld (6.3); Vorlage kompiliert (ohne Benutzer, mit `templateMailSource` und dem CD wie beim Bestätigen; Sprache `de`); Absender ist dem Bereich freigegeben. Scheitert etwas: keine Welle, der Tag bleibt offen, Warnung (9.5).
2. **Mitglieder bestimmen** (6.2, Gruppe) und je Mitglied entscheiden:
   - gestoppt (9.2) → keine Mail;
   - schon im Merkbuch (8.2) → nichts;
   - Sperre, Austritt erreicht, Widerspruch für Anlass oder Bereich → keine Mail, ohne Warnung (sie wollen oder dürfen keine);
   - keine Adresse oder Adresse als ungültig markiert → **„bitte anders gratulieren“** (im Merkbuch festgehalten, 9.4);
   - sonst → Mail.
3. **In einer Transaktion:** Welle mit ihrem Anlassdatum D (ohne Benutzer, `wave.created` mit Akteur null), ein Postausgangs-Eintrag pro Mitglied mit Vorrang „persönlich“ und als Zeitpunkt die Uhrzeit des Anlasses an D (bzw. jetzt, wenn sie vorbei ist: Nachholen, Nachzügler), die Zeilen im Merkbuch mit Jahren und Anlassdatum. Ein Lauf ohne neue Mails legt keine Welle an.
4. Der Postausgang verschickt ab dem Zeitpunkt. Vor jeder Mail prüft er wie in Teilplan 4 noch einmal (Austritt, Sperre, Widerspruch, Markierung, gelöscht); die Mail folgt einer neuen Adresse und trägt die aktuellen Werte.

Mehrere Anlässe am selben Tag ergeben mehrere Wellen; ein Mitglied mit Geburtstag und Jubiläum am selben Tag bekommt zwei Mails, je eine pro Anlass.

### 8.2 Nie doppelt: das Merkbuch

**[Claude]** Jede automatische Mail hat den Schlüssel **(Anlass, Kontaktschlüssel, Jahr)** – eine Zeile im Merkbuch, eindeutig in der Datenbank. Das ist etwas strenger als „Anlassdatum“ in der Spec: Auch ein korrigiertes Geburtsdatum kann im selben Jahr keinen zweiten Glückwunsch desselben Anlasses auslösen. Die Zeile entsteht, wenn die Welle angelegt wird (mit Eintrag), wenn jemand stoppt (ohne Eintrag) oder für „bitte anders gratulieren“ (ohne Eintrag); `on conflict do nothing` lässt ein schon erfasstes Mitglied aus. **[Claude]** Ein Anlass kann für denselben Anlassdatum D mehrere Wellen haben (Nachzügler, Freigaben, 8.3 und 9.2); jede Welle trägt ihr D. Den Doppelschutz trägt allein das Merkbuch. Zwei Läufe gleichzeitig verhindert zusätzlich die Tick-Sperre aus Teilplan 1.

**Grenze:** Der Kontaktschlüssel ist die Mitgliedsnummer. Bekommt ein Mitglied im selben Jahr eine neue Nummer, gilt es als anderes Mitglied (wie bei Widersprüchen, bekannte Nacharbeit aus Teilplan 4).

### 8.3 Fällige Tage und Nachholen

- **Heute** ist fällig ab Mitternacht (8.1) und bleibt bis Mitternacht offen: **[Claude]** Jeder Lauf nimmt Mitglieder dazu, die erst durch einen Import am selben Tag an der Reihe sind oder deren Mail wieder freigegeben wurde (9.2), in einer weiteren Welle desselben Tages (das Merkbuch verhindert Doppelte).
- **Vergangene Tage** seit dem letzten erledigten Tag, aber nicht vor dem Einschalten, werden nachgeholt, wenn sie höchstens 3 Tage zurückliegen (Spec 6.3). Ein schon erledigter vergangener Tag wird nicht noch einmal ausgewertet.
- **Älter als 3 Tage** und nie erledigt: **verpasst**. Der Schritt hält das fest (Anlass, Tag); das Dashboard zeigt die betroffenen Mitglieder (10.2), und die Zuständigen bekommen eine Warnung (9.5).
- **Ausschalten und wieder Einschalten** setzt `aktiv seit` neu; die Tage dazwischen werden weder nachgeholt noch als verpasst gezeigt.
- **Zeitbudget:** Der Schritt prüft die Frist vor jedem Anlass und Tag und meldet `moreWork`, wenn etwas übrig bleibt.

---

## 9. Vorschau, Stoppen und Warnungen

### 9.1 Kommende Mails

Eine Berechnung mit denselben Regeln wie der Schritt (6.2, Gruppe, Ausschlüsse, Merkbuch), für einen Zeitraum ab heute. Pro Mitglied: Name (Basisfelder), Anlass, Tag, Jahre und Zustand: **kommt**, **gestoppt**, **bitte anders gratulieren** (keine oder ungültige Adresse) oder **schon verschickt** (heute). Mitglieder, die aus anderen Gründen nichts bekommen (Sperre, Austritt, Widerspruch), erscheinen nicht. **[Claude]** Die Liste nennt nur Basisfelder und die Jahre; das Datum des Feldes selbst zeigt sie nicht.

### 9.2 Stoppen und Freigeben

- Ab `send` im Bereich, auf dem Dashboard und auf der Seite des Anlasses.
- **Stoppen** gilt für (Anlass, Mitglied, Jahr): Vor dem Anlegen der Welle legt es die Zeile im Merkbuch als gestoppt an; ist die Mail schon im Postausgang und noch „geplant“, wird **dieser eine Eintrag** „abgebrochen“ (neue Aktion neben „Welle stoppen“). Eine Mail „in Versand“ oder gesendet lässt sich nicht mehr stoppen; die Oberfläche sagt das.
- **Freigeben** hebt ein Stoppen auf, bis zum Ende des Anlasstages und nur, solange keine Mail an das Mitglied rausging (der abgebrochene Eintrag ist nie gesendet worden). Der nächste Lauf legt die Mail dann in einer weiteren Welle an (8.3); die Zeile im Merkbuch bleibt dieselbe.
- Aktivitätsprotokoll: `occasion.mail_stopped` und `occasion.mail_released` mit `auditTarget` des Mitglieds und `{ occasionId, year }`.
- Stoppen und Anlegen der Welle laufen nicht gegeneinander: Beide nehmen die Zeile im Merkbuch bzw. den Eintrag unter Sperre (Test mit PostgreSQL, 16).

### 9.3 Sonntags-Vorschau

- **Wann:** sonntags mit dem ersten Lauf ab 08:00; **[Claude]** nur am Sonntag – fällt die Zeitsteuerung den ganzen Sonntag aus, entfällt die Mail (das Dashboard zeigt alles, der Admin sieht den Ausfall).
- **Für wen:** pro Bereich mit mindestens einem eingeschalteten Anlass mit Datumsregel, an die aktiven Benutzer mit `send` im Bereich (jeder in seiner Sprache) und an die Hinweis-Adresse des Bereichs (deutsch, 9.6). Keine Mail, wenn in der kommenden Woche nichts ansteht.
- **Inhalt:** die kommenden Mails von Montag bis Sonntag (9.1), nach Tag geordnet, gestoppte gekennzeichnet; ein eigener Abschnitt **„bitte anders gratulieren“**; die Warnung vor alten Daten, wenn der letzte Mitglieder-Import älter als die eingestellte Frist ist (Spec 6.2); ein Button zur Startseite. Im CD-Layout mit Rückfall wie alle Systemmails (Teilplan 4).
- **Einmal:** Merker pro Bereich und Sonntag in `system_state`, zuerst beansprucht (Muster der Warnungen); er hält auch fest, wen die Mail als „bitte anders gratulieren“ genannt hat (9.4).
- Ohne Absender für Systemmails geht keine Vorschau raus; das Dashboard zeigt den fehlenden Systemabsender den Admins (wie heute).

### 9.4 Bitte anders gratulieren

Mitglieder, die an ihrem Tag eine Mail bekämen, sie aber wegen ihrer Adresse nicht bekommen (Spec 6.3, Teilplan 4 Design 13, Entscheidung 7):

- **Vor dem Anlegen:** keine oder eine als ungültig markierte Adresse (8.1).
- **Nach dem Anlegen:** der Postausgang überspringt den Eintrag, weil die Adresse fehlt oder als ungültig markiert ist (`skipped` mit `noEmail` bzw. `invalidEmail`); der Anbieter lehnt den Empfänger ab (`failed` mit einem Code der Klasse „Empfänger abgelehnt“, Teilplan 4 Design 6.3); die Mail kommt als harter Rückläufer zurück (`bounced`). **[Claude]** Andere Fehlschläge (fehlender Pflichtwert, Versuche erschöpft, „unklar“) sind keine Adressfrage; sie zeigt das Dashboard unter „Versand“, und die Admins bekommen sie wie bisher in der Tageszusammenfassung.

Diese Mitglieder:

- erscheinen in der Sonntags-Mail (soweit vorher bekannt) und auf dem Dashboard als eigene Liste, mit dem Grund;
- lösen eine **Warn-Mail an die Zuständigen** aus (gebündelt pro Bereich und Lauf), für jeden, den noch keine Mail als solchen genannt hat: am Tag selbst für die, die erst nach der Sonntags-Mail ausfielen oder später dazukamen; nach dem Tag für Rückläufer und spätere Ablehnungen. **[Claude]** Jeder Fall wird höchstens einmal gemeldet (Merker am Merkbuch, Muster der Tageszusammenfassung aus Teilplan 4).

Briefe erzeugt die App nicht (Spec 6.3).

### 9.5 Warnungen an die Zuständigen

Alle als Teil eines Schritts der Zeitsteuerung, an die Benutzer mit `send` im Bereich und die Hinweis-Adresse, mit Merker, ohne Kontaktdaten außer Namen (bei 9.4) und ohne Werte:

- **Anlass konnte nicht verschickt werden** (Vorlage kompiliert nicht, CD-Pflichtwert fehlt, Feld nicht mehr sichtbar, Absender nicht mehr freigegeben): einmal pro Anlass und Tag. **[Claude]** Bei fehlendem CD-Pflichtwert zusätzlich an die Admins, denn nur sie ändern das CD.
- **Verpasste Tage** (8.3): einmal pro Anlass und Ausfall, mit der Zahl der betroffenen Mitglieder und dem Link zum Dashboard.
- **Bitte anders gratulieren** (9.4), am Tag oder danach.

Die Tageszusammenfassung fehlgeschlagener und unklarer Einträge an die Admins (Teilplan 4) deckt automatische Wellen schon mit ab.

### 9.6 Hinweis-Adresse pro Bereich

**[Claude]** Optional, vom Admin auf der Seite „Bereiche“ eingetragen (über `normalizeEmail`), z. B. ein Funktionspostfach der Mitgliederverwaltung. Sie bekommt die Sonntags-Vorschau und die Warnungen des Bereichs auf Deutsch. Die Seite sagt, dass diese Mails Namen enthalten.

---

## 10. Dashboard (Startseite)

Die Startseite wird das Dashboard (Entscheidung 4). Jeder sieht die Abschnitte, für die er Rechte hat; die bisherigen Hinweise der Startseite (fehlender Systemabsender, gestörte Anbindung, ablaufendes Secret, erster Import) gehen darin auf.

### 10.1 Betrieb (Admins, ohne Namen)

- **Letzter Lauf der Zeitsteuerung:** Zeitpunkt und Schritte mit Fehler. **[Claude]** Deutlich als Störung, wenn der letzte Lauf älter als 1 Stunde ist oder nie stattfand (der Takt ist 15 Minuten, Vercel Hobby verschiebt um bis zu 15 Minuten). Hinweis auf die Heartbeat-URL, wenn keine gesetzt ist.
- **Postausgang:** Zahl der Einträge „geplant“ (davon fällig), „in Versand“, „unklar“, „fehlgeschlagen“ und „zurückgewiesen“ der letzten 30 Tage **[Claude]**.
- **Anbindungen:** gestört, Secret läuft ab (wie die Hinweise heute).
- **Alter des letzten Imports** (Mitglieder und Partner) mit der Frist aus Teilplan 2.
- Link zur Admin-Seite „Absender“.

Ein Ausfall der Datenbank lässt sich so nicht anzeigen (die Seite lädt dann nicht); dafür ist der Heartbeat da (Spec 6.10).

### 10.2 Pro Bereich (ab `read`)

Ein Abschnitt pro Bereich, in dem der Benutzer ein Recht hat:

- **Kommende automatische Mails:** heute und die nächsten 7 Tage (9.1), mit Stoppen/Freigeben ab `send`.
- **Bitte anders gratulieren:** nächste 7 Tage und **[Claude]** die letzten 7 Tage.
- **Verpasst:** Mitglieder verpasster Tage (8.3) der letzten 30 Tage **[Claude]**.
- **Probleme:** Anlässe, die heute nicht verschicken konnten (9.5).
- **Versand:** Zahl der unklaren und fehlgeschlagenen Einträge und der Rückläufer-Markierungen des Bereichs, mit Link zur Versandübersicht (Teilplan 4).

Ein Bereich ohne Anlass mit Datumsregel zeigt nur „Versand“. Leere Listen sagen „nichts“ statt zu fehlen.

### 10.3 Bedienung

Überschriften pro Abschnitt, Tabellen mit Spaltenköpfen, Stoppen mit Bestätigung der Wirkung in einer Live-Region (WCAG 2.2 AA). Die Daten kommen aus einer Server-Funktion, die pro Bereich nur liest, was der Benutzer sehen darf. Nach Stoppen und Freigeben lädt die Liste neu.

---

## 11. Rechte und Protokoll

| Aktion | Wer |
|---|---|
| Anlass mit Datumsregel ansehen, kommende Mails und Dashboard-Abschnitt des Bereichs | `read` im Bereich |
| Anlass anlegen, ausgeschalteten Anlass ändern | `edit` im Bereich |
| Einschalten, Ausschalten, eingeschalteten Anlass ändern, Stoppen, Freigeben, Testmail | `send` im Bereich |
| Hinweis-Adresse, Betriebs-Abschnitt | Admin |
| Widerspruch für einen Anlass auf der Kontaktseite setzen und aufheben | `edit` im Bereich der Kontaktart |

Aktivitätsprotokoll: Anlass angelegt/geändert/eingeschaltet/ausgeschaltet (`occasion.activated`, `occasion.deactivated`), Welle angelegt (Akteur null), Mail gestoppt/freigegeben, Hinweis-Adresse geändert, Warnungen und Vorschau-Mails verschickt (mit Bereich und Zahlen, ohne Namen). Immer mit `auditTarget` statt Namen oder Adressen.

---

## 12. Sicherheit und Datenschutz

- **Geschützte Felder:** Datumsregel nur auf einem Feld, das der Bereich sieht (6.3); Jahre und Anlassdatum erscheinen nur in diesem Bereich. Vorschau-Mail und Warnungen gehen nur an Benutzer mit `send` im Bereich und an die Hinweis-Adresse, die der Admin bewusst einträgt.
- **Logs und Fehlercodes:** nie Namen, Adressen, Daten oder Jahre; der Schritt protokolliert Fehler nur über `errorLabel`.
- **Keine neuen öffentlichen Endpunkte.** Neue Server-Funktionen laufen hinter der CSRF-Middleware, prüfen mit zod und autorisieren sich aus der Sitzung.
- **Ausgetretene und Gesperrte:** dreifach geschützt – beim Anlegen der Welle, vor jeder Mail und durch die Import-Regeln aus Teilplan 2.

---

## 13. Lieferung

Ein Design, zwei Pull Requests, jeder mit lauffähiger, getesteter Software und eigenem Changeset (`minor`):

- **5a – Automatik:**
  - Auslöser `dateRule` mit Feld, Regel, Uhrzeit, Gruppe, Ein/Aus; Formular und Seite des Anlasses mit Vorschau, Testmail und kommenden Mails mit Stoppen/Freigeben.
  - Platzhalter `occasion.*`, Startvorlagen „Geburtstag“ und „Jubiläum“, Ablehnung bei manuellen Anlässen.
  - Schritt der Zeitsteuerung mit Merkbuch, Nachholen, verpassten Tagen; Abbrechen eines einzelnen Eintrags.
  - Widerspruch für einen einzelnen Anlass auf der Kontaktseite (6.6).
- **5b – Vorschau, Warnungen, Dashboard:**
  - Sonntags-Vorschau, Warnungen (9.4, 9.5) einschließlich der Fälle nach dem Anlegen, Hinweis-Adresse.
  - Startseite als Dashboard (10).

README, AGENTS und CONTRIBUTING werden in jedem PR mitgezogen (neuer Schritt der Zeitsteuerung, Merkbuch, Regeln für automatische Wellen, Dashboard). E2E bekommt ein neues Playwright-Projekt **`automatic`** (abhängig von `sending`).

---

## 14. Nacharbeit, die Teilplan 5 aufgreift

- **Aus Teilplan 3:** Platzhalter `occasion.*` und Startvorlagen „Geburtstag“ und „Jubiläum“ (7).
- **Aus Teilplan 4:** Datumsregel als zweiter Auslöser, persönliche Art; das Dashboard zeigt „unklar“, „fehlgeschlagen“ und Rückläufer; Kontakte mit „E-Mail ungültig“ erscheinen in „bitte anders gratulieren“. Aus der Nacharbeit: Widersprüche für einen Anlass auf der Kontaktseite (6.6). Die anderen beiden Punkte der Nacharbeit (Markierungen folgen keinem Schlüsselwechsel, Neuverschlüsselung bei Wechsel von `APP_SECRET`) bleiben offen.
- **Aus dem Fahrplan (Betriebsüberwachung):** entschieden (Entscheidung 1).

---

## 15. Änderungen an Spec und Fahrplan

Im selben Schritt wie dieses Design:

- **Spec 5 (Auslöser):** Datumsregel nur für Mitglieder, Feld Geburts- oder Eintrittsdatum, „ab X alle N Jahre“ und einzelne Werte, Uhrzeit, Gruppe, Ein/Aus.
- **Spec 6.3:** Vorschau-Mail wöchentlich sonntags für die kommende Woche (statt 7 Tage vorher); Stoppen und Freigeben auf der Startseite; Doppelschutz pro Anlass, Mitglied und Jahr; Nachholen nur ab dem Einschalten; Warn-Mail am Tag für die nach der Vorschau Ausgefallenen; Hinweis-Adresse pro Bereich (vom Admin).
- **Spec 6.10:** Das Dashboard ist die Startseite, mit Betrieb (Admins) und Abschnitten pro Bereich; Sentry kommt in einem eigenen Teilplan vor dem Release, Better Stack über die Heartbeat-URL.
- **Spec 11:** Punkt 5 („Vorschau-Mail 7 Tage vorher“) durch „Vorschau sonntags für die kommende Woche“ ersetzen.
- **Fahrplan:** Teilplan 5 in zwei PRs (5a, 5b); die Punkte für Teilplan 5 aus Teilplan 3 und 4 und die Nacharbeit „Widersprüche für einen Anlass“ als erledigt markieren, sobald gemergt; „Betriebsüberwachung“: Better Stack über `HEARTBEAT_URL` mit Anleitung in Teilplan 8, Sentry als eigener Teilplan vor Teilplan 8.

---

## 16. Tests (Pflicht)

- **Unit:**
  - Regel: Startwert und Schritt, einzelne Werte, Jahre ≥ 1, 29. Februar in Schalt- und Nicht-Schaltjahren, Jahreswechsel beim Nachholen (31. Dezember am 2. Januar).
  - Fällige Tage: Uhrzeit (auch an den Tagen der Zeitumstellung), heute offen bis Mitternacht, Nachholfenster, `aktiv seit`, verpasst.
  - Inhalt der Sonntags-Vorschau und der Warnungen (de/en), Zeitraum Montag bis Sonntag.
  - Platzhalter: Beispielwerte im Editor, Ablehnung bei manuellem Anlass, Format von `occasion.date`.
- **Datenbank (PGlite):**
  - Der Schritt legt pro Anlass und Tag eine Welle an; ein zweiter Lauf legt nichts an; ein Import am selben Tag ergänzt nur Neue.
  - Jeder Ausschlussgrund; „bitte anders gratulieren“ im Merkbuch; korrigiertes Geburtsdatum löst im selben Jahr keine zweite Mail aus.
  - Stoppen vor und nach dem Anlegen der Welle; Freigeben; nichts mehr zu stoppen nach dem Senden.
  - Feld nicht mehr sichtbar, Vorlage ungültig, Absender nicht freigegeben: keine Welle, Warnung einmal.
  - Ausgeschaltet, archiviert, wieder eingeschaltet; verpasste Tage.
  - „Bitte anders gratulieren“ nach dem Anlegen: übersprungen wegen Adresse, Empfänger abgelehnt, harter Rückläufer; jeder Fall wird genau einmal gemeldet; andere Fehlschläge nicht.
  - Widerspruch für einen Anlass auf der Kontaktseite: setzen, aufheben, Rechte, überlebt einen Import, der Schritt lässt das Mitglied aus.
  - Rechte pro Aktion (Tabelle in 11); Admin ohne Bereichsrecht sieht keine Namen; Dashboard liefert keine geschützten Werte an Benutzer ohne Sicht.
- **PostgreSQL (`*.postgres.test.ts`):** Stoppen gleichzeitig mit dem Anlegen der Welle ergibt entweder keine Mail oder einen abgebrochenen Eintrag, nie eine gesendete Mail trotz Stopp.
- **E2E (Projekt `automatic`, gegen Nachbau-Server und Mailpit):**
  - **[Claude] Ohne Eingriff in die Uhr:** Die Testdaten werden relativ zum echten heutigen Tag erfunden (Geburtsdatum vor genau 40 Jahren, Uhrzeit des Anlasses 00:00), ein Lauf wird mit `runTick` angestoßen. Sonntag und Nachholen prüfen die Unit- und Datenbanktests mit eingespeister Uhr.
  - Anlass mit Datumsregel aus der Startvorlage anlegen, Vorschau, Testmail, einschalten; nach dem Lauf genau eine Mail pro Mitglied in Mailpit mit „40“; ein zweiter Lauf schickt nichts.
  - Dashboard: kommende Mail für morgen stoppen und freigeben; „bitte anders gratulieren“ für ein Mitglied ohne Adresse; Betriebs-Abschnitt für den Admin.
  - axe auf allen neuen Seiten, Abschnitten und Dialogen; die CSP-Fixture sieht keine Verletzung.

---

## 17. Dem Builder überlassen

- Datenbankschema im Detail (Spalten der Regel am Anlass, Merkbuch, erledigte und verpasste Tage, Hinweis-Adresse, Kennzeichnung automatischer Wellen).
- Name des Schritts der Zeitsteuerung und wie er ohne Benutzer kompiliert.
- Die SQL-Abfrage für Monat und Tag (inklusive 29. Februar) und die Regelprüfung.
- Aufbau der Startseite, der Seite des Anlasses und des Formulars; Texte (de/en) und Startvorlagen.
- Wie die Testmail eines automatischen Anlasses den Code von Teilplan 4 wiederverwendet.

---

## 18. [Claude]-Entscheidungen zur Prüfung

1. Regel-Werte 1–150, höchstens 20 einzelne Werte.
2. Gruppenfilter: eine Gruppe.
3. Auslöser nach dem Anlegen nicht änderbar.
4. Bereich muss das Feld sehen; der Schritt prüft es vor jedem Tag erneut.
5. Einschalten, Ausschalten und Änderungen eines eingeschalteten Anlasses ab `send`.
6. `{{occasion.date}}` deutsch lang; Anlass-Platzhalter in jeder Vorlage erlaubt; manueller Anlass mit Anlass-Platzhaltern wird abgelehnt.
7. Doppelschutz pro Anlass, Kontaktschlüssel und Jahr (Merkbuch).
8. Heute bleibt bis Mitternacht offen (Nachzügler eines Imports am selben Tag, Freigaben); vergangene Tage nur einmal; mehrere Wellen pro Anlass und Anlassdatum, Doppelschutz allein im Merkbuch.
9. Vorschau-Liste ohne das Datum des Feldes, nur Name, Anlass, Tag, Jahre.
10. Freigeben bis zum Ende des Anlasstages, solange keine Mail rausging.
11. Sonntags-Vorschau nur am Sonntag, keine Nachlieferung.
12. Warnung bei fehlendem CD-Pflichtwert zusätzlich an die Admins; Warnung bei verpassten Tagen.
13. Hinweis-Adresse vom Admin auf der Seite „Bereiche“, Mails dorthin deutsch.
14. Dashboard: Lauf älter als 1 Stunde gilt als Störung; Rückläufer und Verpasste der letzten 30 Tage, „bitte anders gratulieren“ der letzten 7 Tage.
15. E2E ohne Eingriff in die Uhr, mit Daten relativ zu heute.
16. Welle des Tages schon mit dem ersten Lauf nach Mitternacht, Versand zur Uhrzeit (Reserve des Tageslimits).
17. Überschneidende Anlässe auf demselben Feld erlaubt, mit Hinweis im Formular.
18. „Bitte anders gratulieren“ nach dem Anlegen nur bei Adressgründen; andere Fehlschläge über Dashboard und Tageszusammenfassung; jeder Fall höchstens einmal gemeldet.
19. Widerspruch für einen Anlass mit den Rechten des Widerspruchs für einen Bereich; Auswahl aller nicht archivierten Anlässe.
