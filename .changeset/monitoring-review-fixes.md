---
'web': patch
---

Fix gaps in the error monitoring with Sentry.

- Errors of a page that fails while it loads are reported: an error of the first render in the browser, caught before the reporter listens, and a page whose server render fails before anything reaches the browser.
- `/api/errors` no longer renders a page for another method than `POST`: it answers an empty `405`, or `404` without a DSN.
- The browser reporter keeps messages and page addresses out: it cuts a stack after the whole message and sends only frames of the app's script files.
- A send to Sentry gives up after 10 seconds, and a broken monitoring setup no longer breaks a request.
