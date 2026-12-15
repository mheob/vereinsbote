import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { recordBounce } from '@/server/bounces/bounces';
import type { SentWave } from '@/server/bounces/testing';
import { sendTestWave, SINGLE } from '@/server/bounces/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { contactBounces, contactOptOuts, contacts, waveContacts } from '@/server/db/schema';
import { deriveUndoKey } from '@/server/unsubscribe/undo';
import { unsubscribe } from '@/server/unsubscribe/unsubscribe';
import type { WaveClub } from '@/server/waves/testing';
import { setUpWaveClubOn } from '@/server/waves/testing';

import { lockImportState } from './import-state';
import { recordKeyChange } from './key-changes';
import { insertContact } from './testing';

/*
 * The log of key changes against a running change of a key, on PostgreSQL. PGlite runs one
 * statement at a time, so it cannot show that an unsubscribe or a bounce waits for the lock a key
 * change holds, and reads the log only after the change has committed. It needs
 * `TEST_POSTGRES_URL`, a connection whose user may create databases (CI and
 * `docker/compose.dev.yml` provide one), and is skipped without it. It works in a database of its
 * own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const NOW = new Date('2026-12-15T09:00:00.000Z');
const APP_SECRET = new Uint8Array(32).fill(6);

/** A key change that has not committed yet: it holds the lock of the partners until `finish`. */
interface RunningChange {
	readonly finish: () => Promise<void>;
}

/**
 * Starts the change of a partner's customer number the way an edit or an import does: under the
 * import-state lock of the partners, with its entry in the log, and keeps the transaction open.
 *
 * @param db The database.
 * @param partnerId The partner.
 * @param customerNumber The new customer number.
 * @returns A handle that commits the change.
 */
async function startKeyChange(
	db: Db,
	partnerId: string,
	customerNumber: string,
): Promise<RunningChange> {
	const locked = Promise.withResolvers<boolean>();
	const release = Promise.withResolvers<boolean>();
	const change = db.transaction(async (tx) => {
		await lockImportState(tx, 'partner');
		const [before] = await tx
			.select({ key: contacts.contactKey })
			.from(contacts)
			.where(eq(contacts.id, partnerId));
		if (before === undefined) throw new Error('The partner is missing.');
		await tx.update(contacts).set({ customerNumber }).where(eq(contacts.id, partnerId));
		await recordKeyChange(tx, {
			contactId: partnerId,
			from: before.key,
			kind: 'partner',
			to: `nr:${customerNumber}`,
		});
		locked.resolve(true);
		await release.promise;
	});
	await locked.promise;
	return {
		finish: async () => {
			release.resolve(true);
			await change;
		},
	};
}

describe.skipIf(serverUrl === '')(
	'key changes on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${crypto.randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let handle: DbHandle | undefined;
		let club: WaveClub | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			handle = openPgDb(url.href);
			await runMigrations(handle.db);
			club = await setUpWaveClubOn(handle.db);
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await handle?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The club of this test.
		 *
		 * @returns The club on the test database.
		 */
		function testClub(): WaveClub {
			if (club === undefined) throw new Error('The test database is not open.');
			return club;
		}

		it('lets an unsubscribe wait for a running key change and opt out the new key', async () => {
			const { db, membersAreaId, occasionId } = testClub();
			const partnerId = await insertContact(db, {
				email: 'info@druckerei.example',
				kind: 'partner',
			});
			const payload = {
				areaId: membersAreaId,
				contacts: [{ key: 'email:info@druckerei.example', kind: 'partner' }],
				occasionId,
			} as const;
			const running = await startKeyChange(db, partnerId, '100501');

			const unsubscribing = unsubscribe(
				db,
				await deriveUndoKey(APP_SECRET),
				payload,
				'occasion',
				NOW,
			);
			try {
				await waitForLockWaiters(db, 1);
			} finally {
				// The lock goes even when the wait fails, so the call and the test do not hang.
				await running.finish();
			}
			await unsubscribing;

			const rows = await db
				.select({ key: contactOptOuts.contactKey })
				.from(contactOptOuts)
				.orderBy(asc(contactOptOuts.contactKey));

			expect(rows.map(({ key }) => key)).toStrictEqual([
				'email:info@druckerei.example',
				'nr:100501',
			]);
		});

		it('lets a bounce wait for a running key change and mark the new key', async () => {
			const { db } = testClub();
			const wave: SentWave = await sendTestWave(testClub());
			const partnerId = await insertContact(db, { email: SINGLE, kind: 'partner' });
			// The mail went to the partner under the key it had then.
			await db
				.update(waveContacts)
				.set({ contactId: partnerId, contactKey: `email:${SINGLE}`, kind: 'partner' })
				.where(eq(waveContacts.entryId, wave.single.id));
			const running = await startKeyChange(db, partnerId, '100502');

			const bounce = recordBounce(db, {
				at: NOW,
				entry: { messageId: wave.single.messageId },
				hard: true,
				source: 'graph',
			});
			try {
				await waitForLockWaiters(db, 1);
			} finally {
				// The lock goes even when the wait fails, so the call and the test do not hang.
				await running.finish();
			}

			await expect(bounce).resolves.toBe('marked');

			const marks = await db
				.select({ email: contactBounces.email, key: contactBounces.contactKey })
				.from(contactBounces)
				.orderBy(asc(contactBounces.contactKey));

			expect(marks).toStrictEqual([
				{ email: SINGLE, key: `email:${SINGLE}` },
				{ email: SINGLE, key: 'nr:100502' },
			]);
		});
	},
);
