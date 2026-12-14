---
title: Importing members and partners
description: Import members from the export of the membership software and partners from a list of their own in four steps, and what an import changes and what it never changes.
---

The members come from the export of your membership software, the partners from a list of their own or straight from the app. During an import, Vereinsbote reads the file, you map its columns to the fields, check the preview and confirm.

## Who can do this?

- "Import members" needs "Edit" in the members area, "Import partners" needs "Edit" in the partners area. Only then does the entry appear in the navigation.
- An admin decides which areas these are in the "Contact settings"; after the setup they are called "Mitglieder" and "Finanzen". As long as they are not chosen, nobody can import.
- The admin role alone is not enough. Without the level, the page says "This import needs the level “Edit” in the responsible area."
- The preview shows only fields you may see. It names changes to other fields only as "other fields you may not see".

## The file

- A CSV or XLSX file of at most 20 MB and 10,000 rows. If an XLSX file has several sheets, you choose the sheet with the data.
- The file is read in your browser only. Only the columns you map go to the server; discarded columns stay in your browser.
- You export the members from your membership software. They can be changed only there: with every import, Vereinsbote takes over the state of the file.

## Import members

1. Step "File": choose "Import members" in the navigation. The page names the last import ("Last import on …"). Drag the file onto "Drop the file here" or choose "Choose a file", with several sheets the "Sheet", and then "On to the mapping".
2. Step "Mapping": for each column, choose under "Mapping" where its values go (see below). The member number must be mapped, and each field to one column only. Then choose "On to the preview".
3. Step "Preview": the table "What the import changes in the members" counts "New", "Changed", "Unchanged", "Removed" and "Without email"; if you may see the exit date, also "of which left the club" and "Exit planned". Below it are the "List of changes" and notes on rows that are imported but whose named field stays empty, such as "Not a valid date" or "Year with two digits only". If something is wrong, go back with "Back to the mapping".
4. Choose "Confirm the import". The step "Result" reports "Import complete: … new, … changed, … deleted." and offers "Go to the contact list".

If Vereinsbote finds errors that prevent an import, it shows "Import not possible" with the points instead of the preview, for example a missing or duplicate member number or more than 10,000 rows. Correct them in the file or in the mapping.

If someone has changed contacts, suppressions or opt-outs in the meantime, Vereinsbote does not confirm but recalculates the preview ("The stock has changed. The preview has been recalculated."). Check it and confirm again.

## What the member import deletes

The member import replaces the stock with the state of the file. An import cannot be undone; only a new import of the right file brings deleted members back.

- Members missing from the file or outside your filters are deleted.
- Members whose exit date has been reached are deleted. Members with an exit date in the future stay ("Exit planned"); from their exit day on they get no more mail, and a later import deletes them.
- Fields you do not map, or that are empty in the file, are empty for the member afterward too.
- If an import would delete more than 20 % of the members, you tick "I confirm that … members will be deleted." before "Confirm the import". This protects against a wrong or incomplete file.

## The mapping

![Step 2 of 4 "Mapping" of the member import: the notice "The mapping of the last import has been taken over." and the table "Columns of the file" with the columns Nr., Vorname, Nachname and Geburtstag, their sample values and the mapped fields Member number, First name, Last name and Date of birth](../../../../assets/screenshots/en/import-mapping.png)

The table "Columns of the file" shows each column with its "Sample values". Under "Mapping", you choose per column:

- a field, such as "Member number", "First name", "Email" or "Date of birth";
- "Add to groups" (members only): the values become groups;
- an existing custom field or "New custom field" with name and type ("Text" or "Date"). A new custom field is protected at first; an admin decides in the "Contact settings" who sees it;
- "Discard": the column stays in your browser.

Below it, you set how the values are read:

- "Translate the gender": if a column is mapped to the gender, you choose "female", "male", "diverse" or "not specified" for each of its values.
- "Reading values": "Values that count as empty" (separate several with commas; empty cells always count as empty), for members the "Separators of groups", for partners "If the first name is empty, the last name is the organization".
- "Filters": with "Add a rule", you decide which rows are imported: a "Column", "is" or "is not", and a "Value". Only rows that match all rules are imported. In the member import, the other rows count as missing: their members are deleted.

## What the mapping remembers

With every confirmed import, Vereinsbote saves the mapping, separately for members and partners: which column, by its header, goes into which field, the filters, and the settings under "Translate the gender" and "Reading values". A preview without confirmation saves nothing. At the next import, it suggests the mapping again:

- If the file has the same columns, it says "The mapping of the last import has been taken over."
- If columns are missing, it names them ("These columns are missing from the file: …"), and new columns too ("These columns are new: …").
- If a filter rule names a column the file lacks, it says so. Change the rule or remove it.
- For a column it does not know yet, it suggests a field by its header, for example for "Vorname" or "Mitgliedsnummer", otherwise "Discard".

Check the suggestions at every import anyway.

## Import partners

Under "Import partners", you go through the same four steps. Some things differ:

- The customer number or the email must be mapped. A column can also fill the "Invoice e-mail".
- A row with a known customer number updates its partner. A row with a new customer number takes over the only partner without a customer number that has the same e-mail address, one that someone added in the app ("Taken over"); otherwise it creates a new one. A row without a customer number finds its partner by the e-mail address.
- Empty or invalid cells never overwrite a stored value; the preview lists them under "Empty or invalid cells, the stored value stays".
- The import skips some rows ("Skipped rows"), for example when several partners have the e-mail address, or when a new partner would have neither organization nor name.
- The partner import deletes nothing by itself. Partners with a customer number that the file no longer contains are listed under "No longer in the export – tick to delete". Only the ticked ones are deleted.
- The preview counts "New", "Updated", "Taken over", "Unchanged" and "Skipped".

## What an import never changes

- Suppressions and opt-outs: they hang on the member number, on the customer number or, for a partner without a customer number, on the e-mail address. They survive every import and apply again when a contact comes back. If a partner gets a customer number in an import, it takes them along. The entries of a deleted contact become [orphaned entries](/en/handbook/contacts/).
- The partners' tags: you keep them in the app only.
- Partners without a customer number: an import never deletes them.

A bounce mark ("Invalid e-mail") applies only to the address the mail went to. If an import gives the contact another address, it no longer applies.

## When the member data is old

If the last member import is older than the limit, the top of every page says "The member data is older than … weeks (last import on …)." The limit is 8 weeks unless an admin has set another one in the "Contact settings". Everyone who may read in the members area sees the notice, and so do the admins; whoever may import gets the link "Import now". The active admins also get a mail once a week. The next member import ends the notice.
