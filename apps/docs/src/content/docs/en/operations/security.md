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
2. makes the stored credentials of the providers unreadable. Then **no sign-in link goes out any more** until an admin enters them again. The mails wait in the outbox until then.

The only way back without mail is **signing in with Microsoft**. The way through `/setup` is closed in a running club. So:

1. Check beforehand that signing in with Microsoft works. Without it, do not change the secret.
2. Generate the new secret (`openssl rand -base64 32`), enter it and deploy again.
3. Sign in with Microsoft right away (this gives you a new session) and enter the secrets again for every connection under **Administration → Sending**. Then sending continues.

## Report a vulnerability

Report security vulnerabilities confidentially, as described in the [security policy](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md), not as a public issue.
