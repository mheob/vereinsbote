---
title: Design and layouts
description: How admins set the logo, colors, fonts and footer of all mails, and add their own HTML frames as layouts for the templates.
---

Under "Administration", admins decide what the club's mails look like. The "Brand" page (the corporate design) sets the logo, colors, fonts and footer of all mails; the "Layouts" page holds HTML frames that a template can choose instead of the standard layout.

## Who can do this?

- "Brand" and "Layouts" are pages for admins. Without the admin role, "Administration" is not in your sidebar; if you open one of these pages anyway, it shows "No access".
- The admin role alone gives no access to areas. Which layout a template uses is chosen by whoever has the level "Edit" in the template's area (see [Templates](/en/handbook/templates/)).

## Set up the brand

As long as nobody has saved the brand, the mails look neutral, and the start page shows admins the note "Set up the brand".

![The "Brand" page under "Administration": on the left the club name and header logo fields with the alternative text, on the right the preview of an invitation to the Sommerfest with the logo in the "Desktop" view.](../../../../assets/screenshots/en/brand.png)

1. Open "Administration" → "Corporate design" (the page is called "Brand"). The settings are on the left, each section (logos, colours, fonts, footer) on a card of its own, the "Preview" of a sample mail on the right, switchable between "Desktop", "Mobile" and "Plain text". The mail in the preview stays light in dark mode too, as its recipients see it. In a window narrower than 1280 pixels you switch between the tabs "Settings" and "Preview".
2. Under "Club name", enter the name of the club, at most 100 characters.
3. Under "Logos", drop the "Header logo" and, if you like, the "Footer logo (optional)" onto the area "Drop an image here", or pick it with "Choose an image". SVG works here too; your browser scales the image to at most 1200 pixels wide.
4. Give each logo an alternative text (at most 200 characters). It describes the image for people who cannot see it.
5. Choose the "Alignment of the header logo": "Left" or "Centered".
6. Under "Colours", enter each color as a hex value, for example `#1d4ed8`: "Primary colour" (buttons and the accent line in the header), "Secondary colour" (the page background around the content, and the footer), "Text colour", "Background colour" (the background of the content area) and "Link colour".
7. Under "Fonts", choose the "Font for text" and the "Font for headings": Arial / Helvetica, Georgia, Tahoma, Times New Roman, Trebuchet MS or Verdana. Mail programs have these fonts. A preferred font (optional) shows only if the recipient has it installed; otherwise the chosen font applies.
8. Under "Footer", enter the "Address", the "Register of associations (court, number)", the "Link to the imprint", the "Link to the privacy policy" and the "Link to the website", plus a text of your own under "Free text" if you like. If the imprint or the privacy link is missing, the page reminds you: "An imprint and a privacy link are recommended."
9. Under "More links", add up to 5 links with "Add link", for example to the club's Instagram profile. Each link has an address and a text (at most 60 characters) and shows as "Text" or "Icon". There is an icon for Instagram, Facebook, YouTube, TikTok, Mastodon, Bluesky, Threads, X and WhatsApp; for other addresses the page says "There is no icon for this address."
10. Under "Colour of the icons", choose "Dark", "Light" or "Brand colour".
11. Click "Save". The page reports "The brand was saved."

From then on, all new mails use the brand. A wave that is already confirmed keeps the look it was created with.

## What the page checks

- **Contrast:** If a color reads badly on its background (below 4.5:1), the page warns at the color field, for example "Text on background: contrast 3.1:1, at least 4.5:1 recommended." It checks "Text on background", "Links on background", "Button text on primary colour" and "Footer text on secondary colour". The warning does not prevent saving; still, better choose colors with enough contrast so that everyone can read the mail.
- **Refused** when saving is what the mail cannot carry: a color that is no hex value, a preferred font with characters other than letters, digits, spaces and hyphens, an address that does not start with `https://` or `mailto:`, and texts that are too long. The page then says "Please check the marked fields." and names the error at the field.
- **Changed at the same time:** If another admin (or you in another tab) saved the brand in the meantime, the page refuses your save: "The brand was changed in the meantime. Reload?" "Reload" shows the new state; your unsaved changes are lost.
- **No file storage:** If the page shows "File storage not set up" at the logos, you cannot upload logos. The operator sets up the storage (see [Image storage](/en/install/media-storage/)).

If a template needs a value that the brand lacks (for example the link to the imprint), its preview shows "Missing in the corporate design: …", and sending refuses the wave until an admin enters the value.

## What a layout is

Every template made of blocks sits in a frame. Unless you choose otherwise, that is the "Standard layout": a header with the logo, the content and the footer, built from the brand. A global layout is an HTML frame of your own, such as the frame of your previous newsletter, that any template of the club can choose for its blocks.

A global layout may use values from the brand and the base fields of contacts (fields everyone sees, such as the name; no protected fields such as the date of birth). It needs the placeholder `{{content}}` ("Content") exactly once, as a text section of its own: that is where the app puts the template's blocks. Of the images in Vereinsbote, a layout may only show those of the brand, that is the logos; otherwise the check refuses it: "The image is not one of the brand’s images. A layout may only show those." An image from another server stays in, but the check warns about it.

How the HTML is checked and how you write placeholders into the HTML is described under [Import HTML](/en/handbook/templates/#import-html).

![The "Layouts" page: the layout "Vereinsrahmen", used in 1 template, with "Replace" and "Delete", below it the form "Import a layout" with the name, "Choose a file" and the HTML field.](../../../../assets/screenshots/en/layouts.png)

## Create a layout

1. Open "Administration" → "Layouts".
2. Under "Import a layout", enter a name at "Name", at most 100 characters. Each name exists only once; otherwise the page says "A layout with this name exists already."
3. Pick an HTML file (at most 500 KB) with "Choose a file", or paste the HTML into the "HTML" field.
4. Click "Check". The app cleans up the HTML and shows under "Removed" what it took out, under "Warnings" what it notes, and a "Preview of the checked HTML" with sample blocks. If something is listed under "Refused", fix it in the HTML and check again.
5. Click "Accept". The page reports that the layout has been created and shows it in the list as "not used".

## Change a layout

1. In the list, click "Replace" next to the layout. The layout's page says in how many templates it is used.
2. Under "Replace the HTML", pick a file or paste the new HTML, click "Check" and then "Accept".

The new HTML replaces the current one, and every template with this layout uses it right away. Waves already confirmed keep their look. If someone changed the layout in the meantime, the page says "The layout was changed in the meantime. Please reload the page and try again."

## Delete a layout

1. In the list, click "Delete" next to the layout.
2. The dialog says "The layout will be deleted for good." Confirm with "Delete for good".

A layout that a template uses cannot be deleted: "The layout is used in … templates and cannot be deleted." Switch those templates to another layout first.

## Use a layout in a template

In a template's editor, open "Settings" and choose the "Standard layout" or a global layout under "Layout". There you can also import a layout of your own just for this template. More on this under [Templates](/en/handbook/templates/).
