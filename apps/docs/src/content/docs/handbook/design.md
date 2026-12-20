---
title: Gestaltung und Layouts
description: Wie Admins Logo, Farben, Schriften und Fußzeile aller Mails festlegen und eigene HTML-Rahmen als Layouts für die Vorlagen anlegen.
---

Unter „Verwaltung“ legen Admins fest, wie die Mails des Vereins aussehen. Die Seite „CD“ (Corporate Design) bestimmt Logo, Farben, Schriften und Fußzeile für alle Mails; die Seite „Layouts“ hält HTML-Rahmen, die eine Vorlage statt des Standard-Layouts wählen kann.

## Wer darf das?

- „CD“ und „Layouts“ sind Seiten für Admins. Ohne die Admin-Rolle steht „Verwaltung“ nicht in deiner Seitenleiste; öffnest du eine dieser Seiten trotzdem, zeigt sie „Kein Zugriff“.
- Die Admin-Rolle allein gibt keinen Zugriff auf Bereiche. Welches Layout eine Vorlage nutzt, wählt, wer im Bereich der Vorlage die Stufe „Bearbeiten“ hat (siehe [Vorlagen](/handbook/templates/)).

## Das CD einrichten

Solange niemand das CD gespeichert hat, sehen die Mails neutral aus, und die Startseite zeigt Admins den Hinweis „CD einrichten“.

![Die Seite „CD“ unter „Verwaltung“: links die Felder Vereinsname und Kopf-Logo mit Alternativtext, rechts die Vorschau einer Einladung zum Sommerfest mit dem Logo in der Ansicht „Desktop“.](../../../assets/screenshots/de/brand.png)

1. Öffne „Verwaltung“ → „Corporate Design“ (die Seite heißt „CD“). Links stehen die Einstellungen, je Abschnitt (Logos, Farben, Schriften, Fußzeile) in einer eigenen Karte, rechts die „Vorschau“ einer Beispielmail, umschaltbar zwischen „Desktop“, „Mobil“ und „Nur Text“. Die Mail in der Vorschau bleibt auch im dunklen Modus hell, so wie die Empfänger sie sehen. Ist das Fenster schmaler als 1280 Pixel, wechselst du zwischen den Reitern „Einstellungen“ und „Vorschau“.
2. Trag unter „Vereinsname“ den Namen des Vereins ein, höchstens 100 Zeichen.
3. Unter „Logos“ legst du das „Kopf-Logo“ und, wenn du willst, das „Fuß-Logo (optional)“ in die Fläche „Bild hier ablegen“ oder wählst es mit „Bild auswählen“. Hier geht auch SVG; dein Browser verkleinert das Bild auf höchstens 1200 Pixel Breite.
4. Gib jedem Logo einen Alternativtext (höchstens 200 Zeichen). Er beschreibt das Bild für Menschen, die es nicht sehen.
5. Wähle die „Ausrichtung des Kopf-Logos“: „Links“ oder „Mittig“.
6. Unter „Farben“ gibst du jede Farbe als Hex-Wert ein, zum Beispiel `#1d4ed8`: „Primärfarbe“ (Buttons und Akzentlinie im Kopf), „Sekundärfarbe“ (Seitenhintergrund um den Inhalt und Fußzeile), „Textfarbe“, „Hintergrundfarbe“ (Hintergrund der Inhaltsfläche) und „Linkfarbe“.
7. Unter „Schriften“ wählst du die „Schrift für Text“ und die „Schrift für Überschriften“: Arial / Helvetica, Georgia, Tahoma, Times New Roman, Trebuchet MS oder Verdana. Diese Schriften haben die Mailprogramme. Eine Wunschschrift (optional) erscheint nur, wenn der Empfänger sie installiert hat; sonst gilt die gewählte Schrift.
8. Unter „Fußzeile“ trägst du „Anschrift“, „Vereinsregister (Gericht, Nummer)“, „Link zum Impressum“, „Link zum Datenschutz“ und „Link zur Website“ ein, dazu wenn du magst unter „Freier Text“ einen eigenen Text. Fehlen Impressum oder Datenschutz, erinnert dich die Seite: „Impressum und Datenschutz werden empfohlen.“
9. Unter „Weitere Links“ fügst du mit „Link hinzufügen“ bis zu 5 Links hinzu, zum Beispiel zum Instagram-Profil des Vereins. Jeder Link hat eine Adresse und einen Text (höchstens 60 Zeichen) und erscheint als „Text“ oder „Icon“. Ein Icon gibt es für Instagram, Facebook, YouTube, TikTok, Mastodon, Bluesky, Threads, X und WhatsApp; für andere Adressen sagt die Seite „Für diese Adresse gibt es kein Icon.“
10. Unter „Farbe der Icons“ wählst du „Dunkel“, „Hell“ oder „Markenfarbe“.
11. Klick „Speichern“. Die Seite meldet „Das CD wurde gespeichert.“

Ab dann nutzen alle neuen Mails das CD. Eine Welle, die schon bestätigt ist, behält das Aussehen, mit dem sie angelegt wurde.

## Was die Seite prüft

