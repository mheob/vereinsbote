import type { ErrorEvent, Event, Exception, StackFrame } from '@sentry/core';
import { createStackParser } from '@sentry/core';
import { nodeStackLineParser } from '@sentry/core/server';

import type { PlatformName } from '@/platform/platform';

type MonitoringRuntime = PlatformName | 'browser';

const MAX_FRAMES = 50;
const NAME_PATTERN = /^[\w.$]{1,100}$/u;
const FUNCTION_PATTERN = /^[\w$.<>[\] /-]{1,100}$/u;
const CODE_PATTERN = /^[\w.$:-]{1,64}$/u;
const STRING_CODE_PATTERN = /^[\w.$:-]{1,64}(?: \d{1,5})?$/u;
const VALUE_PATTERN =
	/^(?:[\w.$:-]{1,100}(?: \(cause: [\w.$:-]{1,100}\))?|[\w.$:-]{1,64} \d{1,5})$/u;
const SAFE_FILENAME =
	/^(?:node:[\w.$/+-]{1,200}|(?:node_modules\/(?:@[\w.-]{1,100}\/)?)?[\w.$/+-]{1,200}|<redacted>)$/u;
const FRAME_LINE = /^\s+at /u;
const ENVIRONMENT_PATTERN = /^[a-z0-9_.-]{1,64}$/u;
const RELEASE_PATTERN = /^vereinsbote@[\w.+-]{1,64}$/u;
const EVENT_ID_PATTERN = /^[\w-]{1,64}$/u;
const MAX_TAG_LENGTH = 200;
const REDACTED = '<redacted>';
const NOT_FOUND = -1;
const BROWSER_PATH = /^\/[\w./-]{1,200}$/u;
const SCRIPT_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx'] as const;
const FILE_SCHEME = /^file:\/\//u;
const ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/iu;
// Greedy: the last `node_modules/`. Lazy: the first `dist/` or `.vercel/output/`.
const FROM_LAST_MODULES = /^.*(?<rest>node_modules\/.*)$/u;
const FROM_FIRST_BUILD = /^(?:.*?\/)?(?<rest>(?:dist|\.vercel\/output)\/.*)$/u;
const parseStack = createStackParser(nodeStackLineParser());

function safeFilename(filename: string): string {
	return SAFE_FILENAME.test(filename) ? filename : REDACTED;
}

/**
 * Cuts a file name at its query or fragment. Linear string operations: a regular expression
 * with `.*` or `[^/]*` before `$` backtracks.
 *
 * @param filename A file name or URL.
 * @returns The part before the first `?` or `#`.
 */
