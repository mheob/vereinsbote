---
'web': patch
---

Find the bounce reports of a Microsoft 365 sender in the Junk Email folder, too.

- Exchange sometimes files a bounce report in Junk Email. Vereinsbote now reads the whole mailbox of the sender, so these bounces are recorded and the contact is marked.
- The Entra guide was checked in a real tenant. It now says to copy the secret's value, and that Exchange Online removes the one-click unsubscribe header (the unsubscribe link still works).
