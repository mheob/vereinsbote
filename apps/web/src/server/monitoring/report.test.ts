import type { MockInstance } from 'vite-plus/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Env } from '@/server/env';
import { parseEnv } from '@/server/env';
import type { ErrorReport } from '@/server/monitoring/browser-event';
import { guardConsoleError } from '@/server/monitoring/console-guard';
import type * as Door from '@/server/monitoring/report';

const KEY = '0123456789abcdef0123456789abcdef';
const DSN = `http://${KEY}@localhost:3200/sentry/1`;
const OTHER_DSN = `http://${'f'.repeat(32)}@localhost:3201/other/2`;
const ENDPOINT = 'http://localhost:3200/sentry/api/1/envelope/';
const RUN_ID = '6f1c2b9e-3d4a-4c5b-8e7f-0a1b2c3d4e5f';

function envWith(dsn?: string): Env {
	return parseEnv({
		APP_SECRET: Buffer.alloc(32, 7).toString('base64'),
		APP_URL: 'http://localhost:3000',
		CRON_SECRET: 'c'.repeat(32),
		DATABASE_URL: 'postgres://x@localhost/x',
		SENTRY_DSN: dsn,
	});
}

const BROWSER_REPORT: ErrorReport = {
	kind: 'error',
	name: 'TypeError',
	route: '/contacts',
	stack: '    at render (https://bote.example.org/assets/index-Abc.js:1:2000)',
};

function failure(): Error {
	return Object.assign(new Error('connection reset for alice@example.org'), {
		code: 'ECONNRESET',
	});
}

// A fresh module per test: the monitor lives as long as the isolate, i.e. the module.
async function freshDoor(): Promise<typeof Door> {
	vi.resetModules();
	return import('@/server/monitoring/report');
}

function noWait(): void {
	// The tests await `flushMonitoring` instead.
}

function urlOf(input: unknown): URL {
	if (typeof input === 'string' || input instanceof URL) return new URL(input);
	return new URL(input instanceof Request ? input.url : 'about:blank');
}

function quietLog(): MockInstance<Console['error']> {
	return vi.spyOn(console, 'error').mockReturnValue();
}

