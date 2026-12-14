---
title: Architecture
description: How Vereinsbote is built – the monorepo, the stack, three platforms and one door per thing.
---

Vereinsbote is a web app a club uses to send e-mails to its members and partners. One instance belongs to exactly one club. This page gives the overview; the binding rules for the code are in [`AGENTS.md`](https://github.com/mheob/vereinsbote/blob/main/AGENTS.md) and the files under [`docs/agents/`](https://github.com/mheob/vereinsbote/tree/main/docs/agents).

## The monorepo

A pnpm workspace with three parts:

- `apps/web`: the app. TanStack Start with React, React Aria Components and Tailwind v4, Drizzle for PostgreSQL, Better Auth for signing in by link or with Microsoft, zod for every input.
- `apps/docs`: this website. Astro with Starlight, static, in German at `/` and in English at `/en/`.
- `packages/privacy`: the privacy templates (record of processing activities, processors, known limits) for the app and this website. Plain TypeScript without runtime dependencies and without a build step.

The only toolchain is Vite+ (`vp`): format, lint, check types, test and build. Every external dependency is in the pnpm catalog, always at the newest stable version.

## Three platforms

The same app runs on Node (with Docker), on Vercel and on Cloudflare Workers; the [installation](/en/install/overview/) describes each. A few fixed rules follow from that:

- The database, authentication and mailer are created per request. On Cloudflare no object with input or output may live beyond a request, and Node modules such as `nodemailer` and `pg` never reach the Workers bundle.
- Work after the response goes through `platform.waitUntil`. The scheduler (outbox, date rules, retention periods) is a Cron Trigger, a Vercel cron or a timer in the Node server.
- Database migrations run on deploy and stay compatible with older data.
- The mail code (`apps/web/src/mail/`) runs in the browser, on Workers and on Node: without server imports and without Node modules.

## One door per thing

Every delicate task has exactly one way through the code. Whatever needs it goes through that door:

- Mail to a provider only through a `Transport` (`openSenderTransport`). Mails to contacts go through the outbox, and an entry in the state "uncertain" is never resent automatically; system mails such as sign-in links go through `createSystemMailer`, test mails directly.
- HTML only through `importHtml`, templates through `saveTemplate`, images through `storeImage`, attachments through `storeAttachment`.
- Contact data leaves the server only filtered by `loadContactAccess`, by the levels `read`, `edit` and `send` per area.
- Credentials are stored only through `encryptSecret`.
- Errors go to the log and, if set up, to Sentry only through `reportError` and `logCondition`: without the message text, without e-mail addresses and without secrets.

## Security and accessibility

- A Content Security Policy with a nonce and without `unsafe-eval`; zod therefore runs without its JIT.
- No passwords and no self-registration: admins invite users, who sign in by link or with Microsoft.
- The interface follows WCAG 2.2 AA. The end-to-end tests check every page with axe.

Everything that is code is English, file names and URL paths included. Only visible text is translated, in `apps/web/src/i18n/de.ts` and `en.ts`.
