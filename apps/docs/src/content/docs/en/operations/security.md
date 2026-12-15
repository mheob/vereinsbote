---
title: Security
description: What you do for the security of your Vereinsbote, what it does itself, and what a new APP_SECRET means.
---

## What you do

- **Keep secrets secret:** `APP_SECRET`, `CRON_SECRET`, `DATABASE_URL` and the providers' secrets belong only in the variables of your platform, never in the repository, in a mail or in a chat.
- **Remove `SETUP_TOKEN`** as soon as signing in by link or with Microsoft works (see [First start](/en/install/first-start/)).
- **With Docker, only behind a reverse proxy:** It handles HTTPS and sets `X-Forwarded-For` to the client's address (with nginx `proxy_set_header X-Forwarded-For $remote_addr;`). Requests for sign-in links are limited per IP address; without the header, everyone shares one limit. Vercel and Cloudflare set the address themselves.
- **Let two requests through without cookies:** unsubscribing with one click in the mailbox (a `POST` to the unsubscribe page) and Resend's webhook. A proxy or firewall in front of Vereinsbote must not stop them with a sign-in or a bot check (challenge).
- **Keep the rights at the provider small:** with Microsoft only `Mail.Send` and `Mail.Read` on the sender mailboxes ([Microsoft Entra](/en/providers/entra/)), with Resend a key for sending only ([Resend](/en/providers/resend/)).
- **Hand out admin sparingly:** The admin role sets up the instance but sees no contacts. Who sees and sends what is set by the levels per area.
- **Apply updates** (see [Updates](/en/install/updates/)).

## What Vereinsbote does

- **No passwords:** Signing in works only by link or with Microsoft, and only for those who are invited.
- **The providers' credentials** (Graph secrets, Resend keys and webhook secrets) are stored encrypted (AES-GCM) with a key derived from `APP_SECRET`. It never shows them again once stored: An empty field keeps the stored secret.
- **The scheduler** (`/api/tick`) runs only with `CRON_SECRET`.
- **Headers:** Every page sends a Content Security Policy with a nonce per request (scripts only with this nonce, no `unsafe-eval`, no embedding in other sites), plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. Images under `/media/` run in a sandbox without scripts.
- **Tokens in addresses:** The pages of the sign-in links and the unsubscribe page do not pass the address with the token on as `Referer`.
- **Logs:** only codes, never messages, addresses or tokens; no personal data goes to [Sentry](/en/providers/sentry/).
- **The supply chain:** dependencies only in checked versions that are at least one day old, GitHub Actions and container images pinned to fixed versions.

## A new `APP_SECRET`

Change `APP_SECRET` only if you have to, for example because someone unauthorized has seen it. A new secret:

1. signs everyone out, because the sessions can no longer be verified, and resets the windows of the sign-in links;
2. makes the stored credentials of the providers unreadable unless you re-encrypt them (the command below). Then **no sign-in link goes out any more** until an admin enters them again. The mails wait in the outbox until then;
3. makes the unsubscribe links in mails already sent invalid, unless you set the old secret as `APP_SECRET_PREVIOUS`.

The way back without mail is **signing in with Microsoft**. The way through `/setup` is closed in a running club. This is how you keep the credentials and the unsubscribe links.

The command `secrets:rekey` runs from a clone of the repository (Node 26 and `pnpm install`; the clone you installed from is enough) and needs a `DATABASE_URL` that reaches the database from there. On Vercel and Cloudflare that is the address of your Neon database. With the [Docker](/en/install/docker/) setup PostgreSQL publishes no port, see below.

1. Check beforehand that signing in with Microsoft works. Without it, do not change the secret.
2. Generate the new secret (`openssl rand -base64 32`).
3. In your shell, set `DATABASE_URL`, `APP_SECRET` (the new secret) and `APP_SECRET_PREVIOUS` (the old one) and run `vp run --filter web secrets:rekey`. The command encrypts the credentials of every connection again with the new secret and prints numbers only, never a secret. If it reports on the first run that it re-encrypted nothing, you have swapped the two variables: `APP_SECRET` is the new secret.
4. Right after, in the variables of your platform, set `APP_SECRET` to the new secret first and then `APP_SECRET_PREVIOUS` to the old one, and deploy. The order matters where every change deploys at once (on Cloudflare every `wrangler secret put` does): if both values were the same for a moment, the app would not start. Until the deployment the running app cannot read the credentials, and the mails wait.
5. Run the command once more after the deployment, with the same variables. An admin may have saved or created a connection between the first run and the deployment; the old app still sealed it with the old secret. The command changes nothing that is already done: "0 re-encrypted" is fine then.
6. Sign in with Microsoft (this gives you a new session). If the command reports credentials it could not read, enter them again under **Administration → Sending**; the sending warnings name them.
7. Keep `APP_SECRET_PREVIOUS` set for as long as the unsubscribe links in older mails should work. If you remove the variable, those links no longer open: the page shows "Link invalid", and the unsubscribe button of the mail program fails. While it is set, anyone who knows the old secret can read the old links (they contain member numbers and addresses) and forge them. If you change the secret a second time, only the last old secret counts.

### Docker: reach the database

The Compose setup does not publish the PostgreSQL port. Publish it on `localhost` only, for the time of the command. Create the file `docker/compose.rekey.yml`:

```yaml
services:
  postgres:
    ports:
      - '127.0.0.1:5432:5432'
```

Restart the database with it:

```sh
docker compose -f docker/compose.yml -f docker/compose.rekey.yml up -d postgres
```

The `DATABASE_URL` is then `postgres://vereinsbote:<POSTGRES_PASSWORD>@127.0.0.1:5432/vereinsbote`; the password is in `docker/.env`. After the second run of the command, delete the file and run `docker compose -f docker/compose.yml up -d postgres` again: Compose recreates the container without the port, and the data stays in its volume.

## Report a vulnerability

Report security vulnerabilities confidentially, as described in the [security policy](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md), not as a public issue.
