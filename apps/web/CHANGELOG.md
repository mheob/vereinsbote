# web

## 1.0.0

### Major Changes

- [#131](https://github.com/mheob/vereinsbote/pull/131) ([@mheob](https://github.com/mheob)): First stable release.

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

- [#101](https://github.com/mheob/vereinsbote/pull/101) ([@mheob](https://github.com/mheob)): Report unexpected server errors to Sentry when SENTRY_DSN is set (EU region only), without personal data.

- [#13](https://github.com/mheob/vereinsbote/pull/13) ([@mheob](https://github.com/mheob)): Add mail templates per area: a keyboard-accessible block editor with headings, formatted text, images, buttons, dividers, spacers, two columns and placeholders, a live preview on desktop and mobile with sample or real contacts, accessibility checks, an image library per area, an invitation starter template, and an HTML import that cleans scripts and checks placeholders, for templates and for global layouts.

- [#90](https://github.com/mheob/vereinsbote/pull/90) ([@mheob](https://github.com/mheob)): Download a contact's data as an HTML file (Art. 15 GDPR), also for a former contact by number or address.

- [#188](https://github.com/mheob/vereinsbote/pull/188) ([@mheob](https://github.com/mheob)): New interface: a sidebar that collapses to icons instead of the double navigation, a top bar with the theme menu (system, light, dark) and a user menu with "Sign out", dark mode, icons, the Inter font, restyled public pages (sign-in, setup, unsubscribe, error pages) and restyled users and contact pages.

- [#89](https://github.com/mheob/vereinsbote/pull/89) ([@mheob](https://github.com/mheob)): Show orphaned suppressions, opt-outs and bounce marks, and delete them after their period or by hand.

- [#95](https://github.com/mheob/vereinsbote/pull/95) ([@mheob](https://github.com/mheob)): Show the record of processing, the processors and the known limits for this instance on the privacy page, ready to print.

- [#102](https://github.com/mheob/vereinsbote/pull/102) ([@mheob](https://github.com/mheob)): Report browser errors to Sentry through the instance, without the message or any personal data.

- [#142](https://github.com/mheob/vereinsbote/pull/142) ([@mheob](https://github.com/mheob)): Changing `APP_SECRET` no longer costs the stored credentials of the mail connections or the unsubscribe links in mails already sent. Set the old secret as `APP_SECRET_PREVIOUS` (old unsubscribe links open with it) and run `vp run --filter web secrets:rekey`, which encrypts the credentials again with the new secret.

- [#86](https://github.com/mheob/vereinsbote/pull/86) ([@mheob](https://github.com/mheob)): Delete waves with their attachments, invoice values and events once the send log period has passed; prune archived occasions, the date rule logbook and processed bounce ids.

### Patch Changes

- [#191](https://github.com/mheob/vereinsbote/pull/191) ([@mheob](https://github.com/mheob)): The app has its logo: the stamp with "VB" and the wordmark "VereinsBote" in the sidebar and on the public pages, and the stamp as the tab icon (light or dark, as the system).

- [#196](https://github.com/mheob/vereinsbote/pull/196) ([@mheob](https://github.com/mheob)): New interface for the admin pages: areas, layouts, sending settings, corporate design and the privacy settings use the page header, cards, badges and notices; the brand page shows the form and the preview side by side from 1280 px.

- [#65](https://github.com/mheob/vereinsbote/pull/65) ([@mheob](https://github.com/mheob)): The invoice confirmation checks the Graph size of each invoice with its real values and its invoice address, so an invoice too large for Microsoft Graph is refused before the wave exists. The size check of a manual wave estimates its values more strictly (the worst case of escaped characters), so a wave whose mails come within a few kilobytes of the Microsoft Graph limit may now be refused as too large.

- [#149](https://github.com/mheob/vereinsbote/pull/149) ([@mheob](https://github.com/mheob)): The app no longer stores the tokens Microsoft issues at sign-in; stored ones are deleted when this version is deployed (database migration; tokens already issued expire at Microsoft on their own). The record of processing names the link to the Microsoft account and the short sign-in record with their periods.

- [#130](https://github.com/mheob/vereinsbote/pull/130) ([@mheob](https://github.com/mheob)): Name the admin menu "Administration" in the English hint about missing senders of an occasion.

- [#66](https://github.com/mheob/vereinsbote/pull/66) ([@mheob](https://github.com/mheob)): Finish the invoice follow-ups:

  - The number check of the invoice confirmation counts as failed after 20 seconds without an answer, so the confirm button does not wait forever.
  - The confirmation dialog reads out the state of the number check also when it opens after a failed check.
  - The test mail of an invoice names files that do not fit an invoice (another user's, or two of a type) instead of calling them gone.

- [#199](https://github.com/mheob/vereinsbote/pull/199) ([@mheob](https://github.com/mheob)): New interface, last stage: the privacy templates sit on cards (the print stays light and without frames in the dark theme), the remaining controls use the building blocks and Lucide icons, and the handbook shows new screenshots.

- [#159](https://github.com/mheob/vereinsbote/pull/159) ([@mheob](https://github.com/mheob)): Make the contact pages and the stale-data warning more robust: the partner delete dialog stays open while deleting and leaves a partner that is already gone, opt-outs and field protection save one change at a time, a right taken away while a page is open shows a message instead of an error, renaming an area removed in another tab says so, the contact list loads anew on every visit, and the weekly warning about old member data is no longer blocked by a timestamp in the future.

- [#58](https://github.com/mheob/vereinsbote/pull/58) ([@mheob](https://github.com/mheob)): Invoices: a second confirmation of the same run with other values or partners now says that the wave already goes out with the first values and links to it, instead of reporting success. Invoice numbers and notes with control characters are refused at their field instead of failing the confirmation or the number check, and a colleague's invoice file can no longer be deleted.

- [#15](https://github.com/mheob/vereinsbote/pull/15) ([@mheob](https://github.com/mheob)): Read HTML files in the encoding they declare, and Windows-1252 files from Word or older Outlook versions without broken umlauts; imported HTML now declares UTF-8. A text field of the template editor that fails to load shows the error at the field with a button that loads it again, instead of an error page. Images copied when a template is duplicated into another area are logged in the activity log.

- [#174](https://github.com/mheob/vereinsbote/pull/174) ([@mheob](https://github.com/mheob)): Find the bounce reports of a Microsoft 365 sender in the Junk Email folder, too.

  - Exchange sometimes files a bounce report in Junk Email. Vereinsbote now reads the whole mailbox of the sender, so these bounces are recorded and the contact is marked.
  - The Entra guide was checked in a real tenant. It now says to copy the secret's value, and that Exchange Online removes the one-click unsubscribe header (the unsubscribe link still works).

- [#155](https://github.com/mheob/vereinsbote/pull/155) ([@mheob](https://github.com/mheob)): Hide the automatic waves of a date field an area no longer sees.

  - The sending overview, a wave's page, the occasion's list of waves and the numbers on the start page leave out the automatic waves of an occasion whose date field the area no longer sees, so their day and recipients no longer tell that field's day and month.
  - The start page loads which areas see each member field once and reads the parts of an area at the same time, which means far fewer database queries.

- [#202](https://github.com/mheob/vereinsbote/pull/202) ([@mheob](https://github.com/mheob)): A wave or a layout that shows a logo now holds it while it is stored, so the daily cleanup of unused logos can no longer delete it at that moment and leave a broken image. If the logo was deleted just before, the confirmation asks to check the preview and confirm again, and a layout import names the image.

- [#203](https://github.com/mheob/vereinsbote/pull/203) ([@mheob](https://github.com/mheob)): The sign-in page now ignores an `error` parameter in its address that is not a text, instead of showing the error page.

- [#160](https://github.com/mheob/vereinsbote/pull/160) ([@mheob](https://github.com/mheob)): Make the contact import more robust.

  - A group cell with one group per line now gives one group per line, not a single group with spaces. Invisible characters (such as a zero-width space) are removed from every cell, so a member number no longer differs without showing it (the partner form and the data export request clean their input the same way). The translation of the gender column is cleaned on the server too.
  - XLSX files: decimals and booleans arrive as German Excel writes them in a CSV file (`12,5`, `WAHR`, `FALSCH`); an import filter rule on the value `true` or on a dot as decimal separator no longer matches and has to be changed once. A date Excel cannot show as a day (`00.01.1900`, `29.02.1900`, a bare time of day) stays empty. A broken cell in another sheet no longer makes the whole workbook unreadable.
  - Partner import: the list of blocking errors is capped at 1 000 like the other lists (with a count of the rest). Skipped rows are counted in the result and the log. A skipped row without a name no longer reserves its e-mail address, a row no longer merges into a partner the same file created by an earlier row, and an empty customer number is no longer listed as a kept value.
  - The group filter of the contact list ignores case, like the tag filter, and lists each group once.

- [#141](https://github.com/mheob/vereinsbote/pull/141) ([@mheob](https://github.com/mheob)): An unsubscribe link in an older mail still opts out a partner whose customer number or address has changed since. The bounce and the complaint of such a mail reach the partner as well.

- [#87](https://github.com/mheob/vereinsbote/pull/87) ([@mheob](https://github.com/mheob)): Delete leftover sender markers, old counters and replaced logos that no brand, layout or stored wave shows.

- [#106](https://github.com/mheob/vereinsbote/pull/106) ([@mheob](https://github.com/mheob)): Fix gaps in the error monitoring with Sentry.

  - Errors of a page that fails while it loads are reported: an error of the first render in the browser, caught before the reporter listens, and a page whose server render fails before anything reaches the browser.
  - `/api/errors` no longer renders a page for another method than `POST`: it answers an empty `405`, or `404` without a DSN.
  - The browser reporter keeps messages and page addresses out: it cuts a stack after the whole message and sends only frames of the app's script files.
  - A send to Sentry gives up after 10 seconds, and a broken monitoring setup no longer breaks a request.

- [#147](https://github.com/mheob/vereinsbote/pull/147) ([@mheob](https://github.com/mheob)): The record of processing on the "Privacy" page and in the templates now names the short-lived sign-in data (login link records, their windows and daily counts, sessions and rate limiter counters) with the people it concerns and its retention periods.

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

- [#156](https://github.com/mheob/vereinsbote/pull/156) ([@mheob](https://github.com/mheob)): Open contact pages faster: the access check needs one round of three database statements instead of nine in five rounds, the contact list asks for its parts at once, and the partner form loads only when "Edit" is pressed.

- [#22](https://github.com/mheob/vereinsbote/pull/22) ([@mheob](https://github.com/mheob)): An HTML import with characters of the Unicode private use area (U+E000 to U+E003, e.g. from an icon font) is still refused, but now says so instead of naming curly braces. Sunday preview markers are deleted eight weeks after their Sunday. The contact import refuses an XLSX file whose ZIP directory claims more entries than the file can hold, instead of freezing the browser tab.

- [#145](https://github.com/mheob/vereinsbote/pull/145) ([@mheob](https://github.com/mheob)): Keep the messages and stacks of failed page renders out of the server log: errors that the framework and libraries log themselves now appear only as their code.

- [#204](https://github.com/mheob/vereinsbote/pull/204) ([@mheob](https://github.com/mheob)): Text fields now refuse a NUL or another control character with an error at the field, instead of failing on save. A search ignores such characters.

- [#200](https://github.com/mheob/vereinsbote/pull/200) ([@mheob](https://github.com/mheob)): `/api/health` and `/api/auth` answer another method than theirs with an empty 405 and an `Allow` header instead of rendering a page.

- [#201](https://github.com/mheob/vereinsbote/pull/201) ([@mheob](https://github.com/mheob)): An unexpected error of an API route (the tick, the Resend webhook) or of a request middleware is now reported through the error monitoring as `request failed`: logged with its code and, with `SENTRY_DSN`, sent as one event without its message. A redirect, a not-found, a cancelled request, a client error and a failed page render or server function, which are reported already, give no second report.

- [#192](https://github.com/mheob/vereinsbote/pull/192) ([@mheob](https://github.com/mheob)): Restyle the contact pages: a contact's details, suppression and opt-outs, the new-partner form and the orphaned entries as cards, and the member and partner import with a step indicator.

- [#193](https://github.com/mheob/vereinsbote/pull/193) ([@mheob](https://github.com/mheob)): The occasion pages (the list, creating and editing an occasion, the send flow and the invoice flow) have the new look: a page header with the main action, sections as cards, states as badges and notices, and dialogs as cards. The settings "Automatisch versenden" and "Abmeldelink in jeder Mail" are switches now.

- [#194](https://github.com/mheob/vereinsbote/pull/194) ([@mheob](https://github.com/mheob)): Restyled start page and sending overview: the parts of each area and of the operations section are cards in two columns with an icon, the waves, bounce marks and entries sit in cards with state badges, and the wave page uses the wide layout.

- [#195](https://github.com/mheob/vereinsbote/pull/195) ([@mheob](https://github.com/mheob)): New interface for templates, images and the editor: page headers, cards, badges, notices and empty states. The editable areas of the mail, the mail preview and its text version stay a light paper surface in the dark theme.

- [#59](https://github.com/mheob/vereinsbote/pull/59) ([@mheob](https://github.com/mheob)): The send flow warns when an event has already begun, in the section „Termin“ and in the confirmation dialog when it begins before the wave goes out, for example after a typo in the year. Such a wave is still sent, so a thank-you mail after the event stays possible.

- [#210](https://github.com/mheob/vereinsbote/pull/210) ([@mheob](https://github.com/mheob)): The day and month in date fields are wide enough to tap when they have one digit.
