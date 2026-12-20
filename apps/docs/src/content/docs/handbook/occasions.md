---
title: Anlässe
description: Was ein Anlass ist, wie du einen manuellen Anlass mit Art, Vorlage, Absender und Abmeldelink anlegst, einer Welle einen Termin gibst und Anlässe archivierst.
---

Ein Anlass steht für eine wiederkehrende Art von Mail, zum Beispiel „Einladungen“ oder „Rundbrief“, nicht für ein einzelnes Ereignis: Jede Veranstaltung ist eine neue Welle desselben Anlasses. Wer sich von einem Anlass abmeldet, bekommt deshalb auch seine nächsten Wellen nicht.

Ein Anlass hat einen Auslöser, den du beim Anlegen wählst:

- „Manuell“: Jede Welle bestätigt eine Person im Versand. Darum geht es auf dieser Seite.
- „Datumsregel“: automatisch zum Geburtstag oder Mitgliedsjubiläum der Mitglieder (siehe [Datumsregeln](/handbook/date-rules/)).
- „Rechnungen“ und „Gutschriften“: eine persönliche Mail je Beleg (siehe [Rechnungen](/handbook/invoices/)).

## Wer darf das?

- **„Lesen“** im Bereich: die Anlässe des Bereichs und ihre Seiten ansehen.
- **„Bearbeiten“** im Bereich: Anlässe anlegen, ändern, löschen und archivieren.
- **„Versenden“** im Bereich: eine Welle eines manuellen Anlasses verschicken (siehe [Versand](/handbook/sending/)).
- Die Admin-Rolle allein gibt keinen Zugriff. Welche Absender ein Bereich nutzen darf, legen Admins fest (siehe [Verwaltung](/handbook/administration/)).

## Die Liste der Anlässe

Unter „Anlässe“ siehst du die Anlässe aller Bereiche, die du lesen darfst, mit „Name“, „Bereich“, „Art“, „Auslöser“, „Vorlage“, „Absender“ und „Letzte Welle“. Hast du mehrere Bereiche, filterst du mit „Bereich“. Mit „Bearbeiten“ im Bereich stehen bei einem Anlass „Bearbeiten“ und „Archivieren“ oder „Löschen“. Ein archivierter Anlass trägt „(archiviert)“ hinter dem Namen.

![Die Liste „Anlässe“ im Bereich Veranstaltungen mit persönlichen Anlässen und Rundschreiben, ihrer Art, ihrem Auslöser, ihrer Vorlage und ihrem Absender.](../../../assets/screenshots/de/occasions.png)

## Einen Anlass anlegen

Bevor du anfängst, braucht der Bereich eine [Vorlage](/handbook/templates/) und einen Absender, den ein Admin ihm freigegeben hat. Fehlt eins davon, sagt das Formular „In diesem Bereich gibt es noch keine Vorlage. Lege zuerst eine Vorlage an.“ oder „Diesem Bereich ist noch kein Absender freigegeben. Ein Admin gibt Absender unter „Verwaltung“ frei.“ und bietet keinen Knopf zum Anlegen an.

1. Klick unter „Anlässe“ auf „Neuer Anlass“. Den Link siehst du, wenn du in mindestens einem Bereich „Bearbeiten“ darfst.
2. Wähle den „Bereich“. Er lässt sich später nicht ändern.
3. Gib unter „Name“ einen Namen ein, 1 bis 100 Zeichen. Jeden Namen gibt es in einem Bereich nur einmal.
4. Wähle unter „Auslöser“ „Manuell“. Der Auslöser lässt sich nach dem Anlegen nicht mehr ändern.
5. Wähle die „Art“:
   - „Persönlich“: eine Mail pro Kontakt, mit Vorrang beim Tageslimit. Für Mails, die jeden einzeln angehen.
   - „Rundschreiben“: eine Mail pro Adresse, nachrangig beim Tageslimit. Haben mehrere Kontakte dieselbe E-Mail-Adresse, etwa eine Familie, bekommen sie zusammen eine Mail; ihre Werte kommen vom ersten dieser Kontakte (Mitglieder vor Partnern, dann nach Nummer).
6. Wähle die „Vorlage“ aus den Vorlagen des Bereichs.
7. Wähle den „Absender“ aus den Absendern, die dem Bereich freigegeben sind.
8. Lass den Schalter „Abmeldelink in jeder Mail“ an oder schalte ihn aus. Vorbelegt ist er nach Art: bei Rundschreiben an, bei persönlichen Anlässen aus.
9. Klick „Anlass anlegen“. Die Seite des neuen Anlasses öffnet sich.

Nutzt die Vorlage Platzhalter, die dieser Anlass nicht füllen kann, lehnt das Formular ab. Ein manueller Anlass füllt keine Anlass-Platzhalter: „Die Vorlage nutzt Anlass-Platzhalter (Jahre, Datum des Anlasses), die nur ein Anlass mit Datumsregel füllt. Wähle eine andere Vorlage oder entferne die Platzhalter.“ Dasselbe gilt für Rechnungs-Platzhalter, die nur ein Anlass für Rechnungen oder Gutschriften füllt.

