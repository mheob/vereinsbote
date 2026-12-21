/*
 * The report of an unexpected error that leaves a request: thrown by an API route without its own
 * `try`/`catch` (the tick, the Resend webhook) or by a request middleware. Start would answer it
 * with a generic 500 and only print it. The outermost request middleware of `start.ts` hands such
 * an error here, then rethrows it unchanged. A failed server function never arrives: Start answers
 * it inside the request (`publicError` reported it). A failed page render does, rethrown after
 * `page render failed`; the door knows it and it is not reported twice.
 */
import { isNotFound, isRedirect } from '@tanstack/react-router';

import { errorLabelWithCause } from '@/server/error-label';
import { reportError, wasReported } from '@/server/monitoring/report';

const CLIENT_ERROR_MIN = 400;
const CLIENT_ERROR_MAX = 499;

function statusOf(value: unknown): unknown {
	if (typeof value !== 'object' || value === null) return undefined;
	return Reflect.get(value, 'status') ?? Reflect.get(value, 'statusCode');
}

function isClientStatus(status: unknown): boolean {
	return (
		typeof status === 'number' &&
		Number.isInteger(status) &&
		status >= CLIENT_ERROR_MIN &&
		status <= CLIENT_ERROR_MAX
	);
}

/**
 * Whether the error carries a client status (4xx), on itself or on its `cause`, the places Start
 * reads it from: Start answers with that status and such a refusal is no fault of the server. A
 * server status (5xx) is still reported.
 *
 * @param error What was thrown.
 * @returns True for a status from 400 to 499.
 */
function hasClientStatus(error: unknown): boolean {
	const cause: unknown =
		typeof error === 'object' && error !== null ? Reflect.get(error, 'cause') : undefined;
	return isClientStatus(statusOf(error)) || isClientStatus(statusOf(cause));
}

/**
 * Reports an error that left the request through the door (`request failed`), unless it is no
 * fault: a request the visitor cancelled, a redirect, a not-found, a response, an error with a
 * client status, or an error the door reported already.
 *
 * @param error What the rest of the request threw.
 * @param request The request, for its cancel signal.
 */
function reportRequestFailure(error: unknown, request: Request): void {
	if (request.signal.aborted) return;
	if (isRedirect(error) || isNotFound(error) || error instanceof Response) return;
	if (hasClientStatus(error) || wasReported(error)) return;
	reportError('request failed', error, errorLabelWithCause(error));
}

export { reportRequestFailure };
