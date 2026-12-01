import { Fragment } from 'react';
import type { ReactNode } from 'react';

import type { Line } from './dashboard-texts';

/**
 * A part of a dashboard section, under a heading of its own (Design 10.3). Not a landmark: the
 * sections are, and a page of several areas would otherwise hold dozens.
 *
 * @param props The props.
 * @param props.children What the part shows.
 * @param props.heading The part's heading.
 * @returns The part.
 */
export function DashboardPart({
	children,
	heading,
}: Readonly<{ children: ReactNode; heading: string }>): ReactNode {
	return (
		<div className="flex flex-col gap-2">
			<h3 className="text-lg font-bold">{heading}</h3>
			{children}
		</div>
	);
}

/**
 * Numbers or ages with their labels, as a description list.
 *
 * @param props The props.
 * @param props.lines The labels with their values.
 * @returns The list.
 */
export function LineList({ lines }: Readonly<{ lines: readonly Line[] }>): ReactNode {
	return (
		<dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
			{lines.map(({ id, label, value }) => (
				<Fragment key={id}>
					<dt className="font-semibold">{label}</dt>
					<dd>{value}</dd>
				</Fragment>
			))}
		</dl>
	);
}
