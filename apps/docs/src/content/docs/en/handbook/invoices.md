---
title: Invoices and credit notes
description: Drop invoices and credit notes as PDF or XML, match each document to a partner, check the values and send all documents in one wave.
---

With an occasion for invoices or credit notes, you send partners their documents, for example in the area "Finanzen". Each document becomes a personal mail with its own files and values. You drop the files, the app reads the values, and you check and confirm them.

## Who can do this?

- Send invoices and credit notes: "Send" in the occasion's area.
- Create a partner in the flow or save its invoice e-mail: "Edit" in the partners area as well (an admin sets it in the contact settings; after the setup it is "Finanzen"). Without this right the page says: "Only users with “Edit” in the partners’ area may create or change partners."
- Create the occasion: "Edit" in the area, see [Occasions](/en/handbook/occasions/).
- The admin role alone allows none of this.

## Before you start

- You need an occasion with the trigger "Invoices" or "Credit notes" ([Occasions](/en/handbook/occasions/)). An occasion sends only the one kind of document, and the trigger cannot be changed after the occasion was created.
- Its [template](/en/handbook/templates/) puts in the values through the document placeholders: "Document number", "Document date", "Due date", "Amount" and "Personal note".
- Invoices and credit notes always go out without an unsubscribe link. If the template has one, the page shows instead of the flow: "The template has an unsubscribe link. Invoices and credit notes go out without one: remove it in the editor."

## Drop the files

![The page "send invoices" of the occasion "Rechnungen" with the sender, the note on PDF and XML, the field "Drag files here" with the button "Choose files" and the still empty list "Invoices"](../../../../assets/screenshots/en/invoices.png)

1. Under "Occasions", open the occasion and choose "Send invoices" ("Send credit notes" for credit notes).
2. Drag the files onto the field "Drag files here" or pick them with "Choose files": PDF (ZUGFeRD, Factur-X) or XML (XRechnung), at most 10 documents per run and 4 MB per file.
3. A PDF and an XML of the same name make one document, every other file a document of its own. If a document lacks its PDF or its XML, "Assign a PDF" or "Assign an XML" brings in the single file of another document.
4. The app reads the values in your browser: from an XML directly, from a PDF through the XRechnung inside it. Each document says where its values come from ("The values come from the XRechnung. Check them."), or that you enter them by hand ("No XRechnung found. Enter the values by hand.").

What the app does not take:

- It does not upload a file that is no PDF or XML, nor a file above 4 MB. It names the file and the reason.
- It does not upload a file that would make an eleventh document: a run has at most 10 documents.
- Per person and occasion, at most 20 files that belong to no wave can wait, 40 MB together. Discard old files then, or confirm first.
- It does not read an XML above 1 MB, an XML with a DOCTYPE, or an XML that is no XRechnung. The file stays with the document; you enter the values by hand.

## Match a partner

Each document has a section "Partner". Every invoice needs a confirmed partner.

1. "Suggestions from the file" lists partners that match the file: by the buyer's customer number ("customer number matches"), else by the buyer's e-mail address ("e-mail matches"). Choose "Confirm" at the right one.
2. If no suggestion fits, look for the partner under "Search for a partner" (name, organization, e-mail address or number). If the partner does not exist yet, create it with "Create a partner"; the form takes the organization and the e-mail from the file.
3. The document then shows the partner, its customer number and "The mail goes to: …": the partner's invoice e-mail, else its e-mail address. "Choose another partner" changes the choice.
4. If the file names an e-mail that is no address of this partner, the document warns. "Save as invoice e-mail" stores it with the partner.

A partner set to "No more mail", one without an address, or one whose invoice address is marked "Invalid e-mail" gets no document; the document says so. Opt-outs of an area or an occasion, on the other hand, never stop an invoice.

## Check the values

Under "Values" are "Document number", "Document date", "Due date", "Amount", "Currency" and "Personal note (optional)". What the app reads from the file is a suggestion: check every value.

1. Check the document number (at most 100 characters) and the dates.
2. Enter the amount with a comma or a point and at most two decimals, without thousands separators, e.g. 1234.50. The app does not round: if the amount in the file has more decimals, it does not take it, and you enter it by hand. A credit note shows and sends its amount without a minus.
3. The currency is a code of three letters, e.g. EUR.
4. You can add the personal note (at most 1,000 characters). It appears in the mail where the template has "Personal note".
5. "Remove invoice" takes a document out of the run.

Above the list the app keeps count, for example "Invoices: 3, ready: 2, warnings: 1." Each document shows:

- Under "Keeps it from going out:", what still holds the document back: a missing value the template needs ("Missing: …"), an invalid value, a missing partner ("Confirm a partner."), a second invoice of this run with the same number, or a credit note in an occasion for invoices ("This is a credit note. Send it through an occasion for credit notes.") and the other way round.
- Under "Warnings:", what stops nothing but is worth a look: a value you changed from the file, or a document number that a wave of this occasion sent before ("This number went out before, with a wave of …"). This check reaches back as far as the send log (see [Privacy](/en/handbook/administration/#privacy)).

## Preview and test mail

1. Under "Preview", pick a document at "Preview of". The preview shows the mail with its values and its attachments as soon as it has a confirmed partner.
2. "Send a test mail to me" sends the mail of this document to your own address, with its files and values and "[Test] " before the subject. You can send at most 20 test mails per hour.

## Confirm and send

1. Choose "Confirm invoices …" (or "Confirm credit notes …"). The dialog names the number of documents and partners and, for each document, the partner, the number and the address, with its warnings.
2. The dialog first checks whether document numbers went out before ("The document numbers are still being checked. This takes a moment."). If the check fails, you can still confirm.
3. Under "When?", choose "Now" or "Scheduled". For "Scheduled" you give a "Date and time", in Berlin time, now at the earliest and a year ahead at the latest.
4. Confirm with "Send now" or "Schedule sending".
5. The app creates one wave and shows the occasion's page, with "The wave is created (mails: 3); the first ones go out right away." or the scheduled start.

As long as a document is held back, the dialog says "Not ready yet: every invoice needs a confirmed partner and its values. What is missing is shown at the invoice." When you confirm, the app checks everything again and creates no wave if:

- the sender uses Microsoft 365 and the attachments of a document are too large: there only about 2 MB of attachments fit into a mail.
- another run was confirmed in the meantime: "Another run was confirmed in the meantime. Please reload the page."
- the files of a document cannot be attached: discard them and upload them again.

If you confirm the same run twice, only one wave is made. If you changed partners, values or files in between, the wave goes out as first confirmed; the dialog says so and links it with "View the wave". If that is wrong, stop the wave, reload the page and upload the files again.

## Discard files

1. "Discard all" removes all files of this run. A dialog asks first; the documents and their values are lost, and this cannot be undone.
2. If you still have files in this occasion from an earlier run that was never confirmed, the page gives their number. "Discard" removes them at once; otherwise the app removes them after a day.

## After sending

- The wave is listed under "Sending" in the occasion's area, with the column "Document number", never with the amount or the personal note. There you stop it while it runs (see [Sending](/en/handbook/sending/)).
- Before each mail the app checks the partner again. If it was deleted, is set to "No more mail", has no address, or its invoice address is marked "Invalid e-mail", the entry becomes "Skipped", with the reason.
- An entry whose outcome is "Unclear" never goes out again by itself. Whoever has "Send" decides about it in the sending overview (see [Unclear mails](/en/handbook/sending/#unclear-mails)).
- The values of the documents stay with their wave until the send log period has passed; then the app deletes the wave with its files and values.
