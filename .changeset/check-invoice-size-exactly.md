---
'web': patch
---

The invoice confirmation checks the Graph size of each invoice with its real values and its invoice address, so an invoice too large for Microsoft Graph is refused before the wave exists. The size check of a manual wave estimates its values more strictly (the worst case of escaped characters), so a wave whose mails come within a few kilobytes of the Microsoft Graph limit may now be refused as too large.
