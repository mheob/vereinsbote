---
title: Sending
description: Send an occasion by hand, with a test mail and a confirmation, and keep an eye on waves, bounces and unclear mails in the sending overview.
---

You send an occasion with the trigger "Manual" yourself: you choose the recipients, check the mail with a test mail and confirm. This makes a wave whose mails go out bit by bit. Under "Sending" you see the waves and bounces of each area.

## Who can do this?

- View the sending overview, the waves and their entries: "Read" in the area.
- Clear a bounce marking: "Edit" in the area.
- Send an occasion, stop a wave and send an unclear mail again: "Send" in the area.
- The admin role alone allows none of this.

## Send an occasion

Under "Occasions", open the occasion and choose "Send". Sending has three steps: "Recipients", "Attachments" and "Preview and test mail"; "Next" and "Back" move between them. Above the first step is the occasion's sender.

Not every occasion takes this way: an occasion with a date rule sends its mails itself ([Date rules](/en/handbook/date-rules/)), invoices and credit notes have their own flow ([Invoices and credit notes](/en/handbook/invoices/)), and an archived occasion sends no more waves.

### Step 1: Recipients

![Step 1 of 3 "Recipients" when sending "Sommerfest-Einladung": the selection "By search and filter", "Who gets the mail?" with "Members", the search field, the filter "Group" and below it the count "This wave"](../../../../assets/screenshots/en/send-recipients.png)

1. Under "Selection", choose how you pick the recipients: "By search and filter" or "One by one".
2. With "By search and filter" you choose "Members", "Partners" or "Members and partners" under "Who gets the mail?" and narrow it down with "Search" (name, organization, e-mail address or number), members also with "Group", partners with "Tag".
3. With "One by one" you look for each contact under "Add a contact"; it then appears under "Selected".
4. Under "This wave", the app counts the mails, the addresses several contacts share, and the contacts who get no mail, with their reason: suppressed, no e-mail address, exit date reached, e-mail address invalid, opted out of this occasion, opted out of the area. Whoever may not see the exit date reads "not sendable" instead of "exit date reached".

With a personal occasion, each contact gets a mail of its own. With a circular, each address gets one mail, even when several contacts share it; it carries the values of the first contact (members before partners, then by number).

### Step 2: Attachments and event

1. Under "Attachments", add files with "Add a file": PDF, JPEG or PNG, at most 5 files of 4 MB each, 20 MB together. The attachments go to every recipient of the wave.
2. If the sender uses Microsoft 365, only about 2 MB of attachments fit into a mail; the page says so.
3. Files that someone else uploaded for this occasion are listed with "uploaded by someone else". They go along only when you tick them.
4. If the mail should name an event, choose "Enter an event" under "Event" and fill in "Title", "Location", "Start" and "End" (Berlin time), and "All day" if needed. With "Attach a calendar entry (.ics)", every mail gets the event as a calendar file.

Every mail of a wave names the same event. It can be at most two years ahead, and the end must be after the start. If the template uses event placeholders, the wave needs an event. If the event has already begun, the page only warns; check the date then, unless you mean to write afterwards. Uploaded files of a sending that nobody confirms are deleted by the app after a day.

### Step 3: Preview and test mail

1. Under "Contact for the preview", pick a contact of this selection. The preview shows the mail with its values, as far as you may see them; the mail itself uses the values the area gets. If several contacts share the address, the preview says whose values the mail carries.
2. Choose "Send a test mail to me". The test mail goes only to your own address, with the values of the preview, the attachments, the event and "[Test]" in the subject. Its unsubscribe link changes nothing.

You can send at most 20 test mails per hour. If the provider does not answer clearly, the page says "Unclear whether the test mail went out": check your mailbox first, before you try again.

### Confirm

1. Choose "Confirm sending …". The dialog names the mails, the excluded contacts, the attachments, the event and the "Expected duration".
2. Under "When?", choose "Now" or "Scheduled". For "Scheduled" you give a "Date and time", in Berlin time, now at the earliest and a year ahead at the latest.
3. Confirm with "Send now" or "Schedule sending".
4. The app shows the occasion's page with "The wave is created (mails: 12); the first ones go out right away." or the scheduled start.

If no wave can be created, the dialog says "No wave can be created like this:" and names the reason, for example "This selection makes no mail.", a template that cannot be built, values missing in the brand, attachments too large for Microsoft 365, or a missing event.

If you confirm twice, say with a double click or in a second tab, only one wave is made; the page then says "This wave was already created." If someone changed the occasion while you were sending, or took a logo out of the brand that was just being deleted, the page says "The occasion or the brand was changed meanwhile." and loads again: check the preview and confirm again. A confirmed wave keeps its template as it was at the confirmation; later changes to the template, the brand or a layout do not change it.

## The wave and its states

A wave has a "State":

