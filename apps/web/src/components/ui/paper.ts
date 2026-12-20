/*
 * Surfaces that stand for the mail: the editable areas of the editor, the preview of a mail and of
 * an HTML import. Their colours are fixed (`paper`, `paper-fg`), so they stay light in the dark
 * theme, as the recipient sees the mail; only their edge follows the theme.
 */

const PAPER = 'border bg-paper text-paper-fg';

/** A preview of a mail: paper with the theme's line around it. */
export const paperClass = `${PAPER} border-line`;

/**
 * An editable area of the mail: paper with the edge of a form field (`line-strong`, 3:1 against
 * the surface in both themes), so it reads as a field.
 */
export const paperFieldClass = `${PAPER} border-line-strong`;
