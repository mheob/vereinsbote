---
'web': patch
---

Text fields now refuse a NUL or another control character with an error at the field, instead of failing on save. A search ignores such characters.
