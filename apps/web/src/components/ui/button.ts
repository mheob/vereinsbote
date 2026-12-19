/** The kinds of buttons: one primary action per card, danger for what deletes or stops. */
type ButtonVariant = 'danger' | 'ghost' | 'icon' | 'primary' | 'secondary';

/** `md` for forms and page actions, `sm` for the buttons of a table row. */
type ButtonSize = 'md' | 'sm';

const FOCUS =
	'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus';
const SHAPE =
	'inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap data-pending:opacity-70 data-disabled:opacity-60';

const SIZES: Readonly<Record<ButtonSize, string>> = { md: 'px-4 py-2', sm: 'px-3 py-1.5 text-sm' };

const COLORS: Readonly<Record<Exclude<ButtonVariant, 'icon'>, string>> = {
	danger: 'bg-danger text-on-danger data-hovered:bg-danger-strong',
	ghost: 'text-fg-muted data-hovered:bg-surface-muted data-hovered:text-fg',
	primary: 'bg-brand text-on-brand data-hovered:bg-brand-strong',
	secondary: 'border border-line-strong bg-surface text-fg data-hovered:bg-surface-muted',
};

const ICON =
	'size-9 border border-line bg-surface text-fg-muted data-hovered:bg-surface-muted data-hovered:text-fg';

/**
 * The classes of a React Aria `Button` (or `SubmitButton`) of a variant.
 *
 * @param variant The kind of button.
 * @param size The size, `md` by default; an icon button has one size.
 * @returns The class list.
 */
function buttonClass(variant: ButtonVariant, size: ButtonSize = 'md'): string {
	if (variant === 'icon') return `${SHAPE} ${ICON} ${FOCUS}`;
	return `${SHAPE} ${SIZES[size]} ${COLORS[variant]} ${FOCUS}`;
}

export { buttonClass };
export type { ButtonSize, ButtonVariant };
