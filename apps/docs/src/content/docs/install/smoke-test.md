---
title: Rauchtest
description: Was du vor dem ersten Deployment in die Produktion prüfst, auf Vercel und auf Cloudflare.
---

Bevor die Ehrenamtlichen den Vereinsboten nutzen, prüfst du einmal, dass alles läuft. Auf Vercel erst an einem Vorschau-Deployment mit eigener Datenbank, auf Cloudflare am Worker selbst.

## Vercel: erst eine Vorschau

Vorschauen stehen meist hinter Vercels Deployment Protection (Settings → Deployment Protection; die empfohlene Stufe „Standard Protection“ schützt alle Domains außer denen der Produktion). Ein einfaches `curl` bekommt dann Vercels Anmeldeseite. Leg für die Prüfungen in den Einstellungen zu Deployment Protection ein Secret „Protection Bypass for Automation“ an und schick es als Header `x-vercel-protection-bypass` mit, oder schalte den Schutz für die Dauer des Tests ab und danach wieder an. Im Browser genügt es, bei Vercel angemeldet zu sein.

1. Die Variablen aus `apps/web/.env.example` für **Preview**, mit der `DATABASE_URL` einer eigenen Datenbank (etwa einem Branch bei Neon) und `MIGRATE_ON_PREVIEW=1`.
2. Liefere einen Branch als Vorschau aus. Das Build-Log zeigt `pnpm v12`, den Build und `Migrations applied.`
3. Auf der Adresse der Vorschau:
   - `/api/health` antwortet `{"ok":true}`.
   - `/setup` legt den ersten Admin an; `/admin/users` und `/admin/areas` laden.
   - Eine Einladung und eine geänderte Stufe werden gespeichert.
   - Abmelden klappt; abgemeldet leitet `/admin/users` auf `/login` um.
   - Eine unbekannte Adresse zeigt die Seite „nicht gefunden“.
4. Die Zeitsteuerung so aufrufen, wie Vercel Cron es tut:

   ```sh
   curl -s -H "Authorization: Bearer $CRON_SECRET" \
     -H "x-vercel-protection-bypass: $VERCEL_BYPASS" https://<vorschau>/api/tick
   ```

   Die Antwort ist der Bericht eines abgeschlossenen Laufs. Das Log der Function zeigt keine Warnung `no waitUntil`.

5. Die Kopfzeilen einer Seite (`X-Frame-Options: DENY` und eine `Content-Security-Policy` mit Nonce) und einer Datei unter `/assets/` (`X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`).
6. Dann mit den Variablen der Produktion (ohne `MIGRATE_ON_PREVIEW`) in die Produktion bringen. Das baut neu: Auch dieses Build-Log zeigt `Migrations applied.`, nicht `Migrations skipped` und keinen Fehler `Migrations not run`. Unter Settings → Cron Jobs steht `/api/tick`.

## Cloudflare

1. Alle Secrets gesetzt; `DATABASE_URL` zeigt auf eine Datenbank bei Neon.
2. Der Build zeigt den Build, `Migrations applied.` und das Deployment.
3. Auf der Adresse des Workers dieselben Prüfungen wie bei Vercel: Health, Einrichtung, die Admin-Seiten, Abmelden, die Umleitung von `/admin/users`, die Seite „nicht gefunden“ und die Kopfzeilen einer Seite und einer Datei unter `/assets/`.
4. Löse den Cron Trigger einmal im Dashboard aus (beim Worker unter Triggers → Cron). Danach zeigt `wrangler tail` kein `scheduled tick failed` und keine Warnung `no waitUntil`, und auf der Startseite steht unter „Betrieb“ ein frischer letzter Lauf.

## Docker

Nach `docker compose -f docker/compose.yml up -d --build`: dieselben Prüfungen über die Adresse des Reverse Proxys. Die Zeitsteuerung startet der Server selbst; ob sie läuft, zeigt die Startseite der Admins unter „Betrieb“.

## Quellen

- [Deployment Protection](https://vercel.com/docs/deployment-protection) (Vercel Docs), gelesen am 2026-12-14
- [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) (Vercel Docs), gelesen am 2026-12-14
