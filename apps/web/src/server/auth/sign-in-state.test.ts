import { SIGN_IN_PERIODS } from '@vereinsbote/privacy';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import type { Db } from '@/server/db/client';
import { verification } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { parseEnv } from '@/server/env';
import { CapturingMailer } from '@/server/mail/testing';

import type { Auth } from './auth';
import { createAuth } from './auth';

const MS_PER_MINUTE = 60_000;

/** What Better Auth may keep in the record of a started sign-in; no `link`, which would hold an address. */
const STATE_KEYS = new Set([
	'callbackURL',
	'codeVerifier',
	'errorURL',
	'expiresAt',
	'idTokenNonce',
	'newUserURL',
	'oauthState',
	'requestSignUp',
	'serverContext',
]);

/**
 * An auth instance with the Microsoft sign-in on, for the tenant of an invented club.
 *
 * @returns The database and the instance.
 */
async function microsoftSetup(): Promise<{ auth: Auth; db: Db }> {
	const db = await createTestDb();
	const env = parseEnv({
		APP_SECRET: Buffer.alloc(32, 3).toString('base64'),
		APP_URL: 'https://app.example.org',
		CRON_SECRET: 'c'.repeat(32),
		DATABASE_URL: 'postgres://x@localhost/x',
		MS_LOGIN_CLIENT_ID: 'client-id',
		MS_LOGIN_CLIENT_SECRET: 'client-secret',
		MS_LOGIN_TENANT_ID: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
	});
	const auth = await createAuth({ db, env, mailer: new CapturingMailer() });
	return { auth, db };
}

/** What Better Auth keeps when a Microsoft sign-in starts. */
interface StartedSignIn {
	/** The `state` of the authorization URL. */
	state: string | null;
	/** Every `verification` row. */
	rows: (typeof verification.$inferSelect)[];
	/** The keys of the JSON in the first row's `value`. */
	keys: string[];
	/** How long the first row stays valid, in milliseconds. */
	validForMs: number;
}

/**
 * Starts a Microsoft sign-in and reads what Better Auth wrote to the database for it.
 *
 * @returns The state, the rows, and what the first row holds.
 * @throws {Error} When no record was written.
 */
async function startSignIn(): Promise<StartedSignIn> {
	const { auth, db } = await microsoftSetup();
	const { url } = await auth.api.signInSocial({
		body: { callbackURL: '/', provider: 'microsoft' },
	});
	const rows = await db.select().from(verification);
	const [row] = rows;
	if (row === undefined) throw new Error('No sign-in record was written.');
	const value = z.record(z.string(), z.unknown()).parse(JSON.parse(row.value));
	return {
		keys: Object.keys(value),
		rows,
		state: new URL(url ?? '').searchParams.get('state'),
		validForMs: row.expiresAt.getTime() - row.createdAt.getTime(),
	};
}

describe('the record of a started Microsoft sign-in', () => {
	it('is the only record, and it stays for the period the record of processing names', async () => {
		const { rows, state, validForMs } = await startSignIn();

		expect(rows).toHaveLength(1);
		expect(rows[0]?.identifier).toBe(`auth-state:${state}`);
		// A second of leeway: the two times come from two clock readings.
		expect(Math.abs(validForMs - SIGN_IN_PERIODS.oauthStateMinutes * MS_PER_MINUTE)).toBeLessThan(
			1000,
		);
	});

	it('holds no e-mail address and no link to an account', async () => {
		const { keys, rows } = await startSignIn();

		expect(keys).toContain('oauthState');
		expect(keys.filter((key) => !STATE_KEYS.has(key))).toStrictEqual([]);
		expect(rows[0]?.value).not.toContain('@');
	});
});
