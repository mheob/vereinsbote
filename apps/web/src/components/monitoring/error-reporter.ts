/*
 * The error reporter of the browser (design 8.2). It sends the type and the frames of script
 * files of an unexpected error to `/api/errors`, never its message, a URL or a value of a form. No
 * server import and no Sentry code: the server cuts the report into an event. Sending never throws
 * and never logs.
 */
import { isNotFound, isRedirect } from '@tanstack/react-router';

import { browserScriptPath } from '@/platform/script-path';
import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-error-message';
import type { ErrorReport } from '@/server/monitoring/browser-event';

const MAX_STACK_LENGTH = 8192;
const MAX_REPORTS = 10;
const REPORT_PATH = '/api/errors';
const ROOT_ROUTE_ID = '__root__';
const LAST_MATCH = -1;
const WITHOUT_LAST = -1;
const NAME_PATTERN = /^[\w.$]{1,100}$/u;
// V8: `    at f (file:1:2)`; Gecko and WebKit: `f@file:1:2` (the function may be empty).
const V8_FRAME_LINE = /^\s+at (?<rest>.+)$/u;
const GECKO_FRAME_LINE = /^[^@\s]*@.+:\d+:\d+$/u;
// Gecko and WebKit, with the function as WebKit writes it too (`global code@…`).
const GECKO_LINE = /^[^@]*@(?<location>.+)$/u;
const LINE_AND_COLUMN = /:\d+(?::\d+)?$/u;
// Where a frame of the engine's own code is: no address at all.
const NO_ADDRESS: ReadonlySet<string> = new Set(['<anonymous>', '[native code]', 'native']);
const LINE_BREAK = /\r?\n/u;
const NO_FRAME = -1;
const NOT_FOUND = -1;
// What `fetch` rejects with at the network level: Chrome, Firefox, Safari.
const FETCH_FAILURE_MESSAGES: ReadonlySet<string> = new Set([
	'Failed to fetch',
	'NetworkError when attempting to fetch resource.',
	'Load failed',
]);

/**
 * The text of a V8 stack after its header (`${name}: ${message}`), which V8 writes when the error
 * is made: the message may span lines that look like frames (`    at Erika Musterfrau (…)`). The
 * header ends after the whole message, also when the error got another name since. A message
 * that is empty, no string or not in the stack leaves the stack as it is: then the first frame
 * line ends the header.
 *
 * @param stack A V8 stack.
 * @param message The message of the error.
 * @param name The name of the error.
 * @returns The text after the message, or the whole stack.
 */
function afterMessage(stack: string, message: unknown, name: unknown): string {
	if (typeof message !== 'string' || message === '') return stack;
	const header = `${typeof name === 'string' ? name : ''}: ${message}`;
	if (stack.startsWith(header)) return stack.slice(header.length);
	const start = stack.indexOf(message);
	return start === NOT_FOUND ? stack : stack.slice(start + message.length);
}

/**
 * Where a frame line says its code is, without line and column: the URL or path of its file, or
 * `<anonymous>`, `[native code]` or `native` for the engine's own code.
 *
 * @param line A frame line.
 * @param v8 Whether it is a line of a V8 stack.
 * @returns The location, or null for a line that is no frame.
 */
function locationOf(line: string, v8: boolean): string | null {
	const rest = v8
		? V8_FRAME_LINE.exec(line)?.groups?.rest
		: GECKO_LINE.exec(line)?.groups?.location;
	if (rest === undefined) return null;
	// V8: `f (location)`, `f [as g] (location)`, or the location alone.
	const location =
		v8 && rest.endsWith(')')
			? rest.slice(rest.lastIndexOf('(') + 1, WITHOUT_LAST)
			: rest.replace(/^async /u, '');
	return location.replace(LINE_AND_COLUMN, '');
}

/**
 * Whether a frame line may leave the browser: it names a script file (`browserScriptPath`, the
 * server's rule) or the engine's own code. A frame of an inline script names the page, whose
 * address may hold a token or an ID, so its line stays here (design 8.2: never the URL).
 *
 * @param line A frame line.
 * @param v8 Whether it is a line of a V8 stack.
 * @returns True for a line to send.
 */
function isScriptFrame(line: string, v8: boolean): boolean {
	const location = locationOf(line, v8);
	if (location === null) return false;
	return NO_ADDRESS.has(location) || browserScriptPath(location) !== null;
}

/**
 * Cuts the message off a stack and keeps only the frames of script files. V8 starts its stack with
 * the message, which may span lines and carry personal data; Gecko and WebKit write no message.
 *
 * @param stack The stack text of an error.
 * @param message The message of the error, to find the end of V8's header.
 * @param name The name of the error, to find V8's header.
 * @returns The frame lines that name a script file or the engine, from the first frame on, at most
 *   8192 characters; empty without such a frame.
 */
