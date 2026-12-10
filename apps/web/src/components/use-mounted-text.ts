import { useEffect, useState } from 'react';

/** How long a live region stays empty after it mounted, in milliseconds. */
const ANNOUNCE_DELAY_MS = 100;

/**
 * The text for a live region that must not hold it at mount: some screen readers do not read a
 * region that is rendered with its text already in it, so the region mounts empty and gets the
 * text a moment later.
 *
 * @param text The text; null for none.
 * @param delayMs How long after mount the text appears.
 * @returns Null until `delayMs` after mount, then always the current text.
 */
export function useMountedText(
	text: string | null,
	delayMs: number = ANNOUNCE_DELAY_MS,
): string | null {
	const [mounted, setMounted] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => {
			setMounted(true);
		}, delayMs);
		return () => {
			clearTimeout(timer);
		};
	}, [delayMs]);
	return mounted ? text : null;
}
