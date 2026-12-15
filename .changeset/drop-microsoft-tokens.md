---
'web': patch
---

The app no longer stores the tokens Microsoft issues at sign-in; stored ones are deleted when this version is deployed (database migration; tokens already issued expire at Microsoft on their own). The record of processing names the link to the Microsoft account and the short sign-in record with their periods.
