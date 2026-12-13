import type { ErrorEvent, StackFrame } from '@sentry/core';
import { describe, expect, it } from 'vite-plus/test';

import type { ErrorReport } from '@/server/monitoring/browser-event';
import {
	BROWSER_SOURCES,
	browserEvent,
	errorReportSchema,
} from '@/server/monitoring/browser-event';
import { sanitizeEvent } from '@/server/monitoring/event';

const ROUTE = '/contacts/$contactId';
// Neither personal data nor a host may reach an event, whatever a report's stack holds.
const BANNED = ['alice', 'example.org', 'token', 'evil.test', 'localhost', '?', '#', '/Users/'];

function reportOf(stack: string, overrides: Partial<ErrorReport> = {}): ErrorReport {
	return { kind: 'error', name: 'TypeError', route: ROUTE, stack, ...overrides };
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's ErrorEvent is a mutable interface
function framesOf(event: ErrorEvent): StackFrame[] {
	return event.exception?.values?.[0]?.stacktrace?.frames ?? [];
}

function filenamesOf(stack: string): (string | undefined)[] {
	return framesOf(browserEvent(reportOf(stack))).map((frame) => frame.filename);
}

// The text of an event without the function `?` of a frame, so the check can ban any `?`.
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's ErrorEvent is a mutable interface
function textOf(event: ErrorEvent): string {
	return JSON.stringify(event).replaceAll('"function":"?"', '');
}

function expectClean(stack: string): void {
	const text = textOf(browserEvent(reportOf(stack)));
	for (const banned of BANNED) expect(text).not.toContain(banned);
}

const VALID: ErrorReport = reportOf('    at f (https://bote.example.org/assets/a.js:1:2)');
// An invented unsubscribe token of 180 base64url characters, as long as one for one contact.
const TOKEN = 'eyJ2IjoxLCJjIjoiNmYxYzJiOWUifQ'.repeat(6);
const CONTACT_ID = '6f1c2b9e-3d4a-4c5b-8e7f-0a1b2c3d4e5f';

describe('the schema of an error report', () => {
	it('accepts a report of the reporter', () => {
		expect(errorReportSchema.safeParse(VALID)).toStrictEqual({ data: VALID, success: true });
	});

	it.each<[string, Partial<ErrorReport>]>([
		['the root route', { route: '__root__' }],
		['an empty stack', { stack: '' }],
		['a stack of 8192 characters', { stack: 'a'.repeat(8192) }],
		['a name of 100 characters', { name: 'E'.repeat(100) }],
		['a name with a dot and a dollar', { name: 'Foo.$Error_1' }],
		['a route of 200 characters', { route: `/${'a'.repeat(199)}` }],
		['a rejection', { kind: 'rejection' }],
		['a route error', { kind: 'route' }],
	])('accepts %s', (_case, overrides) => {
		expect(errorReportSchema.safeParse({ ...VALID, ...overrides }).success).toBe(true);
	});

	it.each<[string, Record<string, unknown>]>([
		['a field too many', { ...VALID, message: 'x' }],
		['a missing field', { kind: 'error', name: 'TypeError', route: ROUTE }],
		['an unknown kind', { ...VALID, kind: 'warning' }],
		['a name with a space', { ...VALID, name: 'a b' }],
		['an empty name', { ...VALID, name: '' }],
		['a name of 101 characters', { ...VALID, name: 'E'.repeat(101) }],
		['a name with an address', { ...VALID, name: 'alice@example.org' }],
		['a route with a query', { ...VALID, route: '/contacts/42?x' }],
		['a route without a slash', { ...VALID, route: 'contacts' }],
		['a route of 201 characters', { ...VALID, route: `/${'a'.repeat(200)}` }],
		['a stack of 8193 characters', { ...VALID, stack: 'a'.repeat(8193) }],
		['a stack that is no string', { ...VALID, stack: ['x'] }],
	])('refuses %s', (_case, input) => {
		expect(errorReportSchema.safeParse(input).success).toBe(false);
	});
});

describe(browserEvent, () => {
	it('keeps the message, the hosts and the queries of a Chrome stack out of the event', () => {
		const event = browserEvent(
			reportOf(
				[
					'TypeError: alice@example.org fehlt',
					'    at render (http://localhost:3100/assets/index-Abc.js?v=1:1:2000)',
					'    at alice@example.org (x:1:1)',
					'    at https://evil.test/x.js?token=abc:1:1',
				].join('\n'),
			),
		);

		// Oldest first: the frame line an attacker wrote keeps neither its function nor its file
		// (Chrome's parser reads `x:1:1` as the scheme `x:` and line 1).
		expect(framesOf(event)).toStrictEqual([
			{ colno: 1, filename: '/x.js', function: '?', in_app: true, lineno: 1 },
			{ filename: '<redacted>', function: '?', in_app: true, lineno: 1 },
			{
				colno: 2000,
				filename: '/assets/index-Abc.js',
				function: 'render',
				in_app: true,
				lineno: 1,
			},
		]);
		expect(event.exception?.values?.[0]).toMatchObject({ type: 'TypeError', value: 'TypeError' });
		expect(event.tags).toStrictEqual({ route: ROUTE, runtime: 'browser', source: 'browser error' });

		const text = textOf(event);
		for (const banned of BANNED) expect(text).not.toContain(banned);
	});

	it('reads a Firefox stack without origin, query and fragment', () => {
		const stack = [
			'render@http://localhost:3100/assets/index-Abc.js?v=1:1:2000',
			'@https://evil.test/x.js#token=abc:3:4',
		].join('\n');

		expect(filenamesOf(stack)).toStrictEqual(['/x.js', '/assets/index-Abc.js']);

		expectClean(stack);
	});

	it('reads a Safari stack without origin and query, and redacts native code', () => {
		const stack = [
			'forEach@[native code]',
			'render@https://bote.example.org/assets/index-Abc.js:1:2000',
			'global code@https://evil.test/x.js?token=abc:1:1',
		].join('\n');
		const frames = framesOf(browserEvent(reportOf(stack)));

		expect(frames.map(({ filename, function: fn }) => [fn, filename])).toStrictEqual([
			['global code', '/x.js'],
			['render', '/assets/index-Abc.js'],
			['forEach', '<redacted>'],
		]);

		expectClean(stack);
	});

	it.each([
		['Firefox or Safari', 'alice@example.org@https://evil.test/a.js?token=abc:1:2'],
		['Firefox or Safari, with a path', 'alice@example.org/a.js:1:2'],
		['Chrome', '    at alice@example.org (https://evil.test/a.js?token=abc:1:2)'],
	])('replaces an address in the function part of a %s line by ?', (_browser, line) => {
		const [frame] = framesOf(browserEvent(reportOf(line)));

		expect(frame).toMatchObject({ filename: '/a.js', function: '?' });

		expectClean(line);
	});

	// A V8 message whose second line looks like a frame of a script file, e.g.
	// `new Error('Kontakt fehlt\n    at Erika Musterfrau (…)')`, cut by an older reporter.
	it('keeps no name of two words of a fake frame line', () => {
		const event = browserEvent(
			reportOf('    at Erika Musterfrau (https://bote.example.org/assets/index-Abc.js:1:1)'),
		);

		expect(framesOf(event)).toMatchObject([{ filename: '/assets/index-Abc.js', function: '?' }]);
		expect(JSON.stringify(event)).not.toContain('Musterfrau');
	});

	it.each([
		['Chrome', '    at f (file:///Users/alice/app/x.js:1:1)'],
		['Chrome, without a function', '    at file:///Users/alice/app/x.js:1:1'],
		['Firefox', 'f@file:///Users/alice/app/x.js:1:1'],
		['a browser extension', '    at f (chrome-extension://abcdef/alice.js:1:1)'],
		['a data URI', '    at f (data:text/javascript,alice@example.org:1:1)'],
		['a relative path', '    at f (alice/x.js:1:1)'],
		[
			'a path with odd characters',
			'    at f (https://bote.example.org/alice%40example.org.js:1:1)',
		],
	])('redacts a file of %s', (_case, line) => {
		expect(filenamesOf(line)).toStrictEqual(['<redacted>']);

		expectClean(line);
	});

	// Chrome and Firefox name a frame of an inline script (TanStack Start's `$_TSR.p(…)`) after
	// the page: its path may hold a token or an ID.
	it.each([
		{
			browser: 'Chrome',
			line: `    at Object.p (https://bote.example.org/unsubscribe/${TOKEN}:1:234)`,
			page: 'the unsubscribe page',
			secret: TOKEN,
		},
		{
			browser: 'Firefox',
			line: `p@https://bote.example.org/unsubscribe/${TOKEN}:1:234`,
			page: 'the unsubscribe page',
			secret: TOKEN,
		},
		{
			browser: 'Chrome',
			line: `    at Object.p (https://bote.example.org/contacts/${CONTACT_ID}?tab=x:1:234)`,
			page: 'a contact page',
			secret: CONTACT_ID,
		},
		{
			browser: 'Firefox',
			line: `p@https://bote.example.org/contacts/${CONTACT_ID}#top:1:234`,
			page: 'a contact page',
			secret: CONTACT_ID,
		},
	])('redacts the page path of an inline script in $browser on $page', ({ line, secret }) => {
		const event = browserEvent(reportOf(line));

		expect(framesOf(event)).toMatchObject([{ filename: '<redacted>', lineno: 1 }]);
		expect(JSON.stringify(event)).not.toContain(secret);
	});

	it.each(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx'])(
		'keeps the path of a %s file',
		(extension) => {
			expect(
				filenamesOf(`    at f (https://bote.example.org/src/a-b_c${extension}?t=1:1:2)`),
			).toStrictEqual([`/src/a-b_c${extension}`]);
		},
	);

	it.each(['/login', '/assets/a.css', '/assets/a.js.map', '/assets/js', '/contacts/js'])(
		'redacts the path %s, which names no script file',
		(path) => {
			expect(filenamesOf(`    at f (https://bote.example.org${path}:1:2)`)).toStrictEqual([
				'<redacted>',
			]);
		},
	);

	it('redacts a path longer than 200 characters', () => {
		expect(
			filenamesOf(`    at f (https://bote.example.org/${'a'.repeat(200)}.js:1:1)`),
		).toStrictEqual(['<redacted>']);
	});

	it('reads a frame line with runs of whitespace', () => {
		const [frame] = framesOf(
			browserEvent(reportOf('\t  at   render \t (https://bote.example.org/assets/a.js:1:2)   ')),
		);

		expect(frame).toMatchObject({ filename: '/assets/a.js', function: 'render' });
	});

	it('drops a line longer than 512 characters', () => {
		expect(filenamesOf(`    at f (/assets/a.js?${'x'.repeat(500)}:1:2)`)).toStrictEqual([]);
	});

	// Sentry's line parsers backtrack cubically over such runs: before the lines were compacted,
	// each of these stacks took more than a second to parse.
	it.each([' ', '\t', '1'])('parses a forged stack of runs of %j at once', (char) => {
		const report = reportOf(Array.from({ length: 8 }, () => `${char.repeat(1000)}!`).join('\n'));
		const start = performance.now();
		browserEvent(report);

		expect(performance.now() - start).toBeLessThan(200);
	});

	it('keeps the 50 newest frames', () => {
		const lines = Array.from({ length: 60 }, (_line, i) => `    at f${i} (/assets/a.js:1:${i})`);
		const report = reportOf(lines.join('\n'));
		const frames = framesOf(browserEvent(report));

		expect(frames).toHaveLength(50);
		expect(frames.at(-1)?.function).toBe('f0');
	});

	it('sends a report without frames without a stacktrace', () => {
		expect(browserEvent(reportOf('')).exception?.values?.[0]?.stacktrace).toBeUndefined();
	});

	it.each<[ErrorReport['kind'], string, boolean]>([
		['error', 'browser error', false],
		['rejection', 'browser rejection', false],
		['route', 'route error', true],
	])('names a report of kind %s by %s, handled: %s', (kind, source, handled) => {
		const event = browserEvent(reportOf('', { kind }));

		expect(BROWSER_SOURCES[kind]).toBe(source);
		expect(event).toMatchObject({
			exception: { values: [{ mechanism: { handled, type: 'generic' } }] },
			fingerprint: ['{{ default }}', source],
			level: 'error',
			platform: 'javascript',
			tags: { route: ROUTE, runtime: 'browser', source },
		});
	});

	it('builds an event the positive list keeps as it is', () => {
		const event = browserEvent(
			reportOf(
				[
					'    at render (http://localhost:3100/assets/index-Abc.js?v=1:1:2000)',
					'    at alice@example.org (x:1:1)',
				].join('\n'),
				{ kind: 'route', route: '__root__' },
			),
		);

		expect(sanitizeEvent(event)).toStrictEqual(event);
	});
});