- **Kontrast:** Liest sich eine Farbe auf ihrem Hintergrund schlecht (unter 4,5:1), warnt die Seite am Farbfeld, zum Beispiel „Text auf Hintergrund: Kontrast 3,1:1, empfohlen mindestens 4,5:1.“ Sie prüft „Text auf Hintergrund“, „Links auf Hintergrund“, „Buttonschrift auf Primärfarbe“ und „Fußzeilenschrift auf Sekundärfarbe“. Die Warnung verhindert das Speichern nicht; wähle trotzdem lieber Farben mit genug Kontrast, damit alle die Mail lesen können.
- **Abgelehnt** wird beim Speichern, was die Mail nicht tragen kann: eine Farbe, die kein Hex-Wert ist, eine Wunschschrift mit anderen Zeichen als Buchstaben, Ziffern, Leerzeichen und Bindestrichen, eine Adresse, die nicht mit `https://` oder `mailto:` beginnt, und zu lange Texte. Die Seite sagt dann „Bitte prüfe die markierten Felder.“ und nennt den Fehler am Feld.
- **Gleichzeitig geändert:** Hat ein anderer Admin (oder du in einem anderen Tab) das CD inzwischen gespeichert, lehnt die Seite dein Speichern ab: „Das CD wurde inzwischen geändert. Neu laden?“ „Neu laden“ zeigt den neuen Stand; deine ungespeicherten Änderungen gehen dabei verloren.
- **Kein Dateispeicher:** Zeigt die Seite bei den Logos „Dateispeicher nicht eingerichtet“, kannst du keine Logos hochladen. Den Speicher richtet der Betrieb ein (siehe [Bilder-Speicher](/install/media-storage/)).

Braucht eine Vorlage einen Wert, der im CD fehlt (zum Beispiel den Link zum Impressum), zeigt ihre Vorschau „Im CD fehlt: …“, und der Versand lehnt die Welle ab, bis ein Admin den Wert einträgt.

## Was ein Layout ist

Jede Vorlage aus Bausteinen steckt in einem Rahmen. Ohne eigene Wahl ist das das „Standard-Layout“: Kopf mit Logo, Inhalt und Fußzeile, gebaut aus dem CD. Ein globales Layout ist ein eigener HTML-Rahmen, etwa der Rahmen eures bisherigen Newsletters, den jede Vorlage im Verein für ihre Bausteine wählen kann.

Ein globales Layout darf Werte aus dem CD und die Basisfelder von Kontakten nutzen (Felder, die jeder sieht, wie den Namen; keine geschützten Felder wie das Geburtsdatum). Es braucht den Platzhalter `{{content}}` („Inhalt“) genau einmal, als eigenen Textabschnitt: Dort setzt die App die Bausteine der Vorlage ein. Bilder aus dem Vereinsboten darf ein Layout nur aus dem CD zeigen, also die Logos; sonst lehnt die Prüfung ab: „Das Bild gehört nicht zu den Bildern der CD. Ein Layout darf nur diese zeigen.“ Ein Bild von einem anderen Server bleibt drin, die Prüfung warnt aber davor.

Wie das HTML geprüft wird und wie du Platzhalter ins HTML schreibst, steht unter [HTML importieren](/handbook/templates/#html-importieren).

![Die Seite „Layouts“: das Layout „Vereinsrahmen“, genutzt in 1 Vorlage, mit „Ersetzen“ und „Löschen“, darunter das Formular „Layout importieren“ mit Name, „Datei auswählen“ und dem Feld HTML.](../../../assets/screenshots/de/layouts.png)

## Ein Layout anlegen

1. Öffne „Verwaltung“ → „Layouts“.
2. Gib unter „Layout importieren“ bei „Name“ einen Namen ein, höchstens 100 Zeichen. Jeden Namen gibt es nur einmal; sonst sagt die Seite „Ein Layout mit diesem Namen gibt es schon.“
3. Wähle mit „Datei auswählen“ eine HTML-Datei (höchstens 500 KB) oder füge das HTML in das Feld „HTML“ ein.
4. Klick „Prüfen“. Die App räumt das HTML auf und zeigt unter „Entfernt“, was sie herausgenommen hat, unter „Warnungen“, was sie bemängelt, und eine „Vorschau des geprüften HTML“ mit Beispielbausteinen. Steht etwas unter „Abgelehnt“, behebe es im HTML und prüfe noch einmal.
5. Klick „Übernehmen“. Die Seite meldet, dass das Layout angelegt wurde, und zeigt es in der Liste mit „nicht genutzt“.

## Ein Layout ändern

1. Klick in der Liste beim Layout auf „Ersetzen“. Die Seite des Layouts sagt, in wie vielen Vorlagen es genutzt wird.
2. Wähle unter „HTML ersetzen“ eine Datei oder füge das neue HTML ein, klick „Prüfen“ und dann „Übernehmen“.

Das neue HTML ersetzt das bisherige, und alle Vorlagen mit diesem Layout nutzen es sofort. Schon bestätigte Wellen behalten ihr Aussehen. Hat jemand das Layout inzwischen geändert, sagt die Seite „Das Layout wurde inzwischen geändert. Bitte lade die Seite neu und versuche es noch einmal.“

## Ein Layout löschen

1. Klick in der Liste beim Layout auf „Löschen“.
2. Der Dialog sagt „Das Layout wird endgültig gelöscht.“ Bestätige mit „Endgültig löschen“.

Ein Layout, das eine Vorlage nutzt, lässt sich nicht löschen: „Das Layout wird in … Vorlagen genutzt und kann nicht gelöscht werden.“ Stelle diese Vorlagen zuerst auf ein anderes Layout um.

## Ein Layout in einer Vorlage nutzen

Im Editor einer Vorlage öffnest du „Einstellungen“ und wählst unter „Layout“ das „Standard-Layout“ oder ein globales Layout. Dort kannst du auch ein eigenes Layout nur für diese Vorlage importieren. Mehr dazu unter [Vorlagen](/handbook/templates/).
