---
title: Verwaltung
description: Benutzer einladen und sperren, Bereiche und Stufen festlegen, die Kontakt-Einstellungen, die Absender und die Datenschutz-Seite der Instanz.
---

Unter „Verwaltung“ richten Admins den Vereinsboten für den Verein ein: wer ihn nutzt, mit welcher Stufe in welchem Bereich, wer welche Kontaktfelder sieht und über welche Absender die Mails gehen. Die Seiten „CD“ und „Layouts“ beschreibt [Gestaltung](/handbook/design/).

## Wer darf das?

- Alle Seiten unter „Verwaltung“: die Admin-Rolle. Nur Admins sehen die Gruppe „Verwaltung“ in der Seitenleiste; wer keine Admin-Rolle hat, liest „Kein Zugriff“.
- Die Admin-Rolle gibt keinen Zugriff auf einen Bereich. Wer als Admin auch Kontakte importiert, Vorlagen schreibt oder versendet, braucht dafür eine Stufe im Bereich, wie alle anderen.
- Es bleibt immer ein aktiver Admin: „Der letzte aktive Admin kann nicht gesperrt werden und die Admin-Rolle nicht verlieren.“

## Die Stufen

Jeder Benutzer hat je Bereich eine Stufe. Die Stufen bauen aufeinander auf: Wer „Versenden“ hat, darf auch alles von „Bearbeiten“ und „Lesen“.

- „Kein Zugriff“: Der Benutzer sieht von diesem Bereich nichts.
- „Lesen“: Er sieht die Vorlagen, Bilder, Anlässe und den Versand des Bereichs. Wer in irgendeinem Bereich „Lesen“ hat, sieht auch die Kontaktliste mit den Basisfeldern.
- „Bearbeiten“: Er legt Vorlagen, Bilder und Anlässe an und ändert sie und hebt Rückläufer-Markierungen auf. Im Mitglieder-Bereich importiert er Mitglieder, im Partner-Bereich importiert und pflegt er Partner; in beiden setzt er Sperren und Widersprüche der Kontakte.
- „Versenden“: Er versendet Anlässe, Rechnungen und Gutschriften, stoppt Wellen, sendet unklare Mails erneut und schaltet Datumsregeln ein und aus.

## Benutzer

![Die Seite „Benutzer“ mit der Tabelle „Benutzer und ihre Stufe je Bereich“: Name, E-Mail, Status, Admin, je eine Auswahl der Stufe für „Finanzen“, „Mitglieder“ und „Veranstaltungen“ und die Aktionen „Sperren“ und, bei der eingeladenen Lena, „Einladung erneut senden“](../../../assets/screenshots/de/users.png)

### Einen Benutzer einladen

Es gibt keine Passwörter und keine Selbstregistrierung: Wer den Vereinsboten nutzt, lädst du ein, und er meldet sich mit einem Link per Mail an ([Anmelden](/handbook/sign-in/)).

1. Öffne „Verwaltung“ und „Benutzer“ und geh zu „Benutzer einladen“.
2. Trag „Name“ und „E-Mail“ ein. Schalte „Admin“ ein, wenn der Benutzer selbst verwalten soll.
3. Wähle unter „Sprache“ die Sprache der Einladung; vorgeschlagen ist deine.
4. Wähle „Einladen“. Der Benutzer steht mit dem Status „Eingeladen“ in der Tabelle und bekommt eine Einladung mit einem Link zur Anmeldung. Nach seiner ersten Anmeldung ist er „Aktiv“.

Ist die Adresse schon eingeladen, sagt die Seite „Diese Adresse ist schon eingeladen.“ Konnte die Einladung nicht verschickt werden, zum Beispiel weil noch kein Systemabsender festgelegt ist, steht beim Benutzer „Einladung nicht verschickt“. Mit „Einladung erneut senden“ schickst du sie noch einmal, höchstens einmal pro Minute.

### Stufen und Admin-Rolle festlegen

