/*
 * Class lists of the form controls that are no component of their own: React Aria's text input,
 * select (button, popover, option), date and time field, and segmented buttons. Focus rings use
 * `data-focus-visible` (React Aria) or `data-focused` for text inputs; the borders of controls
 * (`line-strong`) keep 3:1 against the surface in both themes.
 */

/** A React Aria `Input` or `TextArea`. */
export const inputClass =
	'rounded-control border border-line-strong bg-surface px-3 py-2 data-focused:outline-2 data-focused:outline-offset-2 data-focused:outline-focus data-invalid:border-danger';

/** The box of a React Aria date or time field. */
export const dateInputClass =
	'flex w-fit rounded-control border border-line-strong bg-surface px-3 py-2 data-focus-within:outline-2 data-focus-within:outline-offset-2 data-focus-within:outline-focus data-invalid:border-danger';

/**
 * One segment of a date or time field. A segment that takes input is at least 24 px wide, so a value
 * of one digit keeps the target size of WCAG 2.5.8; the separators (`literal`) stay narrow.
 */
export const dateSegmentClass =
	'min-w-6 rounded-sm px-0.5 text-center tabular-nums outline-none data-focused:bg-brand data-focused:text-on-brand data-placeholder:text-fg-muted data-[type=literal]:min-w-0';

/** The button of a React Aria `Select`. */
export const selectButtonClass =
	'flex w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 py-1.5 text-left data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-pressed:bg-surface-muted';

/** The popover of a select or combo box. */
export const popoverClass =
	'min-w-(--trigger-width) rounded-control border border-line bg-surface py-1 shadow-lg';

/** An option in a select's list box. */
export const optionClass =
	'cursor-default px-3 py-1.5 outline-none data-focused:bg-brand data-focused:text-on-brand data-selected:font-semibold';

/** A `ToggleButton` in a `ToggleButtonGroup` with one choice. */
export const segmentedButtonClass =
	'border border-line-strong px-3 py-1.5 font-semibold first:rounded-l-control last:rounded-r-control data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:bg-surface-muted data-selected:border-brand data-selected:bg-brand data-selected:text-on-brand';
