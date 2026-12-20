import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Fragment, useMemo } from 'react';

import { Card, CardBody, CardHeader } from '@/components/ui/card';

import type { Line } from './dashboard-texts';

/**
 * The grid of a dashboard section's parts: one column, two from `lg`; a wide part takes both.
 */
export const PARTS_GRID = 'grid grid-cols-1 gap-6 lg:grid-cols-2';

/**
 * A part of a dashboard section as a card under a heading of its own (Design 10.3), with an icon
 * in the corner. Not a landmark: the sections are, and a page of several areas would otherwise
 * hold dozens.
 *
 * @param props The props.
 * @param props.children What the part shows.
 * @param props.heading The part's heading.
 * @param props.icon The Lucide icon in the card's corner, which only decorates.
 * @param props.wide Whether the part takes the whole width of the grid (tables).
 * @returns The part.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an icon is a component, a function
export function DashboardPart({
	children,
	heading,
	icon: Icon,
	wide = false,
}: Readonly<{
	children: ReactNode;
	heading: string;
	icon?: LucideIcon;
	wide?: boolean;
}>): ReactNode {
	const corner = useMemo(
		() =>
			Icon === undefined ? undefined : <Icon aria-hidden="true" className="size-5 text-fg-muted" />,
		[Icon],
	);
	return (
		<div className={wide ? 'min-w-0 lg:col-span-2' : 'min-w-0'}>
			<Card as="div">
				<CardHeader actions={corner} headingLevel={3} title={heading} />
				<CardBody>{children}</CardBody>
			</Card>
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
		<dl className="grid grid-cols-[1fr_max-content] gap-x-6 gap-y-2">
			{lines.map(({ id, label, value }) => (
				<Fragment key={id}>
					<dt className="text-fg-muted">{label}</dt>
					<dd className="text-right font-semibold tabular-nums">{value}</dd>
				</Fragment>
			))}
		</dl>
	);
}
