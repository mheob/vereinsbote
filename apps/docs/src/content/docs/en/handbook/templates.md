---
title: Templates
description: Create templates, build them from blocks in the editor, check them in the preview, fill them with images from the image library, import them from HTML and delete them.
---

A template is the content of a mail: subject, preview text, salutation and the text, built from blocks or from imported HTML. Each template belongs to an area; it is sent through an [occasion](/en/handbook/occasions/).

## Who can do this?

- **"Read"** in the area: view the area's templates, their preview and the area's images.
- **"Edit"** in the area: create, change and delete templates; upload, rename and delete images.
- **Duplicating:** "Read" in the template's area and "Edit" in the area the copy goes to.
- The admin role alone gives no access. Admins set the [brand and the global layouts](/en/handbook/design/).

## The list of templates

Under "Templates" you see the templates of every area you may read, with "Name", "Area", "Type" ("Blocks" or "HTML") and "Changed on". If you have several areas, filter with "Area". Depending on your level, a template shows "Edit", "Duplicate" and "Delete". A click on the name opens the template; with only "Read" the page says "You can only view this template."

![The "Templates" list in the area Veranstaltungen with the templates Rechnung, Rundbrief (type HTML) and Sommerfest (type Blocks), each with "Edit", "Duplicate" and "Delete".](../../../../assets/screenshots/en/templates.png)

## Create a template