function dropQueryAndFragment(filename: string): string {
	const cut = filename.search(/[?#]/u);
	return cut === NOT_FOUND ? filename : filename.slice(0, cut);
}

function baseName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

function shortenFilename(filename: string): string {
	if (filename.startsWith('node:')) return filename;
	const path = dropQueryAndFragment(filename).replace(FILE_SCHEME, '').replace(ORIGIN, '');
	const rest =
		FROM_LAST_MODULES.exec(path)?.groups?.rest ?? FROM_FIRST_BUILD.exec(path)?.groups?.rest;
	return rest ?? baseName(path);
}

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
	return safeFilename(shortenFilename(filename));
}

/**
 * Whether the path of a browser frame names a script file: a plain path of at most 200
 * characters after the slash that ends in `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts` or `.tsx`.
 * Chrome and Firefox name a frame of an inline script after the page, and the path of a page may
 * hold a token (`/unsubscribe/…`) or an ID (`/contacts/…`): design 7.2 never sends the real path.
 *
 * @param path The path of a frame, without origin, query and fragment.
 * @returns True for the path of a script file.
 */
function isBrowserScriptPath(path: string): boolean {
	return BROWSER_PATH.test(path) && SCRIPT_EXTENSIONS.some((extension) => path.endsWith(extension));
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
		const filename =
			typeof frame.filename === 'string' ? safeFilename(trim(frame.filename)) : undefined;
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

// The label of an error like `errorLabel`, but every part is checked: never free text.
function safeLabel(error: unknown): string {
	if (!(error instanceof Error)) return 'unknown';
	if ('code' in error && (typeof error.code === 'string' || typeof error.code === 'number')) {
		const code = String(error.code);
		if (CODE_PATTERN.test(code)) return code;
	}
	return errorType(error);
}

function errorValue(error: unknown): string {
	if (error instanceof Error) {
		const label = safeLabel(error);
		return error.cause === undefined ? label : `${label} (cause: ${safeLabel(error.cause)})`;
	}
	return typeof error === 'string' && STRING_CODE_PATTERN.test(error) ? error : 'unknown';
}

// The stack without the header V8 builds from the name and the message (the message may
// span lines and look like frames); undefined when the end of the message is not found.
function afterMessage(stack: string, message: string): string | undefined {
	if (message === '') return stack.slice(stack.indexOf('\n') + 1);
	if (!stack.includes(message)) return undefined;
	return stack.slice(stack.indexOf(message) + message.length);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Error is a mutable built-in
function frameText(error: Error): string {
	const body =
		typeof error.stack === 'string' ? afterMessage(error.stack, error.message) : undefined;
	return (body ?? '')
		.split('\n')
		.filter((line) => FRAME_LINE.test(line))
		.join('\n');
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
	const frames = error instanceof Error ? toFrames(parseStack(frameText(error)), trimFilename) : [];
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

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matching(value: unknown, pattern: Readonly<RegExp>): string | undefined {
	return typeof value === 'string' && pattern.test(value) ? value : undefined;
}

function sanitizeTags(tags: Readonly<Record<string, unknown>>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const key of ['source', 'runtime', 'route']) {
		const tag = tags[key];
		if (typeof tag === 'string') out[key] = tag.slice(0, MAX_TAG_LENGTH);
	}
	return out;
}

function keepScriptPath(filename: string): string {
	return isBrowserScriptPath(filename) ? filename : REDACTED;
}

function keepFilename(filename: string): string {
	return filename;
}

// A browser event keeps only the paths of script files; `toFrames` checks every name again.
function sanitizeFrames(frames: readonly unknown[], browser: boolean): StackFrame[] {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked by isRecord; toFrames reads each field's type itself
	return toFrames(
		frames.filter((frame) => isRecord(frame)) as StackFrame[],
		browser ? keepScriptPath : keepFilename,
	);
}

function sanitizeException(first: Readonly<Record<string, unknown>>, browser: boolean): Exception {
	const out: Exception = {};
	if (typeof first.type === 'string') out.type = matching(first.type, NAME_PATTERN) ?? 'Error';
	if (typeof first.value === 'string')
		out.value = matching(first.value, VALUE_PATTERN) ?? 'unknown';
	if (isRecord(first.mechanism)) {
		out.mechanism = { handled: first.mechanism.handled !== false, type: 'generic' };
	}
	const frames = isRecord(first.stacktrace) ? first.stacktrace.frames : undefined;
	if (Array.isArray(frames)) out.stacktrace = { frames: sanitizeFrames(frames, browser) };
	return out;
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Event is a mutable interface
function releaseFields(event: Event): Event {
	const out: Event = {};
	const release = matching(event.release, RELEASE_PATTERN);
	if (release !== undefined) out.release = release;
	const environment = matching(event.environment, ENVIRONMENT_PATTERN);
	if (environment !== undefined) out.environment = environment;
	if (typeof event.timestamp === 'number' && Number.isFinite(event.timestamp)) {
		out.timestamp = event.timestamp;
	}
	return out;
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Event is a mutable interface
function plainFields(event: Event): Event {
	const out: Event = { level: 'error' };
	const eventId = matching(event.event_id, EVENT_ID_PATTERN);
	if (eventId !== undefined) out.event_id = eventId;
	if (event.platform === 'node' || event.platform === 'javascript') out.platform = event.platform;
	Object.assign(out, releaseFields(event));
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
	const out: ErrorEvent = { ...plainFields(event), type: undefined };
	if (isRecord(event.tags)) {
		const tags = sanitizeTags(event.tags);
		out.tags = tags;
		if (tags.source !== undefined) out.fingerprint = ['{{ default }}', tags.source];
	}
	const values: unknown = event.exception?.values;
	const first: unknown = Array.isArray(values) ? values[0] : undefined;
	if (isRecord(first)) {
		out.exception = { values: [sanitizeException(first, event.platform === 'javascript')] };
	}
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

export {
	dropQueryAndFragment,
	isBrowserScriptPath,
	REDACTED,
	sanitizeEvent,
	serverEvent,
	throttleKey,
	toFrames,
	trimFilename,
};
export type { MonitoringRuntime };
