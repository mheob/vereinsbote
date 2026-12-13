import { notFound, redirect } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-errors';
import type { ErrorReport } from '@/server/monitoring/browser-event';
import { browserEvent } from '@/server/monitoring/browser-event';

import type * as Reporter from './error-reporter';
import {
	activeRouteId,
	createErrorReporter,
	installErrorReporter,
	reportRouteError,
	stackWithoutMessage,
	toErrorReport,
} from './error-reporter';

const V8_STACK = 'TypeError: a\nmehrzeilig alice@example.org\n    at f (http://x/a.js:1:2)';
const GECKO_STACK = 'f@http://x.test/a.js:1:2\ng@http://x.test/b.js:3:4';
const ORIGIN = 'https://bote.example.org';
// A V8 message whose second line looks like a frame of a script file; the name is invented.
const FAKE_FRAME = `    at Erika Musterfrau (${ORIGIN}/assets/index-Abc.js:1:1)`;
const MESSAGE = `Kontakt fehlt\n${FAKE_FRAME}`;
const REAL_FRAME = `    at render (${ORIGIN}/assets/a.js:1:2)`;
// An invented unsubscribe token of 180 base64url characters.
const TOKEN = 'eyJ2IjoxLCJjIjoiNmYxYzJiOWUifQ'.repeat(6);

/**
 * An error with a fixed stack.
 *
 * @param name The type name.
 * @param message The message.
 * @param stack The stack text.
 * @returns The error.
 */
function errorWith(name: string, message: string, stack: string): Error {
	const error = new Error(message);
	error.name = name;
	error.stack = stack;
	return error;
}

/**
 * A fake window: an event target the reporter can listen to.
 *
 * @returns The target.
 */
function fakeWindow(): EventTarget {
	return new EventTarget();
}

/**
 * The JSON body of the n-th request a fetch mock saw.
 *
 * @param fetchMock The mock.
 * @param index The number of the request.
 * @returns The parsed body.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a vitest mock
function sentBody(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, index: number): unknown {
	const body: unknown = fetchMock.mock.calls[index]?.[1]?.body;

	expect(body).toBeTypeOf('string');

	return JSON.parse(typeof body === 'string' ? body : '');
}

/**
 * An `error` event as the browser dispatches it.
 *
 * @param error The error it carries.
 * @returns The event.
 */
function errorEvent(error: unknown): Event {
	return Object.assign(new Event('error'), { error, message: 'secret alice@example.org' });
}

/**
 * An `unhandledrejection` event as the browser dispatches it.
 *
 * @param reason The reason it carries.
 * @returns The event.
 */
function rejectionEvent(reason: unknown): Event {
	return Object.assign(new Event('unhandledrejection'), { reason });
}

