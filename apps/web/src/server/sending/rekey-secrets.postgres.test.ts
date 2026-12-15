import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import { decryptSecret, deriveSecretsKey, encryptSecret, secretAad } from '@/server/crypto/secrets';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { mailConnections } from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';

import { rekeyConnectionSecrets } from './rekey-secrets';
import { graphConnection, testKey } from './testing';

/*
 * The change of `APP_SECRET` against a running save of an admin, on PostgreSQL. PGlite runs one
 * statement at a time, so it cannot show that the command waits for the lock of a row a save holds
 * and then reads what the save wrote. It needs `TEST_POSTGRES_URL`, a connection whose user may
 * create databases (CI and `docker/compose.dev.yml` provide one), and is skipped without it. It
 * works in a database of its own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;

/**
 * The stored text of a connection's secret.
 *
 * @param db The database.
 * @param id The connection.
 * @returns The ciphertext.
 */
async function storedSecret(db: Db, id: string): Promise<string> {
	const [row] = await db
		.select({ ciphertext: mailConnections.secretCiphertext })
		.from(mailConnections)
		.where(eq(mailConnections.id, id));
	if (row === undefined) throw new Error('No such connection.');
	return row.ciphertext;
}

describe.skipIf(serverUrl === '')(
	'changing APP_SECRET on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${crypto.randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let handle: DbHandle | undefined;
		let admin: Principal | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			handle = openPgDb(url.href);
			await runMigrations(handle.db);
			({ admin } = await setUpClub(handle.db));
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await handle?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The database and the admin of this test.
		 *
		 * @returns The Drizzle client and an admin.
		 */
		function testClub(): { db: Db; admin: Principal } {
			if (handle === undefined || admin === undefined) {
				throw new Error('The test database is not open.');
			}
			return { admin, db: handle.db };
		}

		it('waits for a save of an admin and seals the secret the save wrote', async () => {
			const { admin: actor, db } = testClub();
			const connectionId = await graphConnection(db, actor);
			const keys = {
				from: await testKey(),
				to: await deriveSecretsKey(new Uint8Array(32).fill(8)),
			};
			const aad = secretAad('mail_connections', connectionId, 'secret_ciphertext');
			// A save of an admin that is still running: it holds the row and has written its secret,
			// sealed with the key of the app that still runs on the old APP_SECRET.
			const written = Promise.withResolvers<boolean>();
			const release = Promise.withResolvers<boolean>();
			const save = db.transaction(async (tx) => {
				await tx
					.select({ id: mailConnections.id })
					.from(mailConnections)
					.where(eq(mailConnections.id, connectionId))
					.for('update');
				await tx
					.update(mailConnections)
					.set({ secretCiphertext: await encryptSecret('graph-secret-saved', keys.from, aad) })
					.where(eq(mailConnections.id, connectionId));
				written.resolve(true);
				await release.promise;
			});
			await written.promise;

			const rekeying = rekeyConnectionSecrets(db, keys);
			await waitForLockWaiters(db, 1);
			release.resolve(true);
			await save;

			await expect(rekeying).resolves.toStrictEqual({ current: 0, rekeyed: 1, unreadable: 0 });

			const stored = await storedSecret(db, connectionId);

			await expect(decryptSecret(stored, keys.to, aad)).resolves.toBe('graph-secret-saved');
		});
	},
);
