/*
 * Class lists of the links and form controls the pages share, in the theme's tokens (`styles.css`).
 * Focus rings use `data-focus-visible` (React Aria) or `data-focused` for text inputs; the borders
 * of controls (`line-strong`) keep 3:1 against the surface in both themes. The building blocks in
 * `components/ui` replace these lists page by page; the last ones move there in stage 7.
 */

export const linkClass =
	'font-semibold text-brand underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

export const inputClass =
	'rounded-control border border-line-strong bg-surface px-3 py-2 data-focused:outline-2 data-focused:outline-offset-2 data-focused:outline-focus data-invalid:border-danger';

export const secondaryButtonClass =
	'rounded-control border border-line-strong bg-surface px-3 py-1.5 font-semibold data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:bg-surface-muted data-pending:opacity-70';

export const dangerButtonClass =
	'rounded-control bg-danger px-3 py-1.5 font-semibold text-on-danger data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-danger data-hovered:bg-danger-strong data-pending:opacity-70';

/** The box of a React Aria date or time field and one of its segments. */
export const dateInputClass =
	'flex w-fit rounded-control border border-line-strong bg-surface px-3 py-2 data-focus-within:outline-2 data-focus-within:outline-offset-2 data-focus-within:outline-focus data-invalid:border-danger';

export const dateSegmentClass =
	'rounded-sm px-0.5 tabular-nums outline-none data-focused:bg-brand data-focused:text-on-brand data-placeholder:text-fg-muted';

export const selectButtonClass =
	'flex w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 py-1.5 text-left data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-pressed:bg-surface-muted';

export const popoverClass =
	'min-w-(--trigger-width) rounded-control border border-line bg-surface py-1 shadow-lg';

export const optionClass =
	'cursor-default px-3 py-1.5 outline-none data-focused:bg-brand data-focused:text-on-brand data-selected:font-semibold';

export const checkboxClass = 'group flex items-center gap-2';

export const checkboxBoxClass =
	'flex size-5 items-center justify-center rounded-md border-[1.5px] border-line-strong bg-surface text-on-brand group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-focus group-data-selected:border-brand group-data-selected:bg-brand';

export const primaryButtonClass =
	'rounded-control bg-brand px-4 py-2 font-semibold text-on-brand data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:bg-brand-strong data-pending:opacity-70';

export const segmentedButtonClass =
	'border border-line-strong px-3 py-1.5 font-semibold first:rounded-l-control last:rounded-r-control data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:bg-surface-muted data-selected:border-brand data-selected:bg-brand data-selected:text-on-brand';