describe(stackWithoutMessage, () => {
	it('keeps only the frame lines of a V8 stack', () => {
		expect(stackWithoutMessage(V8_STACK)).toBe('    at f (http://x/a.js:1:2)');
	});

	it('drops a message line that looks like a Gecko frame from a V8 stack', () => {
		const stack = 'Error: x\nalice@example.org:1:2\n    at f (http://x/a.js:1:2)';

		expect(stackWithoutMessage(stack)).toBe('    at f (http://x/a.js:1:2)');
	});

	it('keeps a Gecko stack', () => {
		expect(stackWithoutMessage(GECKO_STACK)).toBe(GECKO_STACK);
	});

	it('cuts a stack to 8192 characters', () => {
		const stack = `Error: x\n    at f (http://x/a.js:1:2)\n${'    at g (http://x/a.js:1:2)\n'.repeat(1000)}`;

		expect(stack.length).toBeGreaterThan(20_000);
		expect(stackWithoutMessage(stack)).toHaveLength(8192);
	});

	it('returns nothing for a stack without a frame', () => {
		expect(stackWithoutMessage('Error: only a message alice@example.org')).toBe('');
		expect(stackWithoutMessage('')).toBe('');
	});

	it('cuts a V8 header of a message with a line that looks like a frame', () => {
		const stack = `Error: ${MESSAGE}\n${REAL_FRAME}`;

		expect(stackWithoutMessage(stack, MESSAGE, 'Error')).toBe(REAL_FRAME);
	});

	it('cuts after the message when the header names another type than the error now has', () => {
		// V8 writes the header when the error is made; a subclass may set its name after that.
		const stack = `Error: ${MESSAGE}\n${REAL_FRAME}`;

		expect(stackWithoutMessage(stack, MESSAGE, 'ContactError')).toBe(REAL_FRAME);
	});

	it.each<[string, unknown]>([
		['empty', ''],
		['no string', { toString: () => MESSAGE }],
		['not in the stack', 'another message'],
	])('keeps the frames from the first one when the message is %s', (_case, message) => {
		const stack = `Error: header\n${REAL_FRAME}`;

		expect(stackWithoutMessage(stack, message, 'Error')).toBe(REAL_FRAME);
	});

	it('keeps a Gecko stack that holds the message by chance', () => {
		const stack = `render@${ORIGIN}/assets/a.js:1:2\nload@${ORIGIN}/assets/b.js:3:4`;

		expect(stackWithoutMessage(stack, 'a', 'Error')).toBe(stack);
	});

	it.each([
		['without a query', `    at Object.p (${ORIGIN}/unsubscribe/${TOKEN}:1:234)`],
		['without a function', `    at ${ORIGIN}/unsubscribe/${TOKEN}:1:234`],
		['with a query', `    at Object.p (${ORIGIN}/contacts/42?tab=a.js:1:234)`],
	])('drops a Chrome frame line of a page %s, whose address may hold a token', (_case, line) => {
		const kept = stackWithoutMessage(`Error: m\n${line}\n${REAL_FRAME}`, 'm', 'Error');

		expect(kept).toBe(REAL_FRAME);
		expect(kept).not.toContain(ORIGIN.concat('/unsubscribe'));
	});

	it.each([
		['without a fragment', `p@${ORIGIN}/unsubscribe/${TOKEN}:1:234`],
		['with a fragment', `p@${ORIGIN}/unsubscribe/${TOKEN}#a.js:1:234`],
	])('drops a Firefox frame line of a page %s, whose address may hold a token', (_case, line) => {
		const script = `render@${ORIGIN}/assets/a.js:1:2`;

		expect(stackWithoutMessage(`${line}\n${script}`, 'm', 'Error')).toBe(script);
	});

	it.each([
		`    at f (file:///Users/alice/app/x.js:1:1)`,
		`    at f (chrome-extension://abcdef/x.js:1:1)`,
		`    at f (data:text/javascript,alice@example.org:1:1)`,
		`    at f (blob:${ORIGIN}/6f1c2b9e:1:1)`,
		`    at f (alice/x.js:1:1)`,
		`    at f (${ORIGIN}/assets/a.css:1:1)`,
		`    at eval (eval at f (${ORIGIN}/assets/a.js:1:2), <anonymous>:1:5)`,
	])('drops the frame line %s, which names no script file of the app', (line) => {
		expect(stackWithoutMessage(`Error: m\n${line}\n${REAL_FRAME}`, 'm', 'Error')).toBe(REAL_FRAME);
	});

	it('keeps frames of script files, with a query or a fragment, and native frames', () => {
		const frames = [
			`    at render (${ORIGIN}/assets/index-Abc.js?v=1:1:2000)`,
			`    at load (http://localhost:3000/src/a-b_c.tsx#x:3:4)`,
			'    at Array.forEach (<anonymous>)',
			`    at async ${ORIGIN}/assets/b.mjs:5:6`,
		];
		const gecko = [`render@${ORIGIN}/assets/a.js:1:2`, 'forEach@[native code]'];

		expect(stackWithoutMessage(`Error: m\n${frames.join('\n')}`, 'm', 'Error')).toBe(
			frames.join('\n'),
		);
		expect(stackWithoutMessage(gecko.join('\n'))).toBe(gecko.join('\n'));
	});

	it('hands the server lines it still parses', () => {
		const stack = stackWithoutMessage(
			[
				`Error: ${MESSAGE}`,
				`    at Object.p (${ORIGIN}/unsubscribe/${TOKEN}:1:234)`,
				REAL_FRAME,
			].join('\n'),
			MESSAGE,
			'Error',
		);
		const event = browserEvent({ kind: 'route', name: 'Error', route: '/', stack });

		expect(event.exception?.values?.[0]?.stacktrace?.frames).toStrictEqual([
			{ colno: 2, filename: '/assets/a.js', function: 'render', in_app: true, lineno: 1 },
		]);
	});
});

