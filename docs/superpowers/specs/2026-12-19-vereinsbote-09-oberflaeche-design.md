# Vereinsbote – Teilplan 9: neue Oberfläche (Design)

Stand: 2026-12-19. Status: Entwurf, wartet auf Freigabe.

Mockups (Referenz für Aufbau und Stimmung, kein Code zum Übernehmen):
`2026-12-19-vereinsbote-09-oberflaeche-mockups/`. `kontakte-richtungen.html` zeigt zwei
Richtungen für die Kontaktseite (A „klassisch“, B „kompakt“); gewählt ist **A**.
`einstellungen-sidebar-toggle.html` zeigt die Kontakt-Einstellungen mit Karten, Schaltern und der
ein- und ausklappbaren Sidebar; das ist die **Zielrichtung**. Beide Dateien haben einen Hell/Dunkel-Schalter.

## 1. Absicht

Die App steht kurz vor der Veröffentlichung, ihre Oberfläche ist aber ein ungestaltetes
Tailwind-Grundgerüst: Tailwinds Standardfarben und -schrift, eine Link-Zeile als Navigation
(darunter in der Verwaltung eine zweite), keine Icons, keine Trennung der Abschnitte, Checkboxen im
Standardlook. Die Oberfläche wird von Grund auf neu gestaltet, damit der Vereinsbote beim Start wie
ein fertiges, modernes Produkt wirkt. Das Vorbild für Aufbau und Stimmung ist das Admin-Dashboard
„TailAdmin“ (linke Sidebar mit Icons, schmale obere Leiste, Karten mit feinem Rand, kräftiges Blau,
Dark Mode); übernommen wird sein Aussehen, nicht sein Code.

Betroffen ist die **Oberfläche der App** (`apps/web`). Das Aussehen der Mails folgt dem Corporate
Design des Vereins (Teilplan 3) und bleibt unberührt.

### Probleme des heutigen Stands (vom Projektinhaber benannt)

- doppelte Navigation im oberen Bereich (Hauptnavigation und Verwaltungs-Navigation)
- langweiliges Design, keine Icons
- teils unruhige Ausrichtung (z. B. Filter auf der Kontaktseite)
- kaum Trennung der Abschnitte (Start, Kontakt-Einstellungen, CD)
- Standard-Checkboxen wirken „alt“

### Wichtig dem Projektinhaber

- Hell- und Dunkelmodus
- moderner Aufbau
- die Sidebar lässt sich ein- und ausklappen: aufgeklappt mit Beschriftung (Mockup A), eingeklappt
  nur Icons (Mockup B)

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**

1. Ein Design-System: Tokens (Farben, Schrift, Abstände, Radien, Schatten) für Hell und Dunkel, dazu
   ein kleiner Satz Bausteine, aus dem alle Seiten bestehen.
2. Ein neuer Seitenrahmen: Sidebar (ein- und ausklappbar) und schmale obere Leiste.
3. Alle Seiten der App im neuen Design, auch die öffentlichen (Anmeldung, Einrichtung, Abmeldeseite)
   und die Fehlerseiten.
4. Hell- und Dunkelmodus, beide mit WCAG 2.2 AA (axe in beiden Modi).
5. Das Verhalten der App bleibt gleich: kein neues Feature außer Theme-Umschalter, Sidebar-Umschalter
   und Benutzermenü.

**Nicht-Ziele**

- Die Mails, ihre Vorlagen, die Vorschau der Mail im Editor und das Corporate Design der Vereine.
- Die Doku-Website (`apps/docs`). Sie behält ihr Starlight-Aussehen; ihre Handbuch-Screenshots der
  App werden neu erzeugt (Abschnitt 8).
- Neue Bibliothek für Komponenten (shadcn, HeroUI), das TailAdmin-Template oder dessen Quelltext.
- Mehrere Themes oder Farben pro Verein. Es gibt eine Markenfarbe, hell und dunkel.

**Anti-Ziele (würden die Arbeit entwerten, auch wenn sie technisch läuft)**

- Ein Rückschritt bei Barrierefreiheit: Fokus sichtbar, Kontraste, Tastaturbedienung, Live-Regionen
  und „Fehler am Feld“ bleiben.
