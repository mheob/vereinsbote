---
'web': patch
---

Finish the invoice follow-ups:

- The number check of the invoice confirmation counts as failed after 20 seconds without an answer, so the confirm button does not wait forever.
- The confirmation dialog reads out the state of the number check also when it opens after a failed check.
- The test mail of an invoice names files that do not fit an invoice (another user's, or two of a type) instead of calling them gone.
