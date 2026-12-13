# Error monitoring (Sentry)

Read this when you touch `apps/web/src/server/monitoring/`, add or change a `console.error` site, change how a platform sends in the background, or change what an error event may carry. Design: `docs/superpowers/specs/2026-12-12-vereinsbote-07a-fehlerueberwachung-design.md` (sections 7 and 14), plan: `docs/superpowers/plans/2026-12-12-vereinsbote-07a-fehlerueberwachung.md`.

An instance with `SENTRY_DSN` reports unexpected server errors to Sentry, without personal data. Without a DSN nothing changes: the door only logs, no monitor exists. The browser side (PR 2 of sub-plan 7a) is not described here yet.

## Settings

- `SENTRY_DSN` (`server/env.ts`, `Env.sentry`): the EU ingest host only, `https://<32 hex>@o<digits>.ingest.de.sentry.io/<digits>`, no password, port, query or fragment. A local `http://<32 hex>@localhost:<port>/<path>/<digits>` (also `127.0.0.1`) is accepted only with a local `http://` `APP_URL`, on every platform; the E2E run and the fake Sentry use it. A wrong DSN is an environment error that names the variable, never its value. The DSN never appears in a log, an error message, a response or the privacy profile.
- `SENTRY_ENVIRONMENT`: default `production`, pattern `^[a-z0-9_.-]{1,64}$`; read only with a DSN.
- The release is `vereinsbote@<version of apps/web/package.json>` (`release()` in `monitoring/release.ts`; `apps/web/vite.config.ts` defines `import.meta.env.VITE_VB_VERSION`). It is a function because the Playwright global setup loads the module through the database code without Vite.

## The door (`monitoring/report.ts`)

Every error log of the app goes through it; it is the only place with `console.error` (a test keeps it so; the one exception is the CLI script `server/db/migrate-vercel-cli.ts`). The log line is always exactly `console.error(source, ...logValues)`: the caller passes the label (`errorLabel`, `errorLabelWithCause`) as before, so the lines are the same with and without a DSN.

- `reportError(source, error, ...logValues)`: for a **caught, unexpected error**. Logs, then sends an event built from `error` alone. It never throws and never waits. `logValues` (a step name, an ID) go to the log only.
- `logCondition(source, ...logValues)`: for a **known operating condition** that the start page or a warning mail already shows. Logs only, never sends. `source` must be one of `CONDITION_SOURCES` (the type `ConditionSource` rejects any other at compile time): `migrations and tick interval not started`, `better auth` (a log of level `error` without an `Error` argument), `better auth HTTP` (a 5xx status of Better Auth), `resend webhook secret does not decrypt`, `resend webhook refused`, `graph bounces skipped`, `outbox probe failed`, `outbox transport not opened`, `tick heartbeat failed` and `tick chain failed` (the branches with an HTTP status). In doubt a site reports. A new condition is added to the list and its site is named in a test.
- `configureMonitoring({ env, waitUntil })`: the first call per process wins, later calls change nothing; without `env.sentry` no monitor exists. The state lives in a `globalThis` slot (`Symbol.for('vereinsbote.monitoring')`), so every bundle copy of the module in one Node process (the Nitro plugin and the server render each carry one) shares one monitor and its limits. The `waitUntil` given at that call serves every later request, so it must be valid without a request context.
- `flushMonitoring(timeoutMs)`: waits for the sends under way, at most `timeoutMs`, bounded by its own timer. At once without a monitor.
- Before `configureMonitoring` (for example an `EnvError` at start) the door only logs. A failure to build or send an event is swallowed; `monitoring send failed` is logged once per isolate with a label and is never reported again.

## The event (`monitoring/event.ts`)

Built anew from the error from a positive list; whatever is not listed is absent. `sanitizeEvent`, the client's `beforeSend`, is the second gate and rebuilds any event from the same list.

- `exception.values[0]`: `type` is `error.name` (`Report` for a code without an error), `value` is `errorLabelWithCause(error)` or the code, never the message; `mechanism` is `{ type: 'generic', handled: true }`; frames (at most the 50 most recent) come from real V8 frame lines only, with `filename`, `function`, `lineno`, `colno` and `in_app`. The file name loses query, fragment, `file://` and origin and keeps the path from the last `node_modules/`, else from the first `dist/` or `.vercel/output/`, else the file name; `in_app` is false for `node_modules/` and `node:`. A function name that does not match `^[\w$.<>\[\] /-]{1,100}$` becomes `?`.
- `level` `error`, `platform` `node`, `release`, `environment`, `tags` `source` and `runtime` (`node`, `vercel`, `cloudflare`), `fingerprint` `['{{ default }}', source]`.
- Never in an event: a message, `request`, `user` (no IP), `breadcrumbs`, `contexts`, `extra`, `server_name`, source lines. The client has no integrations, no tracing and `sendDefaultPii: false`. The transport guard (`monitor.ts`) sends only events that passed `beforeSend`, and the envelope header holds `event_id` and `sent_at` only.
- **A new field is a privacy decision.** Add it to the positive list only if it can never carry data of a person, extend the tests (`event.test.ts`, the envelope bytes in `monitor.test.ts`) and the privacy templates in `packages/privacy` in the same change.

