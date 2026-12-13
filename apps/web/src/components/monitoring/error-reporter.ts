/*
 * The error reporter of the browser (design 8.2). It sends the type and the frames of an
 * unexpected error to `/api/errors`, never its message, a URL or a value of a form. No server
 * import and no Sentry code: the server cuts the report into an event. Sending never throws and
 * never logs.
 */
import { isNotFound, isRedirect } from '@tanstack/react-router';

import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-error-message';
import type { ErrorReport } from '@/server/monitoring/browser-event';

const MAX_STACK_LENGTH = 8192;
const MAX_REPORTS = 10;
const REPORT_PATH = '/api/errors';
const NAME_PATTERN = /^[\w.$]{1,100}$/u;
// V8: `    at f (file:1:2)`; Gecko and WebKit: `f@file:1:2` (the function may be empty).
const V8_FRAME_LINE = /^\s+at /u;
const GECKO_FRAME_LINE = /^[^@\s]*@.+:\d+:\d+$/u;
const LINE_BREAK = /\r?\n/u;
const NO_FRAME = -1;
// What `fetch` rejects with at the network level: Chrome, Firefox, Safari.
const FETCH_FAILURE_MESSAGES: ReadonlySet<string> = new Set([
	'Failed to fetch',
	'NetworkError when attempting to fetch resource.',
	'Load failed',
]);

/**
 * Cuts the message off a stack: V8 starts its stack with the message, which may span lines and
 * carry personal data. Only the lines from the first frame on stay.
 *
 * @param stack The stack text of an error.
 * @returns The stack from its first frame line, at most 8192 characters; empty without a frame.
 */
function stackWithoutMessage(stack: string): string {
	const lines = stack.split(LINE_BREAK);
	// A V8 stack has `at` lines: the first one ends the message. Only a stack without any is
	// searched for Gecko or WebKit frames, since a line of a V8 message may look like one.
	const v8 = lines.findIndex((line) => V8_FRAME_LINE.test(line));
	const first = v8 === NO_FRAME ? lines.findIndex((line) => GECKO_FRAME_LINE.test(line)) : v8;
	return first === NO_FRAME ? '' : lines.slice(first).join('\n').slice(0, MAX_STACK_LENGTH);
}

/**
 * Tells an error the app expects from one it should hear about: a failed server function (the
 * server reported it already), a redirect, a not-found result and a fetch that failed at the
 * network level. The last is a condition of the visitor, not a fault of the code: offline, or a
 * request the browser cancelled because the page was left. The app fetches same-origin only, so a
 * CSP or CORS block, which has the same message, cannot hide a bug here. The message is compared
 * here, in the browser, and is never sent.
 *
 * @param error What was thrown.
 * @returns Whether the error is an answer, not a fault.
 */
function isExpected(error: unknown): boolean {
	if (isRedirect(error) || isNotFound(error)) return true;
	if (error instanceof TypeError && FETCH_FAILURE_MESSAGES.has(error.message)) return true;
	return (
		error instanceof Error &&
		(error.name === 'ServerFunctionError' || error.message === SERVER_FUNCTION_ERROR_MESSAGE)
	);
}

/**
 * Builds the report of an error, with its type and frames only.
 *
 * @param kind Where the error came from.
 * @param error What was thrown.
 * @param route The route ID of the active match.
 * @returns The report, or null for an error that is not reported.
 */
function toErrorReport(
	kind: ErrorReport['kind'],
	error: unknown,
	route: string,
): ErrorReport | null {
	if (isExpected(error)) return null;
	if (!(error instanceof Error)) return { kind, name: 'NonError', route, stack: '' };
	return {
		kind,
		name: NAME_PATTERN.test(error.name) ? error.name : 'Error',
		route,
		stack: stackWithoutMessage(typeof error.stack === 'string' ? error.stack : ''),
	};
}

interface ErrorReporter {
	report: (kind: ErrorReport['kind'], error: unknown) => void;
}

/** What the reporter needs of the window: its listeners. */
interface ReporterTarget {
	readonly addEventListener: (type: string, listener: (event: ReporterEvent) => void) => void;
	readonly removeEventListener: (type: string, listener: (event: ReporterEvent) => void) => void;
}

/** The part of an `ErrorEvent` and of a `PromiseRejectionEvent` the reporter reads. */
type ReporterEvent = Readonly<{ error?: unknown; reason?: unknown; type: string }>;

/**
 * Does nothing. A failed report is dropped: no retry, no log.
 */
function ignore(): void {
	// Dropped on purpose: a reporter that fails must not cause errors of its own.
}

