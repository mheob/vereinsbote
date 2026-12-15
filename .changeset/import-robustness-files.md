---
'web': patch
---

Make the contact import more robust.

- A group cell with one group per line now gives one group per line, not a single group with spaces. Invisible characters (such as a zero-width space) are removed from every cell, so a member number no longer differs without showing it (the partner form and the data export request clean their input the same way). The translation of the gender column is cleaned on the server too.
- XLSX files: decimals and booleans arrive as German Excel writes them in a CSV file (`12,5`, `WAHR`, `FALSCH`); an import filter rule on the value `true` or on a dot as decimal separator no longer matches and has to be changed once. A date Excel cannot show as a day (`00.01.1900`, `29.02.1900`, a bare time of day) stays empty. A broken cell in another sheet no longer makes the whole workbook unreadable.
- Partner import: the list of blocking errors is capped at 1 000 like the other lists (with a count of the rest). Skipped rows are counted in the result and the log. A skipped row without a name no longer reserves its e-mail address, a row no longer merges into a partner the same file created by an earlier row, and an empty customer number is no longer listed as a kept value.
- The group filter of the contact list ignores case, like the tag filter, and lists each group once.
