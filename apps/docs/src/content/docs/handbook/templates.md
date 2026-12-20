---
title: Vorlagen
description: Vorlagen anlegen, im Editor aus Bausteinen bauen, in der Vorschau prüfen, mit Bildern aus der Bildersammlung füllen, aus HTML importieren und löschen.
---

Eine Vorlage ist der Inhalt einer Mail: Betreff, Vorschautext, Anrede und der Text, gebaut aus Bausteinen oder aus importiertem HTML. Jede Vorlage gehört zu einem Bereich; verschickt wird sie über einen [Anlass](/handbook/occasions/).

## Wer darf das?

- **„Lesen“** im Bereich: die Vorlagen des Bereichs, ihre Vorschau und die Bilder des Bereichs ansehen.
- **„Bearbeiten“** im Bereich: Vorlagen anlegen, ändern und löschen, Bilder hochladen, umbenennen und löschen.
- **Duplizieren:** „Lesen“ im Bereich der Vorlage und „Bearbeiten“ im Bereich, in den die Kopie kommt.
- Die Admin-Rolle allein gibt keinen Zugriff. Das [CD und die globalen Layouts](/handbook/design/) legen Admins fest.

## Die Liste der Vorlagen

Unter „Vorlagen“ siehst du die Vorlagen aller Bereiche, die du lesen darfst, mit „Name“, „Bereich“, „Art“ („Bausteine“ oder „HTML“) und „Geändert am“. Hast du mehrere Bereiche, filterst du mit „Bereich“. Je nach Stufe stehen bei einer Vorlage „Bearbeiten“, „Duplizieren“ und „Löschen“. Ein Klick auf den Namen öffnet die Vorlage; mit nur „Lesen“ sagt die Seite „Du kannst diese Vorlage nur ansehen.“

![Die Liste „Vorlagen“ im Bereich Veranstaltungen mit den Vorlagen Rechnung, Rundbrief (Art HTML) und Sommerfest (Art Bausteine), jeweils mit „Bearbeiten“, „Duplizieren“ und „Löschen“.](../../../assets/screenshots/de/templates.png)

## Eine Vorlage anlegen

