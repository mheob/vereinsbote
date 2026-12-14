---
title: Better Stack
description: Use a heartbeat at Better Stack to notice when the scheduler of your Vereinsbote stops.
---

The scheduler sends the mails, processes bounces and cleans up. If it stops, the admins' start page shows it under "Operations", but only if someone opens it. A heartbeat reports it from outside: Vereinsbote calls an address after every completed run, and if the call does not come, Better Stack raises an alarm. This is optional; any service with an HTTPS heartbeat address works the same way.

## 1. Create the heartbeat

1. In Better Stack Uptime, create a heartbeat ([Cron and heartbeat monitor](https://betterstack.com/docs/uptime/cron-and-heartbeat-monitor/)).
2. **Expect a heartbeat every:** 15 minutes, the scheduler's interval. With Docker, `TICK_INTERVAL_MS` applies if you changed it.
3. **Grace period:** the time Better Stack waits in addition before it opens an incident. A few minutes absorb a late run.
4. You set who Better Stack notifies in the on-call settings.

## 2. Enter the address

1. Copy the secret address from the heartbeat's detail page, for example `https://incidents.betterstack.com/api/v1/heartbeat/<token>`.
2. Enter it as `HEARTBEAT_URL` (see [Environment variables](/en/install/environment-variables/)) and deploy again. Vereinsbote accepts only `https://`.

Until the first call, the heartbeat shows "Pending"; after the next scheduler run, it reports in. As soon as the variable is set, the notice on the start page that no `HEARTBEAT_URL` is set disappears.

## What the heartbeat reports

- Vereinsbote calls the address after every completed run, even if a step in it failed; the start page shows which one.
- It does not call it if the run could not start at all, for example because the database cannot be reached or `CRON_SECRET` is wrong.
- If Better Stack does not answer within 10 seconds, it aborts the call; the run still counts.

## Data and agreement

Better Stack sees your server's IP address and the time of each call, nothing else. According to its data processing agreement, Better Stack and its subprocessors may transfer data to the USA, based on the EU-U.S. Data Privacy Framework ([DPA](https://betterstack.com/dpa)).

## Sources

- [Cron and heartbeat monitor](https://betterstack.com/docs/uptime/cron-and-heartbeat-monitor/) (Better Stack Docs), read on 2026-12-14
- [Data Processing Addendum](https://betterstack.com/dpa) (Better Stack, as of 2025-02-25), read on 2026-12-14
