import { notFound, redirect } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { reportError, wasReported } from '@/server/monitoring/report';

import { reportRequestFailure } from './request-report';

vi.mock(import('@/server/monitoring/report'), async (importOriginal) => ({
	...(await importOriginal()),
	reportError: vi.fn<typeof reportError>(),
	wasReported: vi.fn<typeof wasReported>().mockReturnValue(false),
}));

const REQUEST = new Request('https://bote.example.org/api/tick', { method: 'POST' });

describe(reportRequestFailure, () => {
	afterEach(() => {
		vi.mocked(reportError).mockClear();
		vi.mocked(wasReported).mockReturnValue(false);
	});

	it('reports an unexpected error by its code', () => {
		const thrown = Object.assign(new TypeError('Erika Musterfrau fehlt'), { code: 'E_ROUTE' });

		reportRequestFailure(thrown, REQUEST);

		expect(vi.mocked(reportError).mock.calls).toStrictEqual([
			['request failed', thrown, 'E_ROUTE'],
		]);
	});

	it('names the cause in the log line', () => {
		const thrown = new Error('outer', {
			cause: Object.assign(new Error('inner'), { code: 'E_DB' }),
		});

		reportRequestFailure(thrown, REQUEST);

		expect(vi.mocked(reportError).mock.calls).toStrictEqual([
			['request failed', thrown, 'Error (cause: E_DB)'],
		]);
	});

	it('reports nothing that the door reported already, such as a failed page render', () => {
		const thrown = new Error('render');
		vi.mocked(wasReported).mockReturnValue(true);

		reportRequestFailure(thrown, REQUEST);

		expect(reportError).not.toHaveBeenCalled();
	});

	it('reports nothing when the visitor cancelled the request', () => {
		const controller = new AbortController();
		const reason = new DOMException('gone', 'AbortError');
		controller.abort(reason);
		const request = new Request('https://bote.example.org/api/tick', { signal: controller.signal });

		reportRequestFailure(reason, request);

		expect(reportError).not.toHaveBeenCalled();
	});

	it.each([
		['a redirect', () => redirect({ to: '/login' })],
		['a not-found', () => notFound()],
		['a response', () => new Response(null, { status: 403 })],
		['an error with a client status', () => Object.assign(new Error('bad'), { status: 400 })],
		[
			'an error with a client status code',
			() => Object.assign(new Error('bad'), { statusCode: 413 }),
		],
		[
			'an error whose cause has a client status',
			() => new Error('bad', { cause: { status: 404 } }),
		],
	])('reports nothing for %s', (_kind, make) => {
		reportRequestFailure(make(), REQUEST);

		expect(reportError).not.toHaveBeenCalled();
	});

	it.each([
		['a server status', () => Object.assign(new Error('upstream'), { status: 502 })],
		['a status that is no number', () => Object.assign(new Error('odd'), { status: '400' })],
		['a thrown string', () => 'E_STRING'],
	])('reports an error with %s', (_kind, make) => {
		reportRequestFailure(make(), REQUEST);

		expect(reportError).toHaveBeenCalledOnce();
	});
});
