/*
 * The report of a page whose server render fails before React has sent its first part (the
 * shell). Start then answers 500 with JSON: no page reaches the browser, so its reporter never
 * runs. Start calls the render only for a document request whose loaders ran: never for a server
 * function, an API route, a redirect or a request that does not accept HTML. Whatever reaches the
 * browser is reported there and not here: an error page of a failed loader and a part React renders
 * again in the browser fail there once more (`defaultOnCatch`).
 */
import { type AnyRouter, isNotFound, isRedirect } from '@tanstack/react-router';
import type { HandlerCallback } from '@tanstack/react-start/server';

import { errorLabelWithCause } from '@/server/error-label';
import { reportError } from '@/server/monitoring/report';

/**
 * Wraps the render of Start's server entry so that a render that fails is reported once
 * (`page render failed`) and then fails as before.
 *
 * @param render The render, `defaultStreamHandler` in the app.
 * @returns The render with the report.
 */
function reportingRenderFailures<TRouter extends AnyRouter>(
	render: HandlerCallback<TRouter>,
): HandlerCallback<TRouter> {
	return async (context) => {
		try {
			return await render(context);
		} catch (error) {
			// A request the visitor cancelled ends its render too: no fault of the page. A redirect or a
			// not-found thrown while rendering is no error either; Start answers it as such.
			if (!context.request.signal.aborted && !isRedirect(error) && !isNotFound(error)) {
				reportError('page render failed', error, errorLabelWithCause(error));
			}
			throw error;
		}
	};
}

export { reportingRenderFailures };
