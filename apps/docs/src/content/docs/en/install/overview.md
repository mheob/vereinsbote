---
title: Overview
description: What you need for your own Vereinsbote and which platform fits your club.
---

Every club runs its own Vereinsbote: one instance, one database, one address. This guide takes you from the fork to the first sign-in.

:::note
The `release` branch you install from comes into being with the first release, 1.0.0. Until then there is no released version to install.
:::

## What you need

- **A GitHub account** for the fork. For Docker, the fork is optional.
- **A PostgreSQL database.** For Vercel and Cloudflare, Vereinsbote recommends a project at Neon in Frankfurt (AWS Europe, `aws-eu-central-1`); Docker Compose brings its own PostgreSQL (see [Database](/en/providers/database/)).
- **A mail provider** for sending: a mailbox in Microsoft 365 (through Microsoft Graph) or an account at Resend. Without one, Vereinsbote sends nothing, not even sign-in links.
- **An address** with HTTPS where the volunteers open Vereinsbote, for example `https://post.example.org`.

## Which platform?

| Platform | Fits if … | Costs and requirements |
| --- | --- | --- |
| [Vercel](/en/install/vercel/) | you do not want to run anything yourself | Pro or Enterprise plan (data processing agreement, scheduling every 15 minutes), Neon, Vercel Blob for images |
| [Cloudflare](/en/install/cloudflare/) | you do not want to run anything yourself and want it cheap | Workers Paid, Neon, R2 for images |
| [Docker](/en/install/docker/) | you have your own server | a server with Docker, a reverse proxy with HTTPS, backups in your own hands |

All three ways deliver the same Vereinsbote. The database migrations run by themselves on every deployment, before the new version answers requests.

## The steps

1. [Create the fork](/en/install/fork/) (for Vercel and Cloudflare).
2. Set up the platform: [Vercel](/en/install/vercel/), [Cloudflare](/en/install/cloudflare/) or [Docker](/en/install/docker/), with the [environment variables](/en/install/environment-variables/) and the [image storage](/en/install/media-storage/).
3. Before the first deployment to production: the [smoke test](/en/install/smoke-test/).
4. The [first start](/en/install/first-start/) with the first admin.
5. Later: [updates](/en/install/updates/).