1. Wähle in der Zeile des Benutzers in der Spalte eines Bereichs „Kein Zugriff“, „Lesen“, „Bearbeiten“ oder „Versenden“. Die App speichert die Wahl sofort.
2. Hake „Admin“ an oder ab, um die Admin-Rolle zu geben oder zu nehmen. Auch das gilt sofort.

### Einen Benutzer sperren

1. Wähle in der Zeile des Benutzers „Sperren“.
2. Der Dialog sagt, dass der Benutzer sofort abgemeldet wird und sich nicht mehr anmelden kann. Bestätige mit „Ja, sperren“. Sein Status ist dann „Gesperrt“.
3. Mit „Entsperren“ kann er sich wieder anmelden; das geht ohne Rückfrage. Er meldet sich dazu neu an.

Löschen lässt sich ein Benutzer nicht. Wer nicht mehr mitmacht, wird gesperrt.

## Bereiche

![Die Seite „Bereiche“ mit der Tabelle „Alle Bereiche“: je Bereich der Name, das Feld „Neuer Name“ mit „Umbenennen“ und das Feld „Adresse für Hinweise (optional)“ mit „Speichern“, bei „Mitglieder“ mit mitgliederbuero@example.org, darunter „Bereich anlegen“](../../../assets/screenshots/de/areas.png)

Ein Bereich bündelt Vorlagen, Bilder, Anlässe und ihren Versand, zum Beispiel „Mitglieder“, „Finanzen“ oder „Veranstaltungen“. Die Einrichtung legt „Mitglieder“ und „Finanzen“ an. Die Stufen je Bereich legst du unter „Benutzer“ fest.

1. Einen Bereich anlegen: Trag unter „Bereich anlegen“ einen „Name“ mit höchstens 60 Zeichen ein und wähle „Anlegen“. Gibt es den Namen schon, sagt die Seite „Diesen Bereich gibt es schon.“
2. Einen Bereich umbenennen: Trag unter „Neuer Name“ den Namen ein und wähle „Umbenennen“.
3. Eine Adresse für Hinweise festlegen: Trag unter „Adresse für Hinweise (optional)“ eine Adresse ein, etwa das gemeinsame Postfach der Mitgliederverwaltung, und wähle „Speichern“.

Die Adresse für Hinweise bekommt die Sonntagsvorschau und die Warnungen der Datumsregeln des Bereichs, mit Namen ([Datumsregeln](/handbook/date-rules/)), auf Deutsch. Dieselben Mails gehen an die aktiven Benutzer mit „Versenden“ im Bereich. Löschen lässt sich ein Bereich nicht.

## Kontakt-Einstellungen

![Die Seite „Kontakt-Einstellungen“: unter „Bereiche“ der „Mitglieder-Bereich“ „Mitglieder“ und der „Partner-Bereich“ „Finanzen“ mit „Speichern“, darunter „Geschützte Felder“ mit der Tabelle der Mitglieder, in der beim Geburtsdatum „Finanzen“ und „Mitglieder“ angehakt sind](../../../assets/screenshots/de/contact-settings.png)

### Die Bereiche der Kontakte

1. Wähle unter „Bereiche“ den „Mitglieder-Bereich“ und den „Partner-Bereich“.
2. Wähle „Speichern“.

Wer im Mitglieder-Bereich „Bearbeiten“ hat, importiert Mitglieder; wer im Partner-Bereich „Bearbeiten“ hat, importiert und pflegt Partner. Solange keine Bereiche gewählt sind, ist kein Import möglich.

### Wer welche Felder sieht

Geschützte Felder sind bei Mitgliedern „Geburtsdatum“, „Eintrittsdatum“, „Austrittsdatum“ und „Adresse“, bei Partnern „Geburtsdatum“ und „Adresse“, dazu die geschützten Zusatzfelder. Alle anderen Felder sind Basisfelder, die jeder mit Zugriff auf Kontakte sieht.

