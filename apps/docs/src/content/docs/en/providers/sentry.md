---
title: Sentry
description: Report unexpected errors of your Vereinsbote to Sentry, in the EU region and without personal data.
---

With `SENTRY_DSN`, Vereinsbote reports unexpected errors to Sentry: a server function, a scheduler step, a send or a webhook that fails, a page the server cannot render, a request to the server that fails unexpectedly, a migration that fails at startup, and errors in the browser. This is optional. Without a DSN, the errors appear only in the log.

## What Sentry gets

- A report holds the kind of error (for example `TypeError`), its code, the place in the code (file, function, line), the source, the platform, the Vereinsbote version and the environment (`SENTRY_ENVIRONMENT`).
- Never the error's message, no request (URL, headers, cookies, body), no user, no e-mail address and no other data of a person.
- Sentry sees the server's IP address. The browser sends errors in the browser to your Vereinsbote, not to Sentry; the browser contains no Sentry code and does not know the DSN.
- It does not report known conditions that the start page or a warning mail already shows (a faulty connection, a refused webhook).
- The same error goes out at most once an hour, and at most 30 reports a minute in total for the server and 30 for the browser.

## 1. Create the organization in the EU

Create the organization with the data region **European Union (EU)**; the data is then in Frankfurt. You cannot change the region later, only with a new organization ([Data storage location](https://docs.sentry.io/organization/data-storage-location/)).

Even in the EU region, Sentry stores some data in the USA, including the DSN keys. The error reports themselves stay in the chosen region.

The **Developer** plan is free: one user, 5,000 errors, 30 days of retention ([Pricing](https://sentry.io/pricing/)).

## 2. Conclude the data processing agreement

Sentry's DPA applies as soon as someone agrees to it for the organization. Sentry describes how on the DPA page ([DPA](https://sentry.io/legal/dpa/)).

## 3. The project and the DSN

1. Create a project, such as "vereinsbote".
2. The DSN is in the project's settings under **Client Keys (DSN)** ([DSN](https://docs.sentry.io/concepts/key-terms/dsn-explainer/)).
3. Enter it as `SENTRY_DSN` (see [Environment variables](/en/install/environment-variables/)) and deploy again. Vereinsbote accepts only DSNs of the EU region:

   ```text
   https://<key>@o<number>.ingest.de.sentry.io/<project>
   ```

4. Optionally `SENTRY_ENVIRONMENT`, such as `staging` for a test instance; the default is `production`.

The DSN never appears in a log and never on a page. Vereinsbote's privacy page lists Sentry as a processor as soon as the DSN is set.

## Limit the volume

Sentry can set a maximum number of errors per DSN key (**Client Keys (DSN)** → **Configure**), but only in the Business and Enterprise plans ([Rate limiting](https://docs.sentry.io/pricing/quotas/manage-event-stream-guide/)). In the Developer plan, only Vereinsbote itself limits the volume, as described above.

## Sources

- [Data storage location](https://docs.sentry.io/organization/data-storage-location/) (Sentry Docs), read on 2026-12-14
- [Data Processing Addendum](https://sentry.io/legal/dpa/) (Sentry), read on 2026-12-14
- [DSN explainer](https://docs.sentry.io/concepts/key-terms/dsn-explainer/) (Sentry Docs), read on 2026-12-14
- [Manage your event stream](https://docs.sentry.io/pricing/quotas/manage-event-stream-guide/) (Sentry Docs, Rate limiting), read on 2026-12-14
- [Pricing](https://sentry.io/pricing/) (Sentry), read on 2026-12-14
