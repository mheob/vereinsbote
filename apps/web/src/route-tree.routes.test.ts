import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

import { Route as AuthRoute } from '@/routes/api/auth/$';
import { Route as ErrorsRoute } from '@/routes/api/errors';
import { Route as HealthRoute } from '@/routes/api/health';
import { Route as TickRoute } from '@/routes/api/tick';
import { errorReportSchema } from '@/server/monitoring/browser-event';

/**
 * Every route ID of the generated route tree, from its `FileRoutesById` block.
 *
 * @returns The route IDs.
 */
async function routeIds(): Promise<string[]> {
	const source = await readFile(new URL('routeTree.gen.ts', import.meta.url), 'utf8');
	const block = /interface FileRoutesById \{(?<body>[^}]*)\}/u.exec(source)?.groups?.body ?? '';
	return [...block.matchAll(/^\s*'?(?<id>[^':\s]+)'?:/gmu)].map((match) => match.groups?.id ?? '');
}

describe('the route IDs of the app', () => {
	it('all pass the route check of an error report', async () => {
		const ids = await routeIds();

		expect(ids).toContain('__root__');
		expect(ids).toContain('/contacts/');
		expect(ids.length).toBeGreaterThan(40);

		const refused = ids.filter(
			(route) =>
				!errorReportSchema.safeParse({ kind: 'route', name: 'TypeError', route, stack: '' })
					.success,
		);

		expect(refused).toStrictEqual([]);
	});
});

/**
 * The methods a route registers a server handler for.
 *
 * @param handlers The `server.handlers` of the route.
 * @returns The methods, e.g. `['ANY']`.
 */
function methodsOf(handlers: unknown): string[] {
	return typeof handlers === 'object' && handlers !== null ? Object.keys(handlers) : [];
}

describe('the API routes that check the method themselves', () => {
	// A method a route does not register falls through to the app, which renders a page with 200.
	it.each([
		['/api/auth/$', AuthRoute.options.server?.handlers],
		['/api/errors', ErrorsRoute.options.server?.handlers],
		['/api/health', HealthRoute.options.server?.handlers],
		['/api/tick', TickRoute.options.server?.handlers],
	])('%s takes every method', (_path, handlers) => {
		expect(methodsOf(handlers)).toStrictEqual(['ANY']);
	});
});