1. Hake unter „Geschützte Felder“ in der Tabelle der Mitglieder und der Partner für jedes Feld die Bereiche an, die es sehen sollen. Wer in einem angehakten Bereich „Lesen“ hat, sieht das Feld.
2. Die App speichert jedes Häkchen sofort. Jedes Feld braucht mindestens einen Bereich: „Mindestens ein Bereich muss bleiben.“
3. Unter „Zusatzfelder“ stehen die Felder, die Importe angelegt haben. Wähle unter „Schutz“ „Basisfeld“ oder „Geschützt“; auch das gilt sofort. Ein geschütztes Zusatzfeld sehen nur die Bereiche, die unter „Geschützte Felder“ angehakt sind.

Eine Datumsregel braucht ein Datumsfeld, das ihr Bereich sieht ([Datumsregeln](/handbook/date-rules/)).

### Die Frist für alte Daten

1. Trag unter „Frist für alte Daten“ bei „Wochen“ eine Zahl von 1 bis 52 ein (vorgegeben sind 8).
2. Wähle „Speichern“.

Ist der letzte Mitglieder-Import älter, sehen die Admins und alle mit „Lesen“ im Mitglieder-Bereich einen Hinweis, und die aktiven Admins bekommen einmal pro Woche eine Mail, bis wieder importiert ist ([Importe](/handbook/imports/)).

## Absender

![Die Seite „Versand“ der Verwaltung: die Tabelle „Anbindungen“ mit „Vereins-Graph“ (Microsoft Graph, „Secret läuft in 10 Tagen ab“) und „Vereins-Resend“ („In Ordnung“), darunter die Tabelle „Absender“ mit Adresse, Anbindung, Bereichen, offenen, unklaren und fehlgeschlagenen Mails und „Heute versendet“; verein@verein.test ist der Systemabsender](../../../assets/screenshots/de/senders.png)

Mails gehen über eine Anbindung an einen Mail-Anbieter (Microsoft Graph oder Resend) und einen Absender darauf hinaus. Wie du eine Anbindung einrichtest, steht in den Anleitungen [Microsoft Entra](/providers/entra/) und [Resend](/providers/resend/). Unter „Verwaltung“ und „Versand-Einstellungen“ siehst du auf der Seite „Versand“:

- Unter „Anbindungen“ jede Anbindung mit „Art“ und „Zustand“, zum Beispiel „In Ordnung“, „Secret läuft in 10 Tagen ab“ oder „Gestört seit …“, und der Zahl ihrer Absender. Die Farbe der Marke wiederholt den Zustand: Rot stoppt den Versand (oder wird es bald), Gelb braucht einen Blick, Grün ist in Ordnung, Grau ist ein Hinweis.
- Unter „Absender“ jeden Absender mit „Anbindung“, „Bereiche“, den Mails, die „Offen“, „Unklar“ oder „Fehlgeschlagen“ sind, und „Heute versendet“, zum Beispiel „4 von 4“ oder „22, ohne Limit“.

### Wer einen Absender nutzen darf

1. Wähle in der Tabelle die Adresse des Absenders. Für einen neuen wähle „Absender anlegen“, trag „Absenderadresse“ und „Anzeigename“ ein und wähle die „Anbindung“.
2. Hake unter „Freigegebene Bereiche“ die Bereiche an, deren Anlässe ihn nutzen dürfen. Ein Absender ohne Bereich verschickt nur Systemmails.
3. Trag bei Bedarf eine „Antwortadresse“ ein; ohne sie gehen Antworten an die Absenderadresse.
4. Wähle „Speichern“, bei einem neuen Absender „Anlegen“.

Nutzen Anlässe eines Bereichs den Absender, lässt sich seine Freigabe für diesen Bereich nicht entfernen.

### Tageslimit und Drosselung

- Bei Microsoft Graph gelten „Mails pro Minute“ und „Tageslimit“ für jeden Absender. Lässt du das Tageslimit leer, gibt es keins.
- Bei Resend gelten beide für die Anbindung, für alle ihre Absender zusammen. Dafür hat ein Resend-Absender eine „Archiv-Blindkopie“: Jede Mail geht zusätzlich als Blindkopie an dieses Postfach.

