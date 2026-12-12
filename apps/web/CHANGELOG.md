# web

## 0.1.0

### Minor Changes

- [#8](https://github.com/mheob/vereinsbote/pull/8) ([@mheob](https://github.com/mheob)): Add contacts and imports.

  - A contact list with search and filters.
  - Members from the CSV or XLSX export of the membership software, with a remembered column mapping, a preview with an error list and a safety check before members are deleted.
  - Partners from their own export or maintained in the app, with tags.
  - Protected fields per area and contact kind.
  - Suppressions and opt-outs that survive every import.
  - A warning, with a weekly mail to the admins, when the member data is out of date.

- [#20](https://github.com/mheob/vereinsbote/pull/20) ([@mheob](https://github.com/mheob)): Tell the people responsible for an area about its automatic mails, and turn the start page into a dashboard.

  - An optional notice address per area, set by admins on „Bereiche“, e.g. a shared mailbox of the member office. With the users who may send in the area it gets the area's notices; the address gets them in German, users in their language.
  - A Sunday preview: every Sunday from 08:00 (Europe/Berlin) the automatic mails of the coming week, by day, with the stopped ones marked, the members to congratulate another way because their address is missing or invalid, and a hint when the member data is out of date.
  - Warnings: when an occasion could not send a day's mails (also to the admins when a brand value is missing), when days were missed (with the number of members who got no mail), and when a member's mail did not go because of the address (none, invalid, refused or bounced), each member once.
  - The start page is now a dashboard. Admins see the operations: the last run of the tick with its failed steps (a disturbance after an hour without one), the outbox, the connections, a missing system sender and the age of the imports, without any contact's name. Every user sees a section per area with the coming automatic mails, which those who may send can stop and release there, the members to congratulate another way, the missed members, the days that could not be sent, and the area's unclear and failed mails and bounce marks.
  - A mail the tick already planned can still be stopped after its member left the group or the date changed.

- [#19](https://github.com/mheob/vereinsbote/pull/19) ([@mheob](https://github.com/mheob)): Occasions can send automatically by a date rule: birthday and membership anniversary mails to members from X every N years and on single years, at a time of day and optionally for one group. A tick step makes the day's wave after midnight, catches up missed days for up to three days and never sends a member a second mail of an occasion in a year. The occasion's page shows the rule, a switch, a preview with a real member, a test mail, the coming mails of the next seven days with stopping and releasing a single mail, and its last waves. New placeholders `{{occasion.years}}` and `{{occasion.date}}`, the starter templates „Geburtstag“ and „Jubiläum“, and opt-outs of a single occasion on the contact page.

- [#12](https://github.com/mheob/vereinsbote/pull/12) ([@mheob](https://github.com/mheob)): Add the brand settings: club name, logos, colours with a contrast check, font stacks and a footer with links or social media icons. Mails render from a standard layout built from the brand, with placeholders, a salutation in the informal or formal form, escaped values and a plain-text version. Images are stored privately (Cloudflare R2, Vercel Blob or S3) and served by the app. Every page now sends a full Content Security Policy.

- [#56](https://github.com/mheob/vereinsbote/pull/56) ([@mheob](https://github.com/mheob)): Add event details per wave as placeholders and an optional calendar attachment (.ics).

- [#2](https://github.com/mheob/vereinsbote/pull/2) ([@mheob](https://github.com/mheob)): Add the foundation of Vereinsbote: the TanStack Start app with the German and English interface, PostgreSQL storage with migrations, invitation-based sign-in with Better Auth, area-based access levels and the admin pages for users, plus the build for Node, Vercel and Cloudflare Workers.

- [#29](https://github.com/mheob/vereinsbote/pull/29) ([@mheob](https://github.com/mheob)): Add invoices and credit notes: read XRechnung and ZUGFeRD in the browser, suggest the partner, send to the invoice e-mail.

- [#18](https://github.com/mheob/vereinsbote/pull/18) ([@mheob](https://github.com/mheob)): Add occasions and manual sending: occasions per area as personal mail or circular, waves with recipient filters, attachments, a preview per recipient, a test mail and a confirmation with the expected duration, one mail per address for circulars, stopping a wave, an unsubscribe page with one-click unsubscribe, bounce tracking for Graph and Resend, and a sending overview per area.

- [#85](https://github.com/mheob/vereinsbote/pull/85) ([@mheob](https://github.com/mheob)): Add retention periods on a new privacy page; delete old audit log entries daily.

- [#16](https://github.com/mheob/vereinsbote/pull/16) ([@mheob](https://github.com/mheob)): Add sending foundations: connections to Microsoft Graph and Resend with encrypted credentials, senders released per area, an outbox with throttling, daily limits, priority and retries, system mails through the club's own sender in its brand layout, a confirmation step for login links, resending invitations, and warnings about expiring secrets and disturbed connections.

- [#13](https://github.com/mheob/vereinsbote/pull/13) ([@mheob](https://github.com/mheob)): Add mail templates per area: a keyboard-accessible block editor with headings, formatted text, images, buttons, dividers, spacers, two columns and placeholders, a live preview on desktop and mobile with sample or real contacts, accessibility checks, an image library per area, an invitation starter template, and an HTML import that cleans scripts and checks placeholders, for templates and for global layouts.

- [#90](https://github.com/mheob/vereinsbote/pull/90) ([@mheob](https://github.com/mheob)): Download a contact's data as an HTML file (Art. 15 GDPR), also for a former contact by number or address.

- [#89](https://github.com/mheob/vereinsbote/pull/89) ([@mheob](https://github.com/mheob)): Show orphaned suppressions, opt-outs and bounce marks, and delete them after their period or by hand.

- [#95](https://github.com/mheob/vereinsbote/pull/95) ([@mheob](https://github.com/mheob)): Show the record of processing, the processors and the known limits for this instance on the privacy page, ready to print.

- [#86](https://github.com/mheob/vereinsbote/pull/86) ([@mheob](https://github.com/mheob)): Delete waves with their attachments, invoice values and events once the send log period has passed; prune archived occasions, the date rule logbook and processed bounce ids.

### Patch Changes

- [#65](https://github.com/mheob/vereinsbote/pull/65) ([@mheob](https://github.com/mheob)): The invoice confirmation checks the Graph size of each invoice with its real values and its invoice address, so an invoice too large for Microsoft Graph is refused before the wave exists. The size check of a manual wave estimates its values more strictly (the worst case of escaped characters), so a wave whose mails come within a few kilobytes of the Microsoft Graph limit may now be refused as too large.

- [#66](https://github.com/mheob/vereinsbote/pull/66) ([@mheob](https://github.com/mheob)): Finish the invoice follow-ups:

  - The number check of the invoice confirmation counts as failed after 20 seconds without an answer, so the confirm button does not wait forever.
  - The confirmation dialog reads out the state of the number check also when it opens after a failed check.
  - The test mail of an invoice names files that do not fit an invoice (another user's, or two of a type) instead of calling them gone.

- [#58](https://github.com/mheob/vereinsbote/pull/58) ([@mheob](https://github.com/mheob)): Invoices: a second confirmation of the same run with other values or partners now says that the wave already goes out with the first values and links to it, instead of reporting success. Invoice numbers and notes with control characters are refused at their field instead of failing the confirmation or the number check, and a colleague's invoice file can no longer be deleted.

- [#15](https://github.com/mheob/vereinsbote/pull/15) ([@mheob](https://github.com/mheob)): Read HTML files in the encoding they declare, and Windows-1252 files from Word or older Outlook versions without broken umlauts; imported HTML now declares UTF-8. A text field of the template editor that fails to load shows the error at the field with a button that loads it again, instead of an error page. Images copied when a template is duplicated into another area are logged in the activity log.

- [#87](https://github.com/mheob/vereinsbote/pull/87) ([@mheob](https://github.com/mheob)): Delete leftover sender markers, old counters and replaced logos that no brand, layout or stored wave shows.

- [#62](https://github.com/mheob/vereinsbote/pull/62) ([@mheob](https://github.com/mheob)): Polish the invoice flow:

  - A value read from the file and then cleared now gives the same warning as an edited one.
  - "Discard all" asks first and names the number of files.
  - The partner dialog no longer closes on a click outside it.
  - The notice about files of an earlier run counts only your own free files that are not part of the current run.
  - The confirmation waits for the check of invoice numbers; a failed check is announced and stops nothing.
  - The test mail names invalid values instead of a generic error.
  - A file another wave took names the right invoice.
  - The size check for Graph counts a note at its full length.
  - On the contact page, the box to add an opt-out of a single occasion now filters the occasions by the typed text.

- [#22](https://github.com/mheob/vereinsbote/pull/22) ([@mheob](https://github.com/mheob)): An HTML import with characters of the Unicode private use area (U+E000 to U+E003, e.g. from an icon font) is still refused, but now says so instead of naming curly braces. Sunday preview markers are deleted eight weeks after their Sunday. The contact import refuses an XLSX file whose ZIP directory claims more entries than the file can hold, instead of freezing the browser tab.

- [#59](https://github.com/mheob/vereinsbote/pull/59) ([@mheob](https://github.com/mheob)): The send flow warns when an event has already begun, in the section „Termin“ and in the confirmation dialog when it begins before the wave goes out, for example after a typo in the year. Such a wave is still sent, so a thank-you mail after the event stays possible.
