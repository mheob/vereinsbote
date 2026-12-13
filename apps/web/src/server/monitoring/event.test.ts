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
			user: { ip_address: '192.0.2.1' },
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
		expect(sanitizeEvent({})).toStrictEqual({ level: 'error', type: undefined });
	});
});

describe('personal data in errors', () => {
	const SECRETS = ['alice', 'beat', 'Mueller', 'example.org'];

	function leaks(event: unknown): string[] {
		const text = JSON.stringify(event);
		return SECRETS.filter((secret) => text.includes(secret));
	}

	it('ignores a Drizzle-shaped message with names and addresses in params', () => {
		const error = new Error('Failed query: insert into c\nparams: Beat Mueller,beat@example.org');
		error.stack = `${error.name}: ${error.message}\n    at run (/app/dist/a.mjs:1:1)`;
		const event = serverEvent('s', error, 'node');

		expect(leaks(event)).toStrictEqual([]);

		expect(framesOf(event)).toStrictEqual([
			{ colno: 1, filename: 'dist/a.mjs', function: 'run', in_app: true, lineno: 1 },
		]);
	});

	it('ignores a fake frame line inside the message', () => {
		// On the second line of the message: the first one starts with the header `Error: `.
		const error = new Error('Kontakt fehlt\n    at Mueller (alice@example.org:1:1)');
		error.stack = `${error.name}: ${error.message}\n    at run (/app/dist/a.mjs:1:1)`;
		const event = serverEvent('s', error, 'node');

		expect(leaks(event)).toStrictEqual([]);
		expect(framesOf(event).map((frame) => frame.function)).toStrictEqual(['run']);
	});

	it('takes the frames after the header of an empty message', () => {
		const error = new Error('x');
		error.message = '';
		error.stack = 'Error\n    at run (/app/dist/a.mjs:1:1)';

		expect(framesOf(serverEvent('s', error, 'node'))).toStrictEqual([
			{ colno: 1, filename: 'dist/a.mjs', function: 'run', in_app: true, lineno: 1 },
		]);
	});

	it('parses nothing when the message is no string', () => {
		const error = new Error('Kontakt fehlt\n    at Mueller (alice@example.org:1:1)');
		error.stack = `${error.name}: ${error.message}\n    at run (/app/dist/a.mjs:1:1)`;
		// Found in the stack as text, but without a length: `slice(NaN)` would keep the whole stack.
		Object.defineProperty(error, 'message', { value: { toString: () => 'Kontakt fehlt' } });
		const event = serverEvent('s', error, 'node');

		expect(leaks(event)).toStrictEqual([]);
		expect(framesOf(event)).toStrictEqual([]);
	});

	it('names an error whose name is no string Error', () => {
		const error = new Error('x');
		Object.defineProperty(error, 'name', { value: { toString: () => 'Mueller' } });
		const event = serverEvent('s', error, 'node');

		expect(event.exception?.values?.[0]).toMatchObject({ type: 'Error', value: 'Error' });
		expect(leaks(event)).toStrictEqual([]);
	});

	it('replaces a function name that is no string', () => {
		const odd: Record<string, unknown> = {
			exception: {
				values: [{ stacktrace: { frames: [{ filename: 'dist/a.mjs', function: 42 }] } }],
			},
		};

		expect(framesOf(sanitizeEvent(odd)).map((frame) => frame.function)).toStrictEqual(['?']);
	});

	it('ignores a message of a name without Error', () => {
		const error = new Error('invalid format at alice@example.org');
		error.name = 'ResendFailure';
		error.stack = `ResendFailure: ${error.message}\n    at run (/app/dist/a.mjs:1:1)`;

		expect(leaks(serverEvent('s', error, 'node'))).toStrictEqual([]);
	});

	it('parses nothing when the message is not found in the stack', () => {
		const error = new Error('alice@example.org');
		error.stack = 'Error: other\n    at run (/app/dist/a.mjs:1:1)';

		expect(framesOf(serverEvent('s', error, 'node'))).toStrictEqual([]);
	});

	it('keeps a free-text name out of the value', () => {
		const error = new Error('x');
		error.name = 'bad name alice@example.org';
		const event = serverEvent('s', error, 'node');

		expect(leaks(event)).toStrictEqual([]);

		expect(event.exception?.values?.[0]?.value).toBe('Error');
	});

	it('keeps a free-text code out of the value', () => {
		const error = Object.assign(new Error('x'), { code: 'invalid recipient alice@example.org' });

		expect(leaks(serverEvent('s', error, 'node'))).toStrictEqual([]);
	});

	it('keeps a free-text name of the cause out of the value', () => {
		const cause = new Error('x');
		cause.name = 'Kontakt Alice Mueller';
		const event = serverEvent('s', new Error('x', { cause }), 'node');

		expect(event.exception?.values?.[0]?.value).toBe('Error (cause: Error)');
	});

	it('keeps a free-text string out of the value but a code in', () => {
		expect(serverEvent('s', 'Mueller, Beat', 'node').exception?.values?.[0]?.value).toBe('unknown');
		expect(serverEvent('s', 'HTTP 503', 'node').exception?.values?.[0]?.value).toBe('HTTP 503');
	});

	it('redacts file names of odd shape', () => {
		expect(trimFilename('/x/Mueller,beat@example.org')).toBe('<redacted>');
		expect(trimFilename('at alice@example.org')).toBe('<redacted>');
		expect(trimFilename('/a/node_modules/@scope/pkg/i.js')).toBe('node_modules/@scope/pkg/i.js');
	});

	it('redacts in a browser event every path that names no script file (the second gate)', () => {
		const token = 'eyJ2IjoxLCJjIjoiNmYxYzJiOWUifQ'.repeat(6);
		const contactId = '6f1c2b9e-3d4a-4c5b-8e7f-0a1b2c3d4e5f';
		const filenames = [
			`/unsubscribe/${token}`,
			`/contacts/${contactId}`,
			'/login',
			'dist/a.mjs',
			'<redacted>',
			'/assets/index-Abc.js',
		];
		const event = sanitizeEvent({
			exception: {
				values: [
					{
						stacktrace: { frames: filenames.map((filename) => ({ filename, function: 'p' })) },
						type: 'TypeError',
						value: 'TypeError',
					},
				],
			},
			platform: 'javascript',
		});

		expect(framesOf(event).map((frame) => frame.filename)).toStrictEqual([
			'<redacted>',
			'<redacted>',
			'<redacted>',
			'<redacted>',
			'<redacted>',
			'/assets/index-Abc.js',
		]);

		const text = JSON.stringify(event);

		expect(text).not.toContain(token);
		expect(text).not.toContain(contactId);
	});

	it('re-checks hostile content in sanitizeEvent', () => {
		const event = sanitizeEvent({
			environment: 'Alice Mueller',
			event_id: 'alice@example.org',
			exception: {
				values: [
					{
						stacktrace: {
							frames: [
								{ filename: 'Mueller,beat@example.org', function: 'alice@example.org' },
								{ filename: 'dist/a.mjs', function: 'Object.<anonymous>' },
							],
						},
						type: 'Alice Mueller',
						value: 'Kontakt Alice Mueller',
					},
				],
			},
			fingerprint: ['{{ default }}', 'beat@example.org'],
			level: 'fatal',
			platform: 'beat@example.org',
			release: 'beat@example.org',
			tags: { route: `/${'a'.repeat(1000)}`, source: 's' },
		});

		expect(leaks(event)).toStrictEqual([]);

		expect(event).toMatchObject({
			exception: { values: [{ type: 'Error', value: 'unknown' }] },
			fingerprint: ['{{ default }}', 's'],
			level: 'error',
		});
		expect(event.tags?.route).toBe('<redacted>');
		expect(framesOf(event).map((f) => f.function)).toStrictEqual(['?', 'Object.<anonymous>']);
	});

	it('redacts a tag of another shape than its pattern, also in the fingerprint', () => {
		const event = sanitizeEvent({
			tags: {
				route: '/contacts/Beat Mueller',
				runtime: 'alice@example.org',
				source: 'outbox send failed for beat@example.org',
			},
		});

		expect(event.tags).toStrictEqual({
			route: '<redacted>',
			runtime: '<redacted>',
			source: '<redacted>',
		});
		expect(event.fingerprint).toStrictEqual(['{{ default }}', '<redacted>']);
		expect(leaks(event)).toStrictEqual([]);
	});

	it.each([
		{ route: '__root__', runtime: 'browser', source: 'route error' },
		{ route: '/contacts/$contactId', runtime: 'cloudflare', source: 'scheduled tick failed' },
		{
			route: '/admin/users.edit/_tab-1',
			runtime: 'vercel',
			source: 'one-click unsubscribe failed',
		},
		{ runtime: 'node', source: 'migrations failed, server stops' },
	])('keeps the tags $source, $runtime and $route', (tags) => {
		expect(sanitizeEvent({ tags }).tags).toStrictEqual(tags);
	});

	it('does not throw on null or odd fields', () => {
		const odd: Record<string, unknown> = { exception: { values: [null] }, tags: null };

		expect(sanitizeEvent(odd)).toStrictEqual({ level: 'error', type: undefined });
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
		['/home/alice/x/y.js#frag?q=1', 'y.js'],
		['/home/alice/x/y.js?q=1#frag', 'y.js'],
		['/home/alice/x/', '<redacted>'],
		['#only-fragment', '<redacted>'],
		['/home/alice/x/?q=/a/b.js', '<redacted>'],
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

function functionOf(name: string): string | undefined {
	return toFrames([{ filename: 'dist/a.mjs', function: name }], trimFilename)[0]?.function;
}

describe('the function name of a frame', () => {
	// What V8 (Chrome, Node), Gecko (Firefox) and WebKit (Safari) put in a frame, as Sentry's
	// parsers read it.
	it.each([
		'run',
		'async foo',
		'new Foo',
		'get bar',
		'set baz',
		'Object.foo [as bar]',
		'Foo.prototype.bar',
		'Object.<anonymous>',
		'Array.forEach',
		'Module.default',
		'[Symbol.iterator]',
		'#priv',
		'Foo.#priv',
		'foo/<',
		'foo/bar/<',
		'global code',
		'module code',
		'eval code',
		`f${'a'.repeat(99)}`,
	])('keeps %s', (name) => {
		expect(functionOf(name)).toBe(name);
	});

	// A line of a message that looks like a frame: `    at Erika Musterfrau (a.js:1:1)`.
	it.each([
		'Erika Musterfrau',
		'new Erika Musterfrau',
		'async Erika Musterfrau',
		'Object.foo [as Erika Musterfrau]',
		'Erika  Musterfrau',
		' run',
		'run ',
		'global code Erika',
		'bad name!',
		'erika@example.org',
		`f${'a'.repeat(100)}`,
	])('replaces %s by ?', (name) => {
		expect(functionOf(name)).toBe('?');
	});

	it('keeps a name of two words out of a server event', () => {
		const error = new Error('x');
		error.stack = 'Error: x\n    at Erika Musterfrau (/app/dist/a.mjs:1:1)';
		const event = serverEvent('s', error, 'node');

		expect(framesOf(event).map((frame) => frame.function)).toStrictEqual(['?']);
		expect(JSON.stringify(event)).not.toContain('Musterfrau');
	});

	it('keeps a name of two words out of a browser event (the second gate)', () => {
		const event = sanitizeEvent({
			exception: {
				values: [
					{
						stacktrace: {
							frames: [{ filename: '/assets/a.js', function: 'Erika Musterfrau' }],
						},
					},
				],
			},
			platform: 'javascript',
		});

		expect(framesOf(event).map((frame) => frame.function)).toStrictEqual(['?']);
	});
});

describe(throttleKey, () => {
	it('differs by the top app frame and is stable otherwise', () => {
		expect(throttleKey(eventWith('one'))).toBe(throttleKey(eventWith('one')));
		expect(throttleKey(eventWith('one'))).not.toBe(throttleKey(eventWith('two')));
		expect(throttleKey(eventWith('one'))).toBe('src|Error||dist/a.mjs:one');
	});
});
