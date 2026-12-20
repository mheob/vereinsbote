---
title: Administration
description: Invite and disable users, set areas and levels, the contact settings, the senders and the privacy page of the instance.
---

Under "Administration", admins set Vereinsbote up for the club: who uses it, with which level in which area, who sees which contact fields, and through which senders the mails go out. The pages "Brand" and "Layouts" are described in [Design](/en/handbook/design/).

## Who can do this?

- All pages under "Administration": the admin role. Only admins see the group "Administration" in the sidebar; whoever has no admin role reads "No access".
- The admin role gives no access to an area. An admin who also imports contacts, writes templates or sends needs a level in the area for it, like everybody else.
- There is always an active admin left: "The last active admin cannot be disabled or lose the admin role."

## The levels

Each user has one level per area. The levels build on each other: whoever has "Send" may also do everything of "Edit" and "Read".

- "No access": the user sees nothing of this area.
- "Read": the user sees the templates, images, occasions and the sending of the area. Whoever has "Read" in any area also sees the contact list with the base fields.
- "Edit": the user creates and changes templates, images and occasions and clears bounce markings. In the members area the user imports members, in the partners area the user imports and maintains partners; in both, the user sets suppressions and opt-outs of the contacts.
- "Send": the user sends occasions, invoices and credit notes, stops waves, sends unclear mails again, and switches date rules on and off.

## Users

![The page "Users" with the table "Users and their level per area": name, email, status, admin, a level select each for "Finanzen", "Mitglieder" and "Veranstaltungen" and the actions "Disable" and, for the invited Lena, "Resend invitation"](../../../../assets/screenshots/en/users.png)

### Invite a user

There are no passwords and no self-registration: you invite whoever uses Vereinsbote, and they sign in with a link by mail ([Signing in](/en/handbook/sign-in/)).

1. Open "Administration" and "Users" and go to "Invite a user".
2. Enter "Name" and "Email". Switch on "Admin" if the user should administer too.
3. Under "Language", choose the language of the invitation; yours is proposed.
4. Choose "Invite". The user appears in the table with the status "Invited" and gets an invitation with a link to sign in. After the first sign-in, the status is "Active".

If the address is already invited, the page says "This address has already been invited." If the invitation could not be sent, for example because no system sender is set yet, the user's row shows "Invitation not sent". "Resend invitation" sends it again, at most once a minute.

### Set levels and the admin role

1. In the user's row, choose "No access", "Read", "Edit" or "Send" in an area's column. The app saves the choice at once.
2. Tick or untick "Admin" to give or take the admin role. This also applies at once.

### Disable a user

1. Choose "Disable" in the user's row.
2. The dialog says that the user will be signed out at once and can no longer sign in. Confirm with "Yes, disable". The status is then "Disabled".
3. With "Enable" the user can sign in again; this needs no confirmation. The user signs in anew.

A user cannot be deleted. Whoever no longer takes part is disabled.

## Areas

![The page "Areas" with the table "All areas": for each area the name, the field "New name" with "Rename" and the field "Address for notices (optional)" with "Save", for "Mitglieder" with mitgliederbuero@example.org, and below it "Create an area"](../../../../assets/screenshots/en/areas.png)

An area groups templates, images, occasions and their sending, for example "Mitglieder", "Finanzen" or "Veranstaltungen". The setup creates "Mitglieder" and "Finanzen". You set the levels per area under "Users".

1. Create an area: under "Create an area", enter a "Name" of at most 60 characters and choose "Create". If the name exists, the page says "This area already exists."
2. Rename an area: enter the name under "New name" and choose "Rename".
3. Set a notice address: under "Address for notices (optional)", enter an address, such as the shared mailbox of the membership office, and choose "Save".

The notice address gets the Sunday preview and the warnings of the area's date rules, with names ([Date rules](/en/handbook/date-rules/)), in German. The same mails go to the active users with "Send" in the area. An area cannot be deleted.

## Contact settings

