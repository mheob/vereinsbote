---
title: Mitglieder und Partner importieren
description: Mitglieder aus dem Export der Mitgliederverwaltung und Partner aus einer eigenen Liste in vier Schritten importieren, und was ein Import ändert und was nie.
---

Die Mitglieder kommen aus dem Export eurer Mitgliederverwaltung, die Partner aus einer eigenen Liste oder direkt aus der App. Beim Import liest der Vereinsbote die Datei, du ordnest ihre Spalten den Feldern zu, prüfst die Vorschau und bestätigst.

## Wer darf das?

- „Mitglieder importieren“ braucht „Bearbeiten“ im Mitglieder-Bereich, „Partner importieren“ „Bearbeiten“ im Partner-Bereich. Nur dann steht der Eintrag in der Navigation.
- Welche Bereiche das sind, legt ein Admin in den „Kontakt-Einstellungen“ fest; nach der Einrichtung heißen sie „Mitglieder“ und „Finanzen“. Solange sie nicht gewählt sind, kann niemand importieren.
- Die Admin-Rolle allein reicht nicht. Ohne die Stufe sagt die Seite „Für diesen Import brauchst du die Stufe „Bearbeiten“ im zuständigen Bereich.“
- Die Vorschau zeigt nur Felder, die du sehen darfst. Änderungen an anderen Feldern nennt sie nur als „weitere Felder, die du nicht sehen darfst“.

## Die Datei

- Eine CSV- oder XLSX-Datei mit höchstens 20 MB und 10 000 Zeilen. Hat eine XLSX-Datei mehrere Blätter, wählst du das Blatt mit den Daten. Eine Zahl mit Dezimalstellen liest der Import wie die CSV-Datei des deutschen Excel mit Komma („12,5“), einen Wahrheitswert als „WAHR“ oder „FALSCH“. Ein Datum, das Excel nicht als Tag zeigen kann („00.01.1900“, „29.02.1900“, eine bloße Uhrzeit), bleibt leer. Ist eine Zelle in einem anderen Blatt defekt, lässt sich das gewählte Blatt trotzdem lesen.
- Die Datei wird nur in deinem Browser gelesen. An den Server gehen nur die Spalten, die du zuordnest; verworfene Spalten bleiben in deinem Browser.
- Mitglieder exportierst du aus eurer Mitgliederverwaltung. Ändern lassen sie sich nur dort: Der Vereinsbote übernimmt mit jedem Import den Stand der Datei.

## Mitglieder importieren

1. Schritt „Datei“: Wähle „Mitglieder importieren“ in der Navigation. Die Seite nennt den letzten Import („Letzter Import am …“). Zieh die Datei auf „Datei hier ablegen“ oder wähle „Datei auswählen“, bei mehreren Blättern das „Blatt“, und dann „Weiter zur Zuordnung“.
2. Schritt „Zuordnung“: Wähle für jede Spalte unter „Zuordnung“, wohin ihre Werte gehen (siehe unten). Die Mitgliedsnummer muss zugeordnet sein, und jedes Feld nur einer Spalte. Dann wähle „Weiter zur Vorschau“.
3. Schritt „Vorschau“: Die Tabelle „Was der Import an den Mitgliedern ändert“ zählt „Neu“, „Geändert“, „Unverändert“, „Entfällt“ und „Ohne E-Mail“; darfst du das Austrittsdatum sehen, auch „davon ausgetreten“ und „Austritt geplant“. Darunter stehen die „Liste der Änderungen“ und Hinweise zu Zeilen, die übernommen werden, deren genanntes Feld aber leer bleibt, etwa „Kein gültiges Datum“ oder „Jahr nur zweistellig“. Passt etwas nicht, geh mit „Zurück zur Zuordnung“ zurück.
4. Wähle „Import bestätigen“. Schritt „Ergebnis“ meldet „Import abgeschlossen: … neu, … geändert, … gelöscht.“ und bietet „Zur Kontaktliste“ an.

Findet der Vereinsbote Fehler, die einen Import verhindern, zeigt er statt der Vorschau „Import nicht möglich“ mit den Punkten, etwa eine fehlende oder doppelte Mitgliedsnummer oder mehr als 10 000 Zeilen. Korrigiere sie in der Datei oder in der Zuordnung.

