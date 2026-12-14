---
title: Running it
description: How to tell that your Vereinsbote is running, which mails it sends to the admins, and what to do when something breaks.
---

Once Vereinsbote is set up, it runs on its own: The scheduler sends what is due every 15 minutes, evaluates bounces and cleans up. This page shows where you can see whether everything is running and what the admins get told.

## The start page: "Operations"

Admins see the **Operations** section on the start page:

- **Scheduler:** the last run and the steps that failed in it. If the last run is older than an hour or it never ran, that counts as a fault.
- A note as long as no `HEARTBEAT_URL` is set (see [Better Stack](/en/providers/better-stack/)).
- **Outbox:** planned and due, sending, uncertain, failed, and the bounces of the last 30 days.
- **Connections:** faulty ones and those whose secret expires soon.
- A missing **system sender**.
- The age of the last imports of the members and the partners and the state of the brand.

The section never names a contact: The admin role gives no access to areas.

## System mails

Sign-in links, invitations, the warning mails to the admins, the Sunday preview and the warnings of the date rules go out through the **system sender** (Administration → Sending), right away and not through the outbox. They count toward the daily limit but are never held back by it.

As long as no system sender is set, no system mail goes out and the start page tells the admins. Signing in then works only with Microsoft, if it is set up.

## Warning mails to the admins

The scheduler writes to all active admins, each in their language:

- **Secret expires:** 30, 14, 7 and 1 day before the secret of a Graph connection expires, once each (see [Microsoft Entra](/en/providers/entra/)).
- **Connection faulty:** when the provider rejects a connection, once per fault, with the reason.
- **Webhook secret not readable:** once per stored secret. The connection keeps sending, only the bounces from Resend do not arrive.
- **Failed and uncertain mails:** at most once a day, with the numbers per area and sender, never with recipients.
- **Outdated member data:** once a week, as long as the last import of the members is too old.

The warning mails themselves go through the system sender. If its connection is faulty, the warning about it usually reaches nobody; the start page and Administration → Sending show the fault anyway. A warning that reached nobody is tried again by the scheduler after an hour.

## Uncertain mails

If the provider does not answer clearly when a mail is sent, Vereinsbote does not know whether the mail arrived. It marks it as **unclear** and never sends it again by itself: better one mail too few than one twice. Whoever may send in the area decides in the sending overview whether it goes out again.

## Is it reachable?

`GET /api/health` answers `200` with `{"ok":true}` if the database is reachable, otherwise `503`. A monitoring service can query the address regularly. Whether the scheduler is running is shown only by the [heartbeat](/en/providers/better-stack/).

## Errors

On an error, pages show only a general error page. The log contains only codes, never messages, addresses or tokens. With `SENTRY_DSN`, unexpected errors also go to [Sentry](/en/providers/sentry/).

## Sign-in and sessions

- A sign-in link is valid for 15 minutes and for one use. It leads to a page with the "Sign in" button; only the click signs you in. That way a virus scanner that opens links in mails does not use up the link.
- Per e-mail address, at most one link a minute and ten a day go out.
- A session is valid for 7 days and is extended when it is used.

## Docker: the database

The server opens two pools of at most 10 connections each, one for the requests and one for the scheduler. The limit of the database must cover both. You take care of backups yourself (see [Database](/en/providers/database/)).

## Updates

You get new versions as described under [Updates](/en/install/updates/). The database migrations run on deployment.
