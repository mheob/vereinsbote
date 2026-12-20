---
title: Start page
description: What the start page shows – your areas with their automatic mails and sending numbers, and for admins the operations as well.
---

After you sign in, the start page "Your areas" shows what is coming up in your areas: the automatic mails of the next days, members a mail does not reach, and problems with sending. You get back to it at any time with "Home" in the navigation.

## Who can do this?

- Every signed-in user sees the start page. It shows a section for every area in which you have at least "Read".
- "Stop" and "Release" for the coming automatic mails need "Send" in the area.
- You see the links "Start the first import" and "Import now" only with "Edit" in the members area.
- Only admins see the section "Operations". The admin role alone shows no area: an admin, too, needs a level in the area for it.

## The navigation

The sidebar on the left holds the navigation. It shows only what you can use with your levels:

- "Home": the start page.
- "Contacts": the members and partners, from "Read" in an area on, see [Contacts](/en/handbook/contacts/).
- "Import members" and "Import partners": with "Edit" in the members or partners area, see [Imports](/en/handbook/imports/).
- "Occasions", "Sending", "Templates" and "Images": with a level in an area. If there are bounces you may see, their number appears in red next to "Sending".
- "Administration": for admins only, as a group of its own at the bottom of the sidebar, see [Administration](/en/handbook/administration/).

## The interface

- **Collapse and expand the sidebar:** the button at the far left of the top bar collapses the sidebar. Collapsed, it shows only the icons; point at one to see its name. Your browser remembers the choice. On narrow screens the menu button stands there instead: it opens the navigation as a menu over the page.
- **Where you are:** next to the button stands the name of the page, in the administration with "Administration /" before it.
- **Appearance:** the button at the top right with a screen, sun or moon (depending on the choice) chooses "System" (as your device is set), "Light" or "Dark". Your browser remembers this too. Prints are always light.
- **User menu:** the round button with your initials at the far right shows your name and "Sign out". Next to it you switch the language, see [Signing in](/en/handbook/sign-in/).

Your browser stores the choice of appearance and sidebar in the cookies `theme` and `sidebar`. They hold no data about you and last a year.

## A section per area

![The start page "Your areas" of a volunteer with the sections "Finanzen – Edit", with the numbers under "Sending", and "Mitglieder – Send" with "Coming automatic mails" and "Please congratulate another way"](../../../../assets/screenshots/en/start-page-areas.png)

Each section names the area and your level in it, for example "Veranstaltungen – Send". Its parts are cards side by side (stacked on narrow screens); the lists take the full width. If you have no level in any area, it says "You do not have access to any area yet." Then ask an admin for a level.

If the area has an occasion with a date rule, for example for birthday mails, the section also shows:

- "Coming automatic mails": the mails of today and the next 7 days, with member, occasion, day, years and state ("coming", "stopped", "already sent" …). With "Send" you hold back a single mail with "Stop" and let it go after all with "Release", as long as its day is not over. More on this under [Date rules](/en/handbook/date-rules/).
- "Please congratulate another way": members of the last 7 and the next 7 days who get no automatic mail because they have no usable e-mail address, with the reason. The name leads to the contact's page.
- "Missed": members whose mail did not go out on a missed day of the last 30 days, that is, a day Vereinsbote could no longer catch up.
- "Problems": occasions that could not send their mails, with the problem in words. Once it is fixed, Vereinsbote catches the day up, up to 3 days later.

If the area no longer sees the date field of a rule, the list names only the occasion instead of its mails ("This list does not show the mails of …"). An admin can change that in the "Contact settings". An empty list says "Nothing."

Each section also shows, under "Sending", the area's numbers of "Uncertain entries", "Failed entries" and "Bounce marks", with the link "Go to the sending overview". What they mean is under [Sending](/en/handbook/sending/).

## Notices about the member data

Everyone who may read in the members area sees these notices, and so do the admins:

- Before the first import, the start page says "No members have been imported yet.", and with "Edit" in the members area it adds the link "Start the first import".
- If the last member import is older than the limit, the top of every page says "The member data is older than … weeks (last import on …).", with the link "Import now" for everyone who may import. The limit is 8 weeks unless an admin has set another one. See [Imports](/en/handbook/imports/).

## What admins see as well

![The start page "Your areas" of an admin with the navigation and the section "Operations": "Scheduler" with the last run, "Outbox" with the numbers per state, "Connections" with a notice about a secret that expires soon, and "Imports" with the age of the last imports](../../../../assets/screenshots/en/start-page.png)

Above the areas, admins see the section "Operations":

- "Scheduler": when Vereinsbote last did its scheduled work. If that is more than an hour ago, it is a disturbance: automatic mails and the outbox wait in the meantime.
- "Outbox": how many mails are planned, sending, uncertain and failed, and how many bounced in the last 30 days.
- "Connections": whether a connection is disturbed or its secret expires soon, with the link "View the connections and senders".
- "Imports": when members and partners were last imported.
- Notices while no sender for system mails is set ("Set the sender for system mails") or the brand is not set up ("Set up the brand").

The section never names a contact. What each item means is under [Running it](/en/operations/running/), the settings under [Administration](/en/handbook/administration/).
