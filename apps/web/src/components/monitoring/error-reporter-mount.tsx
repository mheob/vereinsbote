import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

import { activeRouteId, discardRouteErrors, installErrorReporter } from './error-reporter';

/** The cleanup of the effect when nothing was attached. */
function nothingToDetach(): void {
	// Reporting is off: no listener was attached.
}

/**
 * Attaches the error reporter to the document once the page is in the browser, when the instance
 * has error monitoring (`reportErrors`); then it also sends the route errors the router caught
 * before. Without it, those are dropped. The route is the ID of the deepest match, read when an
 * error happens.
 *
 * @param props The props.
 * @param props.enabled Whether the instance reports errors.
 * @returns Nothing.
 */
export function ErrorReporterMount({ enabled }: Readonly<{ enabled: boolean }>): null {
	const router = useRouter();
	useEffect(() => {
		if (!enabled) {
			discardRouteErrors();
			return nothingToDetach;
		}
		return installErrorReporter(
			// oxlint-disable-next-line unicorn/prefer-global-this -- the browser's window, not a worker's scope
			window,
			() => activeRouteId(router),
		);
	}, [enabled, router]);
	return null;
}
