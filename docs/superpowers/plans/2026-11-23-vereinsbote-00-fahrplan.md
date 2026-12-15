# Vereinsbote – Umsetzungs-Fahrplan

**Spec:** `docs/superpowers/specs/2026-11-23-vereinsbote-design.md`

Die Spec umfasst mehrere eigenständige Teilsysteme. Sie wird deshalb in acht Teilpläne zerlegt, die nacheinander umgesetzt werden.

- Jeder Teilplan endet mit lauffähiger, getesteter Software.
- Veröffentlicht wird erst, wenn alle acht fertig sind. Die Spec sagt: „alles in der ersten Version“.
- Den jeweils nächsten Teilplan schreiben wir erst, wenn der vorherige umgesetzt ist. So baut er auf den echten Schnittstellen auf und nicht auf geplanten.

## Teilpläne

| # | Teilplan | Ergebnis | Spec | baut auf |
|---|---|---|---|---|
| 1 | Fundament | Monorepo, App-Gerüst, Zweisprachigkeit (de/en), Datenbank, Verschlüsselung, Anmeldung ohne Passwort, Bereiche und Stufen, Ersteinrichtung, Benutzerverwaltung, Zeitsteuerung, Builds für Vercel/Cloudflare/Docker, CI, E2E | 3, 6.1, 6.7, 6.8 (Verschlüsselung), 6.10 (Heartbeat), 7, 8 (Lizenz, Migrationen) | – |
| 2 | Kontakte und Import | Kontaktmodell mit Schutzstufen und Feldrechten, Mitglieder-Import (CSV/XLSX, Zuordnung, Filter, Austrittsdatum, Komplett-Ersetzen, Sicherheitsabfrage), Partner-Import und -Pflege, Widerspruch, Sperre, Warnung bei alten Daten | 5, 6.2, 6.7 | 1 |
| 3 | Gestaltung und Rendering | Speicher-Schnittstelle (R2, Vercel Blob, S3), CD, Standard-Layout, Bausteinmodell, Rendering mit React Email, Platzhalter (inkl. Briefanrede und Maskierung), Barrierefreiheits-Prüfungen, Klick-Editor, Vorschau, Bildverarbeitung, HTML-Import. Ein Design, zwei PRs: 3a (CSP, Speicher, CD, Rendering) und 3b (Vorlagen, Editor, Import) | 6.5, 7 (Dateien) | 1, 2 |
| 4 | Versand | Absender, Versand-Schnittstelle, Anbindungen für Graph und Resend, Postausgang (Drosselung, Tageslimit, Vorrang, Wiederholung, Selbst-Anstoß), manueller Versand mit Testmail, Entfernen doppelter Adressen, Abmelden, Rückläufer, Warnung vor Secret-Ablauf, Systemmails über den echten Absender. Ein Design, zwei PRs: 4a (Anbindungen, Absender, Postausgang, Systemmails) und 4b (Anlass, manueller Versand mit allgemeinen Anhängen, Abmelden, Rückläufer, Versandübersicht) | 6.4, 6.6 | 1–3 |
| 5 | Automatische Anlässe | Datumsregeln, Geburtstage und Jubiläen, Vorschau-Mail, Warn-Mails, Idempotenz, Nachholen, Dashboard. Ein Design, zwei PRs: 5a (Datumsregel, automatischer Versand, Stoppen, Platzhalter und Startvorlagen, Widerspruch für einen Anlass auf der Kontaktseite) und 5b (Sonntags-Vorschau, Warnungen, Hinweis-Adresse, Startseite als Dashboard). – **Erledigt:** 5a gemergt (PR #19), 5b gemergt (PR #20), Nacharbeit in PR #21 | 6.3, 6.10 | 1–4 |
| 6 | Rechnungen und Einladungen | PDF-Upload, XRechnung (UBL/CII) und ZUGFeRD, Empfängervorschlag, .ics. Ein Design (`2026-12-05-vereinsbote-06-rechnungen-design.md`), zwei PRs: 6a (Rechnungs-E-Mail, Auslöser „Rechnung“ mit Belegart Rechnung oder Gutschrift, Auslesen im Browser, Vorschlag, Anhänge pro Mail, Platzhalter `invoice.*`, Startvorlagen „Rechnung“ und „Gutschrift“; Issue #26) und 6b (Termin pro Welle mit Platzhaltern `event.*` und `.ics`; Issue #27) | 5, 6.4 | 1–5 |
| 7 | Datenschutz-Funktionen | Löschfristen, Auskunfts-Export, Inhalte der Doku-Vorlagen. Ein Design (`2026-12-11-vereinsbote-07-datenschutz-design.md`), sieben PRs: 1 Fristen und Aktivitätsprotokoll (#78), 2 Versandprotokoll (#79), 3 Reste und Logos (#80), 4 verwaiste Einträge (#81), 5 Auskunfts-Export (#82), 6 Paket `packages/privacy` (#83), 7 Datenschutz-Seite mit den Vorlagen (#84). – **Erledigt:** Design genehmigt (2026-12-11); gemergt: PR 1 (#85), PR 2 (#86), PR 3 (#87), PR 4 (#89), PR 5 (#90; Sonar-Nacharbeit #92), PR 6 (#93), PR 7 (#95); Folge-Issues #88, #94 | 6.8 | 1–6 |
| 7a | Fehlerüberwachung mit Sentry | Optionale Fehlerüberwachung mit Sentry (nur EU-Region, ohne personenbezogene Daten) auf Node, Vercel und Cloudflare; Browser über die eigene Instanz; Sentry in den Datenschutz-Vorlagen; CI-Rauchtest der Cloudflare-Laufzeit. Ein Design (`2026-12-12-vereinsbote-07a-fehlerueberwachung-design.md`), ein Plan (`2026-12-12-vereinsbote-07a-fehlerueberwachung.md`), drei PRs: 1 Server und Datenschutz (#98), 2 Browser (#99), 3 Rauchtest der Cloudflare-Laufzeit (#45). Folge-Issue #100 (Source Maps, nach v1). – **Erledigt:** Design genehmigt (2026-12-12); gemergt: PR 1 (#101), PR 2 (#102), PR 3 (#103), Nacharbeit aus der Schlussprüfung (Issue #104); Folge-Issue #105 | 6.10 | 1–7 |
| 8 | Doku-Website und Release | Astro und Starlight im Monorepo, zweisprachig (Deutsch und Englisch); Anleitungen für Installation, Entra und Resend; Handbuch; Entwickler-Doku; Release-Ablauf mit Versionen und Änderungsprotokoll. Ein Design (`2026-12-14-vereinsbote-08-doku-und-release-design.md`), ein Plan (`2026-12-14-vereinsbote-08-doku-und-release.md`), sechs PRs: 1 Branch `release` (#113), 2 Grundgerüst der Website (#114), 3 Installation, Anbieter, Betrieb (#115), 4 Datenschutz-Vorlagen (#116), 5 Screenshots und Handbuch (#117), 6 Entwickler-Doku und 1.0.0 (#118); Owner-Schritte #119 bis #124. – **Stand:** Design genehmigt (2026-12-14); gemergt: PR 1 (#125), PR 2 (#126), PR 3 (#127, schließt auch #51), PR 4 (#128), PR 5 (#130), PR 6 (#131; Sonar-Nacharbeit #133); offen: Owner-Schritte #119 bis #124 und die Freigabe des Release-PR (#54) | 8 | 1–7 |

## Zeitplan bis zur Veröffentlichung

**Die Veröffentlichung ist für Sonntag, den 2027-01-03 vorgesehen** (Meilenstein „v1 (sub-plans 1-8)“). Stand: 2026-12-10, Teilpläne 1 bis 6 sind gemergt. Bis zum Ziel bleiben 24 Tage über Weihnachten und den Jahreswechsel; die Teilpläne 2 bis 6 brauchten je etwa eine Woche. Die Termine stehen auch als Start- und Fälligkeitsdatum auf dem Projektboard (Ansicht „Roadmap“).

| Zeitraum | Schritt | Issue |
|---|---|---|
| bis Fr 2026-12-11 | Entscheidung: Löschfristen (Standardwerte, Rechnungen) | #42 |
| bis Mo 2026-12-14 | Entscheidung: Ort und Domain der Doku-Website – **entschieden:** `vereinsbote.de`, statisch bei Cloudflare (Workers Builds) | #47 |
| Fr 2026-12-11 bis Do 12-17 | **Teilplan 7:** Datenschutz-Funktionen (Design, Plan, Umsetzung) | #41 |
| bis Fr 2026-12-18 | Prüfung gegen einen echten Entra-Tenant und ein echtes Resend-Konto; Entscheidung über die Version der ersten Veröffentlichung – **entschieden:** 1.0.0 (#48) | #49, #50, #48 |
| Sa 2026-12-12 bis Mo 12-21 | **Teilplan 7a:** Sentry und Rauchtest der Cloudflare-Laufzeit in CI (vorgezogen, Teilplan 7 war am 2026-12-12 fertig) | #43, #44, #45 |
| Mo 2026-12-21 bis Di 12-29 | **Teilplan 8:** Doku-Website, Anleitungen, Handbuch, Release-Ablauf (der Entwurf beginnt schon am 12-18) | #46 |
| Di 2026-12-22 bis Mi 12-30 | **Nacharbeit vor der Veröffentlichung**, mit Zeitbox (siehe unten); läuft neben Teilplan 8 | #33 |
| bis Mi 2026-12-23 | CPU-Zeit eines Imports auf Workers messen; Kernabläufe von Hand mit Tastatur und Screenreader prüfen (früh, damit die Funde noch in die Nacharbeit passen) | #51, #53 |
| Mi 2026-12-30 bis Do 12-31 | Rauchtests: Vercel-Vorschau und Cloudflare-Deployment (erst, wenn alle acht Teilpläne gemergt sind) | #52 |
| Sa 2027-01-02 | Release-Pull-Request freigeben (Codeowner) | #54 |
| So 2027-01-03 | Veröffentlichung | – |

Regeln für den Zeitplan:

- Der Puffer ist klein (der 2027-01-01 und der 2027-01-02). Rutscht ein Schritt, rutscht die Veröffentlichung; Teilplan 7 und 8 sind der Weg dorthin und werden nicht gekürzt, ohne dass es hier steht.
- **Zeitbox der Nacharbeit (#33):** Was bis Mi 2026-12-30 nicht fertig ist, wandert nach „After v1“ (#55) oder wird mit Grund verworfen; die Veröffentlichung wartet nicht darauf. Vorschlag für die Reihenfolge, zuerst zu streichen: Code-Pflege (#37), Tests (#36), Robustheit und Bedienung (#35), Bündeln der Abfragen des Dashboards (#38), Leistung der Kontaktzugriffe (#34). Die zwei sicherheitsrelevanten Punkte (#39, Neuverschlüsselung der Zugangsdaten bei neuem `APP_SECRET`, und #40, Abmeldelinks nach einem Schlüsselwechsel) bleiben, solange die Zeit reicht; fallen sie weg, gehört die Grenze in die Anleitung.
- Funde der Prüfungen (#49, #50, #53) werden sofort behoben, wenn sie die Sicherheit, den Versand oder die Barrierefreiheit betreffen; alles andere wird ein Issue für „After v1“.

## Werkzeuge (gelten für alle Teilpläne)

- **Versionen:** immer die neueste stabile Version von Node (derzeit 26 LTS), pnpm, TypeScript, allen Abhängigkeiten und Docker-Images.
- **Sicherheit:** GitHub Actions per Commit-SHA und Container-Images per Digest gepinnt, Renovate (Preset `github>mheob/renovate-config`) hält die Pins aktuell; CI über `voidzero-dev/setup-vp`; CI mit minimalen Rechten; pnpm-Lieferkettenschutz. Sicherheit hat in allen Teilplänen hohe Priorität.
- **Sprache der Doku:** `README.md` und andere Repo-Dateien für Entwickler sind englisch. Die Doku-Website (Teilplan 8) ist zweisprachig, Deutsch und Englisch.
- **Vite+** (`vite-plus`, CLI `vp`) ist die einzige Toolchain: Dev, Build, Test, Lint, Format, Typprüfung und Task-Runner. Konfiguriert wird nur in `vite.config.ts`.
- **pnpm** mit `catalogMode: strict`. Alle Versionen stehen im Catalog in `pnpm-workspace.yaml`, die `package.json`-Dateien nutzen `"catalog:"`.
- **Lint und Format:** `@mheob/oxlint-config` und `@mheob/oxfmt-config`, eingebunden in die `lint`- und `fmt`-Blöcke von Vite+.
- **Commits:** `@mheob/commitlint-config` mit czg.
- **Git-Hooks:** über Vite+ in `.vite-hooks/`: `pre-commit` ruft `vp staged` auf, `commit-msg` ruft commitlint auf.
- **Teilplan 8 (Astro):** `vp dev` und `vp build` starten immer reines Vite. Die Doku-Website läuft deshalb über `vp run --filter docs dev` bzw. `vp run --filter docs build`.

Die Details stehen in Teilplan 1 unter „Global Constraints“ und „Task 1“.

## Offene Punkte für spätere Teilpläne

- **Sprache der Mails an Mitglieder und Partner:** entschieden am 2026-11-24 (Design Teilplan 2): Kontakte haben keine Sprache, Mails an Kontakte sind deutsch, ein Anlass hat genau einen Text. Die Oberfläche bleibt zweisprachig; Systemmails gehen in der Sprache des Benutzers.

- **Aus dem Abschluss-Review von Teilplan 1** (verbindlich für die genannten Teilpläne):
  - Teilplan 3: vollständige Content-Security-Policy, bevor Editor, HTML-Import und Vorschau kommen.
  - Teilplan 4: Tageslimit pro Adresse für Anmeldelinks (Schutz des Versandkontingents); Bestätigungsschritt für Magic Links, damit Mail-Scanner sie nicht verbrauchen; AES-GCM mit zugeordneten Daten (AAD) pro gespeicherter Einstellung; fehlgeschlagene Einladungen erneut senden. – **erledigt in Teilplan 4a** (PR #16, gemergt): alle vier Punkte (Tageslimit von 10 Anmeldelinks pro Adresse und Klubtag, Bestätigungsseite `/login/confirm`, `encryptSecret`/`secretAad` für die Zugangsdaten der Anbindungen, `resendInvitation`).
  - Teilplan 7: Aufbewahrungsfristen inkl. Aktivitätsprotokoll. – **Erledigt** in PR 1 (#78, gemergt als #85) und PR 2 (#79, gemergt als #86).
  - Teilplan 7 (aus dem Design von Teilplan 2): Ansicht und Löschfrist für verwaiste Sperren und Widersprüche (Kontakt nicht mehr im Bestand). – **Erledigt** in PR 4 (#81, gemergt als #89; dazu verwaiste Rückläufer-Markierungen).
  - Später: automatisierter Smoke-Test der Cloudflare-Laufzeit in CI.

- **Aus Teilplan 2** (verbindlich für die genannten Teilpläne):
  - Teilplan 3 (CSP) – **erledigt in 3a:** zod v4 prüft beim Anlegen des ersten Objekt-Schemas mit `new Function("")`, ob es seinen JIT nutzen darf. Der Fehlschlag wird abgefangen, eine CSP ohne `unsafe-eval` meldet ihn aber als Verstoß (`securitypolicyviolation`, Report). Vor einer solchen CSP `z.config({ jitless: true })` setzen, bevor das erste Schema entsteht (ein eigenes Modul, das der Client-Einstieg zuerst importiert; dann entfällt die Prüfung), oder den Verstoß bewusst zulassen.
  - Teilplan 8 (Anleitung für Cloudflare), spätestens vor der Veröffentlichung: Die CPU-Zeit der Server-Hälfte eines Imports (gunzip, `JSON.parse`, zod, Umwandlung der Zeilen) ist gegen das Limit von Workers Free (10 ms CPU pro Aufruf) nicht gemessen. Einmal mit `wrangler` messen (Vorschau und Bestätigung eines Imports mit 10 000 Zeilen) oder für Importe „Workers Paid“ dokumentieren. – **Erledigt** in Teilplan 8, PR 3 (#115, gemergt als #127, schließt #51): Die Anleitung für Cloudflare verlangt „Workers Paid“, weil ein Import oder ein Lauf der Zeitsteuerung die 10 Millisekunden von Free überschreiten kann.
  - Teilplan 3 – **erledigt in 3a:** beide CSP-Punkte (vollständige CSP mit Nonce, zod `jitless`) sind umgesetzt (Design `2026-11-24-vereinsbote-03-gestaltung-design.md`, Abschnitt 17; `platform/security-headers.ts`, `zod-config.ts`). Gilt mit dem Merge von 3a.
  - Teilplan 7 (Doku-Vorlagen), bekannte Grenze: Die Import-Vorschau kann verraten, ob ein geschützter Wert, den der Importierende nicht sehen darf, einem geratenen Wert in der Datei gleicht (der Kontakt zählt als geändert oder nicht). Das folgt aus wahrheitsgemäßen Zahlen; der Importierende darf diese Werte ohnehin überschreiben. – **Erledigt** in PR 6 (#83, gemergt als #93): als bekannte Grenze in den Vorlagen genannt; PR 7 (#84, gemergt als #95) zeigt die Vorlagen auf der Datenschutz-Seite.

- **Aus Teilplan 3** (Design `2026-11-24-vereinsbote-03-gestaltung-design.md`, verbindlich für die genannten Teilpläne):
  - Teilplan 4: Die kompilierte Fassung einer Vorlage (einmal gerendert, Platzhalter markiert) pro Versandwelle speichern; spätere Änderungen an der Vorlage ändern keine laufende Welle. Ein fehlender CD-Pflichtwert lässt die ganze Welle scheitern, bevor eine Mail entsteht; ein fehlender Kontakt-Pflichtwert nur die Mail dieses Empfängers. Das Löschen einer Vorlage sperren, die ein Anlass nutzt. Entscheiden, ob Systemmails im CD-Layout gehen (das Render-Modul nimmt eine Sprache). Testmail an sich selbst. – **Erledigt in Teilplan 4:** Systemmails im CD-Layout mit Rückfall (4a); die Welle speichert die beim Bestätigen kompilierte Fassung, ein fehlender CD-Pflichtwert lehnt die Welle ab, ein fehlender Kontakt-Pflichtwert lässt nur die Mail scheitern (`missing:<key>`), eine Vorlage, die ein Anlass nutzt, lässt sich nicht löschen (`TemplateInUseError`), die Testmail geht nur an den angemeldeten Benutzer (4b). Gilt mit dem Merge von 4b.
  - Teilplan 5: Platzhalter `occasion.*` (Alter, Jahre der Mitgliedschaft) in der Platzhalter-Registry ergänzen; Startvorlagen „Geburtstag“ und „Jubiläum“. – **Erledigt in Teilplan 5a** (PR #19, gemergt): `{{occasion.years}}` und `{{occasion.date}}` (Gruppe `occasion`, nur Text, nie in globalen Layouts; ein manueller Anlass lehnt sie ab), Startvorlagen „Geburtstag“ und „Jubiläum“.
  - Teilplan 6: Platzhalter `invoice.*`; Startvorlage „Rechnung“. – Umsetzung in 6a (Design `2026-12-05-vereinsbote-06-rechnungen-design.md`; dazu die Startvorlage „Gutschrift“); gilt als erledigt, sobald 6a gemergt ist.
  - Teilplan 7: Bilder und ersetzte Logos, die keine Vorlage und kein CD mehr nutzt, die aber verschickte Mails noch zeigen: Aufbewahrung und Löschfrist. – **Erledigt** in PR 2 (#79, gemergt als #86: Logos, die gespeicherte Wellen zeigen, bleiben mit der Welle) und PR 3 (#80, gemergt als #87: Logos). Bekannte Grenze (ein Logo, das der tägliche Lauf löscht, während eine Welle oder ein Layout es gerade speichert): Folge-Issue #88.

- **Aus Teilplan 4** (Design `2026-11-25-vereinsbote-04-versand-design.md`, verbindlich für die genannten Teilpläne):
  - Teilplan 4 setzt die Punkte für Teilplan 4 aus Teilplan 1 und 3 um (Design, Abschnitt 20). – **4a gemergt (PR #16), 4b gemergt (PR #18)** (Anlässe, manueller Versand, Abmelden, Rückläufer, Versandübersicht, E2E im Projekt `sending`); die Punkte oben sind entsprechend markiert.
  - Teilplan 5: Die Datumsregel ist der zweite Auslöser eines Anlasses; Geburtstage und Jubiläen sind Anlässe der Art „persönlich“. Das Dashboard zeigt Einträge „unklar“ und „fehlgeschlagen“ sowie Rückläufer; Kontakte mit „E-Mail ungültig“ erscheinen in „bitte anders gratulieren“. – **Erledigt in Teilplan 5:** die Datumsregel als Auslöser `dateRule`, immer „persönlich“ (5a, PR #19); die Startseite als Dashboard zeigt pro Bereich die unklaren und fehlgeschlagenen Einträge und die Rückläufer-Markierungen, und „bitte anders gratulieren“ nennt Mitglieder ohne oder mit ungültiger Adresse, abgelehnte und zurückgekommene Mails (5b).
  - Teilplan 6: Die Rechnung erzwingt „Abmeldelink aus“ und nutzt die allgemeinen Anhänge (über Graph rund 2 MB pro Mail). – Umsetzung in 6a, mit einer Änderung: Die Anhänge einer Rechnung gehören zur einzelnen Mail (`attachments.entry_id`), nicht zur Welle; die Größengrenze von Graph gilt pro Mail. Gilt als erledigt, sobald 6a gemergt ist.
  - Teilplan 7 (aus dem Design von Teilplan 6): Löschfrist für die Rechnungswerte (`invoice_entries`) und die Rechnungsdateien zusammen mit dem Versandprotokoll; ebenso die Termine der Wellen (6b). – **Erledigt** in PR 2 (#79, gemergt als #86).
  - Teilplan 7: Löschfristen für Postausgang, Anhänge sowie verarbeitete Rückläufer- und Webhook-IDs (`processed_reports`, `webhook_events`); dazu die Merker `graph_bounces_since:<senderId>` gelöschter Absender und die Speicher-Objekte der Anhänge gelöschter Wellen (`attachments.wave_id` löscht per Kaskade nur die Zeilen: erst die Objekte löschen, dann die Welle). – **Erledigt** in PR 2 (#79, gemergt als #86: Postausgang, Anhänge, `processed_reports`, `webhook_events`, Objekte vor der Welle) und PR 3 (#80, gemergt als #87: Merker gelöschter Absender).
  - Teilplan 8: Anleitung zu RBAC for Applications (nur `Mail.Send` und `Mail.Read`), Ablaufdatum des Secrets, Resend-Key mit „Sending access“ und Webhook. Vor der Veröffentlichung einmal gegen einen echten Tenant und ein echtes Resend-Konto prüfen (bisher nur gegen Nachbau-Server getestet): behält Exchange die eigene Message-ID, wie sehen NDRs aus, kommen `List-Unsubscribe` und Ein-Klick-Abmeldung an. Nach 4b weiter offen: das Format der NDRs im Posteingang (bisher nur aus `graph-step.test.ts` angenommen) und ob Exchange die Message-ID beim MIME-Versand behält, sonst Zuordnung über eine eigene `X-`-Kopfzeile. – Die Anleitungen stehen in Teilplan 8, PR 3 (#115, gemergt als #127: `providers/entra`, `providers/resend`); die Prüfung gegen einen echten Tenant und ein echtes Resend-Konto bleibt offen (#49, #50).

- **Nacharbeit aus Teilplan 2** (zurückgestellte Funde der Task-Reviews und des Abschluss-Reviews, nicht blockierend; aufgreifen, wenn ein Teilplan die Stelle ohnehin berührt, spätestens vor der Veröffentlichung):
  - **Leistung:** – **Erledigt** (Issue #34), bis auf den ausgeschlossenen Punkt unten:
    - ~~`loadContactAccess` braucht 9 Abfragen in 5 Runden.~~ Eine Runde mit drei Abfragen (`loadFieldProtectionInputs`: Einstellungen, Zusatzfelder und eigene Bereiche der geschützten Felder beider Arten); ein Benutzer ohne Bereich braucht keine. Ausgeschlossen: Der Zugriff läuft weiter pro Aufruf (Rahmen, `beforeLoad`, Loader), denn jeder Server-Aufruf ist eine eigene Anfrage; ein Cache über Aufrufe hinweg hielte Rechte länger als nötig.
    - ~~Gruppen- und Schlagwortlisten nur für die passende Kontaktart; die Seitenzahl vor den Zugriffsabfragen prüfen.~~ Die Listen waren schon je Art; die Seitenzahl wird jetzt zuerst geprüft, und die Abfragen der Liste laufen in einer Runde.
    - ~~Kontakt-Einstellungen werden pro Dokument doppelt gelesen.~~ Der Rahmen reicht die gelesenen Einstellungen an `getImportFreshness` weiter; der Warnschritt liest sie einmal.
    - ~~Das Partnerformular erst bei „Bearbeiten“ laden.~~ `ContactDetails` lädt es beim Drücken und bei jeder Bearbeitung neu.
    - ~~`keepLeadingZeros` legt für jede Zelle eine Attribut-Map an.~~ Das `s`-Attribut wird zuerst mit einem Muster gelesen; nur Zellen mit einem Nullformat bekommen ihre Attribute gelesen.
    - ~~Die Lesebibliotheken (`papaparse`, `read-excel-file`, `fflate`) landen als nie ausgeführter Code in den Server-Bundles (≈ 250 KB). Eine Client-only-Grenze um das Einlesen ziehen, falls das wächst.~~ Erledigt in Teilplan 3b (Task 18): dynamischer `import()` hinter `import.meta.env.SSR`, Bundle-Check in `ci.yml` (auch für Tiptap).
  - **Robustheit und Bedienung:**
    - Gruppen auf eigenen Zeilen einer Zelle verschmelzen, weil die Bereinigung Zeilenumbrüche vor dem Aufteilen zu Leerzeichen macht.
    - Unsichtbare Formatzeichen (`\p{Cf}`, z. B. U+200B, U+FEFF) bei der Bereinigung entfernen, damit Nummern als Schlüssel nicht unsichtbar abweichen.
    - Die Schlüssel von `genderValues` auch auf dem Server bereinigen.
    - Dezimalzahlen und Wahrheitswerte aus XLSX erscheinen in englischer Form („12.5“, „true“); Datums-Randfälle von `read-excel-file` (`t="d"`, `date1904="true"`, Serien vor 1900-03-01); eine fehlerhafte Zelle in einem anderen Blatt macht die ganze Datei unlesbar.
    - Die Liste der blockierenden Fehler ist nicht begrenzt (die Oberfläche zeigt 1 000). Übersprungene Partnerzeilen fehlen im Ergebnis und im Protokoll. Eine übersprungene namenlose Zeile reserviert ihre Adresse (eine spätere Zeile wird `emailRepeated`). Zeilen einer Datei können in einen Partner falten, den dieselbe Datei erst angelegt hat. Eine leere `Nr.` wird als „behaltener Wert“ gezeigt.
    - Der Gruppenfilter unterscheidet Groß- und Kleinschreibung, Schlagworte nicht.
    - ~~Löschdialog: Escape schließt ihn während des Löschens; ein fehlgeschlagenes Löschen (Kontakt schon weg) lässt den Partner stehen.~~ Erledigt (Nacharbeit #33, Issue #35): `isKeyboardDismissDisabled` und ein Schutz in `onOpenChange` halten den Dialog offen; ein Partner, der schon weg ist, führt wie nach dem Löschen zur Liste. E2E mit gehaltenem Aufruf und mit zwei Tabs.
    - ~~Widerspruch-Kontrollkästchen und Feldschutz-Zeilen verhindern keine parallelen Klicks (Ansagen können in falscher Reihenfolge kommen).~~ Erledigt (Nacharbeit #33, Issue #35): Während eines Speicherns sind das Kontrollkästchen und die Kästchen der Zeile schreibgeschützt, die Auswahl des Zusatzfeld-Schutzes ignoriert eine zweite Wahl (`useTransition`). E2E mit gehaltenem Aufruf: genau ein Speichern.
    - ~~Die Enter-Logik im Schlagwortfeld hängt an der Ereignisreihenfolge von React Aria.~~ Erledigt (Nacharbeit #33, Issue #35): `createEnterGate` (`tag-enter-gate.ts`) entscheidet nach dem Ereignis, in beiden Reihenfolgen; Unit-Test für beide.
    - ~~Ein fehlendes Recht bei Änderungen kommt als Fehler statt als Ergebnis (wie in Teilplan 1); `renameArea` wirft für einen inzwischen entfernten Bereich einen einfachen Fehler.~~ Erledigt für die Kontakte und `renameArea` (Nacharbeit #33, Issue #35): Die Änderungen an einem Kontakt geben `CONTACT_FORBIDDEN` zurück (`contactRefusal`, Meldung `contact.forbidden`), `renameArea` wirft `AreaNotFoundError`, `submitRenameArea` gibt `gone` zurück. Ausgeschlossen: die reinen Admin-Funktionen (Benutzer, Bereiche anlegen, Kontakt-Einstellungen) werfen `ForbiddenError` weiter; ein Admin, dem die Rolle mitten in der Sitzung genommen wird, sieht die allgemeine Fehlermeldung, und es gibt keinen Datenabfluss.
    - ~~Auf Admin-Seiten tragen zwei Links `aria-current="page"` („Verwaltung“ sollte `location` nutzen).~~ Schon erledigt mit #12: Der Link „Verwaltung“ ist nie aktuell (`NEVER_CURRENT`), nur der Link der Seite in der Verwaltungsnavigation; der E2E-Test `the admin navigation marks only the current page` prüft es. ~~Beim Entfernen der 50. Filterregel geht der Fokus verloren.~~ Erledigt (Nacharbeit #33, Issue #35): Der Fokus geht erst nach dem Zeichnen der Regeln zurück auf „Regel hinzufügen“, wenn die Schaltfläche am Limit wieder aktiv ist; E2E-Test mit 50 Regeln.
    - ~~Die Kontaktliste übernimmt ihren Zustand nur einmal aus den Loader-Daten; `gcTime: 0` behebt nur das Symptom (die Liste über die Loader-Daten neu aufbauen).~~ Erledigt (Nacharbeit #33, Issue #35): Der Loader gibt `loadedAt` zurück, die Seite nutzt es als `key` der Liste; `gcTime: 0` ist weg.
    - ~~Warn-Mail bei alten Daten: Schlägt das Protokoll nach dem Versand fehl, bleibt die Woche beansprucht; ein Zeitstempel in der Zukunft blockiert Warnungen, bis er erreicht ist.~~ Erledigt (Nacharbeit #33, Issue #35): Das Protokoll gibt die Woche schon zurück (`logNotice` ruft `giveBack`; Tests „takes the claimed week back…“ und „restores the earlier week…“). Ein Zeitstempel (Beanspruchung oder Wiederholungsmarke) mehr als eine Stunde vor der Uhr des Ticks zählt nicht mehr als Beanspruchung.
  - **Tests:** (Issue #36; erledigt sind die durchgestrichenen Punkte, der Rest gehört zu den Folge-PRs von #35, weil er deren Fixes braucht oder dieselben Dateien ändert)
    - ~~Identitätsprüfungen von `contacts` auf Constraint-Namen statt `toThrow(Error)`~~ (die Fälle ohne Nummer und ohne Adresse scheitern schon am Not-null-Zwang des erzeugten Schlüssels, der Test sagt das); ~~Unit-Test für `protectedFieldOf`~~ (Issue #37); ~~ein Admin mit Leserecht in einem fremden Bereich sieht keine geschützten Felder~~; ~~die Listen-Antwort enthält keine geschützten Werte (JSON-Prüfung)~~; ~~ein unterscheidender Backslash-Fall für das Escaping~~ (war schon da: `Back\slash` und `k\s`).
    - ~~Ein abgelehnter Aufruf schreibt nichts (Sperre und Widerspruch)~~; Partner-Import mit unzulässiger Löschauswahl prüft auch den Import-Status (offen, Teil von #35a).
    - ~~Der Zip-Bomb-Test soll Streaming-Abbruch von Entpacken-dann-Prüfen unterscheiden~~; CSV mit Semikolon und Dezimalkomma und Arbeitsmappe im 1904-Datumssystem (offen, Teil von #35a).
    - PostgreSQL: ~~Test-Sperre in `finally` freigeben~~ erledigt in `partners.postgres.test.ts`, `key-changes.postgres.test.ts` und `members.postgres.test.ts` (`orphans.postgres.test.ts` tat es schon); ~~Warnungsfilter auch über `warning.name`~~ erledigt (`isPgDeprecation`); ~~gleichzeitige Claims der Warn-Mail~~ erledigt; ~~Teilfehler beim Versand (eine von zwei Mails)~~ gab es schon.
    - E2E: ~~Zählungen exakt statt mit `toContainText`~~, ~~axe für den Import ohne Recht~~ (die Blattwahl und die Liste „Nicht mehr im Export“ hatten es schon); ~~Warnbanner~~ erledigt (Alter der Daten über `e2e/helpers/database.ts`), ~~unbekannter Kontakt~~ erledigt, ~~Widerspruch aufheben~~ erledigt; Seitenwechsel der Liste ausgeschlossen (braucht mehr als 50 Kontakte und würde die Zahlen der späteren Projekte stören; die Liste als Zustand deckt der Test ab, in dem ein gelöschter Partner aus der Liste verschwindet); offen: Ansicht ohne Kontaktzugriff, Bereichswechsel mit echter Änderung, axe für die blockierte Vorschau sowie die Zusatzfeld- und Filterfelder.
  - **Code-Pflege:** – **Erledigt** (Issue #37), bis auf die zwei unten genannten Punkte:
    - ~~Drei parallele Listen geschützter Spalten … aus einer Quelle ableiten; `isKeyMapped` steht doppelt.~~ `PROTECTED_VALUE_FIELDS` in `fields.ts` ist die eine Quelle; `isKeyMapped` steht nur noch in `fields.ts`.
    - ~~Den Partner-Import für Schlüsselwechsel über `followKey` führen.~~ `followKey` liegt in `suppressions.ts`, Formular und Import nutzen sie.
    - ~~Modulgrenzen~~: `protectedFieldRows` liegt in `server/contacts/field-rows.ts`, `MAX_TAGS` und `MAX_TAG_LENGTH` in `fields.ts`; `Translate` war schon in `@/i18n/translate`. Bewusst nicht geändert: Die Kontaktliste behält `auth.requestFailed`, denn das ist der eine allgemeine Fehlertext der ganzen App.
    - ~~Kleinpunkte~~: `testing.ts` nutzt `crypto.randomUUID()`, `setCustomFieldProtection` ändert und protokolliert nichts, wenn der Schutz schon so steht, der Kommentar zu `MAX_DELETE_IDS` stimmt; der Tippfehler war schon behoben. Bewusst nicht geändert: Die Statuszeile des Import-Assistenten nennt weiter die Überschrift, die Ansage ist gewollt und das E2E-Skript prüft sie.

- **Nacharbeit aus Teilplan 4** (nicht blockierend; aufgreifen, wenn ein Teilplan die Stelle ohnehin berührt, spätestens vor der Veröffentlichung):
  - Widersprüche für einen Anlass zeigt die Kontaktseite nicht (nur die für Bereiche); Bearbeitende können sie weder sehen noch aufheben. – **Erledigt in Teilplan 5a** (PR #19, gemergt): Die Kontaktseite zeigt sie und setzt und hebt sie auf (`edit` im Bereich der Kontaktart).
  - Markierungen „E-Mail ungültig“ folgen keinem Wechsel des Kontaktschlüssels (`rekeyContactKey`, `copyContactKey` bewegen nur Sperren und Widersprüche): Ein Partner, der eine Kundennummer bekommt, verliert seine Markierung. – **Erledigt in Teilplan 4b** (PR #18, Entscheidung R22): `rekeyContactKey` verschiebt, `copyContactKey` kopiert auch die Markierungen. Der Abmeldelink aus einer Mail vor dem Wechsel trug den alten Schlüssel (Protokoll der Schlüsselwechsel). – **Erledigt** (Nacharbeit #33, Issue #40; Design und Plan `2026-12-15-vereinsbote-40-schluesselprotokoll`): `contact_key_changes` am Kontakt, aufgelöst in der Abmeldung, bei Beschwerde und bei Rückläufer.
  - Ein Werkzeug, das die Zugangsdaten der Anbindungen bei einem Wechsel von `APP_SECRET` neu verschlüsselt (altes und neues Secret), statt sie neu eingeben zu müssen. – **Erledigt** (Nacharbeit #33, Issue #39; Design und Plan `2026-12-15-vereinsbote-39-secret-wechsel`): Befehl `secrets:rekey` und die Variable `APP_SECRET_PREVIOUS`, mit der auch die Abmeldelinks in älteren Mails einen Wechsel überstehen.

- **Nacharbeit aus Teilplan 3 und 5** (nicht blockierend; aufgreifen, wenn ein Teilplan die Stelle ohnehin berührt, spätestens vor der Veröffentlichung):
  - Zeichen einer Icon-Schrift (U+E000 bis U+E003 als Entity oder CSS-Escape) lehnte der HTML-Import mit der Meldung über geschweifte Klammern ab (Nebenwirkung von R30). – **Erledigt** (Folgepunkte nach Teilplan 5): eigene Ablehnung `privateUse` mit eigener Meldung; die Ablehnung selbst bleibt.
  - Die Marker der Sonntagsvorschau in `system_state` wurden nie gelöscht. – **Erledigt** (Folgepunkte nach Teilplan 5): `prunePreviewMarkers` löscht sie acht Wochen nach ihrem Sonntag.
  - Die Startseite stellt pro Bereich etwa 30 Abfragen nacheinander; für einen Verein reicht das, sie ließen sich bündeln. – **Erledigt** (#38): die Sicht der Bereiche auf die Mitgliedsfelder wird einmal pro Startseite gelesen und durchgereicht (statt je Aufruf sechs Abfragen), die unabhängigen Teile eines Bereichs laufen mit `Promise.all`. Bewusst nicht gebündelt: die Bereiche selbst und die verpassten Tage (`missedOf`), beide klein.
  - Die Versandübersicht zeigt vergangene automatische Wellen (Tag und Namen) weiter, wenn ein Bereich das Feld der Regel nicht mehr sieht. – **Erledigt** (#38): `waves/hidden.ts`; Liste, Seite der Welle, Einträge, die Wellen der Anlassseite und die Versandzahlen der Startseite lassen solche Wellen weg, eine verborgene Welle antwortet wie eine fehlende.
  - Den Stopp der geplanten Mail eines Mitglieds, das die Regel nicht mehr findet, hebt „Freigeben“ nicht auf (Entscheidung R28, dokumentiert).

- **Nacharbeit aus Teilplan 6** (nicht blockierend; aufgreifen, wenn ein Teilplan die Stelle ohnehin berührt, spätestens vor der Veröffentlichung):
  - **Erledigt** (Folgepunkte nach Teilplan 6, #28, #57, #31, #32, #63, #64; PR #58, #59 und Issue #28):
    - Fremde Rechnungsdateien lassen sich nicht löschen (#31).
    - Wiederholte Bestätigung mit anderen Werten meldet `changed` (#32).
    - Steuerzeichen in Nummer und Hinweis werden am Feld abgelehnt (#57).
    - Ein aus der Datei gelesener und dann geleerter Wert warnt wie ein geänderter.
    - „Alles verwerfen“ fragt zuerst.
    - Der Partner-Dialog schließt nicht mehr beim Klick daneben.
    - Der Hinweis auf Dateien eines früheren Durchgangs zählt nur eigene freie Dateien außerhalb des aktuellen.
    - Der Bestätigungsdialog wartet auf die Nummernprüfung, eine fehlgeschlagene Prüfung stoppt nichts und eine Antwort für ältere Nummern löscht die Markierung neuerer nicht.
    - Die Testmail einer Rechnung prüft die Werte zuerst im Browser.
    - Eine Datei, die eine andere Welle nahm, nennt die richtige Rechnung.
    - Die Größenprüfung für Graph zählt den Hinweis in voller Länge.
    - Die Größenprüfung bei der Bestätigung von Rechnungen misst jede Rechnung mit ihren echten Werten (#63).
    - Das Feld für den Widerspruch eines einzelnen Anlasses filtert nach dem getippten Text.
    - Module geteilt (`wave-files.ts`, `invoice-entry.ts`, `invoice-test-values.ts`, `amount-input.ts`, `kickAfterConfirmation`), manuelle und Rechnungs-Bestätigung teilen das Anlegen der Welle (`insertFlowWave`).
    - Der Rückfall `lockFiles` und `freeAttachments` teilen die Bedingung der freien Dateien (`freeFilesOf`).
    - Der Bestätigungsdialog meldet das Ergebnis der Nummernprüfung.
    - Neu in #64: Die Nummernprüfung gilt nach 20 Sekunden ohne Antwort als fehlgeschlagen; der Bereich der Meldung im Dialog wird erst einen Moment nach dem Öffnen gefüllt, damit Screenreader ihn vorlesen; die Testmail einer Rechnung nennt Dateien, die nicht zu einer Rechnung passen (fremde oder zwei einer Art), statt sie „weg“ zu nennen; die Auswahl des Widerspruchs-Felds filtert über eine reine Funktion (`matchingChoices`).
  - Die Warnung von Vite über den Chunk von pdf.js (etwa 1,6 MB, lädt nur bei einer PDF): **angenommen, nicht konfiguriert**. `chunkSizeWarningLimit` gilt für alle Chunks und würde das Wachstum jedes anderen verdecken.

- **Aus Teilplan 7** (Design `2026-12-11-vereinsbote-07-datenschutz-design.md`, verbindlich für die genannten Teilpläne):
  - Teilplan 8: Die Doku-Website nutzt `packages/privacy` mit dem allgemeinen Profil `GENERIC_PROFILE` (Design, 10.4), in beiden Sprachen, und hebt die Lücken (`{ gap }`) so deutlich hervor wie die Datenschutz-Seite der App (`apps/web/src/components/privacy/privacy-document.tsx`: `<mark>` mit dem Text der Lücke, für Screenreader „Lücke:“, auch im Druck sichtbar). – **Erledigt** in Teilplan 8, PR 4 (#116, gemergt als #128: Seite `privacy/templates`).
  - Teilplan 8: Die Einrichtungsanleitung sagt, dass der Vertrag zur Auftragsverarbeitung von Vercel den Tarif Pro oder Enterprise voraussetzt, stellt die Region der Vercel Functions auf `fra1` und legt das Neon-Projekt in Frankfurt an (auch über den Vercel Marketplace; welcher Vertrag dann gilt, ist noch zu recherchieren). Das Verzeichnis im allgemeinen Profil nennt diese Regionen als Empfehlungen (Design, 10; Task 15 und 16 des Plans). – **Erledigt** in Teilplan 8, PR 3 (#115, gemergt als #127): `install/vercel` (Pro oder Enterprise, `fra1`) und `providers/database` (Neon in Frankfurt, direkt bei Neon statt über den Marketplace, mit Begründung).
  - Nacharbeit vor der Veröffentlichung (#33): Warnung beim Löschen eines Bildes der Bildersammlung, das gespeicherte Wellen noch zeigen (Design, Abschnitt 2, Nicht-Ziele).

- **Betriebsüberwachung (Wunsch des Projekts, nach Einarbeitung aller offenen Punkte):** Ein System, das sicherstellt, dass jede Instanz läuft, eingebaut und in der Doku beschrieben. Kandidaten: Better Stack (Uptime-Checks, Heartbeat für die Zeitsteuerung, Logs) und Sentry (Fehler-Tracking für Server und Browser). Rahmen: optional pro Instanz über Umgebungsvariablen, EU-Region, keine personenbezogenen Daten und keine Secrets in Events (Scrubbing wie bei `errorLabel`), Auftragsverarbeiter in der Datenschutz-Doku ergänzen, auf allen drei Plattformen (Node, Vercel, Cloudflare). Passt zu Teilplan 5 (Dashboard, `HEARTBEAT_URL`) bzw. als eigener Teilplan vor der Veröffentlichung; wird beim Schreiben dieses Teilplans im Brainstorming geklärt. – **Entschieden am 2026-11-26** (Design Teilplan 5, Entscheidung 1): Teilplan 5 bringt nur das Dashboard; Better Stack (Heartbeat) läuft über die vorhandene `HEARTBEAT_URL`, die Anleitung kommt in Teilplan 8; Sentry wird ein eigener kleiner Teilplan vor Teilplan 8 (CSP-Freigabe, Bereinigung personenbezogener Daten auf drei Plattformen, Auftragsverarbeiter).
  - **Entschieden am 2026-12-12** (Design Teilplan 7a, Entscheidungen 1 bis 5): Der Browser meldet über die eigene Instanz, die CSP bleibt unverändert (ersetzt die CSP-Freigabe aus #44); der Rauchtest der Cloudflare-Laufzeit (#45) gehört dazu; keine Source Maps in v1 (#100); Server mit `@sentry/core` allein, Browser mit einem eigenen kleinen Melder; Betriebszustände nur ins Log, geworfene Fehler an Sentry, derselbe Fehler höchstens einmal pro Stunde und Isolate. – **Erledigt** mit Teilplan 7a (PRs #101, #102, #103, Nacharbeit #104); die Anleitung zu Better Stack und Sentry folgt in Teilplan 8 (#46).
  - Teilplan 8: Die Anleitung beschreibt Sentry nach Design 7a, Abschnitt 10.4: Organisation in der EU-Region, DPA unter „Legal & Compliance“ annehmen, DSN als `SENTRY_DSN`, optional `SENTRY_ENVIRONMENT`, ein Rate-Limit auf dem DSN-Schlüssel. Die Doku-Website zeigt Sentry in den Vorlagen mit dem allgemeinen Profil (`errorMonitoring: null`). – **Erledigt** in Teilplan 8: die Anleitungen `providers/sentry` und `providers/better-stack` (PR 3, gemergt als #127), die Vorlagen mit dem allgemeinen Profil (PR 4, gemergt als #128).

## Glossar: Fachbegriff und Name im Code

Alles, was Code ist, ist englisch: Bezeichner, Dateinamen, URL-Pfade, HTML-IDs, CSS-Klassen, Cookie-Namen und Testtitel. Die Oberfläche ist zweisprachig (Deutsch als Standard, Englisch). Diese Zuordnung gilt für alle Teilpläne.

| Spec | Code |
|---|---|
| Bereich | `area` |
| Stufe Lesen / Bearbeiten / Versenden | `AccessLevel`: `read` / `edit` / `send` |
| Kontakt, Mitglied, Partner | `contact`, `member`, `partner` |
| Mitgliedsnummer, Kundennummer | `memberNumber`, `customerNumber` |
| Anlass, Auslöser, Datumsregel | `occasion`, `trigger`, `dateRule` |
| Vorlage, CD, Layout, Baustein, Platzhalter | `template`, `brand`, `layout`, `block`, `placeholder` |
| Absender, Anbindung | `sender`, `transport` |
| Postausgang, Versandwelle | `outbox`, `wave` |
| Widerspruch, Sperre, Rückläufer | `optOut`, `suppression`, `bounce` |
| Lauf der Zeitsteuerung | `tick` |
| Aktivitätsprotokoll, Versandprotokoll | `auditLog`, `sendLog` |
| Ersteinrichtung | `setup` |
| Zuständige | `responsibles` |
| Firma, Geschlecht | `organization`, `gender` (`female` / `male` / `diverse` / `unspecified`) |
| Gruppe, Schlagwort, Zusatzfeld | `group`, `tag`, `customField` |
| Schutzstufe Basis / geschützt | `protection`: `base` / `protected` |
| Mitglieder-Bereich, Partner-Bereich | `membersArea`, `partnersArea` |
| Zuordnung (Import), Leerwert | `mapping`, `emptyMarker` |
