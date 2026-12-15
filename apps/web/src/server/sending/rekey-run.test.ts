import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import { deriveSecretsKey, encryptSecret, secretAad } from '@/server/crypto/secrets';
import type { Db, DbHandle } from '@/server/db/client';
import { mailConnections } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';

import { runRekey } from './rekey-run';
import { rekeyConnectionSecrets } from './rekey-secrets';
import { graphConnection, resendConnection } from './testing';

const OLD_SECRET = Buffer.alloc(32, 7).toString('base64');
const NEW_SECRET = Buffer.alloc(32, 8).toString('base64');
const DATABASE_URL = 'postgres://admin:hunter2-password@db.example.org:5432/vereinsbote';

/** The variables of a run: the database and both secrets. */
const SOURCE = {
	APP_SECRET: NEW_SECRET,
	APP_SECRET_PREVIOUS: OLD_SECRET,
	DATABASE_URL,
};

/** Does nothing with the database. */
async function noPreparation(): Promise<void> {
	await Promise.resolve();
}

/**
 * Runs the command on a test database with two connections (three secrets, sealed under the old
 * secret), and collects everything it prints.
 *
 * @param source The variables; `SOURCE` by default.
 * @param prepare What to do with the database first.
 * @returns The exit code, every printed line and how often the pool was closed.
 */
async function run(
	source: Readonly<Record<string, string | undefined>> = SOURCE,
	prepare: (db: Db) => Promise<void> = noPreparation,
): Promise<{ code: number; db: Db; lines: string[]; ended: number }> {
	const db = await createTestDb();
	const { admin } = await setUpClub(db);
	await graphConnection(db, admin);
	await resendConnection(db, admin);
	await prepare(db);
	const lines: string[] = [];
	const end = vi.fn<DbHandle['end']>().mockResolvedValue();
	const code = await runRekey(
		source,
		{
			error: (message) => {
				lines.push(message);
			},
			log: (message) => {
				lines.push(message);
			},
		},
		() => ({ db, end }),
	);
	return { code, db, ended: end.mock.calls.length, lines };
}

/**
 * The id of a stored connection.
 *
 * @param db The database.
 * @returns The id of the first one.
 */
async function firstConnectionId(db: Db): Promise<string> {
	const [row] = await db.select({ id: mailConnections.id }).from(mailConnections).limit(1);
	if (row === undefined) throw new Error('No connection.');
	return row.id;
}

describe(runRekey, () => {
	it('seals the secrets anew, says how many in one line and exits with 0', async () => {
		const { code, ended, lines } = await run();

		expect(code).toBe(0);
		expect(lines).toStrictEqual([
			'Re-encrypted 3 secrets, 0 already used the new secret, 0 could not be read with either secret.',
		]);
		expect(ended).toBe(1);
	});

	it('counts the secrets that already use the new secret, when the command ran before', async () => {
		const keys = {
			from: await deriveSecretsKey(new Uint8Array(32).fill(7)),
			to: await deriveSecretsKey(new Uint8Array(32).fill(8)),
		};
		const { code, lines } = await run(SOURCE, async (db) => {
			await rekeyConnectionSecrets(db, keys);
		});

		expect(code).toBe(0);
		expect(lines[0]).toBe(
			'Re-encrypted 0 secrets, 3 already used the new secret, 0 could not be read with either secret.',
		);
		expect(lines).toHaveLength(2);
	});

	it('warns that the two secrets may be swapped when it finds nothing to re-encrypt, and still exits with 0', async () => {
		// APP_SECRET is the old secret here, so every stored secret already opens with the "new" key.
		const swapped = { ...SOURCE, APP_SECRET: OLD_SECRET, APP_SECRET_PREVIOUS: NEW_SECRET };
		const { code, lines } = await run(swapped);

		expect(code).toBe(0);
		expect(lines[0]).toBe(
			'Re-encrypted 0 secrets, 3 already used the new secret, 0 could not be read with either secret.',
		);
		expect(lines[1]).toMatch(/swapped.*APP_SECRET must be the new secret/su);
	});

	it('does not warn about swapped secrets when there is no connection at all', async () => {
		const { code, lines } = await run(SOURCE, async (database) => {
			await database.delete(mailConnections);
		});

		expect(code).toBe(0);
		expect(lines).toStrictEqual([
			'Re-encrypted 0 secrets, 0 already used the new secret, 0 could not be read with either secret.',
		]);
	});

	it('exits with 0 and points at the connection when one secret is unreadable', async () => {
		const other = await deriveSecretsKey(new Uint8Array(32).fill(3));
		const { code, lines } = await run(SOURCE, async (db) => {
			const id = await firstConnectionId(db);
			await db
				.update(mailConnections)
				.set({
					secretCiphertext: await encryptSecret(
						'foreign',
						other,
						secretAad('mail_connections', id, 'secret_ciphertext'),
					),
				})
				.where(eq(mailConnections.id, id));
		});

		expect(code).toBe(0);
		expect(lines[0]).toBe(
			'Re-encrypted 2 secrets, 0 already used the new secret, 1 could not be read with either secret.',
		);
		expect(lines[1]).toMatch(/page of their connection.*sending warnings/u);
	});

	it('exits with 1 and changes nothing when no secret opens with either key', async () => {
		const wrongOld = { ...SOURCE, APP_SECRET_PREVIOUS: Buffer.alloc(32, 5).toString('base64') };
		const before: unknown[] = [];
		const { code, db, lines } = await run(wrongOld, async (database) => {
			before.push(await database.select().from(mailConnections));
		});

		expect(code).toBe(1);
		expect(lines.join('\n')).toMatch(/APP_SECRET_PREVIOUS.*Nothing was changed/su);
		await expect(db.select().from(mailConnections)).resolves.toStrictEqual(before[0]);
	});

	it.each([['DATABASE_URL'], ['APP_SECRET'], ['APP_SECRET_PREVIOUS']])(
		'exits with 1 and names only %s when it is missing',
		async (name) => {
			const { code, ended, lines } = await run({ ...SOURCE, [name]: undefined });

			expect(code).toBe(1);
			expect(lines).toStrictEqual([`Invalid environment: ${name}`]);
			expect(ended).toBe(0);
		},
	);

	it('names the code of the cause when the database cannot be reached', async () => {
		const cause = Object.assign(new Error(`connect failed at ${DATABASE_URL}`), {
			code: 'ECONNREFUSED',
		});
		const { code, lines } = await run(SOURCE, async (database) => {
			vi.spyOn(database, 'transaction').mockRejectedValue(new Error('query failed', { cause }));
			await Promise.resolve();
		});

		expect(code).toBe(1);
		expect(lines).toStrictEqual(['Re-encrypting failed (Error (cause: ECONNREFUSED)).']);
	});

	it('prints no secret, no address of the database and no id, and closes the pool when it fails', async () => {
		const { code, ended, lines } = await run(SOURCE, async (db) => {
			await db.execute(sql`drop table mail_connections cascade`);
		});
		const printed = lines.join('\n');

		expect(code).toBe(1);
		expect(ended).toBe(1);
		expect(printed).not.toMatch(/hunter2|db\.example\.org|graph-client-secret|re_test_key|whsec_/u);
		expect(printed).toMatch(/^Re-encrypting failed \(/u);
	});
});
