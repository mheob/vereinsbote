---
title: Versenden
description: Einen Anlass von Hand versenden, mit Testmail und Bestätigung, und in der Versandübersicht Wellen, Rückläufer und unklare Mails im Blick behalten.
---

Einen Anlass mit dem Auslöser „Manuell“ verschickst du selbst: Du wählst die Empfänger, prüfst die Mail mit einer Testmail und bestätigst. Daraus wird eine Welle, deren Mails nach und nach hinausgehen. Unter „Versand“ siehst du für jeden Bereich seine Wellen und Rückläufer.

## Wer darf das?

- Die Versandübersicht, die Wellen und ihre Einträge ansehen: „Lesen“ im Bereich.
- Eine Rückläufer-Markierung aufheben: „Bearbeiten“ im Bereich.
- Einen Anlass versenden, eine Welle stoppen und eine unklare Mail erneut senden: „Versenden“ im Bereich.
- Die Admin-Rolle allein erlaubt nichts davon.

## Einen Anlass versenden

Öffne unter „Anlässe“ den Anlass und wähle „Versenden“. Der Versand hat drei Schritte: „Empfänger“, „Anhänge“ und „Vorschau und Testmail“; mit „Weiter“ und „Zurück“ wechselst du zwischen ihnen. Über dem ersten Schritt steht der Absender des Anlasses.

Nicht jeder Anlass hat diesen Weg: Ein Anlass mit Datumsregel verschickt seine Mails selbst ([Datumsregeln](/handbook/date-rules/)), Rechnungen und Gutschriften haben ihren eigenen Ablauf ([Rechnungen und Gutschriften](/handbook/invoices/)), und ein archivierter Anlass verschickt keine Wellen mehr.

### Schritt 1: Empfänger

![Schritt 1 von 3 „Empfänger“ beim Versand der „Sommerfest-Einladung“: die Auswahl „Nach Suche und Filter“, „Wer bekommt die Mail?“ mit „Mitglieder“, das Suchfeld, der Filter „Gruppe“ und darunter die Zählung „Diese Welle“](../../../assets/screenshots/de/send-recipients.png)

1. Wähle unter „Auswahl“, wie du die Empfänger bestimmst: „Nach Suche und Filter“ oder „Einzeln auswählen“.
2. Bei „Nach Suche und Filter“ wählst du unter „Wer bekommt die Mail?“ „Mitglieder“, „Partner“ oder „Mitglieder und Partner“ und grenzt mit „Suche“ (Name, Firma, E-Mail-Adresse oder Nummer) ein, Mitglieder auch mit „Gruppe“, Partner mit „Schlagwort“.
3. Bei „Einzeln auswählen“ suchst du jeden Kontakt unter „Kontakt hinzufügen“; er steht dann unter „Ausgewählt“.
4. Unter „Diese Welle“ zählt die App die Mails, die Adressen, die mehrere Kontakte teilen, und die Kontakte, die keine Mail bekommen, mit ihrem Grund: gesperrt, keine E-Mail-Adresse, Austritt erreicht, E-Mail-Adresse ungültig, von diesem Anlass abgemeldet, vom Bereich abgemeldet. Wer das Austrittsdatum nicht sehen darf, liest statt „Austritt erreicht“ „nicht versendbar“.

Bei einem persönlichen Anlass bekommt jeder Kontakt seine eigene Mail. Bei einem Rundschreiben bekommt jede Adresse eine Mail, auch wenn mehrere Kontakte sie teilen; sie trägt die Werte des ersten Kontakts (Mitglieder vor Partnern, dann nach Nummer).

### Schritt 2: Anhänge und Termin

