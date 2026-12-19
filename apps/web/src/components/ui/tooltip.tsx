import type { ReactNode } from 'react';
import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';

/**
 * A short tip next to a control, shown on hover and on keyboard focus, e.g. the name of an entry
 * of the collapsed sidebar. The tip only repeats the control's accessible name; it is not the
 * name itself.
 *
 * @param props The props.
 * @param props.label The text of the tip.
 * @param props.children The control: a React Aria `Link` or `Button`, which take the trigger's
 *   props from its context (a plain element would not open the tip).
 * @param props.isDisabled Hides the tip, e.g. while the sidebar is expanded and shows the names.
 * @returns The control with its tip.
 */
export function Tooltip({
	children,
	isDisabled,
	label,
}: Readonly<{ children: ReactNode; isDisabled?: boolean; label: ReactNode }>): ReactNode {
	return (
		<TooltipTrigger delay={300} isDisabled={isDisabled}>
			{children}
			<AriaTooltip
				className="rounded-control bg-fg px-2.5 py-1 text-sm font-semibold text-surface shadow-card"
				offset={8}
				placement="end"
			>
				{label}
			</AriaTooltip>
		</TooltipTrigger>
	);
}
