import type { Mock } from 'vite-plus/test';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { ErrorReport } from '@/server/monitoring/browser-event';
import type { ErrorReportDeps } from '@/server/monitoring/error-report-request';
import { handleErrorReport } from '@/server/monitoring/error-report-request';

const APP_ORIGIN = 'https://bote.example.org';
const ENDPOINT = `${APP_ORIGIN}/api/errors`;
const OK = 204;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const METHOD_NOT_ALLOWED = 405;
const PAYLOAD_TOO_LARGE = 413;
const OTHER_METHODS = ['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

const VALID: ErrorReport = {
	kind: 'error',
	name: 'TypeError',
	route: '/contacts/$contactId',
	stack: '    at render (https://bote.example.org/assets/index-Abc.js:1:2000)',
};

type Body = ErrorReport | ReadableStream<Uint8Array> | Readonly<Record<string, unknown>> | string;

interface Harness {
	readonly deps: ErrorReportDeps;
	readonly report: Mock<(report: ErrorReport) => void>;
}

function harness(enabled = true): Harness {
	const report = vi.fn<(report: ErrorReport) => void>();
	return { deps: { appOrigin: APP_ORIGIN, enabled, report }, report };
}

/**
 * A report as the reporter of the app sends it: same origin, JSON.
 *
 * @param body The body; an object becomes JSON.
 * @param headers Headers to set or, with null, to leave out.
 * @returns The request.
 */
function post(body: Body = VALID, headers: Readonly<Record<string, string | null>> = {}): Request {
	const all: Record<string, string | null> = {
		'content-type': 'application/json',
		origin: APP_ORIGIN,
		...headers,
	};
	const sent = new Headers();
	for (const [name, value] of Object.entries(all)) if (value !== null) sent.set(name, value);
	const text =
		typeof body === 'string' || body instanceof ReadableStream ? body : JSON.stringify(body);
	return new Request(ENDPOINT, {
		body: text,
		headers: sent,
		method: 'POST',
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Node's fetch needs `duplex` for a stream body; the DOM types lack it
		...({ duplex: 'half' } as RequestInit),
	});
}

/**
 * A body that arrives in chunks, without a declared length (chunked transfer).
 *
 * @param sizes The size of each chunk.
 * @returns The stream.
 */
function chunks(sizes: readonly number[]): ReadableStream<Uint8Array> {
	return new ReadableStream({
		start(controller) {
			for (const size of sizes) controller.enqueue(new Uint8Array(size).fill(0x61));
			controller.close();
		},
	});
}

/**
 * A body that breaks off after its first chunk, as when the client goes away.
 *
 * @returns The stream.
 */
function brokenBody(): ReadableStream<Uint8Array> {
	let sent = false;
	return new ReadableStream({
		pull(controller) {
			if (sent) {
				controller.error(new TypeError('the client went away'));
				return;
			}
			sent = true;
			controller.enqueue(new Uint8Array(10));
		},
	});
}

async function answer(request: Request, enabled = true): Promise<[number, Harness]> {
	const checked = harness(enabled);
	const response = await handleErrorReport(request, checked.deps);
	return [response.status, checked];
}

describe(handleErrorReport, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('accepts a valid report with 204 and no body, and reports it once', async () => {
		const { deps, report } = harness();
		const response = await handleErrorReport(post(), deps);

		expect(response.status).toBe(OK);
		await expect(response.text()).resolves.toBe('');
		expect(report.mock.calls).toStrictEqual([[VALID]]);
	});

	it('answers 404 without a DSN, before any other check', async () => {
		const [status, { report }] = await answer(
			post('no json', { 'content-type': 'text/plain', origin: 'https://evil.test' }),
			false,
		);

		expect(status).toBe(NOT_FOUND);
		expect(report).not.toHaveBeenCalled();
	});

	it.each(OTHER_METHODS)('answers %s without a DSN with 404, like POST', async (method) => {
		const { deps, report } = harness(false);
		const response = await handleErrorReport(new Request(ENDPOINT, { method }), deps);

		expect(response.status).toBe(NOT_FOUND);
		expect(report).not.toHaveBeenCalled();
	});

	it.each(OTHER_METHODS)(
		'answers %s with a DSN with an empty 405 that allows POST',
		async (method) => {
			const { deps, report } = harness();
			const request = new Request(ENDPOINT, { headers: { origin: APP_ORIGIN }, method });
			const response = await handleErrorReport(request, deps);

			expect(response.status).toBe(METHOD_NOT_ALLOWED);
			expect(response.headers.get('allow')).toBe('POST');
			await expect(response.text()).resolves.toBe('');
			expect(report).not.toHaveBeenCalled();
		},
	);

	it.each<[string, Readonly<Record<string, string | null>>]>([
		['a foreign Origin without Sec-Fetch-Site', { origin: 'https://evil.test' }],
		['Sec-Fetch-Site cross-site, even with the app Origin', { 'sec-fetch-site': 'cross-site' }],
		['Sec-Fetch-Site same-site', { origin: null, 'sec-fetch-site': 'same-site' }],
		['Sec-Fetch-Site none', { origin: null, 'sec-fetch-site': 'none' }],
		['neither Origin nor Sec-Fetch-Site', { origin: null }],
		['an Origin that only starts like the app', { origin: `${APP_ORIGIN}.evil.test` }],
	])('answers 403 to %s', async (_case, headers) => {
		const [status, { report }] = await answer(post(VALID, headers));

		expect(status).toBe(FORBIDDEN);
		expect(report).not.toHaveBeenCalled();
	});

	it.each<[string, Readonly<Record<string, string | null>>]>([
		['Sec-Fetch-Site same-origin', { origin: null, 'sec-fetch-site': 'same-origin' }],
		['the app Origin without Sec-Fetch-Site', {}],
		['a JSON content type with a charset', { 'content-type': 'application/json; charset=utf-8' }],
	])('accepts %s', async (_case, headers) => {
		const [status, { report }] = await answer(post(VALID, headers));

		expect(status).toBe(OK);
		expect(report).toHaveBeenCalledOnce();
	});

	it('checks the origin before the content type', async () => {
		const [status] = await answer(
			post('x', { 'content-type': 'text/plain', origin: 'https://evil.test' }),
		);

		expect(status).toBe(FORBIDDEN);
	});

	it.each<[string, string | null]>([
		['text/plain', 'text/plain'],
		['a form', 'application/x-www-form-urlencoded'],
		['JSON as a suffix', 'application/problem+json'],
		['no content type', null],
	])('answers 400 to %s', async (_case, contentType) => {
		const [status, { report }] = await answer(
			post(JSON.stringify(VALID), { 'content-type': contentType }),
		);

		expect(status).toBe(BAD_REQUEST);
		expect(report).not.toHaveBeenCalled();
	});

	it('answers 413 to 20 000 bytes streamed without Content-Length', async () => {
		const request = post(chunks([5000, 5000, 5000, 5000]));

		expect(request.headers.get('content-length')).toBeNull();

		const [status, { report }] = await answer(request);

		expect(status).toBe(PAYLOAD_TOO_LARGE);
		expect(report).not.toHaveBeenCalled();
	});

	it('answers 413 to valid JSON above 16 384 bytes', async () => {
		const [status] = await answer(post({ ...VALID, stack: 'a'.repeat(16_384) }));

		expect(status).toBe(PAYLOAD_TOO_LARGE);
	});

	it('checks the content type before the size', async () => {
		const [status] = await answer(post(chunks([20_000]), { 'content-type': 'text/plain' }));

		expect(status).toBe(BAD_REQUEST);
	});

	it('answers 400 to a body that breaks off', async () => {
		const [status, { report }] = await answer(post(brokenBody()));

		expect(status).toBe(BAD_REQUEST);
		expect(report).not.toHaveBeenCalled();
	});

	it.each<[string, Body]>([
		['no JSON', 'no json'],
		['an empty body', ''],
		['JSON null', 'null'],
		['a JSON array', JSON.stringify([VALID])],
		['a field too many', { ...VALID, message: 'alice@example.org' }],
		['a name with a space', { ...VALID, name: 'a b' }],
		['a route with a query', { ...VALID, route: '/contacts/42?x' }],
		['a stack of 8193 characters', { ...VALID, stack: 'a'.repeat(8193) }],
		[
			'__proto__ as a field',
			'{"__proto__":{"kind":"error"},"kind":"error","name":"E","route":"/","stack":""}',
		],
	])('answers 400 to %s', async (_case, body) => {
		const [status, { report }] = await answer(post(body));

		expect(status).toBe(BAD_REQUEST);
		expect(report).not.toHaveBeenCalled();
	});

	it('logs nothing, neither for a refused report nor for an accepted one', async () => {
		const logs = (['error', 'warn', 'info', 'log', 'debug'] as const).map((level) =>
			vi.spyOn(console, level).mockReturnValue(),
		);
		await answer(post(VALID, { origin: 'https://evil.test' }));
		await answer(post({ ...VALID, name: 'alice@example.org' }));
		await answer(post(chunks([20_000])));
		await answer(post('alice@example.org'));
		await answer(post());

		for (const log of logs) expect(log).not.toHaveBeenCalled();
	});
});
