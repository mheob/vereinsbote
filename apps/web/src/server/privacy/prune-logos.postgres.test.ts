import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import type { Brand } from '@/mail/brand/brand-schema';
import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { getBrand, saveBrand, UnknownLogoError } from '@/server/brand/brand';
import { setUpClub } from '@/server/contacts/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { brandSettings, media } from '@/server/db/schema';
import { storeImage } from '@/server/media/media';
import { pngBytes } from '@/server/media/testing';
import type { Principal } from '@/server/permissions/principal';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';

import { deleteUnshownLogo } from './prune-logos';

/*
 * Deleting unshown logos on PostgreSQL. PGlite runs one statement at a time, so it cannot show an
 * admin saving the brand with a logo while the retention step deletes it. It needs
 * `TEST_POSTGRES_URL`, a connection whose user may create databases (CI and
 * `docker/compose.dev.yml` provide one), and is skipped without it. It works in a database of its
 * own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const DAY_MS = 86_400_000;
const ROUNDS = 5;

/**
 * The brand with a header logo.
 *
 * @param mediaId The logo.
 * @returns The brand.
 */
function brandWith(mediaId: string): Brand {
	return {
		...DEFAULT_BRAND,
		headerLogo: { alt: 'Logo', height: 60, mediaId, type: 'png', width: 200 },
		name: 'Musterverein',
	};
}

/**
 * The cutoff of the task: a day before now.
 *
 * @returns The cutoff.
 */
function cutoff(): Date {
	return new Date(Date.now() - DAY_MS);
}

/**
 * Whether an image has its row.
 *
 * @param db The database.
 * @param id The image.
 * @returns True when it does.
 */
async function rowExists(db: Db, id: string): Promise<boolean> {
	const rows = await db.select({ id: media.id }).from(media).where(eq(media.id, id));
	return rows.length > 0;
}

/**
 * The header logo of the stored brand.
 *
 * @param db The database.
 * @returns Its id, or null.
 */
async function headerLogo(db: Db): Promise<string | null> {
	const { brand } = await getBrand(db);
	return brand.headerLogo?.mediaId ?? null;
}

/**
 * What became of a save: done, refused because the logo is gone, or something else.
 *
 * @param save The save.
 * @returns Its outcome; never rejects.
 */
async function saveOutcome(save: Promise<unknown>): Promise<'other' | 'saved' | 'unknownLogo'> {
	try {
		await save;
		return 'saved';
	} catch (error) {
		return error instanceof UnknownLogoError ? 'unknownLogo' : 'other';
	}
}

/**
 * What became of a deletion: its answer, or `threw`.
 *
 * @param deletion The deletion.
 * @returns Its outcome; never rejects.
 */
async function deletionOutcome(
	deletion: Promise<'deleted' | 'kept'>,
): Promise<'deleted' | 'kept' | 'threw'> {
	try {
		return await deletion;
	} catch {
		return 'threw';
	}
}

describe.skipIf(serverUrl === '')(
	'deleting unshown logos on PostgreSQL (skipped without TEST_POSTGRES_URL)',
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
		 * Uploads a brand image two days ago.
		 *
		 * @returns Its id.
		 */
		async function oldLogo(): Promise<string> {
			const { actor, one } = pools();
			const record = await storeImage(
				one,
				memory,
				actor,
				{ purpose: 'brand' },
				{
					bytes: pngBytes(200, 60),
					name: 'logo.png',
				},
			);
			await one
				.update(media)
				.set({ createdAt: new Date(Date.now() - 2 * DAY_MS) })
				.where(eq(media.id, record.id));
			return record.id;
		}

		/**
		 * Saves the brand with a header logo on top of the stored version.
		 *
		 * @param db The pool of the save.
		 * @param mediaId The logo.
		 */
		async function saveHeader(db: Db, mediaId: string): Promise<void> {
			const { actor, one } = pools();
			const { version } = await getBrand(one);
			await saveBrand(db, actor, { brand: brandWith(mediaId), version });
		}

		/**
		 * A storage that starts a save while the deletion holds its locks and lets the deletion go
		 * on once the save waits for one of them.
		 *
		 * @param save Starts the save.
		 * @returns The storage and the outcome of the save, once started.
		 */
		function holdingStorage(save: () => Promise<unknown>): {
			storage: ObjectStorage;
			saved: () => Promise<string>;
		} {
			const { one } = pools();
			let saving: Promise<string> | undefined;
			return {
				async saved() {
					if (saving === undefined) throw new Error('The save did not start.');
					return saving;
				},
				storage: {
					...memory,
					async delete(key) {
						saving = saveOutcome(save());
						await waitForLockWaiters(one, 1);
						await memory.delete(key);
					},
				},
			};
		}

		it('refuses a first save of the brand that waited for the deletion of its logo', async () => {
			const { one, two } = pools();
			await one.delete(brandSettings);
			const logo = await oldLogo();
			const { saved, storage } = holdingStorage(async () => saveHeader(two, logo));

			await expect(deleteUnshownLogo(one, storage, { cutoff: cutoff(), id: logo })).resolves.toBe(
				'deleted',
			);
			await expect(saved()).resolves.toBe('unknownLogo');
			await expect(getBrand(one)).resolves.toMatchObject({ configured: false });
			await expect(rowExists(one, logo)).resolves.toBe(false);
		});

		it('refuses a save that waited for the deletion of its logo', async () => {
			const { one, two } = pools();
			const replaced = await oldLogo();
			const current = await oldLogo();
			await saveHeader(one, replaced);
			await saveHeader(one, current);
			const { saved, storage } = holdingStorage(async () => saveHeader(two, replaced));

			await expect(
				deleteUnshownLogo(one, storage, { cutoff: cutoff(), id: replaced }),
			).resolves.toBe('deleted');
			await expect(saved()).resolves.toBe('unknownLogo');
			await expect(headerLogo(one)).resolves.toBe(current);
			await expect(rowExists(one, replaced)).resolves.toBe(false);
		});

		it('ends a free race either with the logo gone and the save refused or with both kept', async () => {
			const { one, three, two } = pools();
			const outcomes = [];
			for (let round = 0; round < ROUNDS; round += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one race after another
				const logo = await oldLogo();
				const deletion = deleteUnshownLogo(three, memory, { cutoff: cutoff(), id: logo });
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [deleted, saved] = await Promise.all([
					deletionOutcome(deletion),
					saveOutcome(saveHeader(two, logo)),
				]);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const shown = (await headerLogo(one)) === logo;
				// oxlint-disable-next-line no-await-in-loop -- see above
				outcomes.push({ deleted, exists: await rowExists(one, logo), saved, shown });
			}
			const allowed = [
				{ deleted: 'deleted', exists: false, saved: 'unknownLogo', shown: false },
				{ deleted: 'kept', exists: true, saved: 'saved', shown: true },
			];

			// Any other outcome is a brand that shows a deleted logo, or a deletion that failed.
			expect(
				outcomes.filter((outcome) => !allowed.some((fine) => isDeepStrictEqual(fine, outcome))),
			).toStrictEqual([]);
		});
	},
);
