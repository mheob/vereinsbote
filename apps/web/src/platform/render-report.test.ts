import { type AnyRouter, notFound, redirect } from '@tanstack/react-router';
import type { HandlerCallback } from '@tanstack/react-start/server';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { reportError } from '@/server/monitoring/report';

import { reportingRenderFailures } from './render-report';

vi.mock(import('@/server/monitoring/report'), async (importOriginal) => ({
	...(await importOriginal()),
	reportError: vi.fn<typeof reportError>(),
}));

type RenderContext = Parameters<HandlerCallback<AnyRouter>>[0];

/**
 * The context Start hands the render of a document request.
 *
 * @param request The document request.
 * @returns The context; the router is never read by the wrapper.
 */
function renderContext(request = new Request('https://bote.example.org/contacts/')): RenderContext {
	return {
		request,
		responseHeaders: new Headers(),
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment -- the wrapper hands the router on, it never reads it
		router: {} as AnyRouter,
	};
}

describe(reportingRenderFailures, () => {
	afterEach(() => {
		vi.mocked(reportError).mockClear();
	});

	it('reports a render that fails before the page is sent, and fails as before', async () => {
		const thrown = Object.assign(new TypeError('Erika Musterfrau fehlt'), { code: 'E_RENDER' });
		const render = reportingRenderFailures(() => {
			throw thrown;
		});

		await expect(render(renderContext())).rejects.toBe(thrown);
		expect(vi.mocked(reportError).mock.calls).toStrictEqual([
			['page render failed', thrown, 'E_RENDER'],
		]);
	});

	it('hands a rendered page on and reports nothing', async () => {
		const page = new Response('<!doctype html>', { status: 200 });
		const render = reportingRenderFailures(() => page);

		await expect(render(renderContext())).resolves.toBe(page);
		expect(reportError).not.toHaveBeenCalled();
	});

	it('reports nothing when the visitor cancelled the request', async () => {
		const controller = new AbortController();
		const reason = new DOMException('gone', 'AbortError');
		controller.abort(reason);
		const request = new Request('https://bote.example.org/contacts/', {
			signal: controller.signal,
		});
		const render = reportingRenderFailures(() => {
			throw reason;
		});

		await expect(render(renderContext(request))).rejects.toBe(reason);
		expect(reportError).not.toHaveBeenCalled();
	});

	it.each([
		['a redirect', () => redirect({ to: '/login' })],
		['a not-found', () => notFound()],
	])('reports nothing for %s thrown while rendering', async (_kind, make) => {
		const thrown = make();
		const render = reportingRenderFailures(() => {
			// oxlint-disable-next-line typescript/only-throw-error -- redirects and not-found results are thrown too
			throw thrown;
		});

		await expect(render(renderContext())).rejects.toBe(thrown);
		expect(reportError).not.toHaveBeenCalled();
	});
});