1. Füge unter „Anhänge“ mit „Datei hinzufügen“ Dateien hinzu: PDF, JPEG oder PNG, höchstens 5 Dateien mit je höchstens 4 MB, zusammen höchstens 20 MB. Die Anhänge gehen an jeden Empfänger der Welle.
2. Nutzt der Absender Microsoft 365, passen pro Mail nur rund 2 MB Anhänge; die Seite sagt es.
3. Dateien, die jemand anderes für diesen Anlass hochgeladen hat, stehen mit „von jemand anderem hochgeladen“ in der Liste. Sie gehen nur mit, wenn du sie anhakst.
4. Soll die Mail einen Termin nennen, wähle unter „Termin“ „Termin angeben“ und trag „Titel“, „Ort“, „Beginn“ und „Ende“ ein (Berliner Zeit), bei Bedarf „Ganztägig“. Mit „Kalendereintrag (.ics) anhängen“ bekommt jede Mail den Termin als Kalenderdatei.

Alle Mails einer Welle nennen denselben Termin. Er darf höchstens zwei Jahre voraus liegen, und das Ende muss nach dem Beginn liegen. Nutzt die Vorlage Termin-Platzhalter, braucht die Welle einen Termin. Hat der Termin schon begonnen, warnt die Seite nur; prüfe dann das Datum, wenn du nicht nachträglich schreiben willst. Hochgeladene Dateien eines Versands, den niemand bestätigt, löscht die App nach einem Tag.

### Schritt 3: Vorschau und Testmail

1. Wähle unter „Kontakt für die Vorschau“ einen Kontakt dieser Auswahl. Die Vorschau zeigt die Mail mit seinen Werten, so weit du sie sehen darfst; die Mail selbst nutzt die Werte, die der Bereich bekommt. Teilen sich mehrere Kontakte die Adresse, sagt die Vorschau, wessen Werte die Mail trägt.
2. Wähle „Testmail an mich senden“. Die Testmail geht nur an deine eigene Adresse, mit den Werten aus der Vorschau, den Anhängen, dem Termin und „[Test]“ im Betreff. Ihr Abmeldelink ändert nichts.

Pro Stunde kannst du höchstens 20 Testmails senden. Antwortet der Anbieter nicht eindeutig, sagt die Seite „Unklar, ob die Testmail rausging“: Sieh dann zuerst in deinem Postfach nach, bevor du es noch einmal versuchst.

### Bestätigen

1. Wähle „Versand bestätigen …“. Der Dialog nennt die Mails, die ausgeschlossenen Kontakte, die Anhänge, den Termin und die „Voraussichtliche Dauer“.
2. Wähle unter „Wann?“ „Sofort“ oder „Geplant“. Für „Geplant“ gibst du „Datum und Uhrzeit“ an, in Berliner Zeit, frühestens jetzt und höchstens ein Jahr im Voraus.
3. Bestätige mit „Jetzt versenden“ oder „Versand planen“.
4. Die App zeigt die Seite des Anlasses mit „Die Welle ist angelegt (Mails: 12); die ersten gehen gleich raus.“ oder dem geplanten Beginn.

Lässt sich keine Welle anlegen, sagt der Dialog „So lässt sich keine Welle anlegen:“ und nennt den Grund, zum Beispiel „Diese Auswahl ergibt keine Mail.“, eine Vorlage, die sich nicht erstellen lässt, fehlende Werte im CD, zu große Anhänge für Microsoft 365 oder einen fehlenden Termin.

Bestätigst du zweimal, etwa mit einem Doppelklick oder in einem zweiten Tab, entsteht nur eine Welle; die Seite sagt dann „Diese Welle wurde bereits angelegt.“ Hat jemand den Anlass geändert, während du versendest, oder ein Logo aus dem CD genommen, das gerade gelöscht wurde, sagt die Seite „Der Anlass oder das CD wurde inzwischen geändert.“ und lädt neu: Prüfe die Vorschau und bestätige erneut. Eine bestätigte Welle behält ihre Vorlage so, wie sie beim Bestätigen war; spätere Änderungen an Vorlage, CD oder Layout ändern sie nicht.

## Die Welle und ihre Zustände

Eine Welle hat einen „Stand“:

