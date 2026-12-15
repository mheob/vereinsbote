# Vereinsbote: kurzlebige Anmelde-Daten im Verzeichnis der Verarbeitungstätigkeiten (Design, #94)

Stand: 2026-12-15. Issue: #94 (Nacharbeit aus Teilplan 7, Teil von #33). Das Design ist mit dem Auftraggeber abgestimmt („Ja, so bauen“: Konstanten mit Test, Betroffenen-Zeile, geschärfte Sitzungsfrist).

## 1. Anlass

Der Eintrag für das Verzeichnis (`packages/privacy/src/record-of-processing.ts`, auf der Seite „Datenschutz“ und auf der Doku-Website) nennt Kategorien und Fristen für Kontakte, Versand- und Aktivitätsprotokoll, verwaiste Einträge und Benutzer. Er nennt nicht die kurzlebigen technischen Daten, die die App für Anmeldung und Missbrauchsschutz hält und die `server/auth/prune.ts` bei jedem Lauf der Zeitsteuerung löscht. Ein Verein, der den Eintrag abgibt, verschweigt sie damit samt ihrer Fristen.

Aus dem Code (alle Werte aus `auth.ts`, `sign-in-limits.ts`, `prune.ts`, `db/schema/auth.ts`):

| Daten | Inhalt | Frist |
| --- | --- | --- |
| Anmelde-Link (`verification`) | die eingegebene E-Mail-Adresse im Klartext, für **jede** Adresse, die jemand auf der Anmeldeseite eingibt, auch ohne Einladung (Better Auth legt den Datensatz vor jeder Prüfung an) | 15 Minuten gültig (`LOGIN_LINK_TTL_SECONDS` 900) |
| Zeitfenster (`login_link_window`) | nur ein HMAC der Adresse | 60 Sekunden (`LOGIN_LINK_WINDOW_SECONDS`) |
| Tageszähler (`login_link_days`) | nur ein HMAC der Adresse | nur der Vereinstag zählt, frühere Tage entfallen |
| Sitzung (`session`) | IP-Adresse, Browserkennung | 7 Tage (`SESSION_TTL_SECONDS` 604 800), erneuert, wenn sie nach mehr als einem Tag benutzt wird (`SESSION_REFRESH_AGE_SECONDS` 86 400) |
| Ratenbegrenzer (`rate_limit`) | IP-Adresse und Pfad | gelöscht nach 120 Sekunden ohne Anfrage (`STALE_RATE_LIMIT_MS`, zweimal das längste Fenster) |

Der Schritt `prune-auth-records` läuft bei jedem Lauf der Zeitsteuerung (Standard alle 15 Minuten, `TICK_INTERVAL_MS`), nicht täglich; der tägliche Schritt `retention` löscht die einstellbaren Fristen.

## 2. Ziele und Nicht-Ziele

Ziele:

- Der Eintrag nennt die kurzlebigen Anmelde-Daten als Datenkategorie, die Personen dahinter als Betroffene und je Art die Frist, auf Deutsch und Englisch in gleicher Struktur.
- Jede genannte Frist kommt aus dem Code: Das Paket hält sie als Konstanten, und ein Test der App vergleicht sie mit den Werten der App (wie `DEFAULT_RETENTION`).
- Die Sitzungsfrist ist genannt („7 Tage“, mit der Erneuerung), nicht mehr nur „wenn sie ablaufen“.

Nicht-Ziele:

- Keine neue Rechtsgrundlage: „Anmeldung der Benutzer der App“ und die Grundlage „Benutzer der App“ tragen den Missbrauchsschutz mit; der Verein prüft sie wie alle Vorschläge.
- Die Tabelle `account` (Microsoft-Anmeldung, Spalten für Token) ist nicht Teil dieses Issues; sie bleibt für ein eigenes Issue.
- Keine Änderung am Verhalten der App und an `prune.ts`; keine neue Variable.
- Die Texte hängen nicht vom Profil ab: Die Anmelde-Daten gibt es bei jeder Plattform und jedem Anbieter.

## 3. Ansätze

- **A. Texte von Hand mit den Zahlen darin.** Wenig Arbeit, aber eine geänderte Frist in `auth.ts` bliebe im Eintrag unbemerkt falsch.
- **B. (gewählt) Konstanten im Paket und ein Test der App, der sie mit den Werten der App vergleicht.** Das Paket bleibt ohne Importe aus der App (es läuft im Browser, auf Workers, unter Node und in Astro); der Test sitzt in der App, die beides kennt. Dasselbe Muster hat `DEFAULT_RETENTION`.
- **C. Das Paket importiert die Werte aus der App.** Bricht die Regel, dass das Paket nichts aus der App kennt.