## Throttle and sending

- `throttle.ts`: the same key (`source`, label, first frame of the app's code) goes out once an hour per process; at most 30 events a minute per lane (`server`, `browser`); at most 500 keys in memory per lane, so browser reports, which anyone can send, never push a server key out. What exceeds a limit is only logged (a browser report is never logged). So an error that repeats is reported once: a test must not rely on the same error being reported twice in one run.
- `monitor.ts` (`createMonitor`, testable with an injected `fetch`): a `ServerRuntimeClient` from `@sentry/core` alone, `traceLifecycle: 'static'`, an own transport over `fetch`. Every send is a promise handed to `waitUntil` that is never rejected, so `createBackgroundRunner` cannot log `background work failed` for it and no loop arises. HTTP 429 and `Retry-After` are respected, a status of 400 or more counts as a failed send.
- `@sentry/core` is imported only in `server/monitoring/**`, never in `components/`, `routes/`, `mail/` or `i18n/`, and the modules there import no `node:*`. The Worker bundle holds no `@sentry/node`, `@opentelemetry`, replay or feedback code (CI checks it, see below).

## Platforms

- **Node/Docker:** the Nitro plugin in `platform/node-server.ts` configures first, with its own `createBackgroundRunner('node', () => null)`, flushes 2000 ms on `close` and before `process.exit(1)` after failed migrations, so that event leaves. Requests configure in `createSharedContext` with `runAfterResponse`.
- **Vercel:** `createSharedContext` configures with `runAfterResponse`; each send goes to Vercel's `waitUntil` through `createBackgroundRunner`.
- **Cloudflare:** `createIsolateServices` and the cron handler (`handleCronEvent` in `platform/cloudflare-worker.ts`) configure with `cloudflareBackgroundRunner()` (`platform/context.ts`), the `waitUntil` from `cloudflare:workers` that knows the running request or event. The cron flushes 2000 ms in `finally`. The monitor holds no I/O object: each send is a `fetch` of its own and a subrequest, which the throttle keeps small.

## Fake endpoint and E2E

- The fake providers (`apps/web/e2e/fakes/providers.ts`, port 3200) also play Sentry: `POST /sentry/api/<id>/envelope/` stores the envelope as text and answers `200 {}` like Sentry, so the monitor counts no failed send. `GET /__control/sentry/envelopes` lists them, `POST /__control/sentry/reset` empties the list; `/__control/reset` leaves them alone, so the check at the end of a run sees all of them. Helpers: `sentryEnvelopes()` and `resetSentry()` in `e2e/helpers/providers.ts`.
- `e2e/env.ts` sets `SENTRY_DSN=http://0123456789abcdef0123456789abcdef@localhost:3200/sentry/1` and `SENTRY_ENVIRONMENT=e2e`.
- The Playwright project `monitoring` (`monitoring.e2e.ts`, serial, `dependencies: ['privacy']`, so it runs last): an area name with a NUL character makes PostgreSQL refuse the insert, so `server function failed` reports the failed query with the typed name among its parameters; the event must carry the source, `runtime: 'node'`, `environment: 'e2e'` and the release. The last test scans every envelope of the whole run: no e-mail address (`/[\w.+-]+@[\w-]+\.(?:test|org|example)\b/`), no `APP_SECRET`, `CRON_SECRET`, `SETUP_TOKEN`, no `E2E_URL`, none of the full names of the fixtures (the members of the export fixture plus a list in the file; add a full name there when a test types a new one). The throttle lets the trigger's key through once per server run, so a second test must use another trigger.
- The Sentry row of the privacy page is checked in `privacy.e2e.ts`.

## CI check of the bundles

The `build` job of `.github/workflows/ci.yml` runs, per target, two greps (exit 1 means nothing found; 0 or 2 fail the step): the server bundle must not contain `node_modules/(@sentry/node|@sentry/node-core|@opentelemetry|@sentry/replay|@sentry/replay-canvas|@sentry/feedback|@sentry-internal/replay|@sentry-internal/feedback)/`, and no client asset may contain `__SENTRY__` or `ingest.de.sentry.io`. The server directory is `apps/web/dist/<target>/server` (Vercel: `apps/web/.vercel/output/functions`), the client assets are `apps/web/dist/node/public`, `apps/web/dist/cloudflare/client` and, for Vercel, `apps/web/.vercel/output/static`.

## Privacy

Sentry is a row of the processors table, a measure of the record and `errorMonitoring` of the profile in `packages/privacy`, see `privacy.md`. The Sentry organization must use the EU data region (fixed at creation) and the DPA accepted; the instructions for that are part of sub-plan 8 (the guide on the docs website). The route `/api/errors` and the browser reporter are PR 2.