## Einen Anlass ändern

![Die Seite des Anlasses Sommerfest-Einladung: die Knöpfe „Versenden“ und „Archivieren“, der Name, „Auslöser: Manuell“, die Art Rundschreiben, Vorlage, Absender und der eingeschaltete Schalter „Abmeldelink in jeder Mail“.](../../../assets/screenshots/de/occasion.png)

1. Klick in der Liste auf den Namen oder auf „Bearbeiten“.
2. Ändere „Name“, „Art“, „Vorlage“, „Absender“ oder „Abmeldelink in jeder Mail“. Bereich und Auslöser bleiben.
3. Klick „Speichern“. Die Seite meldet „Gespeichert.“

Mit „Versenden“ im Bereich steht oben auf der Seite der Link „Versenden“; er führt zum [Versand](/handbook/sending/) einer neuen Welle. Ohne „Bearbeiten“ zeigt die Seite den Anlass nur an. Hat jemand den Anlass inzwischen geändert, sagt die Seite „Der Anlass wurde inzwischen geändert. Bitte lade die Seite neu und versuche es noch einmal.“

## Der Abmeldelink

Ist der Schalter „Abmeldelink in jeder Mail“ an, trägt jede Mail des Anlasses einen Link, mit dem sich der Empfänger abmeldet: nur von diesem Anlass oder von allen Mails des Bereichs. Die Abmeldung gilt auch für alle späteren Wellen. In eine Vorlage aus Bausteinen musst du den Link nicht selbst schreiben; das Standard-Layout setzt ihn in die Fußzeile. Der Abmeldelink einer Testmail oder Vorschau meldet niemanden ab. Mehr zu Abmeldungen steht unter [Kontakte](/handbook/contacts/).

Mails zu Rechnungen und Gutschriften haben nie einen Abmeldelink.

## Termine

Eine Welle eines manuellen Anlasses kann einen Termin nennen, zum Beispiel das Sommerfest am Samstag. Den Termin gibst du beim Versenden an, nicht am Anlass, denn jede Welle hat ihren eigenen.

1. Öffne beim [Versand](/handbook/sending/) den Schritt „Anhänge“ und darin den Abschnitt „Termin“.
2. Hake „Termin angeben“ an.
3. Gib „Titel“ und „Ort“ ein, je 1 bis 200 Zeichen.
4. Gib „Beginn“ und „Ende“ ein, mit Uhrzeit (Datum und Uhrzeit in Berlin) oder mit „Ganztägig“ als ganze Tage. Das Ende liegt nach dem Beginn, bei einem ganztägigen Termin am Tag des Beginns oder danach. Der Beginn liegt höchstens zwei Jahre voraus.
5. Hake „Kalendereintrag (.ics) anhängen“ an, wenn jede Mail den Termin als Kalenderdatei bekommen soll, die Kalender-Apps übernehmen können.

Alle Mails dieser Welle nennen denselben Termin. Die Vorlage setzt Titel, Ort, Beginn und Ende über die Termin-Platzhalter („Termin: Titel“, „Termin: Ort“, „Termin: Beginn“, „Termin: Ende“) ein; Beginn und Ende stehen in Worten da, etwa „Samstag, 12. Juni 2027, 18:00 Uhr“. Die Startvorlage „Einladung“ nutzt sie schon.

- Nutzt die Vorlage Termin-Platzhalter, braucht die Welle einen Termin: „Die Vorlage nutzt Termin-Platzhalter, daher braucht diese Welle einen Termin.“ Ohne gültigen Termin lässt sie sich nicht bestätigen.
- Liegt der Beginn schon in der Vergangenheit, warnt der Versand: „Der Termin hat schon begonnen. Prüfe das Datum, wenn du nicht nachträglich schreiben willst.“
- Termin-Platzhalter füllt nur ein manueller Anlass. Ein Anlass mit Datumsregel oder für Rechnungen lehnt eine Vorlage mit ihnen ab.

## Einen Anlass archivieren oder löschen

Ein Anlass ohne Welle lässt sich löschen, einer mit Wellen nur archivieren; so bleiben sein Verlauf und die Abmeldungen erhalten.

1. Klick in der Liste oder auf der Seite des Anlasses auf „Löschen“ oder „Archivieren“.
2. Ohne Welle sagt der Dialog „Der Anlass hat noch keine Welle und wird endgültig gelöscht.“ Bestätige mit „Löschen“.
3. Mit Wellen sagt er „Der Anlass hat schon Wellen und wird deshalb archiviert: Er lässt sich dann nicht mehr wählen oder ändern, Verlauf und Widersprüche bleiben.“ Bestätige mit „Archivieren“.

Archivieren stoppt keine Welle. Werden noch Mails des Anlasses verschickt, nennt der Dialog die Zahl dieser Wellen und den Link „Zur Versandübersicht“; dort stoppst du sie, wenn du willst. Ein archivierter Anlass lässt sich nicht mehr wählen oder ändern, und du kannst ihn nicht zurückholen. Er behält seine Vorlage und seinen Absender; deshalb lassen sich diese Vorlage und dieser Absender nicht löschen.
