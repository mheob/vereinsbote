---
title: Database
description: The PostgreSQL database of your Vereinsbote, at Neon in Frankfurt or with Docker on your server.
---

Vereinsbote stores everything in PostgreSQL. On Vercel and Cloudflare, that is a project at Neon; with Docker, it is the PostgreSQL container from `docker/compose.yml`.

## Neon (Vercel and Cloudflare)

### Create the project

Create the project directly at Neon, on [neon.com](https://neon.com), not through the Vercel Marketplace (reasons below).

1. When you create it, choose the region **AWS Europe (Frankfurt)**, `aws-eu-central-1`. You cannot change the region afterward; moving means a new project and a migration of the data ([Regions](https://neon.com/docs/introduction/regions)).
2. **Connect** opens the dialog "Connect to your branch". By default, it shows the connection through the pool (the host ends in `-pooler`); Neon recommends it for web and serverless apps ([Connect](https://neon.com/docs/connect/connect-from-any-app), [Connection pooling](https://neon.com/docs/connect/connection-pooling)).
3. This address is `DATABASE_URL` (see [Environment variables](/en/install/environment-variables/)). Treat it like a password.

:::caution
The connection through the pool has not been tested on a real deployment yet ([#52](https://github.com/mheob/vereinsbote/issues/52)). The migrations run in a single transaction with a lock that lasts only that long; that works with the pool in transaction mode.
:::

### The Free plan

- 1 GB of storage per project and 100 CU-hours of compute in the billing period ([Pricing](https://neon.com/pricing)). When the compute is used up, Neon suspends the project until the next period.
- After 5 minutes without a request, the database sleeps and wakes up with the next one, usually within a few hundred milliseconds. The scheduler wakes it every 15 minutes; that way it runs at least a third of the time, and that counts toward compute. Keep an eye on the usage in Neon's console.
- On the Free plan, you can restore at most 6 hours back ([History window](https://neon.com/docs/postgres/backup-restore/history-window)). You take care of backups that last longer yourself, for example with `pg_dump` over the direct connection (turn off the pool in the "Connect" dialog).

### Previews with their own database

A branch at Neon is a copy of the data that stores only changes ([Branching](https://neon.com/docs/introduction/branching)). It works as a database for previews on Vercel, see [Vercel](/en/install/vercel/) and the [smoke test](/en/install/smoke-test/). A preview should never get the production database.

### Why not through the Vercel Marketplace

Vercel also offers Neon as an integration. If Vercel creates the project ("Vercel-Managed"), Vercel bills it ([Vercel overview](https://neon.com/docs/guides/vercel-overview)), and:

- None of the pages from Neon and Vercel says which data processing agreement then applies, the one from Vercel or the one from Neon.
- They do not say either whether the Frankfurt region is available.
- Such a project cannot be detached from Vercel, only copied. If you remove the integration, you delete all its projects along with the data ([Vercel-Managed Integration](https://neon.com/docs/guides/vercel-managed-integration)).

A project you create at Neon stays at Neon: with Neon's agreement, in the region you chose. You then enter `DATABASE_URL` in Vercel yourself. The "Neon-Managed" integration, by contrast, links an existing Neon project to Vercel and keeps billing at Neon ([Neon-Managed Integration](https://neon.com/docs/guides/neon-managed-vercel-integration)); Vereinsbote does not need it.

## Docker

`docker/compose.yml` starts PostgreSQL next to Vereinsbote; the data is in a volume on your server. The password is `POSTGRES_PASSWORD` from `docker/.env` (see [Docker](/en/install/docker/)). The database cannot be reached from outside.

You take care of backups yourself, for example with `pg_dump` from the container, and keep them outside the server.

## Sources

- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), read on 2026-12-14
- [Connect from any application](https://neon.com/docs/connect/connect-from-any-app) and [Connection pooling](https://neon.com/docs/connect/connection-pooling) (Neon Docs), read on 2026-12-14
- [Pricing](https://neon.com/pricing) (Neon), read on 2026-12-14
- [History window](https://neon.com/docs/postgres/backup-restore/history-window) (Neon Docs), read on 2026-12-14
- [Branching](https://neon.com/docs/introduction/branching) (Neon Docs), read on 2026-12-14
- [Neon and Vercel overview](https://neon.com/docs/guides/vercel-overview), [Vercel-Managed Integration](https://neon.com/docs/guides/vercel-managed-integration) and [Neon-Managed Integration](https://neon.com/docs/guides/neon-managed-vercel-integration) (Neon Docs), read on 2026-12-14
- [Neon](https://vercel.com/marketplace/neon) (Vercel Marketplace), read on 2026-12-14
