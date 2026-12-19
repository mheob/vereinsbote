import type { ReactNode } from 'react';

/**
 * What an empty list or section shows instead of its entries.
 *
 * @param props The props.
 * @param props.children The text, and an action if there is one.
 * @returns The empty state.
 */
export function EmptyState({ children }: Readonly<{ children: ReactNode }>): ReactNode {
	return (
		<div className="rounded-control border border-dashed border-line px-4 py-6 text-center text-fg-muted">
			{children}
		</div>
	);
}
