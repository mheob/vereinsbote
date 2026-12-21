import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import type { Brand } from '@/mail/brand/brand-schema';
import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { getBrand, saveBrand } from '@/server/brand/brand';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waves } from '@/server/db/schema';
import { getOccasion } from '@/server/occasions/occasions';
import { createMemoryStorage } from '@/server/storage/memory';
import { loadTemplate } from '@/server/templates/templates';
import { APP_ORIGIN } from '@/server/templates/testing';
import type { CompiledTemplate } from '@/server/waves/compile-template';
import { compileTemplate } from '@/server/waves/compile-template';
import { WaveImageGoneError } from '@/server/waves/errors';
import type { WaveClub } from '@/server/waves/testing';
import { setUpWaveClubOn } from '@/server/waves/testing';
import { insertFlowWave } from '@/server/waves/waves';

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
 * The `logos` task against a wave confirmation on PostgreSQL. The confirmation compiles the brand
 * into the mail before its transaction and holds the mail's images `for key share` inside it
 * (issue #88), so either the task deletes the logo and the wave is refused, or the wave is stored
 * and the task keeps the logo; never does a wave show a deleted logo. PGlite runs one statement at
 * a time, so it cannot show the race. It needs `TEST_POSTGRES_URL`, a connection whose user may
 * create databases (CI and `docker/compose.dev.yml` provide one), and is skipped without it. It
 * works in a database of its own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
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

describe.skipIf(serverUrl === '')(
	'deleting a logo while a wave stores it on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		const memory = createMemoryStorage();
		let server: DbHandle | undefined;
		let first: DbHandle | undefined;
		let second: DbHandle | undefined;
		let third: DbHandle | undefined;
		let club: WaveClub | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			first = openPgDb(url.href);
			second = openPgDb(url.href);
			third = openPgDb(url.href);
			await runMigrations(first.db);
			club = await setUpWaveClubOn(first.db);
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await first?.end();
			await second?.end();
			await third?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The three connection pools of the test and its club.
		 *
		 * @returns The pools and the club.
		 * @throws {Error} When the database was not set up.
		 */
		function pools(): { one: Db; two: Db; three: Db; c: WaveClub } {
			if (first === undefined || second === undefined || third === undefined) {
				throw new Error('The database was not set up.');
			}
			if (club === undefined) throw new Error('The club was not set up.');
			return { c: club, one: first.db, three: third.db, two: second.db };
		}

		/**
		 * Saves the brand with a header logo on top of the stored version.
		 *
		 * @param mediaId The logo.
		 */
		async function saveHeader(mediaId: string): Promise<void> {
			const { c, one } = pools();
			const { version } = await getBrand(one);
			await saveBrand(one, c.admin, { brand: brandWith(mediaId), version });
		}

		/**
		 * Compiles the occasion's template while the brand shows an old logo, then gives the brand
		 * another logo: the compiled mail is the only thing left that shows the first.
		 *
		 * @returns The compiled template and the logo it shows.
		 */
		async function compiledWithOldLogo(): Promise<{ template: CompiledTemplate; logo: string }> {
			const { c, one } = pools();
			const logo = await oldLogo(one, memory, c.admin);
			await saveHeader(logo);
			const occasion = await getOccasion(one, c.sender, c.occasionId);
			const template = await compileTemplate(
				one,
				await loadTemplate(one, c.templateId),
				{ event: null, trigger: occasion.trigger, unsubscribe: occasion.unsubscribe },
				APP_ORIGIN,
			);
			await saveHeader(await oldLogo(one, memory, c.admin));
			return { logo, template };
		}

		/**
		 * Stores a wave of the compiled template, as the transaction of `confirmWave` does.
		 *
		 * @param db The pool of the write.
		 * @param template The compiled template.
		 * @param requestId The key of the flow.
		 * @returns Its outcome; never rejects.
		 */
		async function waveOutcome(
			db: Db,
			template: CompiledTemplate,
			requestId: string,
		): Promise<WriteOutcome> {
			const { c } = pools();
			try {
				const occasion = await getOccasion(db, c.sender, c.occasionId);
				await db.transaction(async (tx) =>
					insertFlowWave(tx, c.sender, {
						event: null,
						notBefore: null,
						occasion,
						requestId,
						senderId: c.senderId,
						template,
					}),
				);
				return 'stored';
			} catch (error) {
				return error instanceof WaveImageGoneError ? 'refused' : 'other';
			}
		}

		/**
		 * Whether the flow's wave was stored.
		 *
		 * @param requestId The key of the flow.
		 * @returns True when it was.
		 */
		async function waveStored(requestId: string): Promise<boolean> {
			const { one } = pools();
			const rows = await one
				.select({ id: waves.id })
				.from(waves)
				.where(eq(waves.requestId, requestId));
			return rows.length > 0;
		}

		it('refuses a wave that waited for the deletion of a logo its mail shows', async () => {
			const { one, two } = pools();
			const { logo, template } = await compiledWithOldLogo();
			const requestId = randomUUID();
			const { storage, written } = holdingStorage(one, memory, async () =>
				waveOutcome(two, template, requestId),
			);

			expect(template.mediaIds).toContain(logo);
			await expect(
				deleteUnshownLogo(one, storage, { cutoff: logoCutoff(), id: logo }),
			).resolves.toBe('deleted');
			await expect(written()).resolves.toBe('refused');
			await expect(waveStored(requestId)).resolves.toBe(false);
			await expect(logoExists(one, logo)).resolves.toBe(false);
		});

		it('ends a free race either with the logo gone and the wave refused or with both kept', async () => {
			const { one, three, two } = pools();
			const outcomes: RaceOutcome[] = [];
			for (let round = 0; round < ROUNDS; round += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one race after another
				const { logo, template } = await compiledWithOldLogo();
				const requestId = randomUUID();
				const deletion = deleteUnshownLogo(three, memory, { cutoff: logoCutoff(), id: logo });
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [deleted, written] = await Promise.all([
					deletionOutcome(deletion),
					waveOutcome(two, template, requestId),
				]);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [exists, stored] = await Promise.all([logoExists(one, logo), waveStored(requestId)]);
				outcomes.push({ deleted, exists, stored, written });
			}

			expect(wrongOutcomes(outcomes)).toStrictEqual([]);
		});
	},
);
