import type { Event } from '@sentry/core';
import { getGlobalScope } from '@sentry/core';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { ErrorReport } from '@/server/monitoring/browser-event';
import type { Monitor } from '@/server/monitoring/monitor';
import { createMonitor } from '@/server/monitoring/monitor';

const KEY = '0123456789abcdef0123456789abcdef';
const ENDPOINT = 'http://localhost:3200/sentry/api/1/envelope/';
const RELEASE = 'vereinsbote@1.2.3';
const SECRETS = ['alice', 'example.org', 'abc123', '/home/', 'processor of'];
// The fields of design 7.2 that reach Sentry, `event_id` and `timestamp` included.
const EVENT_FIELDS = [
	'environment',
	'event_id',
	'exception',
	'fingerprint',
	'level',
	'platform',
	'release',
	'tags',
	'timestamp',
];

interface Sent {
	readonly url: string;
	readonly method: string | undefined;
	readonly headers: unknown;
	readonly body: unknown;
}

interface Harness {
	readonly monitor: Monitor;
	readonly sent: Sent[];
	readonly handed: Promise<unknown>[];
	readonly failures: string[];
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the options of fetch
type Answer = (init?: RequestInit) => Promise<Response> | Response;

function ok(): Response {
	return new Response('{}', { status: 200 });
}

function unreachable(): never {
	throw new TypeError('fetch failed for alice@example.org');
}

// oxlint-disable-next-line promise/avoid-new -- a request that never answers
const NEVER = new Promise<Response>(() => {
	// Never settles.
});

// oxlint-disable-next-line typescript/promise-function-async -- hands out the request that never answers
function hang(): Promise<Response> {
	return NEVER;
}

/**
 * A request that answers only when its signal aborts it, with the signal's reason.
 *
 * @param init The options of the request.
 * @returns A promise that rejects on abort.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types, typescript/promise-function-async -- the options of fetch; hands out the pending request
function hangUntilAborted(init?: RequestInit): Promise<Response> {
	const { promise, reject } = Promise.withResolvers<Response>();
	const signal = init?.signal;
	signal?.addEventListener('abort', () => {
		reject(signal.reason);
	});
	return promise;
}

/**
 * A response whose body tells when it is cancelled.
 *
 * @param status The status.
 * @param onCancel Called when the body is cancelled; may throw.
 * @returns The response.
 */
function trackedResponse(status: number, onCancel: () => void): Response {
	return new Response(
		new ReadableStream({
			cancel: onCancel,
			pull(controller) {
				controller.enqueue(new TextEncoder().encode('{}'));
			},
		}),
		{ status },
	);
}

function urlOf(input: unknown): string {
	if (typeof input === 'string') return input;
	if (input instanceof URL) return input.href;
	return input instanceof Request ? input.url : '';
}

function harness(answer: Answer = ok): Harness {
	const sent: Sent[] = [];
	const handed: Promise<unknown>[] = [];
	const failures: string[] = [];
	const monitor = createMonitor({
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the signature of fetch
		fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
			sent.push({
				body: init?.body,
				headers: init?.headers,
				method: init?.method,
				url: urlOf(input),
			});
			return answer(init);
		},
		onSendFailure: (label) => {
			failures.push(label);
		},
		release: RELEASE,
		runtime: 'node',
		sentry: { dsn: `http://${KEY}@localhost:3200/sentry/1`, environment: 'test' },
		waitUntil: (promise) => {
			handed.push(promise);
		},
	});
	return { failures, handed, monitor, sent };
}

// An error that carries personal data everywhere: message, cause, own fields, stack.
function leakyError(): Error {
	const cause = Object.assign(new Error('x alice@example.org'), { code: '23505' });
	const error = Object.assign(new TypeError('kontakt alice@example.org token=abc123', { cause }), {
		email: 'alice@example.org',
	});
	error.stack = [
		'TypeError: kontakt alice@example.org token=abc123',
		'    at run (/home/alice/vb/apps/web/dist/node/server/_chunks/x.mjs:10:5)',
	].join('\n');
	return error;
}

function errorAt(fn: string): Error {
	const error = new Error('x');
	error.stack = `Error: x\n    at ${fn} (/app/dist/a.mjs:1:1)`;
	return error;
}

function browserReport(index: number): ErrorReport {
	return {
		kind: 'error',
		name: 'TypeError',
		route: '/contacts',
		stack: `    at f${index} (https://bote.example.org/assets/index-Abc.js:1:${index})`,
	};
}

function hostileStack(): Error {
	const error = new Error('x');
	Object.defineProperty(error, 'stack', {
		get: (): never => {
			throw new Error('stack of alice@example.org');
		},
	});
	return error;
}

function bodiesOf(sent: readonly Sent[]): string[] {
	return sent.map(({ body }) => {
		if (typeof body !== 'string') throw new TypeError('expected a string body');
		return body;
	});
}

function linesOf(sent: readonly Sent[]): unknown[] {
	const [body = ''] = bodiesOf(sent);
	return body.split('\n').map((line): unknown => JSON.parse(line));
}

