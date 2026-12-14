---
title: First start
description: Create the first admin through /setup, set up the system sender and remove SETUP_TOKEN.
---

A new Vereinsbote has no user yet. You create the first admin through `/setup`, with the `SETUP_TOKEN` from the [environment variables](/en/install/environment-variables/).

## 1. Create the first admin

1. Generate the token and enter it as `SETUP_TOKEN`:

   ```sh
   openssl rand -hex 16
   ```

2. Open `https://<your-address>/setup`, enter the token and create yourself as the first admin.
3. After that you are signed in. The setup creates the areas "Mitglieder" (for the members) and "Finanzen" (for the partners); you can rename them later.

## 2. Set up a way to sign in

There are no passwords. Whoever signs in gets a link by mail, or signs in with Microsoft if that is set up. As long as no system sender is set, no sign-in link goes out. Your session from the setup lasts 7 days and renews as long as you use Vereinsbote.

1. Under **Administration → Sending**, set up a connection ([Microsoft Graph](/en/providers/entra/) or [Resend](/en/providers/resend/)) and a sender, and set it as the system sender.
2. Sign out once and sign in again with a link. This way you know that signing in works.

Signing in with Microsoft is turned on by the three `MS_LOGIN_*` variables (see [Environment variables](/en/install/environment-variables/)); it needs no sender.

## 3. Remove `SETUP_TOKEN`

As soon as you have signed in another way (link or Microsoft), `/setup` is closed anyway. Remove `SETUP_TOKEN` from the variables regardless:

- **Vercel:** delete the variable and deploy again.
- **Cloudflare:** `pnpm --filter web exec wrangler secret delete SETUP_TOKEN`.
- **Docker:** delete the line from `docker/.env` and run `docker compose -f docker/compose.yml up -d`.

Remove the token only when signing in by link or with Microsoft works. Without either, the session from the setup would be the only way in.

## Afterward

Under **Administration**, you invite the volunteers, set areas and levels, and design the look of the mails.
