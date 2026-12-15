---
title: Umgebungsvariablen
description: Alle Variablen, mit denen du deinen Vereinsboten einstellst, und wie du die Geheimnisse erzeugst.
---

Alles, was deinen Verein betrifft, steht in Umgebungsvariablen. Die Vorlage mit Erklärungen ist `apps/web/.env.example`. Der Vereinsbote kürzt und prüft die Werte beim Start (`apps/web/src/server/env.ts`); eine Fehlermeldung nennt die Variablen, nie ihre Werte.

## Die Geheimnisse erzeugen

```sh
openssl rand -base64 32   # APP_SECRET
openssl rand -hex 32      # CRON_SECRET
openssl rand -hex 16      # SETUP_TOKEN
```

Gib diese Werte nie weiter und leg sie nie ins Repository. Wo sie hingehören, steht in der Anleitung deiner Plattform: [Vercel](/install/vercel/), [Cloudflare](/install/cloudflare/), [Docker](/install/docker/).

## Pflicht

| Variable | Wofür |
| --- | --- |
| `DATABASE_URL` | Die Verbindung zu PostgreSQL (`postgres://…`). |
| `APP_URL` | Die öffentliche Adresse, nur der Ursprung (ohne Pfad, Abfrage oder Fragment); `https://`, `http://` nur für `localhost`. |
| `APP_SECRET` | 32 Byte, Base64. Signiert die Sitzungen, sichert die Zeitfenster der Anmelde-Links und verschlüsselt gespeicherte Zugangsdaten. |
| `CRON_SECRET` | Mindestens 32 Zeichen. Schützt die Zeitsteuerung (`/api/tick`). |

:::caution
Ein neues `APP_SECRET` meldet alle ab und macht die gespeicherten Zugangsdaten der Anbindungen und die Abmeldelinks in älteren Mails unlesbar. Mit `APP_SECRET_PREVIOUS` und dem Befehl `secrets:rekey` behältst du beides (Betrieb → Sicherheit); ohne sie geht kein Anmelde-Link mehr hinaus, bis ein Admin die Zugangsdaten neu eingibt. Wechsle es nur, wenn die Anmeldung mit Microsoft eingerichtet ist.
:::

## Freiwillig

| Variable | Wofür |
| --- | --- |
| `SETUP_TOKEN` | Schaltet `/setup` frei, bis es den ersten Admin gibt. Nach dem [ersten Start](/install/first-start/) entfernen. |
| `APP_SECRET_PREVIOUS` | Das bisherige `APP_SECRET` nach einem Wechsel (32 Byte, Base64, nie gleich `APP_SECRET`). Mit ihm öffnen nur die Abmeldelinks in älteren Mails; der Befehl `secrets:rekey` liest es auch. Siehe Betrieb → Sicherheit. |
| `MS_LOGIN_CLIENT_ID`, `MS_LOGIN_CLIENT_SECRET`, `MS_LOGIN_TENANT_ID` | Anmeldung mit Microsoft, alle drei oder keine. Der Tenant ist die Tenant-ID deines Vereins (eine GUID); `common`, `organizations` und `consumers` lehnt der Vereinsbote ab. Siehe [Microsoft Entra](/providers/entra/). |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Nur Docker: ein S3-Speicher für Bilder, alle fünf oder keine. Siehe [Bilder-Speicher](/install/media-storage/). |
| `BLOB_READ_WRITE_TOKEN` | Nur Vercel: das Read-Write-Token eines privaten Blob-Stores. Siehe [Bilder-Speicher](/install/media-storage/). |
| `HEARTBEAT_URL` | Wird nach jedem abgeschlossenen Lauf der Zeitsteuerung aufgerufen, auch wenn ein Schritt scheiterte; nicht, wenn der Lauf gar nicht starten konnte. So merkt ein Überwachungsdienst, wenn die Zeitsteuerung stehen bleibt. Siehe [Better Stack](/providers/better-stack/). |
| `SENTRY_DSN` | Meldet unerwartete Fehler des Servers an Sentry, ohne personenbezogene Daten. Nur die EU-Region: `https://<key>@o<number>.ingest.de.sentry.io/<project>`. Siehe [Sentry](/providers/sentry/). |
| `SENTRY_ENVIRONMENT` | Die Umgebung der Meldungen, nur mit `SENTRY_DSN`: Kleinbuchstaben, Ziffern, `_`, `.`, `-`, bis 64 Zeichen; Standard `production`. |
| `TICK_INTERVAL_MS` | Nur Docker: der Abstand der Läufe der Zeitsteuerung, Standard 15 Minuten. |
| `PORT` | Nur Node ohne Docker: der Port des Servers, Standard 3000. |
| `MIGRATE_ON_PREVIEW` | Nur Vercel: `1` migriert auch Vorschau-Deployments. Nur mit einer eigenen Datenbank für Preview. |

Die Variablen `DEV_SMTP_URL`, `DEV_NEON_WS_PROXY` und `DEV_PROVIDERS_URL` sind nur für die Entwicklung; in einer echten Instanz setzt du sie nicht.
