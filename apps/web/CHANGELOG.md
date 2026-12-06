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

- [#2](https://github.com/mheob/vereinsbote/pull/2) ([@mheob](https://github.com/mheob)): Add the foundation of Vereinsbote: the TanStack Start app with the German and English interface, PostgreSQL storage with migrations, invitation-based sign-in with Better Auth, area-based access levels and the admin pages for users, plus the build for Node, Vercel and Cloudflare Workers.

- [#29](https://github.com/mheob/vereinsbote/pull/29) ([@mheob](https://github.com/mheob)): Add invoices and credit notes: read XRechnung and ZUGFeRD in the browser, suggest the partner, send to the invoice e-mail.

- [#18](https://github.com/mheob/vereinsbote/pull/18) ([@mheob](https://github.com/mheob)): Add occasions and manual sending: occasions per area as personal mail or circular, waves with recipient filters, attachments, a preview per recipient, a test mail and a confirmation with the expected duration, one mail per address for circulars, stopping a wave, an unsubscribe page with one-click unsubscribe, bounce tracking for Graph and Resend, and a sending overview per area.

- [#16](https://github.com/mheob/vereinsbote/pull/16) ([@mheob](https://github.com/mheob)): Add sending foundations: connections to Microsoft Graph and Resend with encrypted credentials, senders released per area, an outbox with throttling, daily limits, priority and retries, system mails through the club's own sender in its brand layout, a confirmation step for login links, resending invitations, and warnings about expiring secrets and disturbed connections.

- [#13](https://github.com/mheob/vereinsbote/pull/13) ([@mheob](https://github.com/mheob)): Add mail templates per area: a keyboard-accessible block editor with headings, formatted text, images, buttons, dividers, spacers, two columns and placeholders, a live preview on desktop and mobile with sample or real contacts, accessibility checks, an image library per area, an invitation starter template, and an HTML import that cleans scripts and checks placeholders, for templates and for global layouts.

### Patch Changes

- [#15](https://github.com/mheob/vereinsbote/pull/15) ([@mheob](https://github.com/mheob)): Read HTML files in the encoding they declare, and Windows-1252 files from Word or older Outlook versions without broken umlauts; imported HTML now declares UTF-8. A text field of the template editor that fails to load shows the error at the field with a button that loads it again, instead of an error page. Images copied when a template is duplicated into another area are logged in the activity log.

- [#22](https://github.com/mheob/vereinsbote/pull/22) ([@mheob](https://github.com/mheob)): An HTML import with characters of the Unicode private use area (U+E000 to U+E003, e.g. from an icon font) is still refused, but now says so instead of naming curly braces. Sunday preview markers are deleted eight weeks after their Sunday. The contact import refuses an XLSX file whose ZIP directory claims more entries than the file can hold, instead of freezing the browser tab.
