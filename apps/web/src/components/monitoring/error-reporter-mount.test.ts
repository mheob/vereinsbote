import type { useRouter } from '@tanstack/react-router';
import type { EffectCallback } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { reportRouteError } from './error-reporter';
import { ErrorReporterMount } from './error-reporter-mount';

/** The effects the mount registered, run by hand: the tests have no DOM to render into. */
const effects = vi.hoisted((): EffectCallback[] => []);

vi.mock(import('react'), async (importOriginal) => ({
	...(await importOriginal()),
	useEffect: (effect: EffectCallback): void => {
		effects.push(effect);
	},
}));

// The mount reads only the matches of the router.
const fakeRouter = { state: { matches: [{ routeId: '__root__' }, { routeId: '/contacts/' }] } };

vi.mock(import('@tanstack/react-router'), async (importOriginal) => ({
	...(await importOriginal()),
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in with the one field the mount reads
	useRouter: (() => fakeRouter) as unknown as typeof useRouter,
}));

/**
 * Renders the mount once and runs its effect, like React after the commit.
 *
 * @param enabled Whether the instance reports errors.
 * @returns The cleanup of the effect.
 */
function mount(enabled: boolean): () => void {
	effects.length = 0;
	ErrorReporterMount({ enabled });
	const cleanup = effects.at(-1)?.();
	return () => {
		if (typeof cleanup === 'function') cleanup();
	};
}

/**
 * An error with a fixed V8 stack.
 *
 * @param fn The function of its frame.
 * @returns The error.
 */
function errorAt(fn: string): Error {
	const error = new TypeError('m');
	error.stack = `TypeError: m\n    at ${fn} (http://x/a.js:1:2)`;
	return error;
}

/**
 * Stubs the window with an event target.
 *
 * @returns The target.
 */
function stubWindow(): EventTarget {
	const target = new EventTarget();
	vi.stubGlobal('window', target);
	return target;
}

describe(ErrorReporterMount, () => {
	const fetchMock = vi.fn<typeof fetch>();

	/**
	 * The JSON body of the first report that was sent.
	 *
	 * @returns The parsed body.
	 */
	function firstBody(): unknown {
		const body = fetchMock.mock.calls[0]?.[1]?.body;
		return JSON.parse(typeof body === 'string' ? body : '');
	}

	beforeEach(() => {
		fetchMock.mockReset();
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		// What a test kept must not reach the next one: the module lives as long as the run.
		mount(true)();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('attaches no listener and drops the route errors kept so far when reporting is off', () => {
		const add = vi.spyOn(stubWindow(), 'addEventListener');
		reportRouteError(errorAt('kept'), '/contacts/');
		mount(false)();
		reportRouteError(errorAt('later'), '/contacts/');

		expect(add).not.toHaveBeenCalled();

		mount(true)();

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('attaches the listeners when reporting is on and detaches them on cleanup', () => {
		const target = stubWindow();
		const add = vi.spyOn(target, 'addEventListener');
		const remove = vi.spyOn(target, 'removeEventListener');
		const cleanup = mount(true);

		expect(add).toHaveBeenCalledTimes(4);

		target.dispatchEvent(Object.assign(new Event('error'), { error: errorAt('f') }));

		expect(firstBody()).toMatchObject({ kind: 'error', route: '/contacts/' });

		cleanup();

		expect(remove).toHaveBeenCalledTimes(4);
	});

	it('sends a route error caught before the effect once it runs', () => {
		stubWindow();
		reportRouteError(errorAt('first'), '/admin/users');

		expect(fetchMock).not.toHaveBeenCalled();

		const cleanup = mount(true);

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(firstBody()).toMatchObject({ kind: 'route', route: '/admin/users' });

		cleanup();
	});
});
