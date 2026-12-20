import type { ReactNode } from 'react';
import { useCallback } from 'react';

import { EmptyState } from '@/components/ui/empty-state';

/*
 * The class lists the tables of the admin pages share: a muted column header in small capitals,
 * rows set off by a line, the card's inner spacing in each cell.
 */

/** The caption of a table that names the card it fills. */
export const captionClass = 'border-b border-line px-5 py-4 text-left text-base font-semibold';

/** A column header (`th` or React Aria's `Column`). */
export const columnHeaderClass =
	'bg-surface-muted px-5 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';

/** React Aria's `Table`, focusable as a grid. */
export const gridClass =
	'w-full border-collapse outline-none data-focus-visible:outline-2 data-focus-visible:outline-focus';

/** A row of React Aria's `Table`. */
export const gridRowClass =
	'border-t border-line outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';

/** A cell of React Aria's `Table`. */
export const gridCellClass =
	'px-5 py-3 align-top outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';

/**
 * What a React Aria `Table` without rows shows, for its `renderEmptyState`.
 *
 * @param text The text of the empty state.
 * @returns The render function.
 */
export function useTableEmptyState(text: string): () => ReactNode {
	return useCallback(
		() => (
			<div className="p-5">
				<EmptyState>{text}</EmptyState>
			</div>
		),
		[text],
	);
}