![The page "Contact settings": under "Areas" the "Members area" "Mitglieder" and the "Partners area" "Finanzen" with "Save", below it "Protected fields" with the members' table, where "Finanzen" and "Mitglieder" are ticked for the date of birth](../../../../assets/screenshots/en/contact-settings.png)

### The areas of the contacts

1. Under "Areas", choose the "Members area" and the "Partners area".
2. Choose "Save".

Whoever has "Edit" in the members area imports members; whoever has "Edit" in the partners area imports and maintains partners. As long as no areas are chosen, no import is possible.

### Who sees which fields

Protected fields are "Date of birth", "Entry date", "Exit date" and "Address" for members, "Date of birth" and "Address" for partners, plus the protected custom fields. All other fields are base fields, which everybody with access to contacts sees.

1. Under "Protected fields", in the table of members and of partners, tick for each field the areas that should see it. Whoever has "Read" in a ticked area sees the field.
2. The app saves each tick at once. Every field needs at least one area: "At least one area must remain."
3. "Custom fields" lists the fields that imports created. Under "Protection", choose "Base field" or "Protected"; this also applies at once. A protected custom field is seen only by the areas ticked under "Protected fields".

A date rule needs a date field that its area sees ([Date rules](/en/handbook/date-rules/)).

### The period for old data

1. Under "Period for old data", enter a number from 1 to 52 at "Weeks" (8 is the default).
2. Choose "Save".

When the last member import is older, the admins and everybody with "Read" in the members area see a notice, and the active admins get a mail once a week until the next import ([Imports](/en/handbook/imports/)).

## Senders

![The administration's page "Sending": the table "Connections" with "Vereins-Graph" (Microsoft Graph, "Secret expires in 10 days") and "Vereins-Resend" ("OK"), below it the table "Senders" with address, connection, areas, open, unclear and failed mails and "Sent today"; verein@verein.test is the system sender](../../../../assets/screenshots/en/senders.png)

Mails go out through a connection to a mail provider (Microsoft Graph or Resend) and a sender on it. How to set up a connection is in the guides [Microsoft Entra](/en/providers/entra/) and [Resend](/en/providers/resend/). Under "Administration" and "Sending settings" you see on the page "Sending":

- Under "Connections", each connection with its "Type" and "State", for example "OK", "Secret expires in 10 days" or "Disturbed since …", and the number of its senders. The colour of the mark repeats the state: red stops the sending (or soon will), yellow needs a look, green is fine, grey is a remark.
- Under "Senders", each sender with its "Connection", "Areas", the mails that are "Open", "Unclear" or "Failed", and "Sent today", for example "4 of 4" or "22, no limit".

### Who may use a sender

1. Choose the sender's address in the table. For a new one, choose "Add a sender", enter the "Sender address" and the "Display name" and choose the "Connection".
2. Under "Released areas", tick the areas whose occasions may use it. A sender without an area sends system mails only.
3. Enter a "Reply-to address" if needed; without it, replies go to the sender address.
4. Choose "Save", or "Add" for a new sender.

While occasions of an area use the sender, its release to that area cannot be removed.

### Daily limit and rate

- With Microsoft Graph, "Mails per minute" and "Daily limit" apply to each sender. If you leave the daily limit empty, there is none.
- With Resend, both apply to the connection, for all its senders together. A Resend sender has an "Archive blind copy" instead: every mail also goes to this mailbox as a blind copy.

How the daily limit spreads a wave over several days is described in [Sending](/en/handbook/sending/).

### The self test

The self test runs after a sender is added and after its address or connection changed; on the sender's page you start it by hand with "Run the self test". It checks the credentials, sends you a test mail and, with Graph, checks that the app cannot read other mailboxes.

### The system sender

Exactly one sender sends the system mails: sign-in links, invitations and the warnings to the admins. In the table and on its page under "System mails" it carries the mark "System sender".

1. Open the sender and choose "Make this the system sender".
2. To remove the mark, choose "Remove the mark" on its page.

Without a system sender, no sign-in links and invitations go out; the start page tells the admins.

### Delete

1. Choose "Delete" on the page of the sender or the connection.
2. Confirm with "Delete for good". This cannot be undone.

A sender cannot be deleted while an occasion uses it or the outbox still holds mails from it, a connection not while senders use it. If you delete the system sender, the dialog warns that no sign-in links and invitations go out until another one is set.

## Privacy

![The page "Privacy" with the "Retention periods": "Send log (months)" 6, "Activity log (months)" 12 and "Orphaned suppressions, opt-outs and bounces (months)" 12, each with its explanation, the button "Save" and below it the start of the "Templates for the documentation"](../../../../assets/screenshots/en/privacy.png)

### The retention periods

1. Open "Administration" and "Privacy".
2. Under "Retention periods", enter how many months the app keeps:
   - "Send log (months)": the mails with recipients and addresses, attachments, invoice values and dates; 6 by default, 1 to 24 possible.
   - "Activity log (months)": who did what in the app, and when; 12 by default, 3 to 36 possible.
   - "Orphaned suppressions, opt-outs and bounces (months)": entries whose contact is no longer in the stock; 12 by default, 1 to 36 possible.
3. Choose "Save". The page says "The periods are saved."

There is no further confirmation. A shorter period deletes everything older in the next daily run, and this cannot be undone. Every change is written to the activity log.

### The templates for the documentation

Under "Templates for the documentation", the page shows the record of processing activities, the list of processors and the app's known limits, filled with the values of this instance. They are templates, not legal advice: the club checks them and fills in the marked gaps.

1. Read the templates and fill in the marked gaps in your documentation.
2. "Print the templates" prints them. The print holds the three templates only, each on a new page.

The general version, without the values of an instance, is on [Privacy templates](/en/privacy/templates/).
