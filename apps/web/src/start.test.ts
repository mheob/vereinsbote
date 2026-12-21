import { AsyncLocalStorage } from 'node:async_hooks';

import { notFound, redirect } from '@tanstack/react-router';
import { createMiddleware, createServerFn } from '@tanstack/react-start';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { ServerFunctionError } from '@/platform/server-fn-errors';

import { startInstance } from './start';

/**
 * Runs a function in a request context of TanStack Start. Start keeps that context in an
 * AsyncLocalStorage (`runWithStartContext` of `@tanstack/start-storage-context`, which the app
 * does not depend on directly); server functions read the start options, and with them the global
 * function middleware, from there.
 *
 * @param context The request context.
 * @param run What runs inside it.
 * @returns What `run` returns.
 */
async function inStartContext<T>(context: object, run: () => Promise<T>): Promise<T> {
	const storage: unknown = Reflect.get(
		globalThis,
		Symbol.for('tanstack-start:start-storage-context'),
	);
	if (!(storage instanceof AsyncLocalStorage))
		throw new TypeError('TanStack Start has no storage.');
	return storage.run(context, run);
}

/**
 * Runs a server function whose own middleware throws, the way Start's server runs it for a
 * request: through the global function middleware of `startInstance`, then the function's own.
 *
 * @param thrown What the server function throws.
 * @returns The error the server function hands to Start's response.
 */
async function runFailingServerFn(thrown: unknown): Promise<unknown> {
	const failing = createMiddleware({ type: 'function' }).server(() => {
		// oxlint-disable-next-line typescript/only-throw-error -- redirects and not-found results are thrown too
		throw thrown;
	});
	const serverFn = createServerFn({ method: 'POST' })
		.middleware([failing])
		.handler(() => null);
	const context = {
		executedRequestMiddlewares: new Set(),
		handlerType: 'serverFn',
		request: new Request('https://bote.example.org/_serverFn/test', { method: 'POST' }),
		startOptions: await startInstance.getOptions(),
	};
	const outcome = await inStartContext(context, async () =>
		// oxlint-disable-next-line no-underscore-dangle -- what Start's server calls for a request
		serverFn.__executeServer({ data: undefined, method: 'POST' }),
	);
	if (typeof outcome !== 'object' || outcome === null || !('error' in outcome)) {
		throw new TypeError('The server function did not fail.');
	}
	return outcome.error;
}

describe('the function middleware of the app', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('sends an unexpected error of a server function only as ServerFunctionError', async () => {
		const logged = vi.spyOn(console, 'error').mockReturnValue();
		const error = await runFailingServerFn(
			new Error('Failed query: select * from "user"\nparams: anna@verein.de'),
		);

		expect(error).toBeInstanceOf(ServerFunctionError);
		expect(JSON.stringify(logged.mock.calls)).not.toContain('anna@verein.de');
	});

	it('passes a redirect on', async () => {
		const toLogin = redirect({ to: '/login' });

		await expect(runFailingServerFn(toLogin)).resolves.toBe(toLogin);
	});

	it('passes a not-found result on', async () => {
		const missing = notFound();

		await expect(runFailingServerFn(missing)).resolves.toBe(missing);
	});
});

/**
 * Runs the outermost request middleware of `startInstance` with a rest of the chain that throws.
 *
 * @param thrown What the rest of the chain throws.
 * @returns What the middleware rejects with.
 */
async function runOutermost(thrown: unknown): Promise<unknown> {
	const options = await startInstance.getOptions();
	const [outermost] = options.requestMiddleware ?? [];
	if (outermost === undefined) throw new TypeError('The app has no request middleware.');
	const server: unknown = outermost.options.server;
	if (typeof server !== 'function') throw new TypeError('The middleware has no server part.');
	try {
		await Reflect.apply(server, undefined, [
			{
				context: {},
				handlerType: 'router',
				next: async () => {
					await Promise.resolve();
					// oxlint-disable-next-line typescript/only-throw-error -- redirects are thrown too
					throw thrown;
				},
				pathname: '/api/tick',
				request: new Request('https://bote.example.org/api/tick', { method: 'POST' }),
			},
		]);
	} catch (error) {
		return error;
	}
	throw new TypeError('The middleware did not fail.');
}

describe('the request middleware of the app', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('reports an unexpected error of the rest of the request once and passes it on', async () => {
		const logged = vi.spyOn(console, 'error').mockReturnValue();
		const thrown = Object.assign(new Error('Failed query\nparams: anna@verein.de'), {
			code: 'E_ROUTE_146',
		});

		await expect(runOutermost(thrown)).resolves.toBe(thrown);
		expect(logged.mock.calls).toStrictEqual([['request failed', 'E_ROUTE_146']]);
	});

	it('passes a redirect on without a report', async () => {
		const logged = vi.spyOn(console, 'error').mockReturnValue();
		const toLogin = redirect({ to: '/login' });

		await expect(runOutermost(toLogin)).resolves.toBe(toLogin);
		expect(logged).not.toHaveBeenCalled();
	});
});
