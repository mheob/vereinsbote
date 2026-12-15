---
'web': minor
---

Changing `APP_SECRET` no longer costs the stored credentials of the mail connections or the unsubscribe links in mails already sent. Set the old secret as `APP_SECRET_PREVIOUS` (old unsubscribe links open with it) and run `vp run --filter web secrets:rekey`, which encrypts the credentials again with the new secret.
