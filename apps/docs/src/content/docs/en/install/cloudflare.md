---
title: Cloudflare
description: Set up Vereinsbote from the fork as a Cloudflare Worker, with Workers Builds, Neon and R2.
---

Cloudflare builds Vereinsbote from your [fork](/en/install/fork/) with Workers Builds and serves it as a worker. The scheduling runs every 15 minutes through a Cron Trigger, and the images live in an R2 bucket.

:::caution
The Workers Builds settings on this page follow Cloudflare's docs. They have not yet been checked against a real deployment ([#52](https://github.com/mheob/vereinsbote/issues/52)).
:::

## Requirements

- **Workers Paid** (from 5 US dollars a month per account). On the Free plan, every request and every Cron Trigger gets 10 milliseconds of CPU time; an import or a scheduling run needs more. On Workers Paid, it is 30 seconds, up to 5 minutes at most.
- **A PostgreSQL database at Neon**, best in AWS Europe (Frankfurt), `aws-eu-central-1`. The worker reaches PostgreSQL through Neon's WebSocket endpoint. How to create it: [Database](/en/providers/database/).
- The fork with `release` as the default branch.
- A clone of the fork with `pnpm install`, for the Wrangler commands below. Wrangler signs in to your account with `pnpm --filter web exec wrangler login`.

## 1. Create the R2 bucket

Before the first deployment, once:

```sh
pnpm --filter web exec wrangler r2 bucket create vereinsbote-media --jurisdiction eu
```

The `eu` jurisdiction keeps the images in the EU and cannot be changed after the bucket is created. The bucket stays private: no public URL, no custom domain. More under [Image storage](/en/install/media-storage/).

## 2. Import the fork

In the dashboard, create a worker by importing your fork as a Git repository (Workers Builds):

| Setting | Value |
| --- | --- |
| Name of the worker | `vereinsbote` (must match `name` in `apps/web/wrangler.jsonc`, or the build fails) |
| Root directory | `apps/web` |
| Build command | empty |
| Deploy command | `pnpm run deploy:cloudflare` |

The deploy command builds, migrates the database and then deploys. A build that fails never touches the database. If `DATABASE_URL` is still missing at the first build, it stops before the migrations and deploys nothing; you restart it after step 4.

## 3. Configure the build

Under Settings → Build:

- **Build variables and secrets:**
  - `NODE_VERSION` = `26`. Workers Builds reads `.node-version` only in the root directory, and the file lives at the root of the repository; without the variable, it builds with Node 24.
  - `VP_GIT_HOOKS` = `0` (the build does not need Git hooks).
  - `DATABASE_URL` as a **secret**, so that the deploy command can migrate. As a secret, the value does not appear in the build log.
- Workers Builds takes pnpm from `packageManager` in the top-level `package.json` (pnpm 12).
- **Branch control:** production branch `release`. **Clear "Enable Preview Builds".** A preview of the worker would run with the secrets and bindings of production, so against the real database and the real bucket.

## 4. The worker's secrets

All other [environment variables](/en/install/environment-variables/) are secrets of the worker. Set them in the clone, once per variable:

```sh
pnpm --filter web exec wrangler secret put DATABASE_URL
pnpm --filter web exec wrangler secret put APP_URL
pnpm --filter web exec wrangler secret put APP_SECRET
pnpm --filter web exec wrangler secret put CRON_SECRET
pnpm --filter web exec wrangler secret put SETUP_TOKEN
```

Add the optional ones you use. Wrangler asks for the value; it does not end up in your shell history.

## 5. Deploy

1. Restart the build. The log shows the build, `Migrations applied.` and the deployment.
2. Connect your domain to the worker. `APP_URL` must be exactly this address.

The Cron Trigger (`*/15 * * * *`) and the `MEDIA_BUCKET` binding are in `apps/web/wrangler.jsonc`; you do not set them in the dashboard.

Without Workers Builds, you deploy from a clone: `vp run --filter web deploy:cloudflare`, with `DATABASE_URL` in the shell. The command builds, migrates and then deploys; a build that fails never touches the database, and an old build never goes out.

Per Worker invocation, the outbox and the Graph bounce check send at most 1,000 requests to the providers (Workers Paid allows 10,000 subrequests); the rest goes with the next cron event.

Before the first real use, go through the [smoke test](/en/install/smoke-test/), then the [first start](/en/install/first-start/).

## Sources

- [Pricing](https://developers.cloudflare.com/workers/platform/pricing/) (Cloudflare Workers Docs), read on 2026-12-14
- [Limits](https://developers.cloudflare.com/workers/platform/limits/) (Cloudflare Workers Docs), read on 2026-12-14
- [Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) (Cloudflare Workers Docs), read on 2026-12-14
- [Configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) (Workers Builds), read on 2026-12-14
- [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) (Workers Builds), read on 2026-12-14
- [Build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) (Workers Builds), read on 2026-12-14
- [Advanced setups](https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/) (Workers Builds), read on 2026-12-14
- [Troubleshooting builds](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/) (Workers Builds), read on 2026-12-14
- [Data location](https://developers.cloudflare.com/r2/reference/data-location/) (Cloudflare R2 Docs, Jurisdictional Restrictions), read on 2026-12-12
- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), read on 2026-12-12