## 4. Design

**Konstanten.** `SIGN_IN_PERIODS` in `record-of-processing.ts`, aus dem Paket exportiert: `loginLinkMinutes` 15, `loginLinkWindowSeconds` 60, `rateLimitIdleSeconds` 120, `sessionDays` 7, `sessionRefreshDays` 1. Die Texte bauen die Zahlen daraus, wie `RETENTION.months` es mit den Monaten tut.

**Datenkategorie** (neuer Eintrag nach „Benutzer“): „Technische Daten der Anmeldung und des Missbrauchsschutzes (kurzlebig)“: Datensätze der Anmelde-Links mit der E-Mail-Adresse, die jemand auf der Anmeldeseite eingegeben hat; je Adresse ein Zeitfenster und ein Tageszähler der Anmelde-Links, nur als HMAC der Adresse gespeichert, nicht im Klartext; Zähler des Ratenbegrenzers mit IP-Adresse und Pfad der Anfrage. Der Eintrag „Benutzer“ behält seine Sitzungen mit IP-Adresse und Browserkennung.

**Betroffene** (neue Zeile): Personen, die die Anmeldung der App aufrufen oder dort eine E-Mail-Adresse eingeben, auch ohne eingeladen zu sein.

**Löschfristen** (vier neue Zeilen in `RETENTION.fixed`, der Sitzungseintrag wird geschärft; jede Zeile nennt „bei ihrem nächsten Lauf“, weil die Zeitsteuerung nicht täglich, sondern bei jedem Lauf löscht):

- Datensätze der Anmelde-Links (mit der eingegebenen Adresse): 15 Minuten gültig, abgelaufene löscht die Zeitsteuerung.
- Zeitfenster der Anmelde-Links (nur als HMAC der Adresse): 60 Sekunden.
- Tageszähler der Anmelde-Links (nur als HMAC der Adresse): nur der Zähler des heutigen Vereinstags zählt, frühere Tage löscht die Zeitsteuerung.
- Zähler des Ratenbegrenzers (mit IP-Adresse und Pfad): nach 120 Sekunden ohne Anfrage.
- Sitzungen der Benutzer (mit IP-Adresse und Browserkennung): laufen 7 Tage nach der Anmeldung oder ihrer letzten Erneuerung ab (eine Sitzung erneuert sich, wenn sie nach mehr als einem Tag benutzt wird); abgelaufene löscht die Zeitsteuerung.

**Test der App.** In `server/privacy/profile.test.ts`: `SIGN_IN_PERIODS` gleicht den Konstanten von `auth.ts` (`LOGIN_LINK_TTL_SECONDS`, `SESSION_TTL_SECONDS`, `SESSION_REFRESH_AGE_SECONDS`, jetzt exportiert), `sign-in-limits.ts` (`LOGIN_LINK_WINDOW_SECONDS`) und `prune.ts` (`STALE_RATE_LIMIT_MS`, jetzt exportiert).

**Doku.** `docs/agents/privacy.md` nennt Kategorie, Betroffene, Fristen und den Test; die Doku-Website rendert den Eintrag aus dem Paket und braucht keine eigene Änderung (der Bau prüft es). Ein Changeset `web` `patch`.

## 5. Sicherheit und Grenzen

- Der Eintrag behauptet nur, was der Code tut; die Fristen prüft der Test, die Art der Daten (Klartext-Adresse im Link-Datensatz, HMAC in Fenster und Tageszähler) steht im Schema und in `docs/agents/privacy.md`.
- Ein HMAC der Adresse ist für den Verein pseudonymisiert, nicht anonym: Wer den Schlüssel (abgeleitet aus `APP_SECRET`) hat, kann eine bekannte Adresse wiederfinden. Der Text sagt „nur als HMAC der Adresse“, nicht „anonym“.
- Der Eintrag ist eine Vorlage und keine Rechtsberatung; der Verein prüft ihn.

## 6. Tests

Im Paket (`record-of-processing.test.ts`, über alle Profile und beide Sprachen): die neue Kategorie, die neue Betroffenen-Zeile, die vier Fristen mit den Zahlen der Konstanten, die geschärfte Sitzungsfrist, `SIGN_IN_PERIODS` aus dem Paket exportiert. `index.test.ts` vergleicht die Struktur beider Sprachen von selbst. In der App: der Vergleich der Konstanten.