1. Klick unter „Vorlagen“ oben rechts auf „Neue Vorlage“. Den Knopf siehst du, wenn du in mindestens einem Bereich „Bearbeiten“ darfst.
2. Wähle den „Bereich“. Zur Wahl stehen die Bereiche, in denen du bearbeiten darfst.
3. Wähle unter „Start“, womit die Vorlage beginnt:
   - „Leer“: ohne Bausteine.
   - „Einladung“: für einen manuellen Anlass, mit Titel, Beginn und Ort des Termins; der Betreff nennt den Titel des Termins.
   - „Geburtstag“ und „Jubiläum“: für einen Anlass mit [Datumsregel](/handbook/date-rules/), mit den Jahren (Alter oder Mitgliedsjahre).
   - „Rechnung“ und „Gutschrift“: für Anlässe der [Rechnungen](/handbook/invoices/), mit den Werten des Belegs; sie sprechen den Partner mit „Sie“ an, die anderen Startvorlagen mit „du“.
   - „HTML importieren“: aus vorhandenem HTML (siehe [HTML importieren](#html-importieren)).
4. Gib „Name“ (höchstens 100 Zeichen) und „Betreff“ (höchstens 200 Zeichen) ein. Eine Startvorlage füllt beides vor; was du selbst getippt hast, bleibt stehen, wenn du den Start wechselst.
5. Klick „Vorlage anlegen“. Der Editor der neuen Vorlage öffnet sich.

Jeden Namen gibt es in einem Bereich nur einmal; sonst sagt die Seite „Eine Vorlage mit diesem Namen gibt es in diesem Bereich schon.“

## Der Editor

Oben stehen der Name der Vorlage mit „Löschen“ rechts daneben, darunter „Bereich“ und „Geändert von“ und eine Karte mit dem „Namen“ und „Speichern“. Darunter links die „Einstellungen“ und die „Bausteine“, rechts die „Vorschau“. Auf schmalen Bildschirmen wechselst du zwischen den Reitern „Bearbeiten“ und „Vorschau“. Solange etwas nicht gespeichert ist, steht neben „Speichern“ „Ungespeicherte Änderungen“.

In der dunklen Darstellung folgt alles um die Mail herum dem Theme. Die Textfelder der Mail, die Vorschau und die Vorschau eines HTML-Imports bleiben hell wie ein Blatt Papier: So siehst du die Mail, wie sie ankommt.

![Der Editor der Vorlage Sommerfest: links die eingeklappten Einstellungen und die Liste der Bausteine, darunter Text, Bild, Überschrift und Platzhalter-Zeile, rechts die Vorschau mit dem Beispielkontakt „Mitglied, weiblich“, Betreff und Vorschautext.](../../../assets/screenshots/de/template-editor.png)

### Bausteine

1. Klick unter der Liste auf „Baustein hinzufügen“ und wähle: „Überschrift“, „Text“, „Bild“, „Button“, „Trenner“, „Abstand“, „Zwei Spalten“ oder „Platzhalter-Zeile“.
2. Klick einen Baustein in der Liste an (oder wähle ihn mit Enter oder Leertaste). Sein Formular öffnet sich unter der Liste:
   - „Überschrift“: „Ebene“ 1 bis 3 und der „Text“.
   - „Text“: formatierter Text mit der Leiste „Formatierung“ (siehe unten).
   - „Bild“: ein Bild aus der Bildersammlung, sein „Alternativtext“ und ein „Link (optional)“ (siehe [Bilder](#bilder)).
   - „Button“: „Beschriftung“, „Link“ und „Ausrichtung“ („Links“ oder „Mittig“).
   - „Trenner“: eine Linie; sie hat nichts einzustellen.
   - „Abstand“: „Größe“ „Klein“, „Mittel“ oder „Groß“.
   - „Zwei Spalten“: jede Spalte hat eigene Bausteine („Baustein links hinzufügen“, „Baustein rechts hinzufügen“). Auf schmalen Bildschirmen stehen die Spalten untereinander.
   - „Platzhalter-Zeile“: eine Zeile mit einem Platzhalter, etwa der Briefanrede, und „Zeichen danach“, zum Beispiel dem Komma nach der Anrede.
3. Die Reihenfolge änderst du, indem du einen Baustein an seinem Griff ziehst, oder im Menü „…“ der Zeile mit „Nach oben“ und „Nach unten“. Im selben Menü stehen „Duplizieren“ und „Löschen“. Mit der Tastatur: den Griff wählen, Enter, Pfeiltasten, Enter.
4. Klick „Speichern“. Die Seite meldet „Die Vorlage ist gespeichert.“

Eine gespeicherte Änderung gilt für alles, was danach verschickt wird. Eine Welle, die schon bestätigt ist, behält die Vorlage so, wie sie beim Bestätigen war.

### Text formatieren

Die Leiste „Formatierung“ über einem Textfeld hat „Fett“, „Kursiv“, „Link“, „Aufzählung“, „Nummerierte Liste“ und „Platzhalter einfügen“. Mit Alt+F10 springst du aus dem Text in die Leiste.

1. Markiere Text und klick „Link“. Im Dialog „Link setzen“ gibst du die „Adresse“ ein; sie beginnt mit `https:`, `mailto:` oder `tel:`.
2. Unter „Linktext“ sagst du, wohin der Link führt, zum Beispiel „Programm ansehen“.
3. Klick „Übernehmen“. Mit „Link entfernen“ nimmst du einen Link wieder heraus.

Lädt ein Textfeld nicht (etwa bei schlechter Verbindung), zeigt es „Das Feld konnte nicht geladen werden“ und den Knopf „Feld erneut laden“; der Rest des Editors bleibt nutzbar.

### Platzhalter

Ein Platzhalter setzt für jeden Empfänger einen eigenen Wert ein, etwa seinen Vornamen oder die passende Briefanrede.

1. Klick im Text auf „Platzhalter einfügen“. Der Dialog zeigt die Platzhalter, die im Bereich erlaubt sind, in Gruppen: „Kontakt“, „Anrede“, „Anlass“, „Beleg“, „Termin“ und „Verein“.
2. Wähle einen Platzhalter.
3. Wähle unter „Wenn der Wert fehlt“:
   - „Pflicht“: Die Mail an diesen Kontakt wird nicht verschickt.
   - „Leer lassen“: Die Stelle bleibt leer.
   - „Text“: Stattdessen steht der „Ersatztext“ da, den du eingibst.
   - Der Platzhalter „Persönlicher Satz“ einer Rechnung bietet „Weglassen“ und „Text“: Ein Absatz nur mit ihm entfällt, wenn es keinen Satz gibt.
4. Klick „Einfügen“. Im Text steht der Platzhalter als Feld mit seinem Namen.

Nicht jeder Anlass füllt jeden Platzhalter: Die Werte der Gruppe „Anlass“ („Jahre (Alter oder Mitgliedsjahre)“, „Datum des Anlasses“) füllt nur ein Anlass mit Datumsregel, die der Gruppe „Termin“ nur eine Welle eines manuellen Anlasses, die der Gruppe „Beleg“ nur ein Anlass für Rechnungen oder Gutschriften. Im Editor zeigen sie Beispielwerte; ein Anlass lehnt eine Vorlage ab, deren Platzhalter er nicht füllen kann. Geschützte Felder wie das Geburtsdatum gibt es nur, wenn der Bereich sie sieht; sonst sagt der Editor „Der Platzhalter „…“ ist in diesem Bereich nicht erlaubt.“

### Einstellungen

„Einstellungen“ sind zunächst eingeklappt; ein Klick öffnet sie. Lehnt das Speichern etwas darin ab, öffnen sie sich von selbst.

- „Betreff“ (höchstens 200 Zeichen) und „Vorschautext“ (höchstens 200 Zeichen; viele Postfächer zeigen ihn hinter dem Betreff). Beide dürfen Platzhalter enthalten.
- „Briefanrede“: „Du“ oder „Sie“. Darunter die „Anredetexte“ je Fall: „Frauen“, „Männer“, „Divers oder ohne Angabe“, „Firmen“ und „Ohne Namen“. Die Texte enden ohne Komma, das setzt die Anrede-Zeile; erlaubt sind Vorname, Nachname und Firma. „Anredetexte auf Standard zurücksetzen“ holt die Standardtexte zurück.
- „Layout“: das „Standard-Layout“ oder ein globales Layout der Admins (siehe [Gestaltung und Layouts](/handbook/design/)).
- „Eigenes Layout importieren“: ein HTML-Rahmen nur für diese Vorlage. Er braucht „Inhalt“ genau einmal als eigenen Textabschnitt. Danach steht „Eigenes Layout“ unter „Layout“; speichere die Vorlage, um es zu behalten.

### Hinweise zur Barrierefreiheit

Über der Liste der Bausteine stehen „Hinweise zur Barrierefreiheit“, zum Beispiel bei einer Überschrift, die eine Ebene überspringt, oder bei einem Linktext wie „hier“, der nicht sagt, wohin der Link führt. Die Hinweise verhindern das Speichern nicht; jeder führt zu seinem Baustein.

### Was das Speichern ablehnt

Lehnt der Editor das Speichern ab, sagt er „Die Vorlage wurde nicht gespeichert. Bitte prüfe die markierten Stellen.“ Die betroffenen Bausteine tragen „Bitte prüfen“, die Meldung steht am Feld. Abgelehnt wird zum Beispiel:

- ein leerer oder zu langer Name oder Betreff, ein zu langer Vorschautext,
- ein Button ohne Link („Bitte gib einen Link ein.“),
- ein Bild ohne Alternativtext, das nicht als dekorativ markiert ist,
- ein Bild, das nicht aus der Bildersammlung des Bereichs stammt,
- ein Platzhalter, den es nicht gibt oder der im Bereich nicht erlaubt ist, und geschweifte Klammern, die kein gültiger Platzhalter sind,
- eine zu große Vorlage (siehe [Grenzen](#grenzen)).

Hat jemand die Vorlage geändert, während du sie offen hattest, zeigt der Editor „Vorlage inzwischen geändert“: „Neu laden“ verwirft deine Änderungen. Verlässt du die Seite mit ungespeicherten Änderungen, fragt er „Änderungen verwerfen?“, mit „Weiter bearbeiten“ und „Verwerfen und verlassen“.

## Die Vorschau

Die Vorschau zeigt die Mail so, wie sie verschickt wird, und folgt deinen Änderungen kurz nachdem du aufhörst zu tippen. Über der Mail stehen „Betreff“ und „Vorschautext“.

1. Wähle unter „Vorschau“ „Beispiel“ oder „Echter Kontakt“.
2. Bei „Beispiel“ wählst du den „Beispielkontakt“: „Mitglied, weiblich“, „Mitglied, männlich“, „Mitglied, divers“ oder „Partner, Firma“. So siehst du, welche Briefanrede jeder bekommt.
3. Bei „Echter Kontakt“ suchst du unter „Kontakt suchen“ nach Name, E-Mail-Adresse oder Nummer. Die Vorschau zeigt nur die Werte, die du sehen darfst; die Werte von „Anlass“, „Beleg“ und „Termin“ bleiben Beispielwerte.
4. Schalte zwischen „Desktop“, „Mobil“ und „Nur Text“ um. „Nur Text“ zeigt die Textfassung, die jede Mail neben dem HTML mitbringt.

Fehlt für den Kontakt ein Pflichtwert, steht über der Vorschau „Für diesen Kontakt fehlt: …“; an ihn ginge die Mail nicht. Fehlt ein Wert im CD, steht dort „Im CD fehlt: …“.

## Bilder

Bilder liegen in der Bildersammlung eines Bereichs („Bilder“ in der Navigation). Ein Bild aus dem Vereinsboten zeigt eine Vorlage nur, wenn es in der Sammlung ihres Bereichs liegt.

![Die Seite „Bilder“ im Bereich Veranstaltungen: die Fläche zum Hochladen mit „Bild auswählen“ und darunter das Bild wappen.jpg, 64 × 48 Pixel, genutzt in 1 Vorlage, mit „Umbenennen“ und „Löschen“.](../../../assets/screenshots/de/images.png)

### Ein Bild hochladen

1. Öffne „Bilder“ und wähle den „Bereich“.
2. Leg das Bild in die Fläche „Bild hier ablegen“ oder klick „Bild auswählen“. Erlaubt sind JPEG, PNG, GIF, WebP oder HEIC (alles außer JPEG und PNG nur, wenn dein Browser es lesen kann).
3. Dein Browser verkleinert das Bild auf höchstens 1200 Pixel Breite und entfernt Metadaten wie den Aufnahmeort. Ein animiertes GIF wird als Standbild hochgeladen. Danach meldet die Seite „Das Bild wurde hochgeladen.“

Abgelehnt werden SVG-Dateien, ein Bild, das auch verkleinert größer als 2 MB oder höher als 4000 Pixel ist, und Dateien, die sich nicht als Bild lesen lassen. Zeigt die Seite „Dateispeicher nicht eingerichtet“, geht kein Upload; den Speicher richtet der Betrieb ein (siehe [Bilder-Speicher](/install/media-storage/)).

### Ein Bild umbenennen oder löschen

Jedes Bild zeigt seinen Namen, seine Größe und in wie vielen Vorlagen es genutzt wird.

1. „Umbenennen“: Gib unter „Neuer Name“ den Namen ein (1 bis 200 Zeichen) und klick „Speichern“.
2. „Löschen“: Der Dialog warnt „Das Bild fehlt danach auch in schon verschickten Mails.“ Bestätige mit „Endgültig löschen“.

Ein Bild, das eine Vorlage nutzt, lässt sich nicht löschen. Der Dialog sagt dann „Das Bild wird in diesen Vorlagen genutzt und kann nicht gelöscht werden. Nimm es zuerst aus den Vorlagen heraus:“ und nennt die Vorlagen.

### Ein Bild in eine Vorlage setzen

1. Füge einen Baustein „Bild“ hinzu und öffne ihn.
2. Klick „Bild aus der Sammlung wählen“. Im Dialog „Bild auswählen“ wählst du ein Bild des Bereichs und klickst „Dieses Bild verwenden“. Unter „Neues Bild hochladen“ kannst du auch gleich ein neues hochladen.
3. Gib einen „Alternativtext“ ein, der beschreibt, was das Bild zeigt. Ist es nur Schmuck, hake „Dekoratives Bild (ohne Alternativtext)“ an.
4. Soll ein Klick aufs Bild eine Seite öffnen, trag sie unter „Link (optional)“ ein.

## HTML importieren

Hast du eine Mail schon als HTML, zum Beispiel aus einem Newsletter-Programm, kannst du sie als Vorlage übernehmen. Eine solche Vorlage hat keine Bausteine; du änderst ihr HTML, indem du neues einfügst.

1. Klick auf „Neue Vorlage“, wähle den „Bereich“ und unter „Start“ „HTML importieren“.
2. Gib zuerst „Name“ und „Betreff“ ein; ohne sie sagt die Seite „Bitte gib zuerst Name und Betreff ein.“
3. Wähle mit „Datei auswählen“ eine HTML-Datei (höchstens 500 KB) oder füge das HTML in das Feld „HTML“ ein. Auch HTML aus Word oder älteren Outlook-Versionen liest die App mit den richtigen Umlauten.
4. Klick „Prüfen“. Die App räumt das HTML auf und zeigt:
   - unter „Entfernt“, was sie herausgenommen hat, etwa Skripte, Formulare und Eingabefelder, eingebettete Seiten, Ereignis-Attribute wie onclick, unsichere CSS-Angaben und Kommentare;
   - unter „Warnungen“, was sie bemängelt, etwa Bilder ohne Alternativtext, CSS, das Outlook für Windows ignoriert, Bilder von fremden Servern und eine Größe, ab der Gmail die Mail kürzt;
   - unter „Abgelehnt“, was sie nicht annimmt, etwa zu großes HTML, ein Bild aus der App, das nicht in der Bildersammlung des Bereichs liegt, oder einen Platzhalter an einer Stelle, an der er nicht stehen darf;
   - die „Vorschau des geprüften HTML“ mit einem Beispielkontakt.
5. Steht etwas unter „Abgelehnt“, behebe es im HTML und klick noch einmal „Prüfen“.
6. Klick „Übernehmen“. Die Vorlage wird angelegt und öffnet sich.

In der Vorlage änderst du danach Name, Betreff, Vorschautext und Anrede wie bei jeder Vorlage. Neues HTML fügst du weiter unten unter „Neues HTML einfügen“ ein, wieder mit „Prüfen“ und „Übernehmen“; Name, Betreff und Einstellungen bleiben.

### Platzhalter im HTML

Im HTML schreibst du Platzhalter in doppelte geschweifte Klammern, zum Beispiel `{{contact.firstName}}`. Ohne Ersatztext ist der Wert Pflicht; `{{contact.firstName | "Mitglied"}}` setzt „Mitglied“ ein, wenn der Vorname fehlt, und `{{contact.firstName | ""}}` lässt die Stelle leer.

- Kontakt: `contact.firstName` (Vorname), `contact.lastName` (Nachname), `contact.organization` (Firma), `contact.displayName` (Anzeigename), `contact.email` (E-Mail), `contact.memberNumber` (Mitgliedsnummer), `contact.customerNumber` (Kundennummer), `contact.groups` (Gruppen), `contact.tags` (Schlagworte).
- Geschützte Kontaktfelder, wenn der Bereich sie sieht: `contact.birthDate` (Geburtsdatum), `contact.entryDate` (Eintrittsdatum), `contact.exitDate` (Austrittsdatum), `contact.street` (Straße), `contact.postalCode` (PLZ), `contact.city` (Ort).
- Anrede: `salutation` (Briefanrede).
- Verein: `brand.name` (Vereinsname), `brand.address` (Anschrift des Vereins), `brand.register` (Vereinsregister), `brand.website`, `brand.imprintUrl` und `brand.privacyUrl` (die Links aus dem CD).
- Farben und Schriften des CD, etwa für das CSS: `brand.primaryColor` (Hauptfarbe), `brand.secondaryColor` (Zweitfarbe), `brand.textColor` (Textfarbe), `brand.backgroundColor` (Hintergrundfarbe), `brand.linkColor` (Linkfarbe), `brand.fontFamily` (Schrift), `brand.headingFontFamily` (Schrift der Überschriften). Die Logos als Bildadresse: `brand.logoUrl` (Logo), `brand.footerLogoUrl` (Logo der Fußzeile).
- Anlass mit Datumsregel: `occasion.years` (Jahre), `occasion.date` (Datum des Anlasses).
- Rechnung und Gutschrift: `invoice.number` (Belegnummer), `invoice.date` (Belegdatum), `invoice.dueDate` (Fälligkeit), `invoice.amount` (Betrag), `invoice.note` (Persönlicher Satz). Der persönliche Satz darf fehlen; ein Absatz, der nur ihn enthält, entfällt dann.
- Termin: `event.title`, `event.location`, `event.start`, `event.end`.
- Abmeldelink: `unsubscribe.url`. Verschickt der Anlass einen Abmeldelink und fehlt er im HTML, setzt die App eine Zeile mit dem Link ans Ende der Mail.

Werte von Kontakten stehen nur im Text, nie in einer Link- oder Bildadresse und nie im CSS. In einer Link- oder Bildadresse dürfen nur die Adressen aus dem CD und der Abmeldelink stehen, und zwar als ganze Adresse ohne Ersatztext, etwa `href="{{brand.website}}"`. Im CSS stehen nur die Farben und Schriften des CD, ebenfalls ohne Ersatztext.

## Grenzen

- Name höchstens 100 Zeichen, Betreff und Vorschautext je höchstens 200 Zeichen.
- Höchstens 100 Bausteine, die in Spalten mitgezählt. Ist die Grenze erreicht, steht statt „Baustein hinzufügen“ „Eine Vorlage hat höchstens 100 Bausteine.“
- Eine Vorlage aus Bausteinen darf höchstens 256 KB groß sein: „Die Vorlage ist zu groß (höchstens 256 KB). Bitte kürze sie.“
- Importiertes HTML darf höchstens 500 KB groß sein. Ab 102 KB warnt die Prüfung: „Das HTML ist … KB groß. Gmail kürzt Mails ab 102 KB ab.“ Halte die Mail dann lieber kleiner.
- Bilder: nach dem Verkleinern höchstens 2 MB, 1200 Pixel breit und 4000 Pixel hoch.

## Eine Vorlage duplizieren

1. Klick in der Liste bei der Vorlage auf „Duplizieren“.
2. Wähle den „Zielbereich“ und gib unter „Name der Kopie“ einen Namen ein; vorgeschlagen ist „Kopie von …“.
3. Klick „Duplizieren“. Die Kopie öffnet sich.

Nutzt die Vorlage Platzhalter, die im Zielbereich nicht erlaubt sind, lehnt die App ab: „Diese Platzhalter sind im Zielbereich nicht erlaubt: …“.

## Eine Vorlage löschen

1. Klick in der Liste oder im Editor auf „Löschen“.
2. Der Dialog sagt „Die Vorlage wird endgültig gelöscht.“ Bestätige mit „Endgültig löschen“.

Eine Vorlage, die ein Anlass nutzt, lässt sich nicht löschen: „Die Vorlage wird von diesen Anlässen genutzt und lässt sich nicht löschen: …“. Wähle in diesen Anlässen erst eine andere Vorlage. Auch ein archivierter Anlass behält seine Vorlage; sie bleibt dann stehen.