function stackWithoutMessage(stack: string, message: unknown = '', name: unknown = ''): string {
	const v8 = stack.split(LINE_BREAK).some((line) => V8_FRAME_LINE.test(line));
	const lines = (v8 ? afterMessage(stack, message, name) : stack).split(LINE_BREAK);
	// A V8 stack has `at` lines: the first one ends the message. Only a stack without any is
	// searched for Gecko or WebKit frames, since a line of a V8 message may look like one.
	const first = lines.findIndex((line) => (v8 ? V8_FRAME_LINE : GECKO_FRAME_LINE).test(line));
	if (first === NO_FRAME) return '';
	return lines
		.slice(first)
		.filter((line) => isScriptFrame(line, v8))
		.join('\n')
		.slice(0, MAX_STACK_LENGTH);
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
	const { message, name, stack }: Readonly<Partial<Record<'message' | 'name' | 'stack', unknown>>> =
		error;
	return {
		kind,
		name: typeof name === 'string' && NAME_PATTERN.test(name) ? name : 'Error',
		route,
		stack: typeof stack === 'string' ? stackWithoutMessage(stack, message, name) : '',
	};
}

interface ErrorReporter {
	/** Reports an error; the route ID is the one of the moment unless `route` names another. */
	report: (kind: ErrorReport['kind'], error: unknown, route?: string) => void;
}

/** What the reporter reads of the router: the route ID of each match, the deepest last. */
type RouterMatches = Readonly<{
	state: Readonly<{ matches: readonly Readonly<{ routeId: string }>[] }>;
}>;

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
		report(kind, error, at) {
			if (paused() || seen.size >= maxReports) return;
			const report = toErrorReport(kind, error, at ?? route());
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

/** A route error the router caught before the reporter was installed, with its route of then. */
interface PendingRouteError {
	readonly error: unknown;
	readonly route: string;
}

/*
 * The route errors caught before the reporter is installed, at most 10: the router catches an
 * error of the first render or hydration in the commit that shows the error page, before the
 * mount's effect installs the reporter. Kept only in the browser and only until it is known
 * whether the instance reports (`discardRouteErrors` drops them and keeps no more).
 */
let pendingRouteErrors: PendingRouteError[] = [];
let keepingRouteErrors = true;

/**
 * Hands the route errors kept before the installation to the reporter, through its own limit and
 * duplicate check, and empties the list.
 *
 * @param reporter The reporter just installed.
 */
function replayRouteErrors(reporter: Readonly<ErrorReporter>): void {
	const pending = pendingRouteErrors;
	pendingRouteErrors = [];
	keepingRouteErrors = true;
	for (const { error, route } of pending) reporter.report('route', error, route);
}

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
 * events and to `reportRouteError`, and sends the route errors kept before (`reportRouteError`).
 * Once per document: a second call attaches nothing more.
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
	replayRouteErrors(reporter);
	return current.detach;
}

/**
 * Drops the route errors caught before the reporter was installed and keeps no more: the instance
 * does not report errors (`reportErrors` is false).
 */
function discardRouteErrors(): void {
	pendingRouteErrors = [];
	keepingRouteErrors = false;
}

/**
 * The route ID of the deepest match of the router, the route the visitor is on.
 *
 * @param router The router.
 * @returns The route ID, `__root__` without a match.
 */
function activeRouteId(router: RouterMatches): string {
	return router.state.matches.at(LAST_MATCH)?.routeId ?? ROOT_ROUTE_ID;
}

/**
 * Reports an error the router caught (its `defaultOnCatch`) with the route it was caught on.
 * While no reporter is installed, in the browser, it keeps the error until one is (at most 10,
 * see `pendingRouteErrors`); on the server and once the instance turned out to report nothing
 * (`discardRouteErrors`) it does nothing.
 *
 * @param error What the router caught.
 * @param route The route ID of the moment it was caught.
 */
function reportRouteError(error: unknown, route: string): void {
	if (installed !== null) {
		installed.reporter.report('route', error, route);
		return;
	}
	// On the server, a module outlives the request: nothing may stay behind there.
	if (!keepingRouteErrors || !('window' in globalThis) || isExpected(error)) return;
	if (pendingRouteErrors.length < MAX_REPORTS) pendingRouteErrors.push({ error, route });
}

export {
	activeRouteId,
	createErrorReporter,
	discardRouteErrors,
	installErrorReporter,
	reportRouteError,
	stackWithoutMessage,
	toErrorReport,
};
export type { ErrorReporter, ReporterTarget };
