---
'web': patch
---

An unexpected error of an API route (the tick, the Resend webhook) or of a request middleware is now reported through the error monitoring as `request failed`: logged with its code and, with `SENTRY_DSN`, sent as one event without its message. A redirect, a not-found, a cancelled request, a client error and a failed page render or server function, which are reported already, give no second report.
