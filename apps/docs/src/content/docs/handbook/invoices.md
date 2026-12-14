---
title: Rechnungen und Gutschriften
description: Rechnungen und Gutschriften als PDF oder XML ablegen, jedem Beleg einen Partner zuordnen, die Werte prüfen und alle Belege in einer Welle verschicken.
---

Mit einem Anlass für Rechnungen oder Gutschriften schickst du Partnern ihre Belege, zum Beispiel im Bereich „Finanzen“. Jeder Beleg wird eine persönliche Mail mit seinen eigenen Dateien und Werten. Du legst die Dateien ab, die App liest die Werte aus, und du prüfst und bestätigst sie.

## Wer darf das?

- Rechnungen und Gutschriften versenden: „Versenden“ im Bereich des Anlasses.
- Im Ablauf einen Partner anlegen oder seine Rechnungs-E-Mail eintragen: zusätzlich „Bearbeiten“ im Partner-Bereich (ihn legt ein Admin in den Kontakt-Einstellungen fest, nach der Einrichtung ist es „Finanzen“). Ohne dieses Recht sagt die Seite: „Partner anlegen oder ändern dürfen nur Benutzer mit „Bearbeiten“ im Bereich der Partner.“
- Den Anlass anlegen: „Bearbeiten“ im Bereich, siehe [Anlässe](/handbook/occasions/).
- Die Admin-Rolle allein erlaubt nichts davon.

## Bevor es losgeht

- Du brauchst einen Anlass mit dem Auslöser „Rechnungen“ oder „Gutschriften“ ([Anlässe](/handbook/occasions/)). Ein Anlass verschickt nur die eine Belegart, und der Auslöser lässt sich nach dem Anlegen nicht mehr ändern.
- Seine [Vorlage](/handbook/templates/) setzt die Werte über die Beleg-Platzhalter ein: „Belegnummer“, „Belegdatum“, „Fälligkeit“, „Betrag“ und „Persönlicher Satz“.
- Rechnungen und Gutschriften gehen immer ohne Abmeldelink hinaus. Hat die Vorlage einen, zeigt die Seite statt des Ablaufs: „Die Vorlage hat einen Abmeldelink. Rechnungen und Gutschriften gehen ohne ihn hinaus: Entferne ihn im Editor.“

## Die Dateien ablegen

![Die Seite „Rechnungen versenden“ des Anlasses „Rechnungen“ mit dem Absender, dem Hinweis zu PDF und XML, dem Feld „Dateien hierher ziehen“ mit dem Knopf „Dateien auswählen“ und der noch leeren Liste „Rechnungen“](../../../assets/screenshots/de/invoices.png)

1. Öffne unter „Anlässe“ den Anlass und wähle „Rechnungen versenden“ (bei Gutschriften „Gutschriften versenden“).
2. Zieh die Dateien auf das Feld „Dateien hierher ziehen“ oder wähle sie mit „Dateien auswählen“: PDF (ZUGFeRD, Factur-X) oder XML (XRechnung), höchstens 10 Belege pro Durchgang und 4 MB pro Datei.
3. Eine PDF und eine XML mit demselben Namen werden ein Beleg, jede andere Datei ein Beleg für sich. Fehlt einem Beleg die PDF oder die XML, holst du mit „PDF zuordnen“ oder „XML zuordnen“ die einzelne Datei eines anderen Belegs dazu.
4. Die App liest die Werte in deinem Browser: aus einer XML direkt, aus einer PDF über die XRechnung darin. Bei jedem Beleg steht, woher die Werte kommen („Die Werte kommen aus der XRechnung. Prüfe sie.“), oder dass du sie von Hand einträgst („Keine XRechnung gefunden. Trage die Werte von Hand ein.“).

Was die App nicht nimmt:

- Eine Datei, die keine PDF oder XML ist, und eine Datei über 4 MB lädt sie nicht hoch. Sie nennt die Datei und den Grund.
- Eine Datei, die einen elften Beleg ergäbe, lädt sie nicht hoch: Ein Durchgang hat höchstens 10 Belege.
- Pro Person und Anlass liegen höchstens 20 Dateien bereit, die zu keiner Welle gehören, zusammen höchstens 40 MB. Verwirf dann alte Dateien oder bestätige zuerst.
- Eine XML über 1 MB, eine XML mit DOCTYPE-Angabe oder eine XML, die keine XRechnung ist, liest sie nicht. Die Datei bleibt beim Beleg, die Werte trägst du von Hand ein.