- „Geplant“: Der Beginn liegt in der Zukunft, und noch keine Mail ist unterwegs.
- „Läuft“: Mails sind geplant oder gerade im Versand.
- „Fertig“: Keine Mail wartet mehr.
- „Gestoppt“: Jemand hat die Welle gestoppt.

Jede Mail der Welle ist ein Eintrag mit einem „Zustand“: „Geplant“, „In Versand“, „Gesendet“, „Übersprungen“, „Fehlgeschlagen“, „Zurückgewiesen“, „Unklar“ oder „Abgebrochen“.

- Direkt vor jeder Mail prüft die App ihre Kontakte noch einmal. Ist ein Kontakt inzwischen gelöscht, gesperrt, ausgetreten, abgemeldet oder seine Adresse ungültig, wird der Eintrag „Übersprungen“, mit dem Grund. Eine persönliche Mail geht an die aktuelle Adresse des Kontakts; ein Rundschreiben bleibt bei seiner Adresse.
- Klappt ein Versuch nicht, versucht es die App nach 5 Minuten, 30 Minuten, 2 Stunden und 8 Stunden noch einmal. Danach ist der Eintrag „Fehlgeschlagen“.
- „Zurückgewiesen“ heißt: Die Mail kam als Rückläufer zurück (siehe unten).
- „Abgebrochen“ sind die Mails einer gestoppten Welle, die noch geplant waren.

## Das Tageslimit

