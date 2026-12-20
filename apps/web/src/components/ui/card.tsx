import type { ReactNode, Ref } from 'react';

/** The tab index of an element that takes the focus by script only. */
const BY_SCRIPT = -1;

/**
 * A section of a page on its own surface: header, body and footer inside.
 *
 * @param props The props.
 * @param props.children The parts of the card.
 * @param props.as `section` (default) for a part of the page with a heading, `div` otherwise.
 * @param props.labelledBy The id of the card's heading (`CardHeader`'s `headingId`), which names
 *   the section for screen readers.
 * @returns The card.
 */
export function Card({
	as: Element = 'section',
	children,
	labelledBy,
}: Readonly<{ as?: 'div' | 'section'; children: ReactNode; labelledBy?: string }>): ReactNode {
	return (
		<Element
			aria-labelledby={labelledBy}
			className="rounded-card border border-line bg-surface shadow-card print:border-0 print:shadow-none"
		>
			{children}
		</Element>
	);
}

/**
 * The head of a card: its heading and a short description, set off from the body by a line.
 *
 * @param props The props.
 * @param props.title The heading.
 * @param props.description What the card is for, below the heading.
 * @param props.headingLevel The level of the heading, 2 by default (below the page's h1).
 * @param props.headingId The heading's id, for a form or table it names.
 * @param props.headingRef A ref for the heading, which then takes the focus by script (after a
 *   change that removed the element the focus was on).
 * @param props.actions Controls at the right of the head, e.g. a link to all entries.
 * @returns The head.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a ref is mutable by design
export function CardHeader({
	actions,
	description,
	headingId,
	headingLevel = 2,
	headingRef,
	title,
}: Readonly<{
	actions?: ReactNode;
	description?: ReactNode;
	headingId?: string;
	headingLevel?: 2 | 3;
	headingRef?: Ref<HTMLHeadingElement>;
	title: ReactNode;
}>): ReactNode {
	const Heading = headingLevel === 2 ? 'h2' : 'h3';
	return (
		<div className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<Heading
					className="text-base font-semibold outline-none"
					id={headingId}
					ref={headingRef}
					tabIndex={headingRef === undefined ? undefined : BY_SCRIPT}
				>
					{title}
				</Heading>
				{description === undefined ? null : (
					<div className="text-sm text-fg-muted">{description}</div>
				)}
			</div>
			{actions === undefined ? null : <div className="flex items-center gap-2">{actions}</div>}
		</div>
	);
}

/**
 * The body of a card, with the card's inner spacing.
 *
 * @param props The props.
 * @param props.children The content.
 * @returns The body.
 */
export function CardBody({ children }: Readonly<{ children: ReactNode }>): ReactNode {
	return <div className="flex flex-col gap-4 px-5 py-4">{children}</div>;
}

/**
 * The foot of a card: its buttons, at the right, set off by a line.
 *
 * @param props The props.
 * @param props.children The buttons.
 * @returns The foot.
 */
export function CardFooter({ children }: Readonly<{ children: ReactNode }>): ReactNode {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 print:hidden">
			{children}
		</div>
	);
}