describe(toErrorReport, () => {
	it.each(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'])(
		'skips a TypeError of a failed fetch (%s), of every kind',
		(message) => {
			const error = new TypeError(message);
			error.stack = `TypeError: ${message}\n    at f (http://x/a.js:1:2)`;

			expect(toErrorReport('error', error, '/')).toBeNull();
			expect(toErrorReport('rejection', error, '/')).toBeNull();
			expect(toErrorReport('route', error, '/')).toBeNull();
		},
	);

	it('still reports a TypeError of another message and a RangeError of that message', () => {
		const stack = 'E: m\n    at f (http://x/a.js:1:2)';
		const other = new TypeError('Failed to fetch something else');
		other.stack = stack;
		const range = new RangeError('Failed to fetch');
		range.stack = stack;

		expect(toErrorReport('route', other, '/')).toMatchObject({ name: 'TypeError' });
		expect(toErrorReport('route', range, '/')).toMatchObject({ name: 'RangeError' });
	});

	it('reports the type and the frames, never the message', () => {
		const report = toErrorReport('error', new TypeError('x'), '/contacts');

		expect(report).toMatchObject({ kind: 'error', name: 'TypeError', route: '/contacts' });
		expect(JSON.stringify(report)).not.toContain('"x"');
		expect(report?.stack).not.toContain('TypeError: x');
	});

	it('skips a failed server function by name and by message', () => {
		expect(
			toErrorReport(
				'route',
				errorWith('ServerFunctionError', 'm', 'E: m\n    at f (a.js:1:1)'),
				'/',
			),
		).toBeNull();
		expect(toErrorReport('route', new Error(SERVER_FUNCTION_ERROR_MESSAGE), '/')).toBeNull();
	});

	it('skips a redirect and a not-found result', () => {
		expect(toErrorReport('route', redirect({ to: '/login' }), '/')).toBeNull();
		expect(toErrorReport('route', notFound(), '/')).toBeNull();
	});

	it('names a rejection that is no error NonError, without a stack', () => {
		expect(toErrorReport('rejection', 'alice@example.org', '/')).toStrictEqual({
			kind: 'rejection',
			name: 'NonError',
			route: '/',
			stack: '',
		});
	});

	it('falls back to Error for a type name the server would refuse', () => {
		const error = errorWith('bad name with spaces alice@example.org', 'm', 'x');

		expect(toErrorReport('error', error, '/')?.name).toBe('Error');
	});

	it('falls back to Error for a type name that is no string', () => {
		const error = errorWith('E', 'm', 'x');
		Object.defineProperty(error, 'name', { value: { toString: () => 'TypeError' } });

		expect(toErrorReport('error', error, '/')?.name).toBe('Error');
	});

	it('keeps a line of the message that looks like a frame out of the report', () => {
		const report = toErrorReport(
			'route',
			errorWith('Error', MESSAGE, `Error: ${MESSAGE}\n${REAL_FRAME}`),
			'/',
		);

		expect(report?.stack).toBe(REAL_FRAME);
		expect(JSON.stringify(report)).not.toContain('Musterfrau');
	});
});

describe(createErrorReporter, () => {
	it('sends at most 10 different reports', () => {
		const send = vi.fn<(report: ErrorReport) => void>();
		const reporter = createErrorReporter({ route: () => '/', send });
		for (let index = 0; index < 12; index += 1)
			reporter.report('error', errorWith('E', 'm', `E: m\n    at f${index} (http://x/a.js:1:2)`));

		expect(send).toHaveBeenCalledTimes(10);
	});

	it('sends the same error once', () => {
		const send = vi.fn<(report: ErrorReport) => void>();
		const reporter = createErrorReporter({ route: () => '/', send });
		const error = errorWith('E', 'm', 'E: m\n    at f (http://x/a.js:1:2)');
		reporter.report('error', error);
		reporter.report('rejection', error);

		expect(send).toHaveBeenCalledOnce();
	});

	it('sends nothing for an error that is not reported', () => {
		const send = vi.fn<(report: ErrorReport) => void>();
		createErrorReporter({ route: () => '/', send }).report('route', notFound());

		expect(send).not.toHaveBeenCalled();
	});

	it('takes the route when the error happens', () => {
		const send = vi.fn<(report: ErrorReport) => void>();
		let route = '/a';
		const reporter = createErrorReporter({ route: () => route, send });
		route = '/b';
		reporter.report('error', new TypeError('x'));

		expect(send).toHaveBeenCalledWith(expect.objectContaining({ route: '/b' }));
	});
});

