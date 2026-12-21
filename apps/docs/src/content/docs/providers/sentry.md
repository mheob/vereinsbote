---
title: Sentry
description: Unerwartete Fehler deines Vereinsboten an Sentry melden, in der EU-Region und ohne personenbezogene Daten.
---

Mit `SENTRY_DSN` meldet der Vereinsbote unerwartete Fehler an Sentry: eine Server-Funktion, ein Schritt der Zeitsteuerung, ein Versand oder ein Webhook, der scheitert, eine Seite, die der Server nicht rendern kann, eine Anfrage an den Server, die unerwartet scheitert, eine Migration, die beim Start scheitert, und Fehler im Browser. Das ist freiwillig. Ohne DSN stehen die Fehler nur im Log.

## Was Sentry bekommt

- Eine Meldung enthält die Art des Fehlers (etwa `TypeError`), seinen Code, die Stelle im Code (Datei, Funktion, Zeile), die Quelle, die Plattform, die Version des Vereinsboten und die Umgebung (`SENTRY_ENVIRONMENT`).
- Nie die Nachricht des Fehlers, keine Anfrage (Adresse, Kopfzeilen, Cookies, Inhalt), keinen Benutzer, keine E-Mail-Adresse und keine anderen Daten einer Person.
- Sentry sieht die IP-Adresse des Servers. Fehler im Browser schickt der Browser an deinen Vereinsboten, nicht an Sentry; der Browser enthält keinen Code von Sentry und kennt die DSN nicht.
- Bekannte Zustände, die schon die Startseite oder eine Warn-Mail zeigt (eine gestörte Anbindung, ein abgelehnter Webhook), meldet er nicht.
- Derselbe Fehler geht höchstens einmal in der Stunde hinaus, insgesamt höchstens 30 Meldungen in der Minute für den Server und 30 für den Browser.

## 1. Die Organisation in der EU anlegen

Leg die Organisation mit der Datenregion **European Union (EU)** an; die Daten liegen dann in Frankfurt. Die Region lässt sich später nicht mehr ändern, nur mit einer neuen Organisation ([Data storage location](https://docs.sentry.io/organization/data-storage-location/)).

Auch in der EU-Region speichert Sentry einige Daten in den USA, darunter die DSN-Schlüssel. Die Fehlermeldungen selbst bleiben in der gewählten Region.

Der Tarif **Developer** ist kostenlos: ein Benutzer, 5.000 Fehler, 30 Tage Aufbewahrung ([Pricing](https://sentry.io/pricing/)).

## 2. Den Vertrag zur Auftragsverarbeitung abschließen

Sentrys DPA gilt, sobald ihm jemand für die Organisation zustimmt. Wie das geht, beschreibt Sentry auf der Seite des DPA ([DPA](https://sentry.io/legal/dpa/)).

## 3. Das Projekt und die DSN

1. Ein Projekt anlegen, etwa „vereinsbote“.
2. Die DSN steht in den Einstellungen des Projekts unter **Client Keys (DSN)** ([DSN](https://docs.sentry.io/concepts/key-terms/dsn-explainer/)).
3. Als `SENTRY_DSN` eintragen (siehe [Umgebungsvariablen](/install/environment-variables/)) und neu ausliefern. Der Vereinsbote nimmt nur DSNs der EU-Region an:

   ```text
   https://<key>@o<number>.ingest.de.sentry.io/<project>
   ```

4. Freiwillig `SENTRY_ENVIRONMENT`, etwa `staging` für eine Testinstanz; Standard ist `production`.

Die DSN steht nie in einem Log und nie auf einer Seite. Die Datenschutzseite des Vereinsboten führt Sentry als Auftragsverarbeiter, sobald die DSN gesetzt ist.

## Mengen begrenzen

Sentry kann je DSN-Schlüssel eine Höchstmenge an Fehlern festlegen (**Client Keys (DSN)** → **Configure**), aber nur in den Tarifen Business und Enterprise ([Rate limiting](https://docs.sentry.io/pricing/quotas/manage-event-stream-guide/)). Im Tarif Developer begrenzt nur der Vereinsbote selbst, wie oben beschrieben.

## Quellen

- [Data storage location](https://docs.sentry.io/organization/data-storage-location/) (Sentry Docs), gelesen am 2026-12-14
- [Data Processing Addendum](https://sentry.io/legal/dpa/) (Sentry), gelesen am 2026-12-14
- [DSN explainer](https://docs.sentry.io/concepts/key-terms/dsn-explainer/) (Sentry Docs), gelesen am 2026-12-14
- [Manage your event stream](https://docs.sentry.io/pricing/quotas/manage-event-stream-guide/) (Sentry Docs, Rate limiting), gelesen am 2026-12-14
- [Pricing](https://sentry.io/pricing/) (Sentry), gelesen am 2026-12-14
