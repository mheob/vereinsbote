import { notFound, redirect } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { SERVER_FUNCTION_ERROR_MESSAGE } from '@/platform/server-fn-errors';
import type { ErrorReport } from '@/server/monitoring/browser-event';

import {
	createErrorReporter,
	installErrorReporter,
	reportRouteError,
	stackWithoutMessage,
	toErrorReport,
} from './error-reporter';

const V8_STACK = 'TypeError: a\nmehrzeilig alice@example.org\n    at f (http://x/a.js:1:2)';
const GECKO_STACK = 'f@http://x.test/a.js:1:2\ng@http://x.test/b.js:3:4';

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
		reportRouteError(errorWith('G', 'm', 'E: m\n    at h (http://x/a.js:1:2)'));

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
		reportRouteError(new TypeError('x'));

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

	it('reports a route error through reportRouteError', () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const detach = installErrorReporter(fakeWindow(), () => '/admin/users');
		reportRouteError(errorWith('TypeError', 'm', 'E: m\n    at f (http://x/a.js:1:2)'));

		expect(sentBody(fetchMock, 0)).toMatchObject({
			kind: 'route',
			route: '/admin/users',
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
