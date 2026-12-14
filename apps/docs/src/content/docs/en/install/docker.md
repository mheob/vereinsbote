---
title: Docker
description: Run Vereinsbote with Docker Compose on your own server.
---

With Docker Compose, Vereinsbote runs together with PostgreSQL on your own server. You do not need a fork for this: you can clone the original.

## 1. Clone and check out `release`

```sh
git clone https://github.com/mheob/vereinsbote.git
cd vereinsbote
git checkout release
```

`release` always holds the newest released version.

## 2. Create `docker/.env`

The file holds the [environment variables](/en/install/environment-variables/) from `apps/web/.env.example`, except `DATABASE_URL` (which `docker/compose.yml` sets), and additionally `POSTGRES_PASSWORD`. The password ends up in a URL, so use only characters that are safe in a URL:

```sh
openssl rand -hex 24
```

For images, also enter the `S3_*` variables there, see [Image storage](/en/install/media-storage/).

## 3. Start

```sh
docker compose -f docker/compose.yml up -d --build
curl -s localhost:3000/api/health
```

The answer is `{"ok":true}`. At startup, the server first applies the pending migrations and answers no request until then; if they fail, it exits.

## 4. A reverse proxy in front

Vereinsbote listens only on `127.0.0.1:3000`. In front of it belongs a reverse proxy that handles HTTPS, for example Caddy or nginx. `APP_URL` is the public `https://` address.

The proxy sets `X-Forwarded-For` to the client's address, with nginx for example `proxy_set_header X-Forwarded-For $remote_addr;`. Requests for sign-in links are limited per IP address; without the header, all clients share one limit.

## Good to know

- **Scheduling:** The server starts it by itself, every 15 minutes (`TICK_INTERVAL_MS`).
- **The image** contains only Node and the built app at runtime: no `node_modules`, no sources, no npm. The server runs as the user `node`, and Compose starts it with a read-only file system (only `/tmp` is writable), without capabilities and with `no-new-privileges`.
- **Database:** The server opens two pools with at most 10 connections each, one for requests, one for the scheduling. You take care of database backups yourself.
- **Updates:** `git pull` on `release`, then `docker compose -f docker/compose.yml up -d --build` again; see [Updates](/en/install/updates/).

## Without Docker

The Node build also runs without Docker, next to a PostgreSQL of your own: `vp run --filter web build:node`, then `node apps/web/dist/node/server/index.mjs` with the [environment variables](/en/install/environment-variables/) in the environment. `PORT` sets the port (default 3000). You need the reverse proxy just the same.

Before the first real use, go through the [smoke test](/en/install/smoke-test/), then the [first start](/en/install/first-start/).