Wie das Tageslimit eine Welle über mehrere Tage verteilt, steht unter [Versenden](/handbook/sending/).

### Der Selbsttest

Nach dem Anlegen eines Absenders und nach einer Änderung seiner Adresse oder Anbindung läuft der Selbsttest; auf der Seite des Absenders startest du ihn mit „Selbsttest ausführen“ auch von Hand. Er prüft die Zugangsdaten, schickt dir eine Testmail und prüft bei Graph, dass die App keine fremden Postfächer lesen kann.

### Der Systemabsender

Genau ein Absender verschickt die Systemmails: Anmeldelinks, Einladungen und die Warnungen an die Admins. In der Tabelle und auf seiner Seite unter „Systemmails“ trägt er die Marke „Systemabsender“.

1. Öffne den Absender und wähle „Als Systemabsender festlegen“.
2. Um die Marke zu entfernen, wähle auf seiner Seite „Markierung entfernen“.

Ohne Systemabsender gehen keine Anmeldelinks und Einladungen hinaus; die Startseite sagt es den Admins.

### Löschen

1. Wähle auf der Seite des Absenders oder der Anbindung „Löschen“.
2. Bestätige mit „Endgültig löschen“. Das lässt sich nicht rückgängig machen.

Ein Absender lässt sich nicht löschen, solange ein Anlass ihn nutzt oder im Postausgang noch Mails von ihm warten, eine Anbindung nicht, solange Absender sie nutzen. Löschst du den Systemabsender, warnt der Dialog, dass bis zu einem neuen keine Anmeldelinks und Einladungen mehr hinausgehen.

## Datenschutz

![Die Seite „Datenschutz“ mit den „Löschfristen“: „Versandprotokoll (Monate)“ 6, „Aktivitätsprotokoll (Monate)“ 12 und „Verwaiste Sperren, Widersprüche und Rückläufer (Monate)“ 12, je mit Erklärung, dem Knopf „Speichern“ und darunter dem Anfang der „Vorlagen zur Dokumentation“](../../../assets/screenshots/de/privacy.png)

### Die Löschfristen

1. Öffne „Verwaltung“ und „Datenschutz“.
2. Trag unter „Löschfristen“ ein, wie viele Monate die App aufbewahrt:
   - „Versandprotokoll (Monate)“: die Mails mit Empfängern und Adressen, Anhänge, Rechnungswerte und Termine; vorgegeben 6, möglich 1 bis 24.
   - „Aktivitätsprotokoll (Monate)“: wer wann was in der App getan hat; vorgegeben 12, möglich 3 bis 36.
   - „Verwaiste Sperren, Widersprüche und Rückläufer (Monate)“: Einträge, deren Kontakt nicht mehr im Bestand ist; vorgegeben 12, möglich 1 bis 36.
3. Wähle „Speichern“. Die Seite sagt „Die Fristen sind gespeichert.“

Es gibt keine weitere Rückfrage. Eine kürzere Frist löscht beim nächsten täglichen Lauf alles, was älter ist, und das lässt sich nicht rückgängig machen. Jede Änderung steht im Aktivitätsprotokoll.

### Die Vorlagen zur Dokumentation

Unter „Vorlagen zur Dokumentation“ zeigt die Seite das Verzeichnis von Verarbeitungstätigkeiten, die Liste der Auftragsverarbeiter und die bekannten Grenzen der App, gefüllt mit den Werten dieser Instanz. Sie sind Vorlagen und keine Rechtsberatung: Der Verein prüft sie und füllt die markierten Lücken.

1. Lies die Vorlagen und füll die markierten Lücken in deiner Dokumentation aus.
2. Mit „Vorlagen drucken“ druckst du sie. Der Druck enthält nur die drei Vorlagen, jede auf einer neuen Seite.

Die allgemeine Fassung, ohne die Werte einer Instanz, steht unter [Datenschutz-Vorlagen](/privacy/templates/).
