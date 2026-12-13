import { isNotFound, isRedirect } from '@tanstack/react-router';

import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-error-message';
import { errorLabelWithCause } from '@/server/error-label';
import { reportError } from '@/server/monitoring/report';

/** What the client gets for any unexpected failure of a server function. */
class ServerFunctionError extends Error {
	public constructor() {
		super(SERVER_FUNCTION_ERROR_MESSAGE);
		this.name = 'ServerFunctionError';
	}
}

/**
 * What a failed server function sends to the client. Redirects and not-found results pass, they
 * are answers. Any other error is logged by code and replaced with `ServerFunctionError`: TanStack
 * Start would send the error with its message, which may carry a query, its parameters or other
 * internals. The domain refusals the pages show (a taken address, the last admin) are results, not
 * errors, so nothing the UI needs is lost.
 *
 * @param error What the server function threw.
 * @returns What to throw to the client instead.
 */
function publicError(error: unknown): unknown {
	if (isRedirect(error) || isNotFound(error)) return error;
	reportError('server function failed', error, errorLabelWithCause(error));
	return new ServerFunctionError();
}

export { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-error-message';
export { ServerFunctionError, publicError };