- "Planned": the start lies in the future, and no mail is on its way yet.
- "Running": mails are planned or being sent.
- "Done": no mail is waiting any more.
- "Stopped": someone stopped the wave.

Each mail of the wave is an entry with a "Status": "Planned", "Sending", "Sent", "Skipped", "Failed", "Bounced", "Unclear" or "Cancelled".

- Right before each mail the app checks its contacts again. If a contact has been deleted, suppressed, has left, opted out, or its address is invalid, the entry becomes "Skipped", with the reason. A personal mail goes to the contact's current address; a circular stays with its address.
- If an attempt fails, the app tries again after 5 minutes, 30 minutes, 2 hours and 8 hours. After that the entry is "Failed".
- "Bounced" means: the mail came back as a bounce (see below).
- "Cancelled" are the mails of a stopped wave that were still planned.

## The daily limit

A sender can have a daily limit and a number of mails per minute; an admin sets both ([Senders](/en/handbook/administration/#senders)). That is why the mails of a wave go out bit by bit. What no longer fits into today's limit goes out on the following days; the day counts by Berlin time.

Personal mails come before circulars: for personal mails due today, the app keeps part of the daily limit free, which circulars do not use. The "Expected duration" in the dialog is an approximation from the daily limit, this reserve and the mails already planned. If the daily limit leaves nothing after the reserve, it says "not foreseeable".

## Stop a wave

1. Under "Sending", open the area and the wave.
2. Choose "Stop the wave". The dialog says: all planned mails of the wave are cancelled, mails on their way still go out. This cannot be undone.
3. Confirm with "Stop the wave". The page says how many planned mails were cancelled.

You can stop a wave only while it is "Planned" or "Running".

## The sending overview

![The sending overview for the area "Veranstaltungen": the table "Waves" with occasion, event, start, state and entries, such as "Kurzmeldung" and a stopped "Sommerfest-Einladung"](../../../../assets/screenshots/en/sending-overview.png)

1. Choose "Sending" in the navigation and, under "Area", an area in which you have at least "Read".
2. "Waves" lists the area's waves, newest first: "Occasion", "Event" (only when a wave has one), "Start", "State" and, under "Entries", the number of mails per status.
3. Choose an occasion to open its wave.

![The page "Wave: Herbsteinladung" with occasion, area, event, start, state "Done" and entries, and below it the table "Entries" with a recipient "Contact deleted", its address and the status "Sent"](../../../../assets/screenshots/en/wave.png)

A wave's page shows the occasion, area, event, start, state and entries at the top. Below, "Entries" lists all mails, the entries that need a look first: under "Recipient" the name and the address the mail went to ("Contact deleted" when the contact no longer exists), for invoices the "Document number", then "Status" and "Reason". The overview never shows the content of a mail.

The automatic waves of an occasion with a date rule are listed only while the area sees the date field of its rule. If an admin takes that field away from the area in the "Contact settings", those waves, their entries and their numbers disappear from the overview and from the start page, because their day and recipients would tell the field's day and month. The occasion's page leaves them out of its waves too. Waves you sent by hand stay.

The start page shows the unclear and failed mails and the bounces for each of your areas, with a link to here ([Start page](/en/handbook/start-page/)).

## Bounces

If a mail comes back because the address does not exist or permanently accepts no mail, its entry becomes "Bounced" and the app marks the contact "Invalid e-mail". With a circular this holds for every contact at that address. A marked contact gets no mail until the marking is cleared or an import brings another address. If a mail only did not arrive for now, for example because of a full mailbox, just the reason is kept at the entry.

In the navigation, next to "Sending", is the number of bounces you can see, for example "2 bounces". In the sending overview they are listed under "Bounces" with "Contact", "E-mail address" and "Marked on".

To clear a marking:

1. First find out whether the address is right, for example from the person.
2. Choose "Clear the marking" in the contact's row.
3. The page says that the "invalid e-mail" marking is cleared; the contact gets mail again.

You can do the same on the contact's page ([Contacts](/en/handbook/contacts/)). If a recipient reports a mail as spam at Resend, the app opts them out of the occasion's area.

## Unclear mails

If the provider does not answer clearly when sending, the app does not know whether the mail arrived. It marks the entry "Unclear" and never sends it again by itself: better one mail too few than one twice. The same holds when the first attempt is too long ago ("The first attempt is too long ago. Another one could send the mail twice.").

Whoever has "Send" in the area decides whether the mail goes out again:

1. First check whether the mail arrived, for example with the recipient or in the sender's mailbox.
2. Under "Sending", open the wave and choose "Send again" at the unclear entry.
3. The dialog warns that the mail may arrive twice. Confirm with "Send again".
4. The mail goes out again with the next run.

In a stopped wave this is no longer possible. The admins get a mail once a day with the new unclear and failed mails ([Running it](/en/operations/running/)).
