---
title: Docker
description: Den Vereinsboten mit Docker Compose auf einem eigenen Server betreiben.
---

Mit Docker Compose läuft der Vereinsbote zusammen mit PostgreSQL auf deinem eigenen Server. Einen Fork brauchst du dafür nicht: Du kannst das Original klonen.

## 1. Klonen und `release` auschecken

```sh
git clone https://github.com/mheob/vereinsbote.git
cd vereinsbote
git checkout release
```

In `release` liegt immer die neueste freigegebene Version.

## 2. `docker/.env` anlegen

Die Datei enthält die [Umgebungsvariablen](/install/environment-variables/) aus `apps/web/.env.example`, außer `DATABASE_URL` (das setzt `docker/compose.yml`), und zusätzlich `POSTGRES_PASSWORD`. Das Passwort landet in einer URL; nimm deshalb nur Zeichen, die in einer URL sicher sind:

```sh
openssl rand -hex 24
```

Für Bilder trägst du dort auch die `S3_*`-Variablen ein, siehe [Bilder-Speicher](/install/media-storage/).

## 3. Starten

```sh
docker compose -f docker/compose.yml up -d --build
curl -s localhost:3000/api/health
```

Die Antwort ist `{"ok":true}`. Beim Start spielt der Server zuerst die offenen Migrationen ein und beantwortet bis dahin keine Anfrage; scheitern sie, beendet er sich.

## 4. Davor ein Reverse Proxy

Der Vereinsbote lauscht nur auf `127.0.0.1:3000`. Davor gehört ein Reverse Proxy, der HTTPS übernimmt, zum Beispiel Caddy oder nginx. `APP_URL` ist die öffentliche `https://`-Adresse.

Der Proxy setzt `X-Forwarded-For` auf die Adresse des Clients, bei nginx etwa `proxy_set_header X-Forwarded-For $remote_addr;`. Anfragen nach Anmelde-Links sind je IP-Adresse begrenzt; ohne den Header teilen sich alle Clients eine Grenze.

## Gut zu wissen

- **Zeitsteuerung:** Der Server startet sie selbst, alle 15 Minuten (`TICK_INTERVAL_MS`).
- **Das Image** enthält zur Laufzeit nur Node und die gebaute App: keine `node_modules`, keine Quellen, kein npm. Der Server läuft als Benutzer `node`, Compose startet ihn mit schreibgeschütztem Dateisystem (nur `/tmp` ist beschreibbar), ohne Capabilities und mit `no-new-privileges`.
- **Datenbank:** Der Server öffnet zwei Pools mit je höchstens 10 Verbindungen, einen für die Anfragen, einen für die Zeitsteuerung. Um Sicherungen der Datenbank kümmerst du dich selbst.
- **Updates:** `git pull` auf `release`, dann wieder `docker compose -f docker/compose.yml up -d --build`; siehe [Updates](/install/updates/).

## Ohne Docker

Der Build für Node läuft auch ohne Docker, neben einem eigenen PostgreSQL: `vp run --filter web build:node`, dann `node apps/web/dist/node/server/index.mjs` mit den [Umgebungsvariablen](/install/environment-variables/) in der Umgebung. `PORT` legt den Port fest (Standard 3000). Den Reverse Proxy brauchst du genauso.

Vor dem ersten echten Einsatz geh den [Rauchtest](/install/smoke-test/) durch, dann den [ersten Start](/install/first-start/).
