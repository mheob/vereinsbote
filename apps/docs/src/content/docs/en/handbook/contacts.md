---
title: Contacts
description: The list of members and partners, a contact's page, suppressions, opt-outs, orphaned entries and the data export.
---

Under "Contacts" you find the members and partners of your club. Here you search for contacts, see what Vereinsbote stores about a contact, and decide who no longer gets which mails.

## Who can do this?

- You see the list and the base fields (number, organization, name, email, gender, groups, tags) with "Read" in any area, for members and partners.
- You see protected fields (date of birth, entry and exit date, address and protected custom fields) only with "Read" in an area an admin has assigned the field to in the "Contact settings". Vereinsbote does not even send the fields you may not see to your browser.
- Suppressions, opt-outs, orphaned entries and the data export need "Edit" in the members area (for members) or in the partners area (for partners). An admin decides which areas these are; after the setup they are called "Mitglieder" and "Finanzen".
- Adding, editing and deleting partners needs "Edit" in the partners area. Members cannot be changed in the app: you do that in your membership software, and the next [import](/en/handbook/imports/) brings it along.
- Clearing an "Invalid e-mail" marking needs "Edit" in the area of the wave the bounce came from, or in the members or partners area.
- The admin role alone gives no access to contacts. Without a level, the page says "You have no access to contacts."

## Search for contacts

![The page "Contacts" with the tabs "Members" and "Partners", the link "Orphaned entries (1)", the button "Data export of a former contact", the field "Search", the filters "Group", "Exit", "Without email" and "Suppressed", and a table with three members](../../../../assets/screenshots/en/contacts.png)

1. Choose "Contacts" in the navigation. The list shows the members first; the tab "Partners" switches to the partners.
2. Under "Search", enter a name, an organization, an e-mail address or a number.
3. Narrow the list down under "Filters": members by "Group", partners by "Tag" (both ignore case), and both by "Without email" and "Suppressed". If you may see the exit date, you also filter members by "Exit" ("Exit reached" or "Exit planned").
4. Choose "Search" or press Enter. The table shows number, name, email, groups (tags for partners) and, under "Status", "Suppressed" or "Invalid e-mail". It shows 50 contacts per page; you page through with "Previous page" and "Next page".
5. The name leads to the contact's page.

The page does not remember the search and the filters: when you come back later, it shows the whole list again. Depending on your levels, "Add partner" (on the tab "Partners"), "Orphaned entries (…)" and "Data export of a former contact" appear above the search.

## A contact's page

![The page of the member Anton Achterberg with "Back to the contact list", the "Details" (member number, organization, first name, last name, email, gender, groups, date of birth, entry date), the sentence "Make changes in the member administration.", the "Suppression" with the button "No more mail", and the beginning of the "Opt-outs"](../../../../assets/screenshots/en/contact.png)

Under "Details", the page shows the fields you may see, and below them what holds back mail to the contact: an "Invalid e-mail" marking, the "Suppression", the "Opt-outs" and the "Opt-outs for single occasions". With "Edit" in its area, the section "Data export" comes along. A member's page says "Make changes in the member administration.": you change its details there.

## Suppress a contact

A suppression means: the contact no longer gets any mail from Vereinsbote, from no area, and no invoices either. Mails already waiting in the outbox no longer go to the contact.

1. Open the contact's page.
2. Under "Suppression", choose the button "No more mail". Vereinsbote saves it at once, without asking, and shows "Suppressed since …".
3. With "Lift the suppression", the contact gets mail again.

The suppression hangs on the member number, on the customer number or, for a partner without a customer number, on the e-mail address. That is why it survives every import and applies again when a contact comes back. Partners without a customer number who share an address share one suppression.

## Record opt-outs

An opt-out applies only to the mails of one area or of a single occasion, for example only the birthday mails. One is also recorded when someone unsubscribes through the unsubscribe link of a mail. An opt-out does not hold back invoices; a suppression does. Like the suppression, opt-outs hang on the number or address and survive every import. If someone unsubscribes through the link of an older mail after the partner got a new customer number or address, the opt-out still applies to the partner. If two partners share an address and only one of them gets a customer number, every unsubscribe through that address also opts out the partner with the number, even from a later mail. Lift the opt-out on the contact page then; it can come back with the next unsubscribe through the address.

