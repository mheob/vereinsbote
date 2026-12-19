/** The kinds of buttons: one primary action per card, danger for what deletes or stops. */
type ButtonVariant = 'danger' | 'ghost' | 'icon' | 'primary' | 'secondary';

const FOCUS =
	'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus';
const SHAPE =
	'inline-flex items-center justify-center gap-2 rounded-control font-semibold data-pending:opacity-70 data-disabled:opacity-60';

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
	danger: `px-4 py-2 bg-danger text-on-danger data-hovered:bg-danger-strong ${FOCUS}`,
	ghost: `px-3 py-2 text-fg-muted data-hovered:bg-surface-muted data-hovered:text-fg ${FOCUS}`,
	icon: `size-9 border border-line bg-surface text-fg-muted data-hovered:bg-surface-muted data-hovered:text-fg ${FOCUS}`,
	primary: `px-4 py-2 bg-brand text-on-brand data-hovered:bg-brand-strong ${FOCUS}`,
	secondary: `px-4 py-2 border border-line-strong bg-surface text-fg data-hovered:bg-surface-muted ${FOCUS}`,
};

/**
 * The classes of a React Aria `Button` (or `SubmitButton`) of a variant.
 *
 * @param variant The kind of button.
 * @returns The class list.
 */
function buttonClass(variant: ButtonVariant): string {
	return `${SHAPE} ${VARIANTS[variant]}`;
}

export { buttonClass };
export type { ButtonVariant };
