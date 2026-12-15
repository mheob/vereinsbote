---
title: Environment variables
description: All the variables you use to configure your Vereinsbote, and how to generate the secrets.
---

Everything that concerns your club lives in environment variables. The template with explanations is `apps/web/.env.example`. Vereinsbote trims and checks the values at startup (`apps/web/src/server/env.ts`); an error message names the variables, never their values.

## Generate the secrets

```sh
openssl rand -base64 32   # APP_SECRET
openssl rand -hex 32      # CRON_SECRET
openssl rand -hex 16      # SETUP_TOKEN
```

Never share these values and never put them in the repository. Where they belong is in your platform's guide: [Vercel](/en/install/vercel/), [Cloudflare](/en/install/cloudflare/), [Docker](/en/install/docker/).

## Required

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | The connection to PostgreSQL (`postgres://…`). |
| `APP_URL` | The public address, the origin only (no path, query or fragment); `https://`, `http://` only for `localhost`. |
| `APP_SECRET` | 32 bytes, Base64. Signs the sessions, secures the time windows of the sign-in links and encrypts stored credentials. |
| `CRON_SECRET` | At least 32 characters. Protects the scheduling (`/api/tick`). |

:::caution
A new `APP_SECRET` signs everyone out and makes the stored credentials of the connections and the unsubscribe links in older mails unreadable. With `APP_SECRET_PREVIOUS` and the command `secrets:rekey` you keep both (Operations → Security); without them, no sign-in link goes out until an admin enters the credentials again. Change it only if signing in with Microsoft is set up.
:::

## Optional

| Variable | Purpose |
| --- | --- |
| `SETUP_TOKEN` | Unlocks `/setup` until the first admin exists. Remove it after the [first start](/en/install/first-start/). |
| `APP_SECRET_PREVIOUS` | The old `APP_SECRET` after a change (32 bytes, Base64, never the same as `APP_SECRET`). Only the unsubscribe links in older mails open with it; the command `secrets:rekey` reads it too. See Operations → Security. |
| `MS_LOGIN_CLIENT_ID`, `MS_LOGIN_CLIENT_SECRET`, `MS_LOGIN_TENANT_ID` | Signing in with Microsoft, all three or none. The tenant is your club's tenant ID (a GUID); Vereinsbote rejects `common`, `organizations` and `consumers`. See [Microsoft Entra](/en/providers/entra/). |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Docker only: an S3 storage for images, all five or none. See [Image storage](/en/install/media-storage/). |
| `BLOB_READ_WRITE_TOKEN` | Vercel only: the read-write token of a private Blob store. See [Image storage](/en/install/media-storage/). |
| `HEARTBEAT_URL` | Called after every finished scheduling run, even if a step failed; not if the run could not start at all. This way a monitoring service notices when the scheduling stops. See [Better Stack](/en/providers/better-stack/). |
| `SENTRY_DSN` | Reports unexpected server errors to Sentry, without personal data. EU region only: `https://<key>@o<number>.ingest.de.sentry.io/<project>`. See [Sentry](/en/providers/sentry/). |
| `SENTRY_ENVIRONMENT` | The environment of the reports, only with `SENTRY_DSN`: lowercase letters, digits, `_`, `.`, `-`, up to 64 characters; default `production`. |
| `TICK_INTERVAL_MS` | Docker only: the interval between scheduling runs, default 15 minutes. |
| `PORT` | Node without Docker only: the server's port, default 3000. |
| `MIGRATE_ON_PREVIEW` | Vercel only: `1` also migrates preview deployments. Only with a separate database for Preview. |

The variables `DEV_SMTP_URL`, `DEV_NEON_WS_PROXY` and `DEV_PROVIDERS_URL` are for development only; do not set them in a real instance.
