import { Check, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CheckboxFieldProps } from 'react-aria-components';
import { CheckboxButton, CheckboxField } from 'react-aria-components';

const BOX =
	'flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px] border-line-strong bg-surface text-on-brand transition-colors group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-focus group-data-invalid:border-danger group-data-disabled:opacity-60 group-data-selected:border-brand group-data-selected:bg-brand group-data-indeterminate:border-brand group-data-indeterminate:bg-brand';

/**
 * A checkbox for a choice among several, a filter or a cell of a matrix (Design 5). A single
 * yes/no setting is a `Switch`.
 *
 * @param props The props of React Aria's `CheckboxField`.
 * @param props.children The label; without one, name it with `aria-label`.
 * @returns The checkbox.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React Aria's props hold refs and handlers, which are mutable by design
export function Checkbox({
	children,
	...props
}: Readonly<CheckboxFieldProps & { children?: ReactNode }>): ReactNode {
	return (
		<CheckboxField {...props}>
			<CheckboxButton className="group flex items-center gap-2">
				{({ isIndeterminate, isSelected }) => (
					<>
						<span className={BOX}>
							{isIndeterminate ? (
								<Minus aria-hidden="true" className="size-3.5" strokeWidth={3} />
							) : null}
							{isSelected && !isIndeterminate ? (
								<Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
							) : null}
						</span>
						{children}
					</>
				)}
			</CheckboxButton>
		</CheckboxField>
	);
}
