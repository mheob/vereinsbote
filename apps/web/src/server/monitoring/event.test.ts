import type { ErrorEvent, Event, StackFrame } from '@sentry/core';
import { describe, expect, it } from 'vite-plus/test';

import {
	sanitizeEvent,
	serverEvent,
	throttleKey,
	toFrames,
	trimFilename,
} from '@/server/monitoring/event';

function stackOf(lines: readonly string[]): string {
	return [
		'TypeError: kontakt alice@example.org token=abc123',
		...lines.map((l) => `    at ${l}`),
	].join('\n');
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's ErrorEvent is a mutable interface
function framesOf(event: ErrorEvent): StackFrame[] {
	return event.exception?.values?.[0]?.stacktrace?.frames ?? [];
}

function eventWith(fn: string): ErrorEvent {
	const error = new Error('x');
	error.stack = `Error: x\n    at ${fn} (/app/dist/a.mjs:1:1)\n    at other (node_modules/b/c.js:1:1)`;
	return serverEvent('src', error, 'node');
}

describe(serverEvent, () => {
	it('builds the event from the label and frames, never from the message', () => {
		const cause = Object.assign(new Error('x alice@example.org'), { code: '23505' });
		const error = Object.assign(
			new TypeError('kontakt alice@example.org token=abc123', { cause }),
			{
				email: 'alice@example.org',
			},
		);
		error.stack = stackOf([
			'run (/home/alice/vb/apps/web/dist/node/server/_chunks/x.mjs:10:5)',
			'query (node_modules/.pnpm/drizzle-orm@1/node_modules/drizzle-orm/session.js:3:1)',
		]);
		const event = serverEvent('server function failed', error, 'node');
		const value = event.exception?.values?.[0];

		expect(value).toMatchObject({
			mechanism: { handled: true, type: 'generic' },
			type: 'TypeError',
			value: 'TypeError (cause: 23505)',
		});

		const text = JSON.stringify(event);
		for (const secret of ['alice', 'example.org', 'abc123', '/home/'])
			expect(text).not.toContain(secret);
		const frames = framesOf(event);

		expect(frames.find((f) => f.filename === 'dist/node/server/_chunks/x.mjs')?.in_app).toBe(true);
		expect(frames.find((f) => f.filename === 'node_modules/drizzle-orm/session.js')?.in_app).toBe(
			false,
		);
	});

	it('sets tags, fingerprint, level and platform', () => {
		const event = serverEvent('server function failed', new Error('x'), 'node');

		expect(event.tags).toStrictEqual({ runtime: 'node', source: 'server function failed' });
		expect(event.fingerprint).toStrictEqual(['{{ default }}', 'server function failed']);
		expect(event.level).toBe('error');
		expect(event.platform).toBe('node');
	});

	it('reports a string as a code without frames', () => {
		const value = serverEvent('tick', 'HTTP 503', 'vercel').exception?.values?.[0];

		expect(value).toMatchObject({ type: 'Report', value: 'HTTP 503' });
		expect(value?.stacktrace).toBeUndefined();
	});

	it('reports anything else as unknown', () => {
		const event = serverEvent('tick', { a: 1 }, 'cloudflare');

		expect(event.exception?.values?.[0]).toMatchObject({ type: 'Report', value: 'unknown' });
		expect(event.tags?.runtime).toBe('cloudflare');
	});

	it('replaces an unsafe error name', () => {
		const error = new Error('x');
		error.name = 'bad name alice@example.org';

		expect(serverEvent('s', error, 'node').exception?.values?.[0]?.type).toBe('Error');
	});

	it('leaves no address of an AggregateError in the event', () => {
		const error = new AggregateError(
			[new Error('a bob@example.org'), new Error('c carol@example.org')],
			'm dave@example.org',
		);
		const event = serverEvent('retention', error, 'node');

		expect(event.exception?.values?.[0]?.value).toBe('AggregateError');
		expect(JSON.stringify(event)).not.toContain('example.org');
	});

	it('keeps the 50 newest frames', () => {
		const error = new Error('x');
		error.stack = [
			'Error: x',
			...Array.from({ length: 80 }, (_, i) => `    at f${i} (/app/dist/a.mjs:${i + 1}:1)`),
		].join('\n');
		const frames = framesOf(serverEvent('s', error, 'node'));

		expect(frames).toHaveLength(50);
		// Newest frame last: the parser puts the first stack line (f0) last.
		expect(frames.at(-1)?.function).toBe('f0');
		expect(frames[0]?.function).toBe('f49');
	});
});

describe(sanitizeEvent, () => {
	it('keeps exactly the positive list and builds a new object', () => {
		const input: Event = {
			breadcrumbs: [{ message: 'm' }],
			contexts: { os: { name: 'x' } },
			environment: 'production',
			event_id: 'e1',
			exception: {
				values: [
					{
						mechanism: { data: { a: 'x' }, handled: true, type: 'generic' },
						stacktrace: {
							frames: [
								{
									abs_path: '/home/alice/a.mjs',
									colno: 2,
									context_line: 'secret()',
									filename: 'dist/a.mjs',
									function: 'f',
									in_app: true,
									lineno: 1,
									pre_context: ['a'],
									vars: { a: 1 },
								},
							],
						},
						type: 'Error',
						value: 'Error',
					},
				],
			},
			extra: { a: 1 },
			fingerprint: ['{{ default }}', 's'],
			level: 'error',
			message: 'alice@example.org',
			modules: { a: '1' },
			platform: 'node',
			release: 'vereinsbote@1.0.0',
			request: {
				cookies: { a: 'b' },
				headers: { cookie: 'x' },
				url: 'https://example.org/?token=abc',
			},
			sdk: { name: 'x' },
			server_name: 'host',
			spans: [{ data: {}, span_id: 's', start_timestamp: 1, status: 'ok', trace_id: 't' }],
			tags: { num: 1, other: 'x', route: '/a', runtime: 'node', source: 's' },
			timestamp: 1,
			transaction: 't',
			user: { ip_address: '1.2.3.4' },
		};
		const output = sanitizeEvent(input);

		expect(output).not.toBe(input);
		expect(output).toStrictEqual({
			environment: 'production',
			event_id: 'e1',
			exception: {
				values: [
					{
						mechanism: { handled: true, type: 'generic' },
						stacktrace: {
							frames: [
								{ colno: 2, filename: 'dist/a.mjs', function: 'f', in_app: true, lineno: 1 },
							],
						},
						type: 'Error',
						value: 'Error',
					},
				],
			},
			fingerprint: ['{{ default }}', 's'],
			level: 'error',
			platform: 'node',
			release: 'vereinsbote@1.0.0',
			tags: { route: '/a', runtime: 'node', source: 's' },
			timestamp: 1,
			type: undefined,
		});
		expect(input.message).toBe('alice@example.org');
	});

	it('tolerates missing fields', () => {
		expect(sanitizeEvent({})).toStrictEqual({ type: undefined });
	});
});

describe(trimFilename, () => {
	it.each([
		['file:///app/apps/web/dist/node/server/index.mjs?v=1#x', 'dist/node/server/index.mjs'],
		[
			'/var/task/.vercel/output/functions/__server.func/index.mjs',
			'.vercel/output/functions/__server.func/index.mjs',
		],
		['index.js', 'index.js'],
		['node:internal/process/task_queues', 'node:internal/process/task_queues'],
		['/Users/alice/x/node_modules/.pnpm/a@1/node_modules/a/b.js', 'node_modules/a/b.js'],
		['https://example.org/assets/dist/a.js?token=1', 'dist/a.js'],
		['/home/alice/x/y.js', 'y.js'],
	])('%s -> %s', (input, expected) => {
		expect(trimFilename(input)).toBe(expected);
	});
});

describe(toFrames, () => {
	it('keeps five fields and masks odd function names', () => {
		const frames = toFrames(
			[
				{
					abs_path: '/a',
					colno: 2,
					filename: '/a/node_modules/x/y.js',
					function: 'bad name!',
					in_app: true,
					lineno: 1,
				},
			],
			trimFilename,
		);

		expect(frames).toStrictEqual([
			{ colno: 2, filename: 'node_modules/x/y.js', function: '?', in_app: false, lineno: 1 },
		]);
	});
});

describe(throttleKey, () => {
	it('differs by the top app frame and is stable otherwise', () => {
		expect(throttleKey(eventWith('one'))).toBe(throttleKey(eventWith('one')));
		expect(throttleKey(eventWith('one'))).not.toBe(throttleKey(eventWith('two')));
		expect(throttleKey(eventWith('one'))).toBe('src|Error||dist/a.mjs:one');
	});
});
