import type { ReactNode } from 'react';

/**
 * The content of a page inside the frame. `standard` keeps a readable width; `wide` takes the whole
 * width of the content area, for wide tables and the editor.
 *
 * @param props The props.
 * @param props.children The page header and the cards.
 * @param props.width The width, `standard` by default.
 * @returns The page.
 */
export function Page({
	children,
	width = 'standard',
}: Readonly<{ children: ReactNode; width?: 'standard' | 'wide' }>): ReactNode {
	const widthClass = width === 'standard' ? 'mx-auto w-full max-w-6xl' : 'w-full';
	return (
		<div
			className={`${widthClass} flex flex-col gap-6 p-4 sm:p-6 lg:p-8 print:block print:max-w-none print:p-0`}
		>
			{children}
		</div>
	);
}

/**
 * The head of a page: its name (the page's only h1), a description and the page's actions.
 *
 * @param props The props.
 * @param props.title The name of the page.
 * @param props.description What the page is for, below the name.
 * @param props.actions Buttons or links at the right, e.g. „Neu“.
 * @returns The head.
 */
export function PageHeader({
	actions,
	description,
	title,
}: Readonly<{ actions?: ReactNode; description?: ReactNode; title: ReactNode }>): ReactNode {
	return (
		<div className="flex flex-wrap items-end gap-4">
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<h1 className="text-2xl font-bold tracking-tight">{title}</h1>
				{description === undefined ? null : <p className="text-fg-muted">{description}</p>}
			</div>
			{actions === undefined ? null : (
				<div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
			)}
		</div>
	);
}