Hat in der Zwischenzeit jemand Kontakte, Sperren oder Widersprüche geändert, bestätigt der Vereinsbote nicht, sondern rechnet die Vorschau neu („Der Bestand hat sich geändert. Die Vorschau wurde neu berechnet.“). Prüf sie und bestätige noch einmal.

## Was der Mitglieder-Import löscht

Der Mitglieder-Import ersetzt den Bestand durch den Stand der Datei. Rückgängig machen lässt sich ein Import nicht; erst ein neuer Import der richtigen Datei bringt gelöschte Mitglieder zurück.

- Mitglieder, die in der Datei fehlen oder außerhalb deiner Filter liegen, werden gelöscht.
- Mitglieder, deren Austrittsdatum erreicht ist, werden gelöscht. Mitglieder mit einem Austrittsdatum in der Zukunft bleiben („Austritt geplant“); ab ihrem Austrittstag bekommen sie keine Mails mehr, und ein späterer Import löscht sie.
- Felder, die du nicht zuordnest oder die in der Datei leer sind, sind danach auch beim Mitglied leer.
- Würde ein Import mehr als 20 % der Mitglieder löschen, kreuzt du vor „Import bestätigen“ an: „Ich bestätige, dass … Mitglieder gelöscht werden.“ Das schützt vor einer falschen oder unvollständigen Datei.

## Die Zuordnung

![Schritt 2 von 4 „Zuordnung“ des Mitglieder-Imports: der Hinweis „Die Zuordnung vom letzten Import wurde übernommen.“ und die Tabelle „Spalten der Datei“ mit den Spalten Nr., Vorname und Nachname, ihren Beispielwerten und den zugeordneten Feldern Mitgliedsnummer, Vorname und Nachname; darüber die Schritte Datei, Zuordnung, Vorschau und Ergebnis](../../../assets/screenshots/de/import-mapping.png)

Die Tabelle „Spalten der Datei“ zeigt jede Spalte mit einigen Werten unter „Beispielwerte“. Unter „Zuordnung“ wählst du je Spalte:

- ein Feld, etwa „Mitgliedsnummer“, „Vorname“, „E-Mail“ oder „Geburtsdatum“;
- „Zu Gruppen hinzufügen“ (nur bei Mitgliedern): Die Werte werden zu Gruppen. Jede Zeile einer Zelle (Zeilenumbruch mit Alt+Eingabe) ist eine eigene Gruppe, dazu kommen die „Trennzeichen für Gruppen“;
- ein bestehendes Zusatzfeld oder „Neues Zusatzfeld“ mit Name und Typ („Text“ oder „Datum“). Ein neues Zusatzfeld ist zuerst geschützt; wer es sieht, stellt ein Admin in den „Kontakt-Einstellungen“ ein;
- „Verwerfen“: Die Spalte bleibt in deinem Browser.

Darunter stellst du ein, wie die Werte gelesen werden:

- „Geschlecht übersetzen“: Ist eine Spalte dem Geschlecht zugeordnet, wählst du für jeden ihrer Werte „weiblich“, „männlich“, „divers“ oder „keine Angabe“.
- „Werte lesen“: „Werte, die als leer gelten“ (mehrere mit Komma getrennt; leere Zellen gelten immer als leer), bei Mitgliedern die „Trennzeichen für Gruppen“, bei Partnern „Ist der Vorname leer, ist der Nachname die Firma“.
- Unsichtbare Zeichen (etwa ein Leerzeichen der Breite null) entfernt der Import aus jeder Zelle, damit eine Nummer nicht unsichtbar abweicht.
- „Filter“: Mit „Regel hinzufügen“ legst du fest, welche Zeilen importiert werden: eine „Spalte“, „ist“ oder „ist nicht“ und ein „Wert“. Nur Zeilen, auf die alle Regeln zutreffen, werden importiert. Beim Mitglieder-Import gelten die anderen Zeilen als fehlend: Ihre Mitglieder werden gelöscht.

## Was sich die Zuordnung merkt

Mit jedem bestätigten Import speichert der Vereinsbote die Zuordnung, getrennt für Mitglieder und Partner: welche Spalte, nach ihrer Überschrift, in welches Feld geht, die Filter und die Einstellungen unter „Geschlecht übersetzen“ und „Werte lesen“. Eine Vorschau ohne Bestätigung speichert nichts. Beim nächsten Import schlägt er die Zuordnung wieder vor:

- Hat die Datei dieselben Spalten, steht dort „Die Zuordnung vom letzten Import wurde übernommen.“
- Fehlen Spalten, nennt er sie („Diese Spalten fehlen in der Datei: …“), neue Spalten ebenso („Diese Spalten sind neu: …“).
- Nennt eine Filterregel eine Spalte, die in der Datei fehlt, sagt er es. Passe die Regel an oder entferne sie.
- Für eine Spalte, die er noch nicht kennt, schlägt er ein Feld nach ihrer Überschrift vor, etwa bei „Vorname“ oder „Mitgliedsnummer“, sonst „Verwerfen“.

Prüf die Vorschläge trotzdem bei jedem Import.

## Partner importieren

Unter „Partner importieren“ gehst du dieselben vier Schritte. Einiges ist anders:

- Die Kundennummer oder die E-Mail muss zugeordnet sein. Eine Spalte kann auch die „Rechnungs-E-Mail“ füllen.
- Eine Zeile mit bekannter Kundennummer aktualisiert ihren Partner. Eine Zeile mit neuer Kundennummer übernimmt den einzigen Partner ohne Kundennummer mit derselben E-Mail-Adresse, einen, den jemand in der App angelegt hat („Übernommen“); sonst legt sie einen neuen an. Eine Zeile ohne Kundennummer findet ihren Partner über die E-Mail-Adresse.
- Leere oder ungültige Zellen überschreiben keinen gespeicherten Wert; die Vorschau listet sie unter „Leere oder ungültige Zellen, der gespeicherte Wert bleibt“.
- Manche Zeilen überspringt der Import („Übersprungene Zeilen“), etwa wenn mehrere Partner die E-Mail-Adresse haben, ein Partner aus einer früheren Zeile derselben Datei sie schon hat oder ein neuer Partner weder Firma noch Namen hätte. Eine Zeile ohne Namen belegt ihre E-Mail-Adresse nicht für spätere Zeilen. Eine Zeile gehört nie zu einem Partner, den dieselbe Datei erst anlegt, es sei denn, sie nennt seine Kundennummer. Wie viele Zeilen übersprungen wurden, steht auch im Ergebnis und im Protokoll.
- Eine leere Zelle der Kundennummer gilt nicht als Wert, der bleibt: So findet die Zeile ihren Partner über die E-Mail-Adresse.
- Der Partner-Import löscht nichts von selbst. Partner mit Kundennummer, die die Datei nicht mehr enthält, stehen unter „Nicht mehr im Export – zum Löschen ankreuzen“. Nur die angekreuzten werden gelöscht.
- Die Vorschau zählt „Neu“, „Aktualisiert“, „Übernommen“, „Unverändert“ und „Übersprungen“.
- Blockieren Fehler den Import, nennt die Vorschau die ersten 1 000 und sagt, wie viele weitere es gibt.

## Was ein Import nie ändert

- Sperren und Widersprüche: Sie hängen an der Mitgliedsnummer, an der Kundennummer oder, bei einem Partner ohne Kundennummer, an der E-Mail-Adresse. Sie überstehen jeden Import und gelten wieder, wenn ein Kontakt zurückkommt. Bekommt ein Partner beim Import eine Kundennummer, nimmt er sie mit. Die Einträge eines gelöschten Kontakts werden zu [verwaisten Einträgen](/handbook/contacts/).
- Die Schlagworte der Partner: Sie pflegst du nur in der App.
- Partner ohne Kundennummer: Ein Import löscht sie nie.

Eine Rückläufer-Markierung („E-Mail ungültig“) gilt nur für die Adresse, an die die Mail ging. Bringt ein Import dem Kontakt eine andere Adresse, gilt sie nicht mehr.

## Wenn die Mitgliederdaten alt sind

Ist der letzte Mitglieder-Import älter als die Frist, steht oben auf jeder Seite „Die Mitgliederdaten sind älter als … Wochen (letzter Import am …).“ Die Frist beträgt 8 Wochen, sofern ein Admin in den „Kontakt-Einstellungen“ nichts anderes eingestellt hat. Den Hinweis sehen alle, die im Mitglieder-Bereich lesen dürfen, und die Admins; wer importieren darf, bekommt den Link „Jetzt importieren“. Die aktiven Admins bekommen außerdem einmal in der Woche eine Mail. Der nächste Mitglieder-Import beendet den Hinweis.