- Ein Aufblitzen des falschen Themes oder der falschen Sidebar-Breite beim Laden.
- Eine Navigation oder ein Formular, das ohne JavaScript nicht mehr geht, wo es heute geht
  (`PostForm`, Server-Render).
- Zwei Design-Sprachen nebeneinander am Ende: Wenn die Umstellung fertig ist, gibt es die alten
  festen Klassen (`blue-700`, `gray-600` in Komponenten) nicht mehr.

## 3. Entschiedene Punkte

Vom Projektinhaber entschieden: Ansatz (eigene Bausteine auf Tokens, TailAdmin nur als Vorbild),
Richtung „klassisch“ (breite Sidebar, Karten), Sidebar zum Ein- und Ausklappen, Hell und Dunkel.

### Ansätze, die erwogen wurden

1. **Eigene Bausteine auf Tokens, TailAdmin als Vorbild (gewählt).** Passt zu React Aria, Tailwind v4
   und den Regeln des Projekts; die Barrierefreiheit bleibt in der Hand des Projekts.
2. TailAdmin-Template übernehmen (verworfen): für Next.js gebaut, ohne React Aria, die
   Barrierefreiheit müsste nachgezogen werden, der Umbau wäre größer als eine eigene Umsetzung.
3. Fertige Komponentenbibliothek (verworfen): große neue Abhängigkeit, das Aussehen müsste trotzdem
   angepasst werden.

## 4. Aufbau der Oberfläche

### Seitenrahmen (`page-frame.tsx`)

- **Sidebar** links (nur für angemeldete Benutzer). Aufgeklappt 250 px, eingeklappt 68 px (nur
  Icons, jeder Eintrag mit Tooltip und dem Namen für Screenreader). Unter der Breite `lg` ist sie
  ein Schubfach (Drawer) über dem Inhalt, geöffnet über den Knopf der oberen Leiste, mit Fokusfalle
  und Escape zum Schließen.
- **Obere Leiste:** links der Umschalter der Sidebar und eine Orientierungszeile („Verwaltung /
  Kontakt-Einstellungen“); rechts Sprachwechsel, Theme-Schalter, Benutzermenü (Name, „Abmelden“).
  - Die Orientierungszeile wird aus der Sidebar abgeleitet, nicht je Seite gepflegt: Gruppe (nur bei
    „Verwaltung“) und Name des aktuellen Sidebar-Eintrags. Tiefere Seiten (Anlass, Welle, Kontakt,
    Vorlage) zeigen den Eintrag ihres Bereichs; den Namen der einzelnen Seite trägt ihr Seitenkopf.
    Keine eigenen Brotkrumen-Daten pro Route, keine Links in der Zeile.
  - Der Theme-Schalter ist ein Icon-Knopf mit einem kleinen Menü aus drei Einträgen (System, Hell,
    Dunkel; Radio-Auswahl), so ist „System“ jederzeit wieder wählbar.
- **Inhalt:** Standard ist eine Spalte mit maximaler Breite (ca. 72 rem) und festen Außenabständen.
  Seiten mit breiten Tabellen (Kontaktliste, Versandübersicht, Wellen) und der Editor wählen die
  Variante „breit“ (volle Breite des Inhaltsbereichs) über eine Eigenschaft des Seitenbausteins. Der
  Editor behält sein eigenes Layout mit voller Höhe im Inhaltsbereich. Seiten bestehen aus
  Seitenkopf (Titel, Beschreibung, Aktionen rechts) und Karten.
- **Öffentliche Seiten** (Anmeldung, Einrichtung, Abmeldung, Fehlerseiten) haben keine Sidebar: eine
  zentrierte Karte auf dem Hintergrund, oben rechts Sprache und Theme.
- Druck: Sidebar, Leiste und Hinweise bleiben `print:hidden`; der Inhalt druckt hell, auch wenn der
  Dunkelmodus an ist (Datenschutzseite).

### Navigation

Eine einzige Navigation: die Sidebar. Aus ihr verschwinden die zwei Link-Zeilen.

- Gruppe ohne Überschrift: Start, Kontakte, Mitglieder importieren, Partner importieren, Anlässe,
  Versand (mit Zahl der Rückläufer), Vorlagen, Bilder; je Eintrag nur, wenn der Benutzer ihn sehen
  darf (`FrameInfo.nav`, wie heute).