function keysOf(value: unknown): string[] {
	return typeof value === 'object' && value !== null ? Object.keys(value).toSorted() : [];
}

// While switched on, the processor breaks Sentry's pipeline: Sentry then captures its own error
// as an internal event, which skips `beforeSend`.
const pipeline = { broken: false };

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Event is a mutable interface
function breakPipeline(event: Event): Event {
	if (!pipeline.broken) return event;
	return {
		...event,
		get exception(): never {
			throw new Error('processor of alice@example.org');
		},
	};
}

describe(createMonitor, () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('posts a report to the envelope endpoint, without extra headers', async () => {
		const { monitor, sent } = harness();
		monitor.report('server function failed', leakyError());
		await monitor.flush(1000);
		const url = new URL(sent.map((request) => request.url).join(' '));

		expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT);
		expect([...url.searchParams.keys()].toSorted()).toStrictEqual(['sentry_key', 'sentry_version']);
		expect(sent.map(({ headers, method }) => ({ headers, method }))).toStrictEqual([
			{ headers: {}, method: 'POST' },
		]);
	});

	it('sends an envelope of one event of the positive list', async () => {
		const { monitor, sent } = harness();
		monitor.report('server function failed', leakyError());
		await monitor.flush(1000);
		const [header, itemHeader, event, ...rest] = linesOf(sent);

		// No sdk, trace or dsn header: nothing that names a host, a user or a transaction.
		expect(keysOf(header)).toStrictEqual(['event_id', 'sent_at']);
		expect([itemHeader, ...rest]).toStrictEqual([{ type: 'event' }]);
		expect(keysOf(event)).toStrictEqual(EVENT_FIELDS);
		expect(event).toMatchObject({
			environment: 'test',
			exception: { values: [{ type: 'TypeError', value: 'TypeError (cause: 23505)' }] },
			fingerprint: ['{{ default }}', 'server function failed'],
			level: 'error',
			platform: 'node',
			release: RELEASE,
			tags: { runtime: 'node', source: 'server function failed' },
		});
	});

	it('sends no value of the error, no other item and no client report', async () => {
		const { monitor, sent } = harness();
		monitor.report('server function failed', leakyError());
		monitor.report('tick step failed', errorAt('other'));
		await monitor.flush(1000);
		const bodies = bodiesOf(sent);

		expect(bodies).toHaveLength(2);

		for (const body of bodies) {
			for (const banned of [...SECRETS, 'client_report', 'server_name', 'contexts'])
				expect(body).not.toContain(banned);
		}
	});

	it('hands each send to waitUntil as a promise that never rejects', async () => {
		const { failures, handed, monitor } = harness(unreachable);
		monitor.report('s', errorAt('one'));
		await monitor.flush(1000);

		expect(handed).toHaveLength(1);

		const outcomes = await Promise.allSettled(handed);

		expect(outcomes.map((outcome) => outcome.status)).toStrictEqual(['fulfilled']);
		expect(failures).toStrictEqual(['TypeError']);
	});

	it('never throws and tells a failure once, even after three', async () => {
		const { failures, monitor, sent } = harness(unreachable);

		expect(() => {
			monitor.report('s', errorAt('one'));
			monitor.report('s', errorAt('two'));
			monitor.report('s', errorAt('three'));
		}).not.toThrow();

		await monitor.flush(1000);

		expect(sent).toHaveLength(3);
		expect(failures).toStrictEqual(['TypeError']);
	});

	it('tells an error status as a failure, once', async () => {
		const { failures, monitor } = harness(() => new Response('', { status: 403 }));
		monitor.report('s', errorAt('one'));
		monitor.report('s', errorAt('two'));
		await monitor.flush(1000);

		expect(failures).toStrictEqual(['HTTP 403']);
	});

	// 60 s is also Sentry's default after a 429; 120 s shows the header is read.
	it.each([60, 120])('keeps to Retry-After: %i of a 429', async (seconds) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(0);
		let status = 429;
		const { failures, monitor, sent } = harness(
			() => new Response('', { headers: { 'Retry-After': String(seconds) }, status }),
		);
		monitor.report('s', errorAt('one'));
		await monitor.flush(1000);

		expect(sent).toHaveLength(1);

		status = 200;
		vi.setSystemTime(seconds * 1000 - 1000);
		// A different error, so the throttle cannot be what holds it back.
		monitor.report('s', errorAt('two'));
		await monitor.flush(1000);

		expect(sent).toHaveLength(1);

		vi.setSystemTime(seconds * 1000 + 1);
		monitor.report('s', errorAt('three'));
		await monitor.flush(1000);

		expect(sent).toHaveLength(2);
		expect(failures).toStrictEqual([]);
	});

	it('ends flush after the timeout when fetch never answers', async () => {
		vi.useFakeTimers();
		const { monitor, sent } = harness(hang);
		monitor.report('s', errorAt('one'));
		let done = false;
		const watching = (async (): Promise<void> => {
			await monitor.flush(2000);
			done = true;
		})();
		await vi.advanceTimersByTimeAsync(1999);

		expect(sent).toHaveLength(1);
		expect(done).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		await watching;

		expect(done).toBe(true);
	});

	it('aborts a send after 10 seconds and tells it as a failure', async () => {
		const timeout = new AbortController();
		const timer = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
		const { failures, handed, monitor, sent } = harness(hangUntilAborted);
		monitor.report('s', errorAt('one'));
		await Promise.resolve();

		expect(sent).toHaveLength(1);
		expect(timer).toHaveBeenCalledWith(10_000);

		timeout.abort(new DOMException('The operation timed out.', 'TimeoutError'));
		await monitor.flush(100);

		expect(failures).toHaveLength(1);
		await expect(Promise.allSettled(handed)).resolves.toStrictEqual([
			{ status: 'fulfilled', value: {} },
		]);
	});

	it.each([200, 403, 429])('cancels the body of a %i response', async (status) => {
		let cancelled = false;
		const { monitor } = harness(() =>
			trackedResponse(status, () => {
				cancelled = true;
			}),
		);
		monitor.report('s', errorAt('one'));
		await monitor.flush(1000);

		expect(cancelled).toBe(true);
	});

	it('neither rejects nor tells a failure when cancelling the body fails', async () => {
		const { failures, handed, monitor } = harness(() =>
			trackedResponse(200, () => {
				throw new Error('cancel of alice@example.org');
			}),
		);
		monitor.report('s', errorAt('one'));
		await monitor.flush(1000);
		const outcomes = await Promise.allSettled(handed);

		expect(outcomes.map((outcome) => outcome.status)).toStrictEqual(['fulfilled']);
		expect(failures).toStrictEqual([]);
	});

	it('sends the same error once', async () => {
		const { monitor, sent } = harness();
		const error = errorAt('one');
		monitor.report('s', error);
		monitor.report('s', error);
		await monitor.flush(1000);

		expect(sent).toHaveLength(1);
	});

	it('swallows an error whose stack getter throws and tells it once by code', async () => {
		const { failures, monitor, sent } = harness();
		const error = hostileStack();

		expect(() => {
			monitor.report('s', error);
			monitor.report('s', error);
		}).not.toThrow();

		await monitor.flush(1000);

		expect(sent).toStrictEqual([]);
		expect(failures).toStrictEqual(['Error']);
	});

	it('sends a browser report as an event of the positive list, without what the stack holds', async () => {
		const { monitor, sent } = harness();
		monitor.reportBrowser({
			kind: 'rejection',
			name: 'TypeError',
			route: '/contacts/$contactId',
			stack: [
				'TypeError: kontakt alice@example.org token=abc123',
				'    at alice@example.org (https://evil.test/a.js?token=abc123:1:2)',
				'    at render (file:///home/alice/a.js:3:4)',
			].join('\n'),
		});
		await monitor.flush(1000);
		const event = linesOf(sent).at(2);

		expect(keysOf(event)).toStrictEqual(EVENT_FIELDS);
		expect(event).toMatchObject({
			exception: {
				values: [
					{
						mechanism: { handled: false, type: 'generic' },
						stacktrace: {
							frames: [
								{ filename: '<redacted>', function: 'render' },
								{ filename: '/a.js', function: '?' },
							],
						},
						type: 'TypeError',
						value: 'TypeError',
					},
				],
			},
			fingerprint: ['{{ default }}', 'browser rejection'],
			platform: 'javascript',
			release: RELEASE,
			tags: { route: '/contacts/$contactId', runtime: 'browser', source: 'browser rejection' },
		});

		const [body = ''] = bodiesOf(sent);
		for (const banned of [...SECRETS, 'evil.test', 'kontakt', 'contexts']) {
			expect(body).not.toContain(banned);
		}
	});

	// 1000: a flood of forged reports (review focus 3) changes nothing for the server.
	it.each([31, 1000])(
		'sends %i browser reports of one minute as 30, and a server report after them',
		async (count) => {
			vi.useFakeTimers({ toFake: ['Date'] });
			vi.setSystemTime(0);
			const { monitor, sent } = harness();
			for (let index = 0; index < count; index += 1) monitor.reportBrowser(browserReport(index));
			await monitor.flush(1000);

			expect(sent).toHaveLength(30);

			monitor.report('s', errorAt('one'));
			await monitor.flush(1000);

			expect(sent).toHaveLength(31);
			expect(bodiesOf(sent).at(-1)).toContain('"runtime":"node"');
		},
	);

	it('sends the same browser report once', async () => {
		const { monitor, sent } = harness();
		monitor.reportBrowser(browserReport(1));
		monitor.reportBrowser(browserReport(1));
		await monitor.flush(1000);

		expect(sent).toHaveLength(1);
	});

	it('sends nothing that bypassed the positive list', async () => {
		getGlobalScope().addEventProcessor(breakPipeline);
		const { monitor, sent } = harness();
		pipeline.broken = true;
		try {
			monitor.report('s', errorAt('one'));
			await monitor.flush(1000);
		} finally {
			pipeline.broken = false;
		}

		expect(sent).toStrictEqual([]);
	});
});
