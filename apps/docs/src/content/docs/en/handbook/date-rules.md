---
title: Date rules
description: 'Occasions that write on their own for a birthday or membership anniversary: create them, switch them on, stop coming mails, the Sunday preview and the warnings.'
---

An occasion with a date rule writes to members on its own for their birthday or membership anniversary, for example for the 30th, 40th and 50th birthday. Nobody has to confirm a wave: Vereinsbote's scheduler creates the mails itself on every due day. What an occasion is in general is described under [Occasions](/en/handbook/occasions/).

## Who can do this?

- **"Read"** in the area: view the occasion, its rule and the coming mails.
- **"Edit"** in the area: create the occasion, and change or delete it while it is switched off.
- **"Send"** in the area: switch the occasion on and off, change or delete it while it is switched on, stop and release coming mails, and send the test mail. With only "Edit", the page of a switched-on occasion says: "The occasion is switched on. Only whoever may send in the area can change, delete or switch it off."
- The admin role alone gives no access. The date of birth and the entry date are protected fields: the area must be allowed to see the chosen date field, and an admin sets that in the "Contact settings" (see [Administration](/en/handbook/administration/)).

## Create an occasion with a date rule

1. Under "Occasions", click "New occasion", choose the "Area" and enter a name under "Name".
2. Under "Trigger", choose "Date rule". The kind is then fixed: "Kind: Personal. An occasion with a date rule sends each member a mail of its own."
3. Choose the "Date field": "Birthday" (by the members' date of birth) or "Membership anniversary" (by the entry date).
4. Under "Series (optional)", say from when and how often: "From (years)" and "Every … years". From 30 every 10 years means 30, 40, 50 and so on; every 1 year means every year.
5. Under "Single values (years)", give further years, whole numbers from 1 to 150, separated by commas, for example "25, 75"; at most 20. You need a series or at least one single value, both are fine too.
6. Give the "Time of day" from which the mails go out on the due day (German time). 08:00 is preset.
7. Choose the "Group": "All members" or a group. Then only the members of this group get the mail.
8. Choose the "Template" and the "Sender" as for any occasion. The starter templates "Birthday" and "Anniversary" fit; they name the years (see [Templates](/en/handbook/templates/)).
9. Leave the switch "Unsubscribe link in every mail" off or turn it on; for personal occasions it starts off.
10. Click "Create occasion". The occasion starts switched off; whoever may send in the area can switch it on.

Good to know:

- The mails go to members only, not to partners.
- Whoever was born on 29 February gets their mail on 28 February in other years.
- If the area does not see the chosen date field, the form refuses: "This area does not see the chosen date field of the members."
- If the template uses event placeholders, the form refuses it; only a manual occasion fills an event.
- If another switched-on occasion of the area uses the same date field and its group overlaps, the form names it: a member who fits both gets one mail per occasion.

## Switch on and off

![The page of the occasion Geburtstagsgruß: the date rule "Birthday: from 30 every 10 years", "At 00:00 to all members.", "Switched on since" with the day it was switched on, the switched-on toggle "Send automatically", the empty list "Coming mails" and the start of "Preview and test mail".](../../../../assets/screenshots/en/date-rule.png)

1. Open the occasion. Under "Date rule" the rule stands in words, for example "Birthday: from 30 every 10 years" and "At 08:00 to all members."
2. Switch on "Send automatically". The page reports "The occasion is switched on." and shows "Switched on since …".
3. To switch it off, use the same toggle; the page reports "The occasion is switched off."

While it is on, the mails go out on every due day from the time of day. The scheduler creates a day's mails with its first run after midnight, and they go out from the set time; if the time has already passed, for example when catching up, they go right away. Days that Vereinsbote missed (for example because it was not running) are caught up for up to 3 days, but never before the day it was switched on. Older days count as missed (see [Warnings](#warnings)).

An occasion with a date rule has no "Send" step; its waves are listed under "Last waves" and in the sending overview (see [Sending](/en/handbook/sending/)).

## Coming mails

"Coming mails" shows today and the next 7 days, with "Member", "Day", "Years", "State" and "Action". The "State" is:

- "coming": the mail is planned.
- "stopped": someone stopped it.
- "already sent".
- "please congratulate another way": the member has no usable e-mail address; congratulate them another way.
- "not sent – see the sending overview": the mail did not go out; the [sending overview](/en/handbook/sending/) gives the reason.

Members who are suppressed, have left the club or have unsubscribed are not in the list and get no mail. If the occasion is switched off, the page says "The occasion is switched off; these mails would go only once it is switched on." The [start page](/en/handbook/start-page/) also shows the coming mails of all occasions of an area.

### Stop and release a mail

1. In the member's row, click "Stop". The page reports "The mail to … is stopped." This holds for this occasion, this member and this year; a mail already planned is cancelled.
2. If you want to send it after all, click "Release". The page reports "The mail to … is released; the next run creates it."

Stopping works until the mail is on its way: "The mail is already on its way or sent and can no longer be stopped." Releasing works until the end of the mail's day: "The day of the mail has passed; it can no longer be released."

If a member no longer fits the rule, for example after a changed group or a corrected date, but their mail was already planned, it still goes out unless someone stops it. Such a stopped mail stays stopped: releasing does not bring it back.

## Preview and test mail

1. Search for a member under "Member for the preview". The preview shows the mail with the values you may see, and with the years and the date of this member's next occasion.
2. Click "Send a test mail to me". The test mail goes to your own address, with the values of the preview and "[Test]" in the subject. Its unsubscribe link changes nothing.

Below that follow the section "Last waves" and the link "All waves in the sending overview".

## Each member only once a year

Vereinsbote keeps track of every mail of a date rule. Each member gets at most one mail per occasion and year, even if their date is corrected later or the scheduler runs more than once a day. If a member becomes due during the day, for example through an import, they get their mail with a later run on the same day. If a member without an address gets one on the same day, their mail still goes out that day too.

## The Sunday preview

Every Sunday from 08:00 (German time), with the scheduler's first run after that, every area with a switched-on occasion with a date rule gets a preview: "Preview: the coming week’s automatic mails in “…”". It lists:

- the mails from Monday to Sunday, by day, with the years; stopped, already sent and not sent mails are marked,
- under "Please congratulate another way", the members who get no mail, with the reason (no e-mail address, address marked invalid, refused by the provider),
- a note if the last member import is older than the set period,
- the button "Open the start page".

The preview goes to everyone who may "Send" in the area, each in their language, and to the area's "Address for notices (optional)" if an admin entered it under "Areas" (in German). These mails contain members' names, never their e-mail addresses.

- It only comes on Sundays: if the scheduler does not run on a Sunday, it is skipped, and Monday does not catch it up. The start page still shows everything.
- A week without mails brings no preview.
- If the area no longer sees the date field of an occasion, the preview names the occasion instead of its mails.
- Without a sender for system mails, neither the preview nor any warning goes out; an admin sets it (see [Administration](/en/handbook/administration/)).

## Warnings

The same recipients get warnings by mail:

- **"The occasion “…” could not be sent":** a day's mails could not go out because the template cannot be put together, a required value is missing in the brand, the area no longer sees the date field, or the sender is no longer released to the area. The warning comes once per occasion and day; if a value is missing in the brand, it also goes to the admins. As soon as that is fixed, the scheduler catches up the day, up to 3 days later.
- **"Automatic mails of “…” missed":** days too long ago to catch up. The warning comes once and gives the number of members without a mail; the start page shows who they are.
- **"Please congratulate another way: members in “…” without a mail":** members whose mail failed at their address (no address, marked invalid, refused by the provider, or came back as undeliverable). Each member is named once; whoever the Sunday preview already named for a missing or invalid address is not named again by the warning.

An archived occasion no longer gets warnings about its days; its members without a mail are still reported, though. On the [start page](/en/handbook/start-page/) you see the same per area under "Problems", "Missed" and "Please congratulate another way".
