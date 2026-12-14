---
title: Bilder-Speicher
description: Wo dein Vereinsbote die Logos und Bilder der Vorlagen ablegt, je Plattform.
---

Logos und Bilder der Vorlagen liegen privat im Speicher deiner Plattform. Der Vereinsbote liefert sie selbst unter `/media/<id>.<ext>` aus. Die Adresse ist der einzige Schutz: eine ID aus 22 zufälligen Zeichen, denn die Bilder stehen in Mails, und ein Postfach schickt keine Sitzung mit.

Ohne Speicher läuft der Vereinsbote auch; er lehnt dann das Hochladen mit einem Hinweis ab.

## Cloudflare: R2

Ein R2-Bucket mit der Bindung `MEDIA_BUCKET` (steht in `apps/web/wrangler.jsonc`). Leg ihn einmal an, vor dem ersten Deployment:

```sh
pnpm --filter web exec wrangler r2 bucket create vereinsbote-media --jurisdiction eu
```

Die Jurisdiktion legt Cloudflare beim Anlegen fest; `eu` hält die Bilder in der EU. Der Bucket bleibt privat: keine öffentliche Bucket-URL, keine eigene Domain.

## Vercel: Vercel Blob

1. Im Projekt unter **Storage** → **Create Storage** → **Blob**.
2. Region **`fra1`** (Frankfurt), Zugriff **Private**. Beides lässt sich nach dem Anlegen nicht mehr ändern.
3. Beim Verbinden mit dem Projekt wählst du **„Add a read-write token env var to this connection“**. Der Vereinsbote liest `BLOB_READ_WRITE_TOKEN`; ohne die Option verbindet Vercel den Store nur über OIDC, und das Hochladen bleibt aus.

Der Vereinsbote fordert bei jedem Zugriff privaten Zugriff an. Ein öffentlicher Store scheitert also, statt Bilder offenzulegen.

## Docker: ein S3-Dienst

Jeder S3-kompatible Dienst, mit den fünf Variablen `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` und `S3_SECRET_ACCESS_KEY` in `docker/.env` (alle oder keine). Den Bucket legst du vorher an. `http://` geht nur für `localhost` und `127.0.0.1`.

## Gut zu wissen

- **Hochladen:** Der Browser verkleinert ein Bild auf höchstens 1200 Pixel Breite; der Server prüft Art und Größe noch einmal (höchstens 1200 × 4000 Pixel und 2 MB).
- **Zwischenspeicher:** `/media` erlaubt Caches einen Tag. Ein gelöschtes Bild kann so bis zu einem Tag sichtbar bleiben, in schon verschickten Mails auch länger.

## Quellen

- [Data location](https://developers.cloudflare.com/r2/reference/data-location/) (Cloudflare R2 Docs, Jurisdictional Restrictions), gelesen am 2026-12-12
- [Vercel Blob](https://vercel.com/docs/vercel-blob) (Vercel Docs), gelesen am 2026-12-14
- [Private storage](https://vercel.com/docs/vercel-blob/private-storage) (Vercel Docs), gelesen am 2026-12-14