1. Under "Templates", click "New template" at the top right. You see the button if you may edit in at least one area.
2. Choose the "Area". The areas you may edit in are offered.
3. Under "Start from", choose how the template begins:
   - "Empty": without blocks.
   - "Invitation": for a manual occasion, with the title, start and location of the event; the subject names the event's title.
   - "Birthday" and "Anniversary": for an occasion with a [date rule](/en/handbook/date-rules/), with the years (age or years of membership).
   - "Invoice" and "Credit note": for occasions of [invoices](/en/handbook/invoices/), with the document's values; they address the partner formally with "Sie", the other starter templates informally with "du".
   - "Import HTML": from existing HTML (see [Import HTML](#import-html)).
4. Enter the "Name" (at most 100 characters) and the "Subject" (at most 200 characters). A starter template fills in both; what you typed yourself stays when you switch the start.
5. Click "Create template". The editor of the new template opens.

Each name exists only once in an area; otherwise the page says "A template with this name already exists in this area."

## The editor

At the top is the name of the template with "Delete" to its right, below it the "Area" and "Changed by", and a card with the "Name" and "Save". Below them, on the left, the "Settings" and the "Blocks", on the right the "Preview". On narrow screens you switch between the tabs "Edit" and "Preview". As long as something is not saved, "Unsaved changes" shows next to "Save".

In the dark theme everything around the mail follows the theme. The text fields of the mail, the preview and the preview of an HTML import stay light like a sheet of paper, so you see the mail as it arrives.

![The editor of the template Sommerfest: on the left the folded settings and the list of blocks, among them text, image, heading and placeholder line, on the right the preview with the sample contact "Member, female", the subject and the preview text.](../../../../assets/screenshots/en/template-editor.png)

### Blocks

1. Click "Add block" below the list and choose: "Heading", "Text", "Image", "Button", "Divider", "Spacer", "Two columns" or "Placeholder line".
2. Click a block in the list (or choose it with Enter or Space). Its form opens below the list:
   - "Heading": the "Level" 1 to 3 and the "Text".
   - "Text": formatted text with the "Formatting" toolbar (see below).
   - "Image": an image from the image library, its "Alternative text" and a "Link (optional)" (see [Images](#images)).
   - "Button": "Label", "Link" and "Alignment" ("Left" or "Centred").
   - "Divider": a line; it has no settings.
   - "Spacer": the "Size" "Small", "Medium" or "Large".
   - "Two columns": each column has blocks of its own ("Add block on the left", "Add block on the right"). On narrow screens the columns stack.
   - "Placeholder line": a line with one placeholder, such as the salutation, and "Characters after it", for example the comma after the salutation.
3. You change the order by dragging a block by its handle, or with "Move up" and "Move down" in the row's "…" menu. The same menu holds "Duplicate" and "Delete". With the keyboard: choose the handle, Enter, arrow keys, Enter.
4. Click "Save". The page reports "The template is saved."

A saved change applies to everything sent afterwards. A wave that is already confirmed keeps the template as it was at the confirmation.

### Format text

The "Formatting" toolbar above a text field has "Bold", "Italic", "Link", "Bulleted list", "Numbered list" and "Insert placeholder". Alt+F10 moves from the text to the toolbar.

1. Select text and click "Link". In the "Set link" dialog, enter the "Address"; it starts with `https:`, `mailto:` or `tel:`.
2. Under "Link text", say where the link leads, for example "See the programme".
3. Click "Apply". "Remove link" takes a link out again.

If a text field does not load (for example on a bad connection), it shows "The field could not be loaded" and the button "Load the field again"; the rest of the editor stays usable.

### Placeholders

A placeholder puts in a value of its own for each recipient, such as their first name or the right salutation.

1. In the text, click "Insert placeholder". The dialog shows the placeholders allowed in the area, in groups: "Contact", "Salutation", "Occasion", "Document", "Event" and "Club".
2. Choose a placeholder.
3. Under "If the value is missing", choose:
   - "Required": the mail to this contact is not sent.
   - "Leave empty": the place stays empty.
   - "Text": the "Fallback text" you enter stands there instead.
   - The placeholder "Personal note" of an invoice offers "Leave out" and "Text": a paragraph holding only the note is left out when there is no note.
4. Click "Insert". The placeholder shows in the text as a field with its name.

Not every occasion fills every placeholder: the values of the group "Occasion" ("Years (age or years of membership)", "Date of the occasion") are filled only by an occasion with a date rule, those of the group "Event" only by a wave of a manual occasion, those of the group "Document" only by an occasion for invoices or credit notes. In the editor they show sample values; an occasion refuses a template whose placeholders it cannot fill. Protected fields such as the date of birth are offered only if the area sees them; otherwise the editor says "The placeholder “…” is not allowed in this area."

### Settings

The "Settings" are folded at first; a click opens them. If saving refuses something in them, they open by themselves.

- "Subject" (at most 200 characters) and "Preview text" (at most 200 characters; many inboxes show it after the subject). Both may contain placeholders.
- "Salutation": "Informal (du)" or "Formal (Sie)". Below it the "Salutation texts" per case: "Women", "Men", "Diverse or not specified", "Organizations" and "Without a name". The texts end without a comma, the salutation line adds it; first name, last name and organization are allowed. "Reset the salutation texts to the defaults" brings back the default texts.
- "Layout": the "Standard layout" or a global layout of the admins (see [Design and layouts](/en/handbook/design/)).
- "Import your own layout": an HTML frame for this template only. It needs "Content" exactly once as a paragraph of its own. Afterwards "Own layout" shows under "Layout"; save the template to keep it.

### Accessibility notes

Above the list of blocks, "Accessibility notes" appear, for example for a heading that skips a level, or for a link text such as "hier" that does not say where the link leads. The notes do not prevent saving; each one leads to its block.

### What saving refuses

If the editor refuses to save, it says "The template was not saved. Please check the marked places." The blocks concerned carry "Please check", and the message stands at the field. Refused are for example:

- an empty or too long name or subject, a too long preview text,
- a button without a link ("Please enter a link."),
- an image without alternative text that is not marked as decorative,
- an image that is not from the area's image library,
- a placeholder that does not exist or is not allowed in the area, and curly braces that are no valid placeholder,
- a template that is too large (see [Limits](#limits)).

If someone changed the template while you had it open, the editor shows "Template changed in the meantime": "Reload" discards your changes. If you leave the page with unsaved changes, it asks "Discard changes?", with "Keep editing" and "Discard and leave".

## The preview

The preview shows the mail as it is sent, and follows your changes shortly after you stop typing. Above the mail are the "Subject" and the "Preview text".

1. Under "Preview", choose "Sample" or "Real contact".
2. With "Sample", choose the "Sample contact": "Member, female", "Member, male", "Member, diverse" or "Partner, organization". This way you see which salutation each one gets.
3. With "Real contact", search under "Find a contact" by name, e-mail address or number. The preview shows only the values you may see; the values of "Occasion", "Document" and "Event" stay sample values.
4. Switch between "Desktop", "Mobile" and "Plain text". "Plain text" shows the text version that every mail carries next to the HTML.

If a required value is missing for the contact, "Missing for this contact: …" shows above the preview; the mail would not go to them. If a value is missing in the brand, it says "Missing in the corporate design: …".

## Images

Images live in an area's image library ("Images" in the navigation). A template shows an image from Vereinsbote only if it is in its area's library.

![The "Images" page in the area Veranstaltungen: the upload area with "Choose an image", below it the image wappen.jpg, 64 × 48 pixels, used in 1 template, with "Rename" and "Delete".](../../../../assets/screenshots/en/images.png)

### Upload an image

1. Open "Images" and choose the "Area".
2. Drop the image onto "Drop an image here" or click "Choose an image". JPEG, PNG, GIF, WebP or HEIC are allowed (anything but JPEG and PNG only if your browser can read it).
3. Your browser scales the image to at most 1200 pixels wide and removes metadata such as the place it was taken. An animated GIF is uploaded as a still image. Then the page reports "The image was uploaded."

Refused are SVG files, an image that is still larger than 2 MB or taller than 4000 pixels after scaling, and files that cannot be read as an image. If the page shows "File storage is not set up", no upload works; the operator sets up the storage (see [Image storage](/en/install/media-storage/)).

### Rename or delete an image

Each image shows its name, its size and in how many templates it is used.

1. "Rename": enter the name under "New name" (1 to 200 characters) and click "Save".
2. "Delete": the dialog warns "Afterwards the image is also missing from mails that were already sent." Confirm with "Delete for good".

An image that a template uses cannot be deleted. The dialog then says "The image is used in these templates and cannot be deleted. Remove it from the templates first:" and names the templates.

### Put an image into a template

1. Add an "Image" block and open it.
2. Click "Choose an image from the library". In the "Choose an image" dialog, pick an image of the area and click "Use this image". Under "Upload a new image" you can also upload a new one right there.
3. Enter an "Alternative text" that describes what the image shows. If it is decoration only, tick "Decorative image (no alternative text)".
4. If a click on the image should open a page, enter it under "Link (optional)".

## Import HTML

If you already have a mail as HTML, for example from a newsletter program, you can take it over as a template. Such a template has no blocks; you change its HTML by inserting new HTML.

1. Click "New template", choose the "Area" and, under "Start from", "Import HTML".
2. Enter the "Name" and the "Subject" first; without them the page says "Please enter the name and the subject first."
3. Pick an HTML file (at most 500 KB) with "Choose a file", or paste the HTML into the "HTML" field. HTML saved by Word or older Outlook versions is read with the right umlauts too.
4. Click "Check". The app cleans up the HTML and shows:
   - under "Removed", what it took out, such as scripts, forms and input fields, embedded pages, event attributes such as onclick, unsafe CSS and comments;
   - under "Warnings", what it notes, such as images without alternative text, CSS that Outlook for Windows ignores, images from other servers, and a size from which Gmail clips the mail;
   - under "Refused", what it does not accept, such as HTML that is too large, an image of the app that is not in the area's image library, or a placeholder in a place where it must not stand;
   - the "Preview of the checked HTML" with a sample contact.
5. If something is listed under "Refused", fix it in the HTML and click "Check" again.
6. Click "Accept". The template is created and opens.

In the template you then change the name, subject, preview text and salutation as in any template. You insert new HTML further down under "Insert new HTML", again with "Check" and "Accept"; name, subject and settings stay.

### Placeholders in the HTML

In the HTML you write placeholders in double curly braces, for example `{{contact.firstName}}`. Without a fallback text the value is required; `{{contact.firstName | "Mitglied"}}` puts in "Mitglied" when the first name is missing, and `{{contact.firstName | ""}}` leaves the place empty.

- Contact: `contact.firstName` (first name), `contact.lastName` (last name), `contact.organization` (organization), `contact.displayName` (display name), `contact.email` (e-mail), `contact.memberNumber` (member number), `contact.customerNumber` (customer number), `contact.groups` (groups), `contact.tags` (tags).
- Protected contact fields, if the area sees them: `contact.birthDate` (date of birth), `contact.entryDate` (entry date), `contact.exitDate` (exit date), `contact.street` (street), `contact.postalCode` (postal code), `contact.city` (city).
- Salutation: `salutation`.
- Club: `brand.name` (club name), `brand.address` (club address), `brand.register` (club register), `brand.website`, `brand.imprintUrl` and `brand.privacyUrl` (the links from the brand).
- Colors and fonts of the brand, for example for the CSS: `brand.primaryColor` (primary color), `brand.secondaryColor` (secondary color), `brand.textColor` (text color), `brand.backgroundColor` (background color), `brand.linkColor` (link color), `brand.fontFamily` (font), `brand.headingFontFamily` (heading font). The logos as an image address: `brand.logoUrl` (logo), `brand.footerLogoUrl` (footer logo).
- Occasion with a date rule: `occasion.years` (years), `occasion.date` (date of the occasion).
- Invoice and credit note: `invoice.number` (document number), `invoice.date` (document date), `invoice.dueDate` (due date), `invoice.amount` (amount), `invoice.note` (personal note). The personal note may be missing; a paragraph that holds only it is then left out.
- Event: `event.title`, `event.location`, `event.start`, `event.end`.
- Unsubscribe link: `unsubscribe.url`. If the occasion sends an unsubscribe link and it is missing in the HTML, the app adds a line with the link at the end of the mail.

Contact values stand only in the text, never in a link or image address and never in the CSS. A link or image address may hold only the addresses from the brand and the unsubscribe link, as the whole address and without a fallback text, such as `href="{{brand.website}}"`. The CSS holds only the colors and fonts of the brand, also without a fallback text.

## Limits

- Name at most 100 characters, subject and preview text at most 200 characters each.
- At most 100 blocks, those in columns included. At the limit, "A template has at most 100 blocks." shows instead of "Add block".
- A template made of blocks may be at most 256 KB: "The template is too large (at most 256 KB). Please shorten it."
- Imported HTML may be at most 500 KB. From 102 KB on the check warns: "The HTML is … KB. Gmail clips mails from 102 KB on." Better keep the mail smaller then.
- Images: after scaling at most 2 MB, 1200 pixels wide and 4000 pixels high.

## Duplicate a template

1. In the list, click "Duplicate" next to the template.
2. Choose the "Target area" and enter a name under "Name of the copy"; "Copy of …" is suggested.
3. Click "Duplicate". The copy opens.

If the template uses placeholders that are not allowed in the target area, the app refuses: "These placeholders are not allowed in the target area: …".

## Delete a template

1. Click "Delete" in the list or in the editor.
2. The dialog says "The template will be deleted permanently." Confirm with "Delete permanently".

A template that an occasion uses cannot be deleted: "These occasions use the template, so it cannot be deleted: …". Choose another template in those occasions first. An archived occasion keeps its template too; the template then stays.
