import type { ReactNode } from 'react';
import { RadioButton, RadioField } from 'react-aria-components';

const radioClass = 'flex items-center gap-2 data-disabled:text-fg-muted';

/**
 * One choice of a radio group: a ring that fills when selected.
 *
 * @param props The props.
 * @param props.value The value of the choice.
 * @param props.label The visible label.
 * @param props.isDisabled Whether the choice is unavailable.
 * @returns The radio.
 */
export function Choice({
	isDisabled = false,
	label,
	value,
}: Readonly<{ value: string; label: string; isDisabled?: boolean }>): ReactNode {
	return (
		<RadioField isDisabled={isDisabled} value={value}>
			<RadioButton className={radioClass}>
				{({ isFocusVisible, isSelected }) => (
					<>
						<span
							className={`size-5 rounded-full border-2 ${isSelected ? 'border-brand bg-brand shadow-[inset_0_0_0_3px_var(--vb-surface)]' : 'border-line-strong'} ${isFocusVisible ? 'outline-2 outline-offset-2 outline-focus' : ''}`}
						/>
						{label}
					</>
				)}
			</RadioButton>
		</RadioField>
	);
}
