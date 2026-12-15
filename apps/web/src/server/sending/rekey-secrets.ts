/*
 * The change of `APP_SECRET`: the credentials of the connections are stored encrypted under a key
 * derived from it, so a new secret makes them unreadable. `rekeyConnectionSecrets` opens each one
 * with the old key and seals it again with the new one, under the same associated data. The command
 * `secrets:rekey` (`rekey-run.ts`) calls it; the result holds numbers only, never a secret.
 */
import { asc, eq } from 'drizzle-orm';

import {
	decryptSecret,
	encryptSecret,
	SecretDecryptError,
	secretAad,
} from '@/server/crypto/secrets';
import type { Db } from '@/server/db/client';
import { mailConnections } from '@/server/db/schema';

/** What happened to one stored secret. */
type Outcome = 'current' | 'rekeyed' | 'unreadable';

/** The old key and the new one, both from `deriveSecretsKey`. */
type RekeyKeys = Readonly<{ from: CryptoKey; to: CryptoKey }>;

/** How many secrets were sealed anew, were under the new key already, or neither key opens. */
type RekeyResult = Readonly<{ rekeyed: number; current: number; unreadable: number }>;

type Row = Pick<
	typeof mailConnections.$inferSelect,
	'id' | 'secretCiphertext' | 'webhookSecretCiphertext'
>;

/**
 * Opens a stored secret.
 *
 * @param ciphertext The stored text.
 * @param key The key.
 * @param aad The associated data of its place.
 * @returns The plaintext, or null when this key does not open it.
 * @throws {Error} Anything but a `SecretDecryptError`.
 */
async function open(ciphertext: string, key: CryptoKey, aad: string): Promise<string | null> {
	try {
		return await decryptSecret(ciphertext, key, aad);
	} catch (error) {
		if (error instanceof SecretDecryptError) return null;
		throw error;
	}
}

/**
 * Seals one stored secret under the new key when only the old key opens it.
 *
 * @param ciphertext The stored text.
 * @param aad The associated data of its place; it stays the same.
 * @param keys The old key and the new one.
 * @returns What happened and the text to store (the same one unless it was sealed anew).
 */
async function rekeyValue(
	ciphertext: string,
	aad: string,
	keys: RekeyKeys,
): Promise<{ outcome: Outcome; ciphertext: string }> {
	if ((await open(ciphertext, keys.to, aad)) !== null) return { ciphertext, outcome: 'current' };
	const plaintext = await open(ciphertext, keys.from, aad);
	if (plaintext === null) return { ciphertext, outcome: 'unreadable' };
	return { ciphertext: await encryptSecret(plaintext, keys.to, aad), outcome: 'rekeyed' };
}

/**
 * The secrets of one connection, each checked and, if need be, sealed anew.
 *
 * @param row The connection's id and its two stored secrets.
 * @param keys The old key and the new one.
 * @returns The columns to write (only the changed ones) and what happened to each secret.
 */
async function rekeyRow(
	row: Readonly<Row>,
	keys: RekeyKeys,
): Promise<{
	changes: Partial<Pick<Row, 'secretCiphertext' | 'webhookSecretCiphertext'>>;
	outcomes: Outcome[];
}> {
	const secret = await rekeyValue(
		row.secretCiphertext,
		secretAad('mail_connections', row.id, 'secret_ciphertext'),
		keys,
	);
	const webhook =
		row.webhookSecretCiphertext === null
			? null
			: await rekeyValue(
					row.webhookSecretCiphertext,
					secretAad('mail_connections', row.id, 'webhook_secret_ciphertext'),
					keys,
				);
	return {
		changes: {
			...(secret.outcome === 'rekeyed' && { secretCiphertext: secret.ciphertext }),
			...(webhook?.outcome === 'rekeyed' && { webhookSecretCiphertext: webhook.ciphertext }),
		},
		outcomes: [secret.outcome, ...(webhook === null ? [] : [webhook.outcome])],
	};
}

/**
 * Seals the stored credentials of every connection under the new key, for a new `APP_SECRET`. A
 * secret the new key opens already stays (so a second run changes nothing); one only the old key
 * opens is sealed anew under the same associated data; one neither opens stays as it is and is
 * counted. Each row is locked, so a save of an admin waits and is not overwritten. The version and
 * the time of a connection do not change: its credentials stay the same.
 *
 * @param db The database.
 * @param keys The key of the old secret and the key of the new one (`deriveSecretsKey`).
 * @returns How many secrets were sealed anew, were current already and could not be read.
 */
async function rekeyConnectionSecrets(db: Db, keys: RekeyKeys): Promise<RekeyResult> {
	return db.transaction(async (tx) => {
		const stored = await tx
			.select({
				id: mailConnections.id,
				secretCiphertext: mailConnections.secretCiphertext,
				webhookSecretCiphertext: mailConnections.webhookSecretCiphertext,
			})
			.from(mailConnections)
			.orderBy(asc(mailConnections.id))
			.for('update');
		const outcomes: Outcome[] = [];
		for (const row of stored) {
			// oxlint-disable-next-line no-await-in-loop -- a transaction runs one statement at a time
			const done = await rekeyRow(row, keys);
			outcomes.push(...done.outcomes);
			if (Object.keys(done.changes).length > 0) {
				// oxlint-disable-next-line no-await-in-loop -- a transaction runs one statement at a time
				await tx.update(mailConnections).set(done.changes).where(eq(mailConnections.id, row.id));
			}
		}
		const count = (outcome: Outcome): number => outcomes.filter((each) => each === outcome).length;
		return {
			current: count('current'),
			rekeyed: count('rekeyed'),
			unreadable: count('unreadable'),
		};
	});
}

export { rekeyConnectionSecrets };
export type { RekeyKeys, RekeyResult };
