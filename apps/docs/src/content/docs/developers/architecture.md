---
title: Architektur
description: Wie der Vereinsbote aufgebaut ist – Monorepo, Stack, drei Plattformen und eine Tür pro Sache.
---

Der Vereinsbote ist eine Web-App, mit der ein Verein seinen Mitgliedern und Partnern E-Mails schickt. Eine Instanz gehört genau einem Verein. Diese Seite gibt den Überblick; die verbindlichen Regeln für den Code stehen in [`AGENTS.md`](https://github.com/mheob/vereinsbote/blob/main/AGENTS.md) und den Dateien unter [`docs/agents/`](https://github.com/mheob/vereinsbote/tree/main/docs/agents).

## Das Monorepo

Ein pnpm-Workspace mit drei Teilen:

- `apps/web`: die App. TanStack Start mit React, React Aria Components und Tailwind v4, Drizzle für PostgreSQL, Better Auth für die Anmeldung per Link oder mit Microsoft, zod für jede Eingabe.
- `apps/docs`: diese Website. Astro mit Starlight, statisch, auf Deutsch unter `/` und auf Englisch unter `/en/`.
- `packages/privacy`: die Datenschutz-Vorlagen (Verzeichnis der Verarbeitungstätigkeiten, Auftragsverarbeiter, bekannte Grenzen) für die App und diese Website. Reines TypeScript ohne Laufzeit-Abhängigkeiten und ohne Build-Schritt.

Das einzige Werkzeug ist Vite+ (`vp`): formatieren, linten, Typen prüfen, testen und bauen. Jede externe Abhängigkeit steht im pnpm-Catalog, immer in der neuesten stabilen Version.

## Drei Plattformen

Dieselbe App läuft auf Node (mit Docker), auf Vercel und auf Cloudflare Workers; die [Installation](/install/overview/) beschreibt jede davon. Daraus folgen ein paar feste Regeln:

- Datenbank, Anmeldung und Versand entstehen je Anfrage. Auf Cloudflare darf kein Objekt mit Ein- und Ausgabe über eine Anfrage hinaus leben, und Node-Module wie `nodemailer` und `pg` gelangen nie ins Bundle für Workers.
- Arbeit nach der Antwort läuft über `platform.waitUntil`. Die Zeitsteuerung (Postausgang, Datumsregeln, Löschfristen) ist ein Cron Trigger, ein Vercel Cron oder ein Takt im Node-Server.
- Die Migrationen der Datenbank laufen beim Deployment und bleiben mit älteren Daten verträglich.
- Der Code der Mails (`apps/web/src/mail/`) läuft im Browser, auf Workers und auf Node: ohne Server-Importe und ohne Node-Module.

## Eine Tür pro Sache

Für jede heikle Aufgabe gibt es genau einen Weg durch den Code. Wer etwas davon braucht, geht durch diese Tür:

- Mails an einen Anbieter nur über einen `Transport` (`openSenderTransport`). Die Mails an Kontakte gehen über den Postausgang, und ein Eintrag mit dem Stand „unklar“ wird nie von selbst erneut gesendet; Systemmails wie Anmeldelinks gehen über `createSystemMailer`, Testmails direkt.
- HTML nur über `importHtml`, Vorlagen über `saveTemplate`, Bilder über `storeImage`, Anhänge über `storeAttachment`.
- Kontaktdaten verlassen den Server nur gefiltert durch `loadContactAccess`, nach den Stufen `read`, `edit` und `send` je Bereich.
- Zugangsdaten werden nur mit `encryptSecret` gespeichert.
- Fehler gehen nur über `reportError` und `logCondition` ins Log und, falls eingerichtet, an Sentry: ohne Meldungstext, ohne E-Mail-Adressen und ohne Secrets.

## Sicherheit und Barrierefreiheit

- Eine Content Security Policy mit Nonce und ohne `unsafe-eval`; zod läuft deshalb ohne JIT.
- Keine Passwörter und keine Selbstregistrierung: Admins laden Benutzer ein, die sich per Link oder mit Microsoft anmelden.
- Die Oberfläche folgt WCAG 2.2 AA. Jede Seite wird in den End-to-End-Tests mit axe geprüft.

Alles, was Code ist, ist englisch, auch Dateinamen und URL-Pfade. Nur sichtbarer Text wird übersetzt, in `apps/web/src/i18n/de.ts` und `en.ts`.
