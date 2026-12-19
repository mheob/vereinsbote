/** Tailwind's `lg`: from this width on the sidebar stands beside the content, the drawer is hidden. */
const WIDE_SCREEN = '(min-width: 64rem)';

/** The part of `matchMedia`'s answer the drawer listens to. */
interface WidthQuery {
	readonly matches: boolean;
	addEventListener: (type: 'change', listener: () => void) => void;
	removeEventListener: (type: 'change', listener: () => void) => void;
}

/**
 * Closes the drawer once the window becomes wide (a tablet turned to landscape). The drawer's
 * overlay is hidden from `lg` on, but its modal would keep the page `aria-hidden` and unscrollable
 * until it is closed, and there is nothing left to tap.
 *
 * @param query The answer of `matchMedia(WIDE_SCREEN)`.
 * @param close Closes the drawer.
 * @returns A function that stops listening.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a media query list is a live browser object, mutable by design
function closeOnWideScreen(query: WidthQuery, close: () => void): () => void {
	const onChange = (): void => {
		if (query.matches) close();
	};
	query.addEventListener('change', onChange);
	return () => {
		query.removeEventListener('change', onChange);
	};
}

export { closeOnWideScreen, WIDE_SCREEN };
export type { WidthQuery };
