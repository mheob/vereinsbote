/*
 * The error report of the browser (design 8.2, 8.3) and the event built from it. A report comes
 * through a public route, so every field is hostile: the schema allows only a kind, a type name,
 * a route ID and a stack text, and the event keeps of the stack only what the content checks
 * let through. The server cannot tell a message from frames in a browser stack: a line the parser
 * takes for a frame keeps its function only when it looks like a function name, and its file
 * only when it is the path of a script file on an HTTP(S) URL, never the path of a page.
 */
import { defaultStackParser } from '@sentry/browser';
import type { ErrorEvent } from '@sentry/core';
import { z } from 'zod';

import {
	dropQueryAndFragment,
	isBrowserScriptPath,
	REDACTED,
	toFrames,
} from '@/server/monitoring/event';

/** What the reporter in the browser sends: never the message, the URL or a value of a form. */
interface ErrorReport {
	readonly kind: 'error' | 'rejection' | 'route';
	/** The type of the error, e.g. `TypeError`. */
	readonly name: string;
	/** The stack text from its first frame on, without the message. */
	readonly stack: string;
	/** The route ID of the active match, e.g. `/contacts/$contactId`. */
	readonly route: string;
}

const MAX_STACK_LENGTH = 8192;
const NAME_PATTERN = /^[\w.$]{1,100}$/u;
const ROUTE_PATTERN = /^(?:__root__|\/[\w$./-]{0,199})$/u;
// Only an HTTP(S) origin falls away: `file:` would leave a local path (a home directory),
// and the app's own scripts never come from an extension, a `blob:` or a `data:` URL.
const HTTP_ORIGIN = /^https?:\/\/[^/]*/iu;
const WHITESPACE_RUN = /\s+/gu;
const LONG_DIGIT_RUN = /(?<digits>\d{10})\d+/gu;
const MAX_LINE_LENGTH = 512;

const errorReportSchema: z.ZodType<ErrorReport> = z.strictObject({
	kind: z.enum(['error', 'rejection', 'route']),
	name: z.string().regex(NAME_PATTERN),
	route: z.string().regex(ROUTE_PATTERN),
	stack: z.string().max(MAX_STACK_LENGTH),
});

/** The `source` tag of each kind of report. */
const BROWSER_SOURCES: Readonly<Record<ErrorReport['kind'], string>> = {
	error: 'browser error',
	rejection: 'browser rejection',
	route: 'route error',
};

/**
 * Shortens the file name of a browser frame to the path of its URL (plan decision 8, narrowed by
 * design 7.2): query, fragment and an HTTP(S) origin fall away, and only the path of a script
 * file stays (`isBrowserScriptPath`). A page's path, which may hold a token or an ID, and
 * anything else become `<redacted>`.
 *
 * @param filename The file name of a frame as the stack parser found it.
 * @returns The path, or `<redacted>`.
 */
function trimBrowserFilename(filename: string): string {
	const path = dropQueryAndFragment(filename).replace(HTTP_ORIGIN, '');
	return isBrowserScriptPath(path) ? path : REDACTED;
}

/**
 * The lines of a stack the parser may see: each trimmed, every run of whitespace made one space,
 * every run of digits cut to 10, and none longer than 512 characters. Sentry's line parsers
 * backtrack: over runs of whitespace or digits cubically in the length of a line (Gecko's
 * `^\s*(.*?)…[^@]*(?:bundle|\d+\.js)…\s*$`), otherwise quadratically. A forged stack would
 * take seconds to parse, on every request, before the throttle can refuse it. A real frame line
 * holds no such run (its line and column have at most 7 digits) and is far shorter.
 *
 * @param stack The stack text of a report.
 * @returns The text for the parser.
 */
function compactLines(stack: string): string {
	return stack
		.split('\n')
		.map((line) =>
			line.replaceAll(WHITESPACE_RUN, ' ').replaceAll(LONG_DIGIT_RUN, '$<digits>').trim(),
		)
		.filter((line) => line.length <= MAX_LINE_LENGTH)
		.join('\n');
}

/**
 * Builds the event of a checked browser report (design 7.2, 8.3): the stack parsed with Sentry's
 * browser parsers (Chrome, Firefox, Safari), the type name as type and value, the tags and the
 * fingerprint. Of the stack text only what the content checks allow reaches the event.
 *
 * @param report A report that passed `errorReportSchema`.
 * @returns An event for the client; the client's `beforeSend` adds nothing back.
 */
function browserEvent(report: ErrorReport): ErrorEvent {
	const source = BROWSER_SOURCES[report.kind];
	const frames = toFrames(defaultStackParser(compactLines(report.stack)), trimBrowserFilename);
	return {
		exception: {
			values: [
				{
					mechanism: { handled: report.kind === 'route', type: 'generic' },
					...(frames.length > 0 ? { stacktrace: { frames } } : {}),
					type: report.name,
					value: report.name,
				},
			],
		},
		fingerprint: ['{{ default }}', source],
		level: 'error',
		platform: 'javascript',
		tags: { route: report.route, runtime: 'browser', source },
		type: undefined,
	};
}

export { BROWSER_SOURCES, browserEvent, errorReportSchema };
export type { ErrorReport };