describe(installErrorReporter, () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('reports an error and a rejection of the window with the route', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		const detach = installErrorReporter(target, () => '/contacts/$contactId');

		target.dispatchEvent(
			errorEvent(errorWith('TypeError', 'm', 'E: m\n    at f (http://x/a.js:1:2)')),
		);
		target.dispatchEvent(
			rejectionEvent(errorWith('RangeError', 'm', 'E: m\n    at g (http://x/b.js:1:2)')),
		);

		expect(fetchMock).toHaveBeenCalledTimes(2);

		expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/errors');

		expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
			credentials: 'same-origin',
			headers: { 'content-type': 'application/json' },
			keepalive: true,
			method: 'POST',
		});
		expect(sentBody(fetchMock, 0)).toStrictEqual({
			kind: 'error',
			name: 'TypeError',
			route: '/contacts/$contactId',
			stack: '    at f (http://x/a.js:1:2)',
		});
		expect(sentBody(fetchMock, 1)).toMatchObject({
			kind: 'rejection',
			name: 'RangeError',
		});

		detach();
	});

	it('sends nothing for an error event without an error', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		const detach = installErrorReporter(target, () => '/');
		target.dispatchEvent(errorEvent(null));
		// oxlint-disable-next-line unicorn/no-useless-undefined -- an event whose `error` is undefined
		target.dispatchEvent(errorEvent(undefined));

		expect(fetchMock).not.toHaveBeenCalled();

		detach();
	});

	it('sends nothing between pagehide and pageshow', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		const detach = installErrorReporter(target, () => '/');
		target.dispatchEvent(new Event('pagehide'));
		target.dispatchEvent(errorEvent(errorWith('E', 'm', 'E: m\n    at f (http://x/a.js:1:2)')));
		target.dispatchEvent(rejectionEvent(errorWith('F', 'm', 'E: m\n    at g (http://x/a.js:1:2)')));
		reportRouteError(errorWith('G', 'm', 'E: m\n    at h (http://x/a.js:1:2)'), '/');

		expect(fetchMock).not.toHaveBeenCalled();

		// After a restore from the bfcache the reporter works again, also for the dropped errors.
		target.dispatchEvent(new Event('pageshow'));
		target.dispatchEvent(errorEvent(errorWith('E', 'm', 'E: m\n    at f (http://x/a.js:1:2)')));

		expect(fetchMock).toHaveBeenCalledOnce();

		detach();
	});

	it('removes the page listeners when it is detached and does not double them', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		const add = vi.spyOn(target, 'addEventListener');
		const remove = vi.spyOn(target, 'removeEventListener');
		const detach = installErrorReporter(target, () => '/');
		installErrorReporter(target, () => '/')();
		const pageTypes = new Set(['pagehide', 'pageshow']);

		expect(add.mock.calls.filter(([type]) => pageTypes.has(type))).toHaveLength(2);

		detach();

		expect(remove.mock.calls.filter(([type]) => pageTypes.has(type))).toHaveLength(2);

		// A detached reporter no longer hides on pagehide: nothing is listening.
		target.dispatchEvent(new Event('pagehide'));
		const again = installErrorReporter(target, () => '/');
		target.dispatchEvent(errorEvent(errorWith('E', 'm', 'E: m\n    at f (http://x/a.js:1:2)')));

		expect(fetchMock).toHaveBeenCalledOnce();

		again();
	});

	it('sends nothing after it is detached', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		installErrorReporter(target, () => '/')();
		target.dispatchEvent(errorEvent(new TypeError('x')));
		reportRouteError(new TypeError('x'), '/');

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('attaches once per document', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const target = fakeWindow();
		const first = installErrorReporter(target, () => '/');
		const second = installErrorReporter(target, () => '/');
		target.dispatchEvent(errorEvent(errorWith('E', 'm', 'E: m\n    at f (http://x/a.js:1:2)')));

		expect(fetchMock).toHaveBeenCalledOnce();

		// The second call attached nothing, so it detaches nothing either.
		second();
		target.dispatchEvent(rejectionEvent(errorWith('F', 'm', 'E: m\n    at g (http://x/a.js:1:2)')));

		expect(fetchMock).toHaveBeenCalledTimes(2);

		first();
		target.dispatchEvent(rejectionEvent(errorWith('G', 'm', 'E: m\n    at h (http://x/a.js:1:2)')));

		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('reports a route error through reportRouteError, with the route it was caught on', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const detach = installErrorReporter(fakeWindow(), () => '/admin/users');
		reportRouteError(errorWith('TypeError', 'm', 'E: m\n    at f (http://x/a.js:1:2)'), '/admin/');

		expect(sentBody(fetchMock, 0)).toMatchObject({
			kind: 'route',
			route: '/admin/',
		});

		detach();
	});

	it('neither throws nor logs when the sending fails', async () => {
		const consoleSpies = (['error', 'warn', 'log', 'info'] as const).map((method) =>
			vi.spyOn(console, method).mockReturnValue(),
		);
		vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
		const target = fakeWindow();
		const detach = installErrorReporter(target, () => '/');

		expect(() => target.dispatchEvent(errorEvent(new TypeError('x')))).not.toThrow();

		await Promise.resolve();
		await Promise.resolve();
		for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
		detach();
		vi.restoreAllMocks();
	});

	it('does not throw when fetch throws at once', () => {
		vi.stubGlobal(
			'fetch',
			vi.fn<typeof fetch>().mockImplementation(() => {
				throw new Error('blocked');
			}),
		);
		const target = fakeWindow();
		const detach = installErrorReporter(target, () => '/');

		expect(() => target.dispatchEvent(errorEvent(new TypeError('x')))).not.toThrow();

		detach();
	});
});

