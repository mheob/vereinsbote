import type { ErrorEvent, Event, Exception, StackFrame } from '@sentry/core';
import { createStackParser } from '@sentry/core';
import { nodeStackLineParser } from '@sentry/core/server';

import type { PlatformName } from '@/platform/platform';
import { errorLabelWithCause } from '@/server/error-label';

type MonitoringRuntime = PlatformName | 'browser';

const MAX_FRAMES = 50;
const NAME_PATTERN = /^[\w.$]{1,100}$/u;
const FUNCTION_PATTERN = /^[\w$.<>[\] /-]{1,100}$/u;
const QUERY_AND_FRAGMENT = /[?#].*$/u;
const FILE_SCHEME = /^file:\/\//u;
const ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/iu;
// Greedy: the last `node_modules/`. Lazy: the first `dist/` or `.vercel/output/`.
const FROM_LAST_MODULES = /^.*(?<rest>node_modules\/.*)$/u;
const FROM_FIRST_BUILD = /^(?:.*?\/)?(?<rest>(?:dist|\.vercel\/output)\/.*)$/u;
const FILE_NAME = /[^/]*$/u;
const parseStack = createStackParser(nodeStackLineParser());

/**
 * Shortens the file name of a server frame to what helps and reveals no directory of the
 * host: query, fragment, `file://` and origin fall away; a path with `node_modules/` stays
 * from the last one, otherwise from the first `dist/` or `.vercel/output/`, otherwise only
 * the file name remains.
 *
 * @param filename The file name of a frame as the stack parser found it.
 * @returns The shortened name.
 */
function trimFilename(filename: string): string {
	if (filename.startsWith('node:')) return filename;
	const path = filename
		.replace(QUERY_AND_FRAGMENT, '')
		.replace(FILE_SCHEME, '')
		.replace(ORIGIN, '');
	const rest =
		FROM_LAST_MODULES.exec(path)?.groups?.rest ?? FROM_FIRST_BUILD.exec(path)?.groups?.rest;
	return rest ?? FILE_NAME.exec(path)?.[0] ?? path;
}

function isInApp(filename: string | undefined): boolean {
	return (
		filename !== undefined && !filename.startsWith('node:') && !filename.includes('node_modules/')
	);
}

function frameFunction(name: string | undefined): string {
	return name !== undefined && FUNCTION_PATTERN.test(name) ? name : '?';
}

/**
 * Reduces frames to the five allowed fields, the 50 newest of them (frames run oldest to
 * newest). `in_app` is false for `node_modules/` and `node:` whatever the parser said, and a
 * function name of odd characters becomes `?`.
 *
 * @param frames The frames of a stack parser or of an incoming event.
 * @param trim Shortens a file name (`trimFilename` on the server).
 * @returns New frame objects.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's StackFrame is a mutable interface
function toFrames(frames: readonly StackFrame[], trim: (filename: string) => string): StackFrame[] {
	return frames.slice(-MAX_FRAMES).map((frame) => {
		const filename = typeof frame.filename === 'string' ? trim(frame.filename) : undefined;
		const result: StackFrame = {
			function: frameFunction(frame.function),
			in_app: isInApp(filename),
		};
		if (filename !== undefined) result.filename = filename;
		if (typeof frame.lineno === 'number') result.lineno = frame.lineno;
		if (typeof frame.colno === 'number') result.colno = frame.colno;
		return result;
	});
}

function errorType(error: unknown): string {
	if (!(error instanceof Error)) return 'Report';
	return NAME_PATTERN.test(error.name) ? error.name : 'Error';
}

function errorValue(error: unknown): string {
	if (error instanceof Error) return errorLabelWithCause(error);
	return typeof error === 'string' ? error : 'unknown';
}

/**
 * Builds the event of an error caught on the server (design 7.2): the type, the label, the
 * frames, the tags and the fingerprint. The message and every field of the error stay out.
 *
 * @param source The fixed text the caller logs.
 * @param error What was thrown, or a code as a string.
 * @param runtime The platform the code runs on.
 * @returns An event for the client; the client's `beforeSend` adds nothing back.
 */
function serverEvent(source: string, error: unknown, runtime: PlatformName): ErrorEvent {
	const stack = error instanceof Error ? error.stack : undefined;
	const frames = typeof stack === 'string' ? toFrames(parseStack(stack), trimFilename) : [];
	return {
		exception: {
			values: [
				{
					mechanism: { handled: true, type: 'generic' },
					...(frames.length > 0 ? { stacktrace: { frames } } : {}),
					type: errorType(error),
					value: errorValue(error),
				},
			],
		},
		fingerprint: ['{{ default }}', source],
		level: 'error',
		platform: 'node',
		tags: { runtime, source },
		type: undefined,
	};
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Event is a mutable interface
function stringFields(event: Event): Event {
	const out: Event = {};
	if (typeof event.event_id === 'string') out.event_id = event.event_id;
	if (typeof event.level === 'string') out.level = event.level;
	if (typeof event.platform === 'string') out.platform = event.platform;
	if (typeof event.release === 'string') out.release = event.release;
	if (typeof event.environment === 'string') out.environment = event.environment;
	if (typeof event.timestamp === 'number') out.timestamp = event.timestamp;
	return out;
}

function sanitizeTags(tags: Readonly<Record<string, unknown>>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const key of ['source', 'runtime', 'route']) {
		const tag = tags[key];
		if (typeof tag === 'string') out[key] = tag;
	}
	return out;
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Exception is a mutable interface
function sanitizeException(first: Exception): Exception {
	const out: Exception = {};
	if (typeof first.type === 'string') out.type = first.type;
	if (typeof first.value === 'string') out.value = first.value;
	if (first.mechanism !== undefined)
		out.mechanism = { handled: first.mechanism.handled !== false, type: 'generic' };
	const frames = first.stacktrace?.frames;
	if (Array.isArray(frames)) out.stacktrace = { frames: toFrames(frames, (filename) => filename) };
	return out;
}

/**
 * The positive list: a new event built only from the allowed fields, whatever the client or
 * an integration added. It is the `beforeSend` of the client and never touches its input.
 *
 * @param event Any event.
 * @returns A new event.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Event is a mutable interface
function sanitizeEvent(event: Event): ErrorEvent {
	const out: ErrorEvent = { ...stringFields(event), type: undefined };
	if (event.tags !== undefined) out.tags = sanitizeTags(event.tags);
	if (Array.isArray(event.fingerprint)) {
		out.fingerprint = event.fingerprint.filter((part): part is string => typeof part === 'string');
	}
	const first = event.exception?.values?.[0];
	if (first !== undefined) out.exception = { values: [sanitizeException(first)] };
	return out;
}

/**
 * The key the throttle knows an error by: `source|value|route|<filename>:<function>` of the
 * newest frame that belongs to the app (the last one of the array), empty when there is none.
 *
 * @param event An event built by `serverEvent` or from a browser report.
 * @returns The key.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's ErrorEvent is a mutable interface
function throttleKey(event: ErrorEvent): string {
	const exception = event.exception?.values?.[0];
	const frames = exception?.stacktrace?.frames ?? [];
	const top = frames.findLast((frame) => frame.in_app === true);
	const where = top === undefined ? '' : `${top.filename ?? ''}:${top.function ?? ''}`;
	return [event.tags?.source ?? '', exception?.value ?? '', event.tags?.route ?? '', where].join(
		'|',
	);
}

export { sanitizeEvent, serverEvent, throttleKey, toFrames, trimFilename };
export type { MonitoringRuntime };
