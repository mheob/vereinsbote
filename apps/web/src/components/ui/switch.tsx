import type { ReactNode } from 'react';
import type { SwitchFieldProps } from 'react-aria-components';
import { SwitchButton, SwitchField, Text } from 'react-aria-components';

const TRACK =
	'flex h-6 w-11 shrink-0 items-center rounded-full bg-line-strong p-0.5 transition-colors group-data-disabled:opacity-60 group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-focus group-data-selected:bg-brand motion-reduce:transition-none';
const KNOB =
	'size-5 rounded-full bg-surface shadow-sm transition-transform group-data-selected:translate-x-5 motion-reduce:transition-none';

/**
 * A single yes/no setting (Design 5: a switch, not a checkbox): the track, its label and an
 * optional description under the label.
 *
 * @param props The props of React Aria's `SwitchField` plus the texts.
 * @param props.label The name of the setting.
 * @param props.description What the setting does.
 * @returns The switch.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React Aria's props hold refs and handlers, which are mutable by design
export function Switch({
	description,
	label,
	...props
}: Readonly<SwitchFieldProps & { description?: ReactNode; label: ReactNode }>): ReactNode {
	return (
		<SwitchField {...props} className="flex flex-col gap-1">
			<SwitchButton className="group flex items-center gap-3 self-start font-semibold">
				<span className={TRACK}>
					<span className={KNOB} />
				</span>
				{label}
			</SwitchButton>
			{description === undefined ? null : (
				<Text className="pl-14 text-sm text-fg-muted" slot="description">
					{description}
				</Text>
			)}
		</SwitchField>
	);
}