- Gruppe „Verwaltung“ (nur für Admins): Benutzer, Bereiche, Kontakt-Einstellungen, Layouts, Versand,
  Corporate Design, Datenschutz. Der Eintrag „Versand“ der Verwaltung heißt in der Sidebar
  „Versand-Einstellungen“, weil er sonst neben dem Eintrag „Versand“ der Hauptgruppe mehrdeutig ist
  (Entscheidung des Autors, nur Text in `de.ts`/`en.ts`).
- Der aktuelle Eintrag trägt `aria-current="page"` (TanStack Router, wie heute). Die Regeln, wann
  ein Eintrag „aktuell“ ist (Start nur auf sich selbst, Kontaktliste unabhängig von der Art), bleiben.
- Zwei Landmarks bleiben bestehen, damit Screenreader und die E2E-Tests sie finden:
  `navigation` „Hauptnavigation“ und `navigation` „Verwaltung“, beide in der Sidebar.
- `/admin` leitet weiter wie heute; `AdminNav` entfällt.

### Zustand: Theme und Sidebar

- **Theme:** drei Werte `system` (Standard), `light`, `dark`, in einem Cookie `theme`. Der Server
  setzt `data-theme` am `<html>`, wenn der Wert nicht `system` ist; bei `system` entscheidet CSS
  mit `prefers-color-scheme`. Dadurch kein Aufblitzen und kein Inline-Skript (die CSP bleibt wie sie
  ist). Der Schalter setzt das Cookie und das Attribut sofort im Browser.
- **Sidebar:** Cookie `sidebar` mit `expanded` (Standard) oder `collapsed`; der Server rendert die
  Breite schon richtig. Der Umschalter setzt Cookie und Zustand sofort.
- Beide Cookies sind funktional (keine Personenbezüge), `SameSite=Lax`, ein Jahr gültig, nicht
  `HttpOnly` (der Browser schreibt sie). Sie gehören in die Datenschutz-Vorlagen und die Doku-
  Website zu den Cookies, die die App setzt (wie das Cookie `locale`).

## 5. Design-System

Alles Optische liegt in `apps/web/src/styles.css` (`@theme` und Variablen) und in wenigen
Baustein-Dateien. Komponenten nennen nur noch semantische Tokens (z. B. `bg-surface`,
`text-muted`, `border-line`, `text-brand`), nie Palettenfarben wie `blue-700`.

- **Farben:** Markenfarbe Indigo-Blau (hell `#465fff`, dunkel `#7592ff`), Flächen (Hintergrund,
  Karte, Hover), Rand, Text, gedämpfter Text, Zustandsfarben (Erfolg, Warnung, Fehler) je mit
  Fläche und Schrift. Die Werte aus den Mockups sind der Startpunkt; endgültig sind die Werte, mit
  denen axe in beiden Modi ohne Verstoß läuft (Text 4,5:1, Bedienelemente und Ränder 3:1).
- **Schrift:** ein selbst gehostetes Variable-Font (Inter, OFL) über `@fontsource-variable/inter`
  aus dem Katalog, geladen vom eigenen Ursprung (kein Google Fonts; passt zur CSP und zum
  Datenschutz). Fallback: Systemschrift. Entscheidung des Autors.
- **Maße:** Radien 10 px (Felder, Knöpfe), 16 px (Karten), volle Rundung (Pillen, Schalter);
  Abstände nach einem 4-px-Raster; ein Schatten für Karten und Popover.
- **Icons:** `lucide-react` (MIT, Katalog, nur einzelne Icons importiert), dekorativ mit
  `aria-hidden`; ein Icon allein am Knopf bekommt einen Namen. Die vorhandenen eigenen Icons
  (`icons.tsx`) gehen auf, wo Lucide dasselbe hat. Entscheidung des Autors.
- **Bausteine** (alle auf React Aria Components, jeder mit Test und Hell/Dunkel-Prüfung):
  `Card` (mit Kopf, Körper, Fuß), `PageHeader`, Knöpfe (primär, sekundär, gefährlich, Icon),
  Textfeld, Auswahl (Select), Datum und Zeit, `Checkbox`, `Switch` (Ja/Nein-Einstellungen),
  Tabs, `Table` (Kopfzeile abgesetzt, Zeilen mit Trennlinie), `Badge` (Zustandspillen),
  Hinweis (Info, Warnung, Fehler), Leerzustand, Benutzermenü, Tooltip, Schubfach.
  `components/styles.ts` wird zu diesen Bausteinen und verschwindet als Sammlung von Klassenlisten.
