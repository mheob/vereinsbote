---
title: Cloudflare
description: Den Vereinsboten aus dem Fork als Cloudflare Worker einrichten, mit Workers Builds, Neon und R2.
---

Cloudflare baut den Vereinsboten aus deinem [Fork](/install/fork/) mit Workers Builds und liefert ihn als Worker aus. Die Zeitsteuerung läuft alle 15 Minuten über einen Cron Trigger, die Bilder liegen in einem R2-Bucket.

:::caution
Die Einstellungen von Workers Builds auf dieser Seite folgen Cloudflares Doku. Am echten Deployment sind sie noch nicht geprüft ([#52](https://github.com/mheob/vereinsbote/issues/52)).
:::

## Voraussetzungen

- **Workers Paid** (ab 5 US-Dollar im Monat je Konto). Im Tarif Free bekommt jede Anfrage und jeder Cron Trigger 10 Millisekunden CPU-Zeit; ein Import oder ein Lauf der Zeitsteuerung braucht mehr. In Workers Paid sind es 30 Sekunden, bis höchstens 5 Minuten.
- **Eine PostgreSQL-Datenbank bei Neon**, am besten in AWS Europe (Frankfurt), `aws-eu-central-1`. Der Worker erreicht PostgreSQL über den WebSocket-Endpunkt von Neon. Wie du sie anlegst: [Datenbank](/providers/database/).
- Der Fork mit `release` als Standard-Branch.
- Ein Klon des Forks mit `pnpm install`, für die Befehle von Wrangler unten. Wrangler meldet sich mit `pnpm --filter web exec wrangler login` bei deinem Konto an.

## 1. Den R2-Bucket anlegen

Vor dem ersten Deployment, einmal:

```sh
pnpm --filter web exec wrangler r2 bucket create vereinsbote-media --jurisdiction eu
```

Die Jurisdiktion `eu` hält die Bilder in der EU und lässt sich nach dem Anlegen nicht mehr ändern. Der Bucket bleibt privat: keine öffentliche URL, keine eigene Domain. Mehr unter [Bilder-Speicher](/install/media-storage/).

## 2. Den Fork importieren

Leg im Dashboard einen Worker an, indem du deinen Fork als Git-Repository importierst (Workers Builds):

| Einstellung | Wert |
| --- | --- |
| Name des Workers | `vereinsbote` (muss `name` in `apps/web/wrangler.jsonc` entsprechen, sonst scheitert der Build) |
| Root directory | `apps/web` |
| Build command | leer |
| Deploy command | `pnpm run deploy:cloudflare` |

Der Deploy-Befehl baut, migriert die Datenbank und liefert dann aus. Ein Build, der scheitert, berührt die Datenbank nie. Fehlt beim ersten Build noch `DATABASE_URL`, bricht er vor den Migrationen ab und liefert nichts aus; du startest ihn nach Schritt 4 neu.

## 3. Den Build einstellen

Unter Settings → Build:

- **Build variables and secrets:**
  - `NODE_VERSION` = `26`. Workers Builds liest `.node-version` nur im Root directory, und die Datei liegt in der Wurzel des Repositories; ohne die Variable baut es mit Node 24.
  - `VP_GIT_HOOKS` = `0` (der Build braucht keine Git-Hooks).
  - `DATABASE_URL` als **Secret**, damit der Deploy-Befehl migrieren kann. Als Secret erscheint der Wert nicht im Build-Log.
- pnpm nimmt Workers Builds aus `packageManager` in der obersten `package.json` (pnpm 12).
- **Branch control:** Produktions-Branch `release`. **Wähle „Enable Preview Builds“ ab.** Eine Vorschau des Workers liefe mit den Secrets und Bindungen der Produktion, also gegen die echte Datenbank und den echten Bucket.

## 4. Die Secrets des Workers

Alle übrigen [Umgebungsvariablen](/install/environment-variables/) sind Secrets des Workers. Setz sie im Klon, je Variable einmal:

```sh
pnpm --filter web exec wrangler secret put DATABASE_URL
pnpm --filter web exec wrangler secret put APP_URL
pnpm --filter web exec wrangler secret put APP_SECRET
pnpm --filter web exec wrangler secret put CRON_SECRET
pnpm --filter web exec wrangler secret put SETUP_TOKEN
```

Dazu die freiwilligen, die du nutzt. Wrangler fragt den Wert ab; er landet nicht in der Shell-Historie.

## 5. Ausliefern

1. Starte den Build neu. Das Log zeigt den Build, `Migrations applied.` und das Deployment.
2. Verbinde deine Domain mit dem Worker. `APP_URL` muss genau diese Adresse sein.

Der Cron Trigger (`*/15 * * * *`) und die Bindung `MEDIA_BUCKET` stehen in `apps/web/wrangler.jsonc`; du stellst sie nicht im Dashboard ein.

Ohne Workers Builds lieferst du aus einem Klon aus: `vp run --filter web deploy:cloudflare`, mit `DATABASE_URL` in der Shell. Der Befehl baut, migriert und liefert dann aus; ein Build, der scheitert, berührt die Datenbank nie, und ein alter Build geht nie hinaus.

Je Aufruf des Workers schicken die Warteschlange und die Prüfung der Graph-Rückläufer höchstens 1.000 Anfragen an die Anbieter (Workers Paid erlaubt 10.000 Subrequests); der Rest geht mit dem nächsten Cron-Ereignis.

Vor dem ersten echten Einsatz geh den [Rauchtest](/install/smoke-test/) durch, dann den [ersten Start](/install/first-start/).

## Quellen

- [Pricing](https://developers.cloudflare.com/workers/platform/pricing/) (Cloudflare Workers Docs), gelesen am 2026-12-14
- [Limits](https://developers.cloudflare.com/workers/platform/limits/) (Cloudflare Workers Docs), gelesen am 2026-12-14
- [Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) (Cloudflare Workers Docs), gelesen am 2026-12-14
- [Configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) (Workers Builds), gelesen am 2026-12-14
- [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) (Workers Builds), gelesen am 2026-12-14
- [Build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) (Workers Builds), gelesen am 2026-12-14
- [Advanced setups](https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/) (Workers Builds), gelesen am 2026-12-14
- [Troubleshooting builds](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/) (Workers Builds), gelesen am 2026-12-14
- [Data location](https://developers.cloudflare.com/r2/reference/data-location/) (Cloudflare R2 Docs, Jurisdictional Restrictions), gelesen am 2026-12-12
- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), gelesen am 2026-12-12
