---
title: Datenbank
description: Die PostgreSQL-Datenbank deines Vereinsboten, bei Neon in Frankfurt oder mit Docker auf deinem Server.
---

Der Vereinsbote speichert alles in PostgreSQL. Auf Vercel und Cloudflare ist das ein Projekt bei Neon, mit Docker der PostgreSQL-Container aus `docker/compose.yml`.

## Neon (Vercel und Cloudflare)

### Das Projekt anlegen

Leg das Projekt direkt bei Neon an, auf [neon.com](https://neon.com), nicht über den Vercel Marketplace (Gründe unten).

1. Beim Anlegen die Region **AWS Europe (Frankfurt)** wählen, `aws-eu-central-1`. Die Region lässt sich danach nicht mehr ändern; ein Umzug heißt neues Projekt und Migration der Daten ([Regions](https://neon.com/docs/introduction/regions)).
2. Über **Connect** öffnet sich der Dialog „Connect to your branch“. Er zeigt von Haus aus die Verbindung über den Pool (der Host endet auf `-pooler`); Neon empfiehlt sie für Web- und Serverless-Apps ([Connect](https://neon.com/docs/connect/connect-from-any-app), [Connection pooling](https://neon.com/docs/connect/connection-pooling)).
3. Diese Adresse ist `DATABASE_URL` (siehe [Umgebungsvariablen](/install/environment-variables/)). Behandle sie wie ein Passwort.

:::caution
Am echten Deployment ist die Verbindung über den Pool noch nicht geprüft ([#52](https://github.com/mheob/vereinsbote/issues/52)). Die Migrationen laufen in einer einzigen Transaktion mit einer Sperre, die nur so lange gilt; das verträgt sich mit dem Pool im Transaktionsmodus.
:::

### Tarif Free

- 1 GB Speicher je Projekt und 100 CU-Stunden Rechenzeit im Abrechnungszeitraum ([Pricing](https://neon.com/pricing)). Ist die Rechenzeit aufgebraucht, hält Neon das Projekt bis zum nächsten Zeitraum an.
- Nach 5 Minuten ohne Anfrage schläft die Datenbank und wacht mit der nächsten in der Regel binnen einiger hundert Millisekunden auf. Die Zeitsteuerung weckt sie alle 15 Minuten; so läuft sie mindestens ein Drittel der Zeit, und das zählt zur Rechenzeit. Behalte den Verbrauch in Neons Konsole im Blick.
- Zurückspringen kannst du im Tarif Free höchstens 6 Stunden ([History window](https://neon.com/docs/postgres/backup-restore/history-window)). Für Sicherungen, die länger halten, sorgst du selbst, etwa mit `pg_dump` über die direkte Verbindung (im Dialog „Connect“ den Pool ausschalten).

### Vorschauen mit eigener Datenbank

Ein Branch bei Neon ist eine Kopie der Daten, die nur Änderungen speichert ([Branching](https://neon.com/docs/introduction/branching)). Er eignet sich als Datenbank für Vorschauen auf Vercel, siehe [Vercel](/install/vercel/) und den [Rauchtest](/install/smoke-test/). Eine Vorschau sollte nie die Datenbank der Produktion bekommen.

### Warum nicht über den Vercel Marketplace

Vercel bietet Neon auch als Integration an. Legt Vercel das Projekt an („Vercel-Managed“), rechnet Vercel ab ([Vercel overview](https://neon.com/docs/guides/vercel-overview)), und:

- Keine der Seiten von Neon und Vercel sagt, welcher Vertrag zur Auftragsverarbeitung dann gilt, der von Vercel oder der von Neon.
- Ob die Region Frankfurt zur Wahl steht, sagen sie auch nicht.
- Ein solches Projekt lässt sich nicht aus Vercel herauslösen, nur kopieren. Wer die Integration entfernt, löscht alle ihre Projekte mitsamt den Daten ([Vercel-Managed Integration](https://neon.com/docs/guides/vercel-managed-integration)).

Ein Projekt, das du bei Neon anlegst, bleibt bei Neon: mit Neons Vertrag, in der Region, die du gewählt hast. Du trägst `DATABASE_URL` dann selbst in Vercel ein. Die Integration „Neon-Managed“ verbindet dagegen ein bestehendes Neon-Projekt mit Vercel, und die Abrechnung bleibt bei Neon ([Neon-Managed Integration](https://neon.com/docs/guides/neon-managed-vercel-integration)); der Vereinsbote braucht sie nicht.

## Docker

`docker/compose.yml` startet PostgreSQL neben dem Vereinsboten; die Daten liegen in einem Volume auf deinem Server. Das Passwort ist `POSTGRES_PASSWORD` aus `docker/.env` (siehe [Docker](/install/docker/)). Die Datenbank ist von außen nicht erreichbar.

Um die Sicherungen kümmerst du dich selbst, etwa mit `pg_dump` aus dem Container, und bewahrst sie außerhalb des Servers auf.

## Quellen

- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), gelesen am 2026-12-14
- [Connect from any application](https://neon.com/docs/connect/connect-from-any-app) und [Connection pooling](https://neon.com/docs/connect/connection-pooling) (Neon Docs), gelesen am 2026-12-14
- [Pricing](https://neon.com/pricing) (Neon), gelesen am 2026-12-14
- [History window](https://neon.com/docs/postgres/backup-restore/history-window) (Neon Docs), gelesen am 2026-12-14
- [Branching](https://neon.com/docs/introduction/branching) (Neon Docs), gelesen am 2026-12-14
- [Neon and Vercel overview](https://neon.com/docs/guides/vercel-overview), [Vercel-Managed Integration](https://neon.com/docs/guides/vercel-managed-integration) und [Neon-Managed Integration](https://neon.com/docs/guides/neon-managed-vercel-integration) (Neon Docs), gelesen am 2026-12-14
- [Neon](https://vercel.com/marketplace/neon) (Vercel Marketplace), gelesen am 2026-12-14
