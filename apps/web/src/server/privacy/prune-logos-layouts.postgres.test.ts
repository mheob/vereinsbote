import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { layouts } from '@/server/db/schema';
import { createLayout, getLayout, replaceLayout } from '@/server/layouts/layouts';
import type { Principal } from '@/server/permissions/principal';
import { createMemoryStorage } from '@/server/storage/memory';
import { APP_ORIGIN } from '@/server/templates/testing';

import type { RaceOutcome, WriteOutcome } from './logo-race-testing';
import {
	deletionOutcome,
	holdingStorage,
	logoCutoff,
	logoExists,
	oldLogo,
	wrongOutcomes,
} from './logo-race-testing';
import { deleteUnshownLogo } from './prune-logos';

/*
 * The `logos` task against a layout import on PostgreSQL. The import checks the brand's images
 * before its transaction and holds them `for key share` inside it (issue #88), so either the task
 * deletes the logo and the import is refused, or the layout is stored and the task keeps the logo;
 * never does a layout show a deleted logo. PGlite runs one statement at a time, so it cannot show
 * the race. It needs `TEST_POSTGRES_URL`, a connection whose user may create databases (CI and
 * `docker/compose.dev.yml` provide one), and is skipped without it. It works in a database of its
 * own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const ROUNDS = 5;

/**
 * A layout that shows a logo.
 *
 * @param mediaId The logo.
 * @returns The HTML.
 */
function frameWith(mediaId: string): string {
	return `<div><img src="/media/${mediaId}.png" alt="Logo" width="200" height="60">{{content}}</div>`;
}

/**
 * The id of a created layout.
 *
 * @param created What `createLayout` gave.
 * @returns The id.
 * @throws {Error} When the layout was refused.
 */
function idOf(created: Readonly<{ id: string } | { refusals: unknown }>): string {
	if (!('id' in created)) throw new Error('The layout was refused.');
	return created.id;
}

/**
 * What became of a layout write: an import refused for the logo alone is `refused`.
 *
 * @param write The write.
 * @param logo The logo.
 * @returns Its outcome; never rejects.
 */
async function layoutOutcome(write: Promise<object>, logo: string): Promise<WriteOutcome> {
	try {
		const result = await write;
		if (!('refusals' in result)) return 'stored';
		const refused = isDeepStrictEqual(result.refusals, [{ kind: 'mediaForeign', mediaId: logo }]);
		return refused ? 'refused' : 'other';
	} catch {
		return 'other';
	}
}

describe.skipIf(serverUrl === '')(
	'deleting a logo while a layout stores it on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		const memory = createMemoryStorage();
		let server: DbHandle | undefined;
		let first: DbHandle | undefined;
		let second: DbHandle | undefined;
		let third: DbHandle | undefined;
		let admin: Principal | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			first = openPgDb(url.href);
			second = openPgDb(url.href);
			third = openPgDb(url.href);
			await runMigrations(first.db);
			({ admin } = await setUpClub(first.db));
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await first?.end();
			await second?.end();
			await third?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The three connection pools of the test and the admin of its club.
		 *
		 * @returns The pools and the admin.
		 * @throws {Error} When the database was not set up.
		 */
		function pools(): { one: Db; two: Db; three: Db; actor: Principal } {
			if (first === undefined || second === undefined || third === undefined) {
				throw new Error('The database was not set up.');
			}
			if (admin === undefined) throw new Error('The club was not set up.');
			return { actor: admin, one: first.db, three: third.db, two: second.db };
		}

		/**
		 * The layouts of a name.
		 *
		 * @param layoutName The name.
		 * @returns How many there are.
		 */
		async function layoutsNamed(layoutName: string): Promise<number> {
			const { one } = pools();
			const rows = await one
				.select({ id: layouts.id })
				.from(layouts)
				.where(eq(layouts.name, layoutName));
			return rows.length;
		}

		it('refuses a new layout that waited for the deletion of its logo', async () => {
			const { actor, one, two } = pools();
			const logo = await oldLogo(one, memory, actor);
			const layoutName = `Rahmen ${randomUUID()}`;
			const { storage, written } = holdingStorage(one, memory, async () =>
				layoutOutcome(
					createLayout(two, actor, { name: layoutName, source: frameWith(logo) }, APP_ORIGIN),
					logo,
				),
			);

			await expect(
				deleteUnshownLogo(one, storage, { cutoff: logoCutoff(), id: logo }),
			).resolves.toBe('deleted');
			await expect(written()).resolves.toBe('refused');
			await expect(layoutsNamed(layoutName)).resolves.toBe(0);
		});

		it('refuses a replaced layout that waited for the deletion of its logo', async () => {
			const { actor, one, two } = pools();
			const logo = await oldLogo(one, memory, actor);
			const created = await createLayout(
				one,
				actor,
				{ name: `Rahmen ${randomUUID()}`, source: '<div>{{content}}</div>' },
				APP_ORIGIN,
			);
			const before = await getLayout(one, actor, idOf(created));
			const { storage, written } = holdingStorage(one, memory, async () =>
				layoutOutcome(
					replaceLayout(two, actor, before.id, frameWith(logo), before.version, APP_ORIGIN),
					logo,
				),
			);

			await expect(
				deleteUnshownLogo(one, storage, { cutoff: logoCutoff(), id: logo }),
			).resolves.toBe('deleted');
			await expect(written()).resolves.toBe('refused');
			await expect(getLayout(one, actor, before.id)).resolves.toMatchObject({
				html: before.html,
				version: before.version,
			});
		});

		it('ends a free race either with the logo gone and the layout refused or with both kept', async () => {
			const { actor, one, three, two } = pools();
			const outcomes: RaceOutcome[] = [];
			for (let round = 0; round < ROUNDS; round += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one race after another
				const logo = await oldLogo(one, memory, actor);
				const layoutName = `Rahmen ${randomUUID()}`;
				const deletion = deleteUnshownLogo(three, memory, { cutoff: logoCutoff(), id: logo });
				const write = createLayout(
					two,
					actor,
					{ name: layoutName, source: frameWith(logo) },
					APP_ORIGIN,
				);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [deleted, written] = await Promise.all([
					deletionOutcome(deletion),
					layoutOutcome(write, logo),
				]);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [exists, stored] = await Promise.all([
					logoExists(one, logo),
					layoutsNamed(layoutName),
				]);
				outcomes.push({ deleted, exists, stored: stored === 1, written });
			}

			expect(wrongOutcomes(outcomes)).toStrictEqual([]);
		});
	},
);