Ein Absender kann ein Tageslimit und eine Zahl von Mails pro Minute haben; beides legt ein Admin fest ([Absender](/handbook/administration/#absender)). Deshalb gehen die Mails einer Welle nach und nach hinaus. Was heute nicht mehr ins Tageslimit passt, geht an den nächsten Tagen hinaus; der Tag zählt nach Berliner Zeit.

Persönliche Mails haben Vorrang vor Rundschreiben: Für persönliche Mails, die heute fällig sind, hält die App einen Teil des Tageslimits frei, den Rundschreiben nicht nutzen. Die „Voraussichtliche Dauer“ im Dialog ist eine Näherung aus Tageslimit, dieser Reserve und den schon geplanten Mails. Lässt das Tageslimit nach der Reserve nichts übrig, steht dort „nicht absehbar“.

## Eine Welle stoppen

1. Öffne unter „Versand“ den Bereich und die Welle.
2. Wähle „Welle stoppen“. Der Dialog sagt: Alle geplanten Mails der Welle werden abgebrochen, Mails, die gerade unterwegs sind, gehen noch raus. Das lässt sich nicht rückgängig machen.
3. Bestätige mit „Welle stoppen“. Die Seite nennt, wie viele geplante Mails abgebrochen wurden.

Stoppen kannst du eine Welle nur, solange sie „Geplant“ ist oder „Läuft“.

## Die Versandübersicht

![Die Versandübersicht für den Bereich „Veranstaltungen“: die Tabelle „Wellen“ mit Anlass, Termin, Zeitpunkt, Stand und Einträgen, etwa „Kurzmeldung“ und eine gestoppte „Sommerfest-Einladung“](../../../assets/screenshots/de/sending-overview.png)

1. Wähle in der Navigation „Versand“ und unter „Bereich“ einen Bereich, in dem du mindestens „Lesen“ hast.
2. Unter „Wellen“ stehen die Wellen des Bereichs, die neueste zuerst: „Anlass“, „Termin“ (nur, wenn eine Welle einen hat), „Zeitpunkt“, „Stand“ und unter „Einträge“ die Zahl der Mails je Zustand.
3. Wähle einen Anlass, um seine Welle zu öffnen.

![Die Seite „Welle: Herbsteinladung“ mit Anlass, Bereich, Termin, Zeitpunkt, Stand „Fertig“ und Einträgen, darunter die Tabelle „Einträge“ mit einem Empfänger „Kontakt gelöscht“, seiner Adresse und dem Zustand „Gesendet“](../../../assets/screenshots/de/wave.png)

Die Seite einer Welle zeigt oben Anlass, Bereich, Termin, Zeitpunkt, Stand und Einträge. Darunter stehen unter „Einträge“ alle Mails, die Einträge, die einen Blick brauchen, zuerst: unter „Empfänger“ der Name und die Adresse, an die die Mail ging („Kontakt gelöscht“, wenn es den Kontakt nicht mehr gibt), bei Rechnungen die „Belegnummer“, dann „Zustand“ und „Grund“. Den Inhalt einer Mail zeigt die Übersicht nie.

Die automatischen Wellen eines Anlasses mit Datumsregel stehen nur dort, solange der Bereich das Datumsfeld der Regel sieht. Nimmt ein Admin dem Bereich dieses Feld in den „Kontakt-Einstellungen“ weg, verschwinden diese Wellen, ihre Einträge und ihre Zahlen aus der Übersicht und von der Startseite, denn ihr Tag und ihre Empfänger verrieten Tag und Monat des Feldes. Auch die Seite des Anlasses lässt sie bei ihren Wellen weg. Von Hand verschickte Wellen bleiben.

Die Startseite zeigt für jeden deiner Bereiche die unklaren und fehlgeschlagenen Mails und die Rückläufer, mit einem Link hierher ([Startseite](/handbook/start-page/)).

## Rückläufer

Kommt eine Mail zurück, weil es die Adresse nicht gibt oder sie dauerhaft keine Mails annimmt, wird ihr Eintrag „Zurückgewiesen“, und die App markiert den Kontakt mit „E-Mail ungültig“. Bei einem Rundschreiben gilt das für alle Kontakte an dieser Adresse. Ein markierter Kontakt bekommt keine Mails, bis die Markierung aufgehoben ist oder ein Import eine andere Adresse bringt. Kommt eine Mail nur vorübergehend nicht an, etwa wegen eines vollen Postfachs, steht nur der Grund beim Eintrag.

In der Navigation steht neben „Versand“, wie viele Rückläufer du sehen kannst, zum Beispiel „2 Rückläufer“. In der Versandübersicht stehen sie unter „Rückläufer“ mit „Kontakt“, „E-Mail-Adresse“ und „Markiert am“.

So hebst du eine Markierung auf:

1. Kläre zuerst, ob die Adresse stimmt, zum Beispiel bei der Person selbst.
2. Wähle in der Zeile des Kontakts „Markierung aufheben“.
3. Die Seite sagt, dass die Markierung „E-Mail ungültig“ aufgehoben ist; der Kontakt bekommt wieder Mails.

Dasselbe geht auf der Seite des Kontakts ([Kontakte](/handbook/contacts/)). Meldet ein Empfänger eine Mail bei Resend als Spam, meldet die App ihn vom Bereich des Anlasses ab.

## Unklare Mails

Antwortet der Anbieter beim Versand nicht eindeutig, weiß die App nicht, ob die Mail ankam. Sie markiert den Eintrag als „Unklar“ und schickt ihn nie von selbst noch einmal: Lieber eine Mail zu wenig als eine doppelt. Dasselbe gilt, wenn der erste Versuch zu lange zurückliegt („Der erste Versuch liegt zu lange zurück. Ein neuer könnte die Mail doppelt senden.“).

Wer „Versenden“ im Bereich hat, entscheidet, ob die Mail noch einmal hinausgeht:

1. Prüfe zuerst, ob die Mail angekommen ist, zum Beispiel beim Empfänger oder im Postfach des Absenders.
2. Öffne unter „Versand“ die Welle und wähle beim unklaren Eintrag „Erneut senden“.
3. Der Dialog warnt, dass die Mail doppelt ankommen kann. Bestätige mit „Erneut senden“.
4. Die Mail geht mit dem nächsten Lauf erneut raus.

In einer gestoppten Welle geht das nicht mehr. Die Admins bekommen einmal am Tag eine Mail mit den neuen unklaren und fehlgeschlagenen Mails ([Im Betrieb](/operations/running/)).