For a whole area:

1. Under "Opt-outs", tick "Opt-out for …" with the name of the area, for example "Opt-out for Veranstaltungen". Vereinsbote saves it at once and shows the date next to it.
2. If you remove the tick, the opt-out is removed.

For a single occasion:

1. Under "Opt-outs for single occasions", type the name of the occasion into the field "Add an opt-out for an occasion", for example "Sommerfest", and choose it from the list. Archived occasions are not in it.
2. The opt-out then appears in the list, with area and date.
3. With "remove" after the entry, you take it back. This also works for an occasion that has been "archived" since.

Without "Edit", you see the opt-outs only as a list, or "No opt-outs."

## Bounces: "Invalid e-mail"

If a mail to a contact came back as undeliverable, the contact's page shows the section "Invalid e-mail" with the date. Until the marking is cleared or the contact has another address, it gets no mail. Once you have checked that the address is right, choose "Clear the marking". For partners, the same exists for the invoice e-mail ("Invalid invoice e-mail"). More on bounces under [Sending](/en/handbook/sending/).

## Add and keep partners

1. On the tab "Partners", choose the link "Add partner".
2. Fill in the fields. A name or an organization is needed, and a customer number or an e-mail address. Invoices go to the "Invoice e-mail (optional)", otherwise to the email (see [Invoices](/en/handbook/invoices/)). Under "Tags", you add a tag with Enter.
3. Choose "Save". Vereinsbote refuses a customer number that another partner already has.

On a partner's page, you change it with "Edit". "Delete" asks first; with "Yes, delete" the partner is gone. The dialog stays open while Vereinsbote deletes, also on the Escape key. If the partner was already deleted in another tab, the page still goes to the partner list. Its suppression and opt-outs are kept and apply again as soon as there is a partner with the same customer number or e-mail address.

## Orphaned entries

When a contact leaves the stock, for example because a member left the club or a partner was deleted, its suppression, opt-outs and bounce marks stay stored without a contact: they are orphaned. If the contact comes back, they apply again.

1. If there are orphaned entries, "Orphaned entries (…)" with their number appears above the contact list. The link leads to the entries of the tab's kind of contact.
2. For each entry, the table shows the member number (for partners the customer number or address), the entry, "Created on", "Orphaned since" and "To be deleted on".
3. Delete an entry with "Delete" in its row, or all entries of the page with "Delete all shown". A dialog asks first; "Yes, delete" deletes for good. If the contact comes back afterward, the entry no longer applies to it.

If you delete nothing, Vereinsbote deletes orphaned entries by itself once the period on the page "Privacy" has passed (12 months unless an admin has set another one). Until the next daily run, "Orphaned since" says "not recorded yet".

## Data export of a contact

If someone wants to know what the club stores about them (Art. 15 GDPR), you download a data export.

1. Open the contact's page.
2. Under "Data export", choose the button "Download data export".
3. Your browser saves an HTML file with everything Vereinsbote stores about the contact that you may see: details, suppression, opt-outs, bounce marks, the mails to the contact and the entries in the activity log. The download is recorded in the activity log.

The file names what it leaves out: protected fields and areas you may not see. The club adds those itself. The file is in German.

## Data export of a former contact

For a member who left or a deleted partner, the export holds what is still stored under its number or address.

1. Above the contact list, choose "Data export of a former contact".
2. Under "Kind of contact", choose "Member" or "Partner". The choice appears only if you keep both kinds of contact.
3. Enter the "Member number" or the "Customer number". For a partner without a customer number, enter the "E-mail address" instead, not both.
4. Choose "Download data export".

If there is nothing, the dialog says "There is no data on this." If the number or address belongs to a contact in the stock, it shows the link "Go to the contact page": download the export there.