/**
 * Creates a reporter that hands at most `maxReports` different reports to `send`: the same error
 * (type and first frame) goes once.
 *
 * @param options The options.
 * @param options.send Sends a report; must not throw.
 * @param options.route Returns the route ID of the active match.
 * @param options.maxReports How many reports to send, 10 by default.
 * @param options.paused Tells whether to send nothing for now; a report made meanwhile is dropped
 * and uses up no slot.
 * @returns The reporter.
 */
function createErrorReporter(
	options: Readonly<{
		maxReports?: number;
		paused?: () => boolean;
		route: () => string;
		send: (report: ErrorReport) => void;
	}>,
): ErrorReporter {
	const { maxReports = MAX_REPORTS, paused = () => false, route, send } = options;
	const seen = new Set<string>();
	return {
		report(kind, error) {
			if (paused() || seen.size >= maxReports) return;
			const report = toErrorReport(kind, error, route());
			if (report === null) return;
			const key = `${report.name}\n${report.stack.split(LINE_BREAK)[0] ?? ''}`;
			if (seen.has(key)) return;
			seen.add(key);
			send(report);
		},
	};
}

/**
 * Posts a report to the server. A failure is dropped: no retry, no log.
 *
 * @param report The report.
 */
function postReport(report: ErrorReport): void {
	try {
		fetch(REPORT_PATH, {
			body: JSON.stringify(report),
			credentials: 'same-origin',
			headers: { 'content-type': 'application/json' },
			keepalive: true,
			method: 'POST',
			// oxlint-disable-next-line promise/prefer-await-to-then -- a floating promise, nothing waits for it
		}).catch(ignore);
	} catch {
		ignore();
	}
}

let installed: { detach: () => void; reporter: ErrorReporter } | null = null;

/**
 * Listens to the window for the reporter and returns the function that stops it.
 *
 * @param target The window.
 * @param report Reports an error of a kind.
 * @param setHidden Tells the reporter whether the page is being left.
 * @returns A function that removes the listeners.
 */
function listen(
	target: ReporterTarget,
	report: ErrorReporter['report'],
	setHidden: (hidden: boolean) => void,
): () => void {
	// A window `error` without an error (a ResizeObserver notice, "Script error.") has no type and
	// no frames to report.
	const onError = (event: ReporterEvent): void => {
		if (event.error !== null && event.error !== undefined) report('error', event.error);
	};
	const onRejection = (event: ReporterEvent): void => {
		report('rejection', event.reason);
	};
	const onPageHide = (): void => {
		setHidden(true);
	};
	const onPageShow = (): void => {
		setHidden(false);
	};
	const listeners = {
		error: onError,
		pagehide: onPageHide,
		pageshow: onPageShow,
		unhandledrejection: onRejection,
	};
	for (const [type, listener] of Object.entries(listeners)) target.addEventListener(type, listener);
	return () => {
		for (const [type, listener] of Object.entries(listeners))
			target.removeEventListener(type, listener);
	};
}

/**
 * Attaches the reporter to the window's `error`, `unhandledrejection`, `pagehide` and `pageshow`
 * events and to `reportRouteError`. Once per document: a second call attaches nothing more.
 * Between `pagehide` and the next `pageshow` the page is being left (or sits in the bfcache): the
 * browser cancels its requests then, and what fails is no fault of the app, so nothing is sent.
 *
 * @param target The window.
 * @param route Returns the route ID of the active match.
 * @returns A function that detaches it again.
 */
function installErrorReporter(target: ReporterTarget, route: () => string): () => void {
	if (installed !== null) return ignore;
	let hidden = false;
	const reporter = createErrorReporter({ paused: () => hidden, route, send: postReport });
	const stop = listen(target, reporter.report, (value) => {
		hidden = value;
	});
	const current = {
		detach: () => {
			stop();
			if (installed === current) installed = null;
		},
		reporter,
	};
	installed = current;
	return current.detach;
}

/**
 * Attaches the reporter when the instance has error monitoring.
 *
 * @param enabled Whether the instance reports errors (`reportErrors`).
 * @param target The window.
 * @param route Returns the route ID of the active match.
 * @returns A function that detaches the reporter again.
 */
function startErrorReporter(
	enabled: boolean,
	target: ReporterTarget,
	route: () => string,
): () => void {
	return enabled ? installErrorReporter(target, route) : ignore;
}

/**
 * Reports an error the router caught (its `defaultOnCatch`). Without an installed reporter, which
 * is on the server, on an instance without a DSN and before mounting, it does nothing.
 *
 * @param error What the router caught.
 */
function reportRouteError(error: unknown): void {
	installed?.reporter.report('route', error);
}

export {
	createErrorReporter,
	installErrorReporter,
	reportRouteError,
	stackWithoutMessage,
	startErrorReporter,
	toErrorReport,
};
export type { ErrorReporter, ReporterTarget };