## Einen Partner zuordnen

Jeder Beleg hat einen Abschnitt „Partner“. Jede Rechnung braucht einen bestätigten Partner.

1. Unter „Vorschläge aus der Datei“ stehen Partner, die zur Datei passen: nach der Kundennummer des Käufers („Kundennummer passt“), sonst nach seiner E-Mail-Adresse („E-Mail passt“). Wähle beim richtigen „Bestätigen“.
2. Passt kein Vorschlag, such den Partner unter „Partner suchen“ (Name, Firma, E-Mail-Adresse oder Nummer). Gibt es ihn noch nicht, leg ihn mit „Partner anlegen“ an; das Formular übernimmt Firma und E-Mail aus der Datei.
3. Danach zeigt der Beleg den Partner, seine Kundennummer und „Die Mail geht an: …“: die Rechnungs-E-Mail des Partners, sonst seine E-Mail-Adresse. Mit „Anderen Partner wählen“ änderst du die Wahl.
4. Nennt die Datei eine E-Mail, die keine Adresse dieses Partners ist, warnt der Beleg. Mit „Als Rechnungs-E-Mail eintragen“ speicherst du sie beim Partner.

Ein Partner, für den „Keine Mails mehr“ gesetzt ist, der keine Adresse hat oder dessen Rechnungsadresse als „E-Mail ungültig“ markiert ist, bekommt keinen Beleg; der Beleg sagt es. Widersprüche gegen einen Bereich oder Anlass halten eine Rechnung dagegen nicht auf.

## Die Werte prüfen

Unter „Werte“ stehen „Belegnummer“, „Belegdatum“, „Fälligkeit“, „Betrag“, „Währung“ und „Persönlicher Satz (optional)“. Was die App aus der Datei liest, ist ein Vorschlag: Prüfe jeden Wert.

1. Prüfe die Belegnummer (höchstens 100 Zeichen) und die Daten.
2. Trag den Betrag mit Komma oder Punkt und höchstens zwei Nachkommastellen ein, ohne Tausenderpunkte, z. B. 1234,50. Die App rundet nicht: Hat der Betrag in der Datei mehr Nachkommastellen, übernimmt sie ihn nicht, und du trägst ihn von Hand ein. Eine Gutschrift zeigt und verschickt ihren Betrag ohne Minus.
3. Die Währung ist ein Code aus drei Buchstaben, z. B. EUR.
4. Den persönlichen Satz kannst du dazuschreiben (höchstens 1000 Zeichen). Er steht in der Mail an der Stelle „Persönlicher Satz“ der Vorlage.
5. Mit „Rechnung entfernen“ nimmst du einen Beleg aus dem Durchgang.

Über der Liste zählt die App mit, zum Beispiel „Rechnungen: 3, bereit: 2, Hinweise: 1.“ Bei jedem Beleg stehen:

- Unter „Hält auf:“, was den Beleg noch aufhält: ein fehlender Wert, den die Vorlage braucht („Es fehlt: …“), ein ungültiger Wert, ein fehlender Partner („Bestätige einen Partner.“), eine zweite Rechnung dieses Durchgangs mit derselben Belegnummer, oder eine Gutschrift in einem Anlass für Rechnungen („Das ist eine Gutschrift. Verschicke sie über einen Anlass für Gutschriften.“) und umgekehrt.
- Unter „Hinweise:“, was nichts aufhält, aber einen Blick wert ist: ein Wert, den du gegenüber der Datei geändert hast, oder eine Belegnummer, die schon mit einer Welle dieses Anlasses hinausging („Diese Belegnummer ging schon mit einer Welle vom … hinaus.“). Diese Prüfung reicht so weit zurück wie das Versandprotokoll (siehe [Datenschutz](/handbook/administration/#datenschutz)).

## Vorschau und Testmail

1. Wähle unter „Vorschau“ bei „Vorschau für“ einen Beleg. Die Vorschau zeigt die Mail mit seinen Werten und seinen Anhängen, sobald er einen bestätigten Partner hat.
2. Mit „Testmail an mich senden“ geht die Mail dieses Belegs an deine eigene Adresse, mit seinen Dateien und Werten und „[Test] “ vor dem Betreff. Pro Stunde kannst du höchstens 20 Testmails senden.

## Bestätigen und versenden

1. Wähle „Rechnungen bestätigen …“ (oder „Gutschriften bestätigen …“). Der Dialog nennt die Zahl der Belege und Partner und für jeden Beleg den Partner, die Nummer und die Adresse, mit seinen Hinweisen.
2. Der Dialog prüft zuerst, ob Belegnummern schon hinausgingen („Die Belegnummern werden noch geprüft. Gleich geht es weiter.“). Klappt die Prüfung nicht, kannst du trotzdem bestätigen.
3. Wähle unter „Wann?“ „Sofort“ oder „Geplant“. Für „Geplant“ gibst du „Datum und Uhrzeit“ an, in Berliner Zeit, frühestens jetzt und höchstens ein Jahr im Voraus.
4. Bestätige mit „Jetzt versenden“ oder „Versand planen“.
5. Die App legt eine Welle an und zeigt die Seite des Anlasses, mit „Die Welle ist angelegt (Mails: 3); die ersten gehen gleich raus.“ oder dem geplanten Beginn.

Solange ein Beleg aufgehalten ist, sagt der Dialog „Noch nicht bereit: Jede Rechnung braucht einen bestätigten Partner und ihre Werte. Was fehlt, steht bei der Rechnung.“ Beim Bestätigen prüft die App alles noch einmal und legt keine Welle an, wenn:

- der Absender Microsoft 365 nutzt und die Anhänge eines Belegs zu groß sind: Dort passen pro Mail nur rund 2 MB Anhänge.
- inzwischen ein anderer Durchgang bestätigt wurde: „Inzwischen wurde ein anderer Durchgang bestätigt. Bitte lade die Seite neu.“
- sich die Dateien eines Belegs nicht anhängen lassen: Verwirf sie und lade sie erneut hoch.

Bestätigst du denselben Durchgang zweimal, entsteht nur eine Welle. Hast du dazwischen Partner, Werte oder Dateien geändert, geht die Welle mit den Angaben der ersten Bestätigung hinaus; der Dialog sagt es und verlinkt sie mit „Welle ansehen“. Stimmen die Angaben nicht, stoppe die Welle, lade die Seite neu und lade die Dateien noch einmal hoch.

## Dateien verwerfen

1. „Alles verwerfen“ entfernt alle Dateien dieses Durchgangs. Vorher fragt ein Dialog nach; die Belege und ihre Werte gehen verloren, das lässt sich nicht rückgängig machen.
2. Hast du in diesem Anlass noch Dateien aus einem früheren Durchgang, der nie bestätigt wurde, nennt die Seite ihre Zahl. Mit „Verwerfen“ entfernst du sie sofort, sonst entfernt die App sie nach einem Tag.

## Nach dem Versand

- Die Welle steht unter „Versand“ im Bereich des Anlasses, mit der Spalte „Belegnummer“, nie mit Betrag oder persönlichem Satz. Dort stoppst du sie, solange sie läuft (siehe [Versenden](/handbook/sending/)).
- Vor jeder Mail prüft die App den Partner noch einmal. Ist er gelöscht, ist „Keine Mails mehr“ gesetzt, fehlt die Adresse oder ist die Rechnungsadresse als „E-Mail ungültig“ markiert, wird der Eintrag „Übersprungen“, mit dem Grund.
- Ein Eintrag, dessen Ausgang „Unklar“ ist, geht nie von selbst noch einmal hinaus. Wer „Versenden“ hat, entscheidet darüber in der Versandübersicht (siehe [Unklare Mails](/handbook/sending/#unklare-mails)).
- Die Werte der Belege bleiben bei ihrer Welle, bis die Frist des Versandprotokolls abgelaufen ist; dann löscht die App die Welle mit ihren Dateien und Werten.
