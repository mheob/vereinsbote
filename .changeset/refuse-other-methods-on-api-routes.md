---
'web': patch
---

`/api/health` and `/api/auth` answer another method than theirs with an empty 405 and an `Allow` header instead of rendering a page.
