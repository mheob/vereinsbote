import type { ReactNode } from 'react';
import { CheckboxButton, CheckboxField, Text } from 'react-aria-components';

import { CheckIcon } from '@/components/icons';
import { checkboxBoxClass, checkboxClass } from '@/components/styles';

/**
 * A checkbox with its label, alone or in a `CheckboxGroup` (then with `value`), and an optional
 * description below it.
 *
 * @param props The props.
 * @param props.description The description, linked to the checkbox; none by default.
 * @param props.isReadOnly Whether it cannot be changed (it stays focusable and announced).
 * @param props.isSelected Whether it is ticked, outside a group.
 * @param props.label The label.
 * @param props.onChange Called with the new state, outside a group.
 * @param props.value The value in a checkbox group.
 * @returns The checkbox.
 */
export function LabelledCheckbox({
	description,
	isReadOnly,
	isSelected,
	label,
	onChange,
	value,
}: Readonly<{
	description?: string;
	isReadOnly?: boolean;
	isSelected?: boolean;
	label: string;
	onChange?: (isSelected: boolean) => void;
	value?: string;
}>): ReactNode {
	return (
		<CheckboxField
			className="flex flex-col gap-1"
			isReadOnly={isReadOnly}
			isSelected={isSelected}
			onChange={onChange}
			value={value}
		>
			<CheckboxButton className={checkboxClass}>
				{({ isSelected: checked }) => (
					<>
						<span className={checkboxBoxClass}>{checked ? <CheckIcon /> : null}</span>
						{label}
					</>
				)}
			</CheckboxButton>
			{description === undefined ? null : (
				<Text className="max-w-2xl text-sm text-gray-700" slot="description">
					{description}
				</Text>
			)}
		</CheckboxField>
	);
}
