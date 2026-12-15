/*
 * The command `secrets:rekey` (`rekey-cli.ts`): after `APP_SECRET` changed, it seals the stored
 * credentials of the connections under the new secret. It reads `DATABASE_URL`, `APP_SECRET` (the
 * new one) and `APP_SECRET_PREVIOUS` (the one the app used until now) from the environment and
 * prints how many secrets it re-encrypted, never a secret, an id or the address of the database.
 */
import { deriveSecretsKey } from '@/server/crypto/secrets';
import type { DbHandle } from '@/server/db/client';
import { openPgDb } from '@/server/db/pg-client';
import { EnvError, parseRekeyEnv } from '@/server/env';
import { errorLabelWithCause } from '@/server/error-label';

import type { RekeyResult } from './rekey-secrets';
import { rekeyConnectionSecrets } from './rekey-secrets';

/** Where the command prints. */
interface RekeyIo {
	readonly log: (message: string) => void;
	readonly error: (message: string) => void;
}

/**
 * Prints the result and picks the exit code: 1 when there are secrets but none opens with either
 * key (the old secret is probably not the one the app used), else 0.
 *
 * @param result The numbers of the run.
 * @param io Where to print.
 * @returns The exit code.
 */
function report(result: Readonly<RekeyResult>, io: Readonly<RekeyIo>): number {
	const { current, rekeyed, unreadable } = result;
	io.log(
		`Re-encrypted ${rekeyed} secrets, ${current} already used the new secret, ${unreadable} could not be read with either secret.`,
	);
	if (rekeyed + current === 0 && unreadable > 0) {
		io.error(
			'No stored secret opens with APP_SECRET or APP_SECRET_PREVIOUS. Is APP_SECRET_PREVIOUS the secret the app used until now? Nothing was changed.',
		);
		return 1;
	}
	if (rekeyed === 0 && current > 0) {
		io.log(
			'Nothing needed re-encrypting. That is expected on a repeated run. If this was the first run, APP_SECRET and APP_SECRET_PREVIOUS may be swapped: APP_SECRET must be the new secret and APP_SECRET_PREVIOUS the one the app used until now.',
		);
	}
	if (unreadable > 0) {
		io.log(
			'Enter the credentials that could not be read again on the page of their connection; the sending warnings name them.',
		);
	}
	return 0;
}

/**
 * Re-encrypts the credentials of the connections for a new `APP_SECRET`.
 *
 * @param source The environment (`process.env`).
 * @param io Where to print.
 * @param open Opens the database; `openPgDb` by default.
 * @returns The exit code: 0, or 1 for an invalid environment, a failure or secrets none of which opens.
 */
async function runRekey(
	source: Readonly<Record<string, string | undefined>>,
	io: Readonly<RekeyIo>,
	open: (url: string) => DbHandle = openPgDb,
): Promise<number> {
	try {
		const env = parseRekeyEnv(source);
		const { db, end } = open(env.databaseUrl);
		try {
			const result = await rekeyConnectionSecrets(db, {
				from: await deriveSecretsKey(env.previousAppSecret),
				to: await deriveSecretsKey(env.appSecret),
			});
			return report(result, io);
		} finally {
			await end();
		}
	} catch (error) {
		io.error(
			error instanceof EnvError
				? `Invalid environment: ${error.variables.join(', ')}`
				: `Re-encrypting failed (${errorLabelWithCause(error)}).`,
		);
		return 1;
	}
}

export { runRekey };
export type { RekeyIo };
