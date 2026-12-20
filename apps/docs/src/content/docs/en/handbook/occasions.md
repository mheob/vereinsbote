---
title: Occasions
description: What an occasion is, how to create a manual occasion with kind, template, sender and unsubscribe link, give a wave an event, and archive occasions.
---

An occasion stands for a recurring kind of mail, for example "Invitations" or "Newsletter", not for a single event: every event is a new wave of the same occasion. That is why whoever unsubscribes from an occasion does not get its next waves either.

An occasion has a trigger that you choose when you create it:

- "Manual": a person confirms each wave when sending. That is what this page is about.
- "Date rule": automatically on the members' birthday or membership anniversary (see [Date rules](/en/handbook/date-rules/)).
- "Invoices" and "Credit notes": one personal mail per document (see [Invoices](/en/handbook/invoices/)).

## Who can do this?

- **"Read"** in the area: view the area's occasions and their pages.
- **"Edit"** in the area: create, change, delete and archive occasions.
- **"Send"** in the area: send a wave of a manual occasion (see [Sending](/en/handbook/sending/)).
- The admin role alone gives no access. Admins decide which senders an area may use (see [Administration](/en/handbook/administration/)).

## The list of occasions

Under "Occasions" you see the occasions of every area you may read, with "Name", "Area", "Kind", "Trigger", "Template", "Sender" and "Last wave". If you have several areas, filter with "Area". With "Edit" in the area, an occasion shows "Edit" and "Archive" or "Delete". An archived occasion carries "(archived)" after its name.

![The "Occasions" list in the area Veranstaltungen with personal occasions and circulars, their kind, their trigger, their template and their sender.](../../../../assets/screenshots/en/occasions.png)

## Create an occasion

Before you start, the area needs a [template](/en/handbook/templates/) and a sender that an admin has released to it. If one of them is missing, the form says "This area has no template yet. Create a template first." or "No sender is released to this area yet. An admin releases senders under “Administration”." and offers no button to create the occasion.

1. Under "Occasions", click "New occasion". You see the link if you may edit in at least one area.
2. Choose the "Area". It cannot be changed later.
3. Enter a name under "Name", 1 to 100 characters. Each name exists only once in an area.
4. Under "Trigger", choose "Manual". The trigger cannot be changed after the occasion was created.
5. Choose the "Kind":
   - "Personal": one mail per contact, with priority in the daily limit. For mails that concern each person on their own.
   - "Circular": one mail per address, behind personal mails in the daily limit. If several contacts share an e-mail address, such as a family, they get one mail together; its values come from the first of these contacts (members before partners, then by number).
6. Choose the "Template" from the area's templates.
7. Choose the "Sender" from the senders released to the area.
8. Leave the switch "Unsubscribe link in every mail" on or turn it off. It is preset by kind: on for circulars, off for personal occasions.
9. Click "Create occasion". The page of the new occasion opens.

If the template uses placeholders that this occasion cannot fill, the form refuses. A manual occasion fills no occasion placeholders: "The template uses occasion placeholders (years, date of the occasion) that only an occasion with a date rule fills. Choose another template or remove the placeholders." The same holds for invoice placeholders, which only an occasion for invoices or credit notes fills.

## Change an occasion

![The page of the occasion Sommerfest-Einladung: the buttons "Send" and "Archive", the name, "Trigger: Manual", the kind Circular, the template, the sender and the switch "Unsubscribe link in every mail" turned on.](../../../../assets/screenshots/en/occasion.png)

1. In the list, click the name or "Edit".
2. Change the "Name", "Kind", "Template", "Sender" or "Unsubscribe link in every mail". The area and the trigger stay.
3. Click "Save". The page reports "Saved."

With "Send" in the area, the link "Send" shows at the top of the page; it leads to [sending](/en/handbook/sending/) a new wave. Without "Edit", the page only shows the occasion. If someone changed the occasion in the meantime, the page says "The occasion was changed in the meantime. Please reload the page and try again."

## The unsubscribe link

If the switch "Unsubscribe link in every mail" is on, every mail of the occasion carries a link with which the recipient unsubscribes: from this occasion only, or from all mails of the area. The unsubscribe holds for all later waves too. You do not have to write the link into a template made of blocks yourself; the standard layout puts it into the footer. The unsubscribe link of a test mail or preview unsubscribes nobody. More about unsubscribes under [Contacts](/en/handbook/contacts/).

Mails for invoices and credit notes never have an unsubscribe link.

## Events

A wave of a manual occasion can name an event, for example the Sommerfest on Saturday. You enter the event when sending, not on the occasion, because every wave has its own.

1. When [sending](/en/handbook/sending/), open the step "Attachments" and its section "Event".
2. Tick "Enter an event".
3. Enter the "Title" and the "Location", 1 to 200 characters each.
4. Enter the "Start" and the "End", with a time (date and time in Berlin) or as whole days with "All day". The end lies after the start, for an all-day event on the day of the start or later. The start lies at most two years ahead.
5. Tick "Attach a calendar entry (.ics)" if every mail should get the event as a calendar file that calendar apps can take over.

Every mail of this wave names the same event. The template puts in the title, location, start and end through the event placeholders ("Event: title", "Event: location", "Event: start", "Event: end"); the start and end are written out in German words, such as "Samstag, 12. Juni 2027, 18:00 Uhr", whatever the language of the app. The starter template "Invitation" uses them already.

- If the template uses event placeholders, the wave needs an event: "The template uses event placeholders, so this wave needs an event." Without a valid event it cannot be confirmed.
- If the start already lies in the past, sending warns: "The event has already begun. Check the date unless you mean to write afterwards."
- Only a manual occasion fills event placeholders. An occasion with a date rule or for invoices refuses a template that uses them.

## Archive or delete an occasion

An occasion without a wave can be deleted, one with waves only archived; that way its history and the opt-outs are kept.

1. In the list or on the occasion's page, click "Delete" or "Archive".
2. Without a wave, the dialog says "The occasion has no waves yet and is deleted for good." Confirm with "Delete".
3. With waves, it says "The occasion already has waves, so it is archived: it can then no longer be chosen or changed, its history and opt-outs stay." Confirm with "Archive".

Archiving stops no wave. If mails of the occasion are still being sent, the dialog gives the number of these waves and the link "Go to the sending overview"; there you stop them if you want. An archived occasion can no longer be chosen or changed, and you cannot bring it back. It keeps its template and its sender; that is why this template and this sender cannot be deleted.