describe('the door', () => {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the signature of fetch
	const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

	beforeEach(() => {
		Reflect.deleteProperty(globalThis, Symbol.for('vereinsbote.monitoring'));
		fetchMock.mockReset();
		fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function sentBodies(): string[] {
		return fetchMock.mock.calls.map(([, init]) => {
			const body = init?.body;
			return typeof body === 'string' ? body : '';
		});
	}

	it('only logs without configureMonitoring', async () => {
		const logged = quietLog();
		const { flushMonitoring, reportError } = await freshDoor();

		expect(() => {
			reportError('outbox send failed', failure(), 'ECONNRESET');
		}).not.toThrow();

		await flushMonitoring(1000);

		expect(logged.mock.calls).toStrictEqual([['outbox send failed', 'ECONNRESET']]);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('only logs with an env without sentry', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();
		configureMonitoring({ env: envWith(), waitUntil: noWait });

		expect(() => {
			reportError('outbox send failed', failure(), 'ECONNRESET');
		}).not.toThrow();

		await flushMonitoring(1000);

		expect(logged.mock.calls).toStrictEqual([['outbox send failed', 'ECONNRESET']]);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('logs and sends with a DSN, the further log values only to the log', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();
		const handed: Promise<unknown>[] = [];
		configureMonitoring({
			env: envWith(DSN),
			waitUntil: (promise) => {
				handed.push(promise);
			},
		});
		reportError('tick step failed', failure(), 'ECONNRESET', 'step-a', RUN_ID, 3);
		await flushMonitoring(1000);

		expect(logged.mock.calls).toStrictEqual([
			['tick step failed', 'ECONNRESET', 'step-a', RUN_ID, 3],
		]);
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(handed).toHaveLength(1);

		const [body] = sentBodies();

		expect(body).toContain('"source":"tick step failed"');
		expect(body).toContain('"value":"ECONNRESET"');

		for (const value of ['step-a', RUN_ID, 'alice', 'example.org'])
			expect(body).not.toContain(value);
	});

	it('logs a condition and never sends it, even with a DSN', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, logCondition } = await freshDoor();
		configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
		logCondition('graph bounces skipped', 'connection.disturbed');
		await flushMonitoring(1000);

		expect(logged.mock.calls).toStrictEqual([['graph bounces skipped', 'connection.disturbed']]);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('knows exactly the condition sources of plan decision 5', async () => {
		const { CONDITION_SOURCES } = await freshDoor();

		expect(CONDITION_SOURCES).toStrictEqual([
			'migrations and tick interval not started',
			'better auth',
			'better auth HTTP',
			'resend webhook secret does not decrypt',
			'resend webhook refused',
			'graph bounces skipped',
			'outbox probe failed',
			'outbox transport not opened',
			'tick heartbeat failed',
			'tick chain failed',
		]);
	});

	it('refuses another source as a condition at compile time', async () => {
		const logged = quietLog();
		const { logCondition } = await freshDoor();
		// @ts-expect-error -- a thrown error is reported, never logged as a condition
		logCondition('outbox send failed', 'ECONNRESET');

		expect(logged).toHaveBeenCalledOnce();
	});

	it('keeps the target of the first configureMonitoring', async () => {
		quietLog();
		const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();
		configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
		configureMonitoring({ env: envWith(OTHER_DSN), waitUntil: noWait });
		reportError('tick failed', failure());
		await flushMonitoring(1000);

		expect(fetchMock).toHaveBeenCalledOnce();

		const url = urlOf(fetchMock.mock.calls[0]?.[0]);

		expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT);
		expect(url.searchParams.get('sentry_key')).toBe(KEY);
	});

	it('never throws when the setup fails, logs it once by code and stays off', async () => {
		const logged = quietLog();
		vi.doMock(import('@/server/monitoring/monitor'), () => ({
			createMonitor: (): never => {
				throw new TypeError('setup of alice@example.org');
			},
		}));
		try {
			const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();

			expect(() => {
				configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
				configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
			}).not.toThrow();

			reportError('tick failed', failure(), 'ECONNRESET');
			await flushMonitoring(1000);

			expect(logged.mock.calls).toStrictEqual([
				['monitoring setup failed', 'TypeError'],
				['tick failed', 'ECONNRESET'],
			]);
			expect(fetchMock).not.toHaveBeenCalled();
		} finally {
			vi.doUnmock(import('@/server/monitoring/monitor'));
		}
	});

	it('logs a failed send once by its label', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();
		const cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3200'), {
			code: 'ECONNREFUSED',
		});
		fetchMock.mockRejectedValue(new TypeError('fetch failed', { cause }));
		configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
		reportError('tick failed', failure());
		reportError('tick step failed', new RangeError('other'));
		await flushMonitoring(1000);

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(logged.mock.calls).toStrictEqual([
			['tick failed'],
			['tick step failed'],
			['monitoring send failed', 'TypeError (cause: ECONNREFUSED)'],
		]);
	});

	it('never throws on an error whose stack getter throws', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportError } = await freshDoor();
		configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
		const error = new Error('x');
		Object.defineProperty(error, 'stack', {
			get: (): never => {
				throw new Error('stack of alice@example.org');
			},
		});

		expect(() => {
			reportError('tick failed', error, 'Error');
		}).not.toThrow();

		await flushMonitoring(1000);

		expect(fetchMock).not.toHaveBeenCalled();
		// Building the event failed: swallowed, and logged once by code like a failed send.
		expect(logged.mock.calls).toStrictEqual([
			['tick failed', 'Error'],
			['monitoring send failed', 'Error'],
		]);
	});

	it('does nothing with a browser report without configureMonitoring, and logs nothing', async () => {
		const logged = quietLog();
		const { flushMonitoring, reportBrowserError } = await freshDoor();

		expect(() => {
			reportBrowserError(BROWSER_REPORT);
		}).not.toThrow();

		await flushMonitoring(1000);

		expect(logged).not.toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('does nothing with a browser report with an env without sentry, and logs nothing', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportBrowserError } = await freshDoor();
		configureMonitoring({ env: envWith(), waitUntil: noWait });

		expect(() => {
			reportBrowserError(BROWSER_REPORT);
		}).not.toThrow();

		await flushMonitoring(1000);

		expect(logged).not.toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('sends a browser report with a DSN and logs nothing', async () => {
		const logged = quietLog();
		const { configureMonitoring, flushMonitoring, reportBrowserError } = await freshDoor();
		configureMonitoring({ env: envWith(DSN), waitUntil: noWait });
		reportBrowserError(BROWSER_REPORT);
		await flushMonitoring(1000);

		expect(logged).not.toHaveBeenCalled();
		expect(fetchMock).toHaveBeenCalledOnce();

		const [body] = sentBodies();

		expect(body).toContain('"runtime":"browser"');
		expect(body).toContain('"source":"browser error"');
	});

	it('lets its lines through the console guard unchanged', async () => {
		const log = quietLog();
		const { logCondition, reportError } = await freshDoor();
		try {
			guardConsoleError();
			reportError('page render failed', failure(), 'E_RENDER');
			logCondition('tick chain failed', 'E_X', 2);
		} finally {
			// The guard sits on the spy, which the next test replaces: put the spy back.
			Reflect.set(console, 'error', log);
		}

		expect(log).toHaveBeenNthCalledWith(1, 'page render failed', 'E_RENDER');
		expect(log).toHaveBeenNthCalledWith(2, 'tick chain failed', 'E_X', 2);
	});

	it('knows the errors it reported, in every module copy', async () => {
		quietLog();
		const doorA = await freshDoor();
		const doorB = await freshDoor();
		const reported = failure();
		doorA.reportError('page render failed', reported, 'ECONNRESET');

		expect(doorB.wasReported(reported)).toBe(true);
		expect(doorB.wasReported(failure())).toBe(false);
	});

	it('takes a thrown string without marking it', async () => {
		quietLog();
		const { reportError, wasReported } = await freshDoor();
		reportError('tick step failed', 'E_STRING');

		expect(wasReported('E_STRING')).toBe(false);
	});

	it('flushes at once without a monitor', async () => {
		const { flushMonitoring } = await freshDoor();

		await expect(flushMonitoring(2000)).resolves.toBeUndefined();
	});

	it('shares one monitor between module copies of the door in a process', async () => {
		quietLog();
		const doorA = await freshDoor();
		const doorB = await freshDoor();
		const pending: Promise<unknown>[] = [];
		doorA.configureMonitoring({
			env: envWith(DSN),
			waitUntil: (promise) => {
				pending.push(promise);
			},
		});
		doorB.configureMonitoring({ env: envWith(OTHER_DSN), waitUntil: noWait });
		doorB.reportError('outbox send failed', failure(), 'ECONNRESET');
		await doorB.flushMonitoring(1000);

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(urlOf(fetchMock.mock.calls[0]?.[0]).toString()).toContain(ENDPOINT);
		expect(pending).toHaveLength(1);
	});
});