- **Inhalt der Mails bleibt hell:** Die bearbeitbaren Flächen des Editors (ProseMirror), die
  Vorschau der Mail (`/preview-frame`) und die Vorschau eines HTML-Imports zeigen die Mail so, wie
  der Empfänger sie sieht, und sind deshalb im Dunkelmodus eine helle „Papierfläche“ mit eigenem
  Rand. Alles um sie herum (Werkzeugleisten, Listen der Bausteine, Hinweise) folgt dem Theme. Die
  Farben dieser Flächen sind fest und gehören nicht zu den Theme-Tokens. Die Vorschau ist ein
  eigenes Dokument (iframe), axe prüft den Rahmen der App, nicht deren Inhalt.
- **Regel für Checkbox und Schalter:** Eine einzelne Ja/Nein-Einstellung, die sofort gilt oder mit
  der Karte gespeichert wird, ist ein `Switch`; eine Auswahl aus mehreren Optionen, Filter und
  Matrizen (z. B. „Geschützte Felder“) sind `Checkbox`en im neuen Look.
- **Formulare:** wie heute `PostForm` und `SubmitButton`, Fehler am Feld, Beschriftung über dem
  Feld; ein Formular steht in einer Karte, die Speichern-Knöpfe im Fuß der Karte.

## 6. Umsetzung in Pull Requests

Teilplan 9 ist ein Projekt; es wird in dieser Reihenfolge gebaut, jede Stufe ein PR, jede lässt die
App benutzbar (halb umgestellte Seiten laufen in der neuen Hülle, mit den alten Bausteinen, bis sie
dran sind):

1. **Fundament:** Tokens, Schrift, Icons, Cookies für Theme und Sidebar, neuer Seitenrahmen
   (Sidebar, obere Leiste, Benutzermenü), die Bausteine, öffentliche Seiten und Fehlerseiten; als
   Beispiele drei Seiten ganz umgestellt: **Benutzer**, **Kontakte** (Liste) und
   **Kontakt-Einstellungen**. `AdminNav` entfällt hier. Damit auch die noch nicht umgestellten
   Seiten im Dunkelmodus benutzbar sind, ersetzt diese Stufe in allen Komponenten die festen
   Palettenfarben (`white`, `gray-*`, `blue-*`, `red-*` usw.) durch die semantischen Tokens (ein
   mechanischer Austausch, per Skript und Durchsicht). Das Layout dieser Seiten bleibt bis zu ihrer
   Stufe unverändert. So gilt die axe-Prüfung im Dunkelmodus ab Stufe 1 für alle Seiten, und es gibt
   zu keiner Zeit zwei Farbsprachen.
2. Verwaltung (Bereiche, Layouts, Versand-Einstellungen, Corporate Design, Datenschutz).
3. Startseite und Versandübersicht.
4. Kontakte (Detail, Neu, Import, Verwaiste).
5. Anlässe (Liste, Detail, Welle, Rechnungen, Versand).
6. Vorlagen, Bilder und die Umgebung des Editors (nicht die Mail-Vorschau selbst).
7. Datenschutzseite und Aufräumen: alte Klassen und `styles.ts` entfernen, Handbuch-Screenshots und
   Doku-Website neu erzeugen, `docs/agents/frontend.md` (neuer Abschnitt „Design system“),
   `AGENTS.md`, `CONTRIBUTING.md`, README.

Jeder PR bekommt ein Changeset (Stufe 1 `minor`, weil Dark Mode und Sidebar neu sind; die übrigen
`patch`) und folgt TDD, soweit Verhalten da ist (Cookie-Lesen und -Schreiben, aktueller Eintrag,
Sidebar auf kleinen Breiten, Tastaturbedienung); rein optische Änderungen sind über die
E2E-Prüfungen und Screenshots abgesichert.

## 7. Prüfung

