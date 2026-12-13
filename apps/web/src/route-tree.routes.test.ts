import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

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
