import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import {
	decryptSecret,
	deriveSecretsKey,
	encryptSecret,
	SecretDecryptError,
	secretAad,
} from '@/server/crypto/secrets';
import type { Db } from '@/server/db/client';
import { mailConnections } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';

import { rekeyConnectionSecrets } from './rekey-secrets';
import { graphConnection, resendConnection, testKey } from './testing';

type Column = 'secret_ciphertext' | 'webhook_secret_ciphertext';

const NEW_SECRET = new Uint8Array(32).fill(8);
const THIRD_SECRET = new Uint8Array(32).fill(3);

/**
 * A club with a Graph connection (one secret) and a Resend connection (an API key and a webhook
 * secret), all sealed with `testKey()`, the key of the old `APP_SECRET`.
 *
 * @returns The database and the keys: the old one, the new one and a third nobody knows.
 */
async function setUp(): Promise<{
	db: Db;
	graphId: string;
	resendId: string;
	keys: { from: CryptoKey; to: CryptoKey; other: CryptoKey };
}> {
	const db = await createTestDb();
	const { admin } = await setUpClub(db);
	const graphId = await graphConnection(db, admin);
	const resendId = await resendConnection(db, admin);
	return {
		db,
		graphId,
		keys: {
			from: await testKey(),
			other: await deriveSecretsKey(THIRD_SECRET),
			to: await deriveSecretsKey(NEW_SECRET),
		},
		resendId,
	};
}

/**
 * The stored rows, by name.
 *
 * @param db The database.
 * @returns The rows of `mail_connections`.
 */
async function rows(db: Db): Promise<(typeof mailConnections.$inferSelect)[]> {
	return db.select().from(mailConnections).orderBy(asc(mailConnections.name));
}

/**
 * The time and the version of each connection.
 *
 * @param stored The rows.
 * @returns One pair per row.
 */
function timesAndVersions(stored: readonly (typeof mailConnections.$inferSelect)[]): unknown[][] {
	return stored.map(({ updatedAt, version }) => [updatedAt, version]);
}

/**
 * One stored connection.
 *
 * @param db The database.
 * @param id The connection.
 * @returns Its row.
 */
async function rowOf(db: Db, id: string): Promise<typeof mailConnections.$inferSelect> {
	const [row] = await db.select().from(mailConnections).where(eq(mailConnections.id, id));
	if (row === undefined) throw new Error('No such connection.');
	return row;
}

/**
 * Reads one stored secret.
 *
 * @param db The database.
 * @param id The connection.
 * @param column The column.
 * @param key The key to open it with.
 * @returns The plaintext.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of a stored secret
async function readSecret(db: Db, id: string, column: Column, key: CryptoKey): Promise<string> {
	const row = await rowOf(db, id);
	const ciphertext =
		column === 'secret_ciphertext' ? row.secretCiphertext : row.webhookSecretCiphertext;
	if (ciphertext === null) throw new Error('No such secret.');
	return decryptSecret(ciphertext, key, secretAad('mail_connections', id, column));
}

describe(rekeyConnectionSecrets, () => {
	it('re-encrypts every secret of every connection under the new key', async () => {
		const { db, graphId, keys, resendId } = await setUp();

		await expect(rekeyConnectionSecrets(db, keys)).resolves.toStrictEqual({
			current: 0,
			rekeyed: 3,
			unreadable: 0,
		});
		await expect(readSecret(db, graphId, 'secret_ciphertext', keys.to)).resolves.toBe(
			'graph-client-secret-1',
		);
		await expect(readSecret(db, resendId, 'secret_ciphertext', keys.to)).resolves.toBe(
			're_test_key_1',
		);
		await expect(readSecret(db, resendId, 'webhook_secret_ciphertext', keys.to)).resolves.toBe(
			'whsec_dGVzdA==',
		);
	});

	it('leaves nothing the old key opens, and keeps each secret bound to its row and column', async () => {
		const { db, graphId, keys, resendId } = await setUp();
		await rekeyConnectionSecrets(db, keys);

		await expect(readSecret(db, graphId, 'secret_ciphertext', keys.from)).rejects.toThrow(
			SecretDecryptError,
		);
		await expect(readSecret(db, resendId, 'webhook_secret_ciphertext', keys.from)).rejects.toThrow(
			SecretDecryptError,
		);

		// The ciphertext of the API key does not open as the webhook secret of the same row.
		const resend = await rowOf(db, resendId);
		const wrongPlace = secretAad('mail_connections', resendId, 'webhook_secret_ciphertext');

		await expect(decryptSecret(resend.secretCiphertext, keys.to, wrongPlace)).rejects.toThrow(
			SecretDecryptError,
		);
	});

	it('changes nothing in a second run', async () => {
		const { db, keys } = await setUp();
		await rekeyConnectionSecrets(db, keys);
		const stored = await rows(db);

		await expect(rekeyConnectionSecrets(db, keys)).resolves.toStrictEqual({
			current: 3,
			rekeyed: 0,
			unreadable: 0,
		});
		await expect(rows(db)).resolves.toStrictEqual(stored);
	});

	it('leaves a secret neither key opens as it is, and counts it, while it rewrites the others', async () => {
		const { db, keys, resendId } = await setUp();
		const aad = secretAad('mail_connections', resendId, 'webhook_secret_ciphertext');
		const foreign = await encryptSecret('whsec_other', keys.other, aad);
		await db
			.update(mailConnections)
			.set({ webhookSecretCiphertext: foreign })
			.where(eq(mailConnections.id, resendId));

		await expect(rekeyConnectionSecrets(db, keys)).resolves.toStrictEqual({
			current: 0,
			rekeyed: 2,
			unreadable: 1,
		});

		const resend = await rowOf(db, resendId);

		expect(resend.webhookSecretCiphertext).toBe(foreign);
	});

	it('counts a ciphertext copied to another row as unreadable', async () => {
		const { db, graphId, keys, resendId } = await setUp();
		const graph = await rowOf(db, graphId);
		await db
			.update(mailConnections)
			.set({ webhookSecretCiphertext: graph.secretCiphertext })
			.where(eq(mailConnections.id, resendId));

		await expect(rekeyConnectionSecrets(db, keys)).resolves.toStrictEqual({
			current: 0,
			rekeyed: 2,
			unreadable: 1,
		});
	});

	it('does not count an absent webhook secret and keeps version and time of the connections', async () => {
		const { db, keys, resendId } = await setUp();
		await db
			.update(mailConnections)
			.set({ webhookSecretCiphertext: null })
			.where(eq(mailConnections.id, resendId));
		const before = timesAndVersions(await rows(db));

		await expect(rekeyConnectionSecrets(db, keys)).resolves.toStrictEqual({
			current: 0,
			rekeyed: 2,
			unreadable: 0,
		});
		expect(timesAndVersions(await rows(db))).toStrictEqual(before);
	});
});