- `vp check` ohne Fehler und Warnungen, `vp test` und die E2E-Tests grün.
- **axe** läuft in jeder E2E-Seite wie heute und zusätzlich im Dunkelmodus
  (`expectNoA11yViolations` prüft beide Modi per `emulateMedia({ colorScheme })`, Entscheidung des
  Autors; ist die Laufzeit zu lang, nur für die Seiten der Stufe 1 und eine je Bereich).
- E2E-Selektoren, die an der alten Navigation hängen (`navigation „Hauptnavigation“`, `„Verwaltung“`,
  der Test „the admin navigation marks only the current page“), werden angepasst; sie bleiben
  Rollen- und Namensselektoren.
- Zu jeder Stufe schaue ich die Seiten im Browser an (hell, dunkel, eingeklappt, schmal) und prüfe
  die Druckansicht der Datenschutzseite.
- Der CI-Test der Server-Bundles (keine schweren Browserbibliotheken, kein `nodemailer`/`pg` in
  Cloudflare) bleibt unberührt: `lucide-react` und die Schrift sind unkritisch, das wird durch die
  Bundle-Prüfung bestätigt.

## 8. Randbedingungen

- Regeln aus `AGENTS.md` gelten weiter: React Aria, `@/`-Importe, UI-Text nur in `de.ts` und
  `en.ts` (neue Schlüssel: Theme-Schalter, Sidebar-Umschalter, Benutzermenü, Brotkrumen; beide
  Sprachen), `catalog:`-Abhängigkeiten in neuester stabiler Version mit `pnpm check:catalog`,
  Commits über `commit-and-pr`.
- Die CSP bleibt: kein Inline-Skript, kein Inline-Style ohne Nonce. Theme und Sidebar laufen über
  Cookies, Attribute und Klassen, nicht über Inline-Stile. Schriftdateien kommen vom eigenen Ursprung.
- Der Cloudflare-Weg bleibt: nichts wird über Anfragen hinweg zwischengespeichert; die Cookies
  liest der Server pro Anfrage (Root-Loader, `loadFrame`).
- Die Handbuch-Screenshots (`e2e/screenshots/handbook.shots.ts`) entstehen aus der App; nach der
  Umstellung neu erzeugen, in beiden Sprachen und, wo es das gibt, in beiden Modi nur hell.
- Dem Zeitplan nach liegt die Veröffentlichung kurz nach dieser Arbeit. Das Release (Freigabe des
  Release-PR und die Rauchtests) kommt erst, wenn die Stufen 1 bis 7 gemergt sind, oder der
  Projektinhaber entscheidet, mit einem Zwischenstand zu veröffentlichen.

## 9. Offen für den Bauenden

- Die endgültigen Farbwerte und Kontraste (Abschnitt 5, axe entscheidet).
- Die genaue Gruppierung und Reihenfolge der Sidebar-Einträge (Abschnitt 4 gilt als Vorschlag der
  Mockups), Icon-Wahl je Eintrag.
- Das Verhalten des Benutzermenüs und der Tooltips im Detail (Tastatur, Fokus).
- Welche Seiten in der Stufe 1 zusätzlich nötig werden, damit der Rahmen ohne Brüche läuft.
- Jede Einzelheit einer Seite, die hier nicht steht: sie folgt den Bausteinen und den Mockups.

## 10. Entscheidungen des Autors zum Gegenlesen

Nicht vom Projektinhaber entschieden, sondern vom Autor gesetzt: Cookies `theme` und `sidebar`
statt Browser-Speicher; Inter als selbst gehostete Schrift; `lucide-react` als Icon-Satz;
„Versand-Einstellungen“ als Name des Verwaltungs-Eintrags; Dunkelmodus-Prüfung mit axe in jeder
E2E-Seite; die Reihenfolge der sieben Stufen; Schalter für einzelne Ja/Nein-Einstellungen,
Checkboxen für Auswahl und Matrizen; der mechanische Austausch der Palettenfarben gegen Tokens in
Stufe 1 (alle Seiten sind ab da dunkel-tauglich); die Orientierungszeile aus der Sidebar abgeleitet
statt echter Brotkrumen; eine Standardbreite und die Variante „breit“ für Tabellen und Editor; die
Mail-Flächen (Editor, Vorschau) bleiben im Dunkelmodus hell; der Theme-Schalter als Menü mit
System, Hell und Dunkel.