describe(activeRouteId, () => {
	it('names the deepest match, else the root', () => {
		const matches = [{ routeId: '__root__' }, { routeId: '/contacts/$contactId' }];

		expect(activeRouteId({ state: { matches } })).toBe('/contacts/$contactId');
		expect(activeRouteId({ state: { matches: [] } })).toBe('__root__');
	});
});

/**
 * The reporter module anew: what it kept lives in the module, as long as the document.
 *
 * @returns The fresh module.
 */
async function freshReporter(): Promise<typeof Reporter> {
	vi.resetModules();
	return import('./error-reporter');
}

/**
 * Stubs `fetch` with a mock that answers 204.
 *
 * @returns The mock.
 */
function stubFetch(): ReturnType<typeof vi.fn<typeof fetch>> {
	const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

/**
 * A route error with its own first frame.
 *
 * @param index The number in the frame's function.
 * @returns The error.
 */
function routeError(index: number): Error {
	return errorWith('TypeError', 'm', `TypeError: m\n    at f${index} (http://x/a.js:1:2)`);
}

describe('route errors caught before the reporter is installed', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('sends one kept in the browser once the reporter is installed, with the route of the catch', async () => {
		const fetchMock = stubFetch();
		vi.stubGlobal('window', fakeWindow());
		const reporter = await freshReporter();
		reporter.reportRouteError(routeError(1), '/contacts/$contactId');

		expect(fetchMock).not.toHaveBeenCalled();

		const detach = reporter.installErrorReporter(fakeWindow(), () => '/later');

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(sentBody(fetchMock, 0)).toStrictEqual({
			kind: 'route',
			name: 'TypeError',
			route: '/contacts/$contactId',
			stack: '    at f1 (http://x/a.js:1:2)',
		});

		detach();
		reporter.installErrorReporter(fakeWindow(), () => '/')();

		expect(fetchMock).toHaveBeenCalledOnce();
	});

	it('keeps at most 10, and sends the same error once', async () => {
		const fetchMock = stubFetch();
		vi.stubGlobal('window', fakeWindow());
		const reporter = await freshReporter();
		reporter.reportRouteError(routeError(0), '/');
		for (let index = 0; index < 12; index += 1) reporter.reportRouteError(routeError(index), '/');
		reporter.installErrorReporter(fakeWindow(), () => '/')();

		expect(fetchMock).toHaveBeenCalledTimes(9);
	});

	it('keeps no error the reporter skips', async () => {
		const fetchMock = stubFetch();
		vi.stubGlobal('window', fakeWindow());
		const reporter = await freshReporter();
		for (let index = 0; index < 10; index += 1) reporter.reportRouteError(notFound(), '/');
		reporter.reportRouteError(routeError(1), '/');
		reporter.installErrorReporter(fakeWindow(), () => '/')();

		expect(fetchMock).toHaveBeenCalledOnce();
	});

	it('drops what it kept and keeps nothing more when reporting is off', async () => {
		const fetchMock = stubFetch();
		vi.stubGlobal('window', fakeWindow());
		const reporter = await freshReporter();
		reporter.reportRouteError(routeError(1), '/');
		reporter.discardRouteErrors();
		reporter.reportRouteError(routeError(2), '/');
		reporter.installErrorReporter(fakeWindow(), () => '/')();

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('keeps nothing on the server, where there is no window', async () => {
		const fetchMock = stubFetch();
		const reporter = await freshReporter();
		reporter.reportRouteError(routeError(1), '/');
		reporter.installErrorReporter(fakeWindow(), () => '/')();

		expect(fetchMock).not.toHaveBeenCalled();
	});
});
