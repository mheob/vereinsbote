import {
	DEFAULT_RETENTION as TEMPLATE_DEFAULT_RETENTION,
	SIGN_IN_PERIODS,
} from '@vereinsbote/privacy';
import { describe, expect, it } from 'vite-plus/test';

import {
	LOGIN_LINK_TTL_SECONDS,
	SESSION_REFRESH_AGE_SECONDS,
	SESSION_TTL_SECONDS,
} from '@/server/auth/auth';
import { STALE_RATE_LIMIT_MS } from '@/server/auth/prune';
import { LOGIN_LINK_WINDOW_SECONDS } from '@/server/auth/sign-in-limits';
import type { ContactKind } from '@/server/contacts/fields';
import { setUpClub } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { customFields } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { Env } from '@/server/env';
import { parseEnv } from '@/server/env';
import { graphConnection, resendConnection } from '@/server/sending/testing';

import { instanceProfile } from './profile';
import { DEFAULT_RETENTION } from './retention-limits';
import { setRetentionMonths } from './settings';

const DATABASE_URL = 'postgres://bote:db-password-1@db.example.org:5432/bote';
const NEON_URL =
	'postgresql://bote:neon-password-1@ep-quiet-sky-123456.eu-central-1.aws.neon.tech/bote?sslmode=require';
const HEARTBEAT_URL = 'https://heartbeat.example.org/ping/heartbeat-token-1';
const SENTRY_DSN =
	'https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4500000001';
const BLOB_TOKEN = 'vercel_blob_rw_blob-token-1';
const S3 = {
	S3_ACCESS_KEY_ID: 's3-access-key-1',
	S3_BUCKET: 'bote-media',
	S3_ENDPOINT: 'https://s3.example.org',
	S3_REGION: 'eu-central-1',
	S3_SECRET_ACCESS_KEY: 's3-secret-key-1',
};
const MS_LOGIN = {
	MS_LOGIN_CLIENT_ID: 'ms-login-client-1',
	MS_LOGIN_CLIENT_SECRET: 'ms-login-secret-1',
	MS_LOGIN_TENANT_ID: '00000000-0000-4000-8000-000000000001',
};
const BASE = {
	// Base64 of 32 invented bytes.
	APP_SECRET: Buffer.alloc(32, 3).toString('base64'),
	APP_URL: 'https://bote.example.org',
	CRON_SECRET: 'cron-secret-of-at-least-32-characters-1',
	DATABASE_URL,
};

/**
 * The environment of an instance: the base values and the given ones.
 *
 * @param values The variables to add or replace.
 * @returns The environment.
 */
function envWith(values: Readonly<Record<string, string>> = {}): Env {
	return parseEnv({ ...BASE, ...values });
}

/**
 * Inserts a custom field.
 *
 * @param db The test database.
 * @param field The kind of contact, the name and when it was created.
 */
async function insertField(
	db: Db,
	field: Readonly<{ kind: ContactKind; name: string; createdAt: string }>,
): Promise<void> {
	await db.insert(customFields).values({
		createdAt: new Date(field.createdAt),
		kind: field.kind,
		name: field.name,
		placeholderKey: field.name.toLowerCase().replaceAll(/[^a-z]/gu, ''),
		type: 'text',
	});
}

describe(instanceProfile, () => {
	it('names Neon and Vercel Blob on Vercel, no storage without the Blob token', async () => {
		const db = await createTestDb();

		const withBlob = await instanceProfile(
			db,
			envWith({ BLOB_READ_WRITE_TOKEN: BLOB_TOKEN, DATABASE_URL: NEON_URL }),
			'vercel',
			'de',
		);
		const withoutBlob = await instanceProfile(db, envWith(S3), 'vercel', 'de');

		expect(withBlob).toMatchObject({ database: 'neon', platform: 'vercel', storage: 'vercelBlob' });
		// Vercel's database is Neon whatever its address says; S3 belongs to the Node build only.
		expect(withoutBlob).toMatchObject({ database: 'neon', platform: 'vercel', storage: 'none' });
	});

	it('names Neon and R2 on Cloudflare', async () => {
		const db = await createTestDb();

		const profile = await instanceProfile(db, envWith(), 'cloudflare', 'de');

		expect(profile).toMatchObject({ database: 'neon', platform: 'cloudflare', storage: 'r2' });
	});

	it('tells Neon from an own PostgreSQL by the host under Node, and S3 by its settings', async () => {
		const db = await createTestDb();

		const neon = await instanceProfile(db, envWith({ DATABASE_URL: NEON_URL }), 'node', 'de');
		const own = await instanceProfile(db, envWith(S3), 'node', 'de');
		const lookalike = await instanceProfile(
			db,
			envWith({ DATABASE_URL: 'postgres://bote:pw@neon.tech.example.org/bote' }),
			'node',
			'de',
		);
		const notNeon = await instanceProfile(
			db,
			envWith({ DATABASE_URL: 'postgres://bote:pw@db.notneon.tech/bote' }),
			'node',
			'de',
		);

		expect(neon).toMatchObject({ database: 'neon', platform: 'node', storage: 'none' });
		expect(own).toMatchObject({ database: 'postgres', platform: 'node', storage: 's3' });
		expect(lookalike.database).toBe('postgres');
		expect(notNeon.database).toBe('postgres');
	});

	it('names the kinds of the connections, sorted and once each', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		const none = await instanceProfile(db, envWith(), 'node', 'de');
		await resendConnection(db, admin, 'Resend');
		await graphConnection(db, admin, 'Microsoft 365');
		await graphConnection(db, admin, 'Zweiter Mandant');
		const both = await instanceProfile(db, envWith(), 'node', 'de');

		expect(none.mail).toStrictEqual([]);
		expect(both.mail).toStrictEqual(['graph', 'resend']);
	});

	it('tells whether Microsoft sign-in and a heartbeat are set up', async () => {
		const db = await createTestDb();

		const without = await instanceProfile(db, envWith(), 'node', 'de');
		const withBoth = await instanceProfile(
			db,
			envWith({ ...MS_LOGIN, HEARTBEAT_URL }),
			'node',
			'de',
		);

		expect(without).toMatchObject({ heartbeat: false, microsoftLogin: false });
		expect(withBoth).toMatchObject({ heartbeat: true, microsoftLogin: true });
	});

	it('tells whether error monitoring is set up, without the DSN', async () => {
		const db = await createTestDb();

		const without = await instanceProfile(db, envWith(), 'node', 'de');
		const withDsn = await instanceProfile(db, envWith({ SENTRY_DSN }), 'node', 'de');
		const json = JSON.stringify(withDsn);

		expect(without.errorMonitoring).toBe(false);
		expect(withDsn.errorMonitoring).toBe(true);

		for (const value of [SENTRY_DSN, '0123456789abcdef0123456789abcdef', 'ingest.de.sentry.io']) {
			expect(json).not.toContain(value);
		}
	});

	it('takes the stored retention periods, the defaults without', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		const defaults = await instanceProfile(db, envWith(), 'node', 'de');
		await setRetentionMonths(db, admin, { auditLogMonths: 24, orphanMonths: 3, sendLogMonths: 2 });
		const stored = await instanceProfile(db, envWith(), 'node', 'de');

		expect(defaults.retention).toStrictEqual(DEFAULT_RETENTION);
		expect(stored.retention).toStrictEqual({
			auditLogMonths: 24,
			orphanMonths: 3,
			sendLogMonths: 2,
		});
	});

	it('names the built-in fields in the language and the custom fields by their names', async () => {
		const db = await createTestDb();
		await insertField(db, {
			createdAt: '2026-01-02T10:00:00Z',
			kind: 'member',
			name: 'T-Shirt-Größe',
		});
		await insertField(db, { createdAt: '2026-01-01T10:00:00Z', kind: 'member', name: 'Abteilung' });
		await insertField(db, { createdAt: '2026-01-01T10:00:00Z', kind: 'partner', name: 'Branche' });

		const german = await instanceProfile(db, envWith(), 'node', 'de');
		const english = await instanceProfile(db, envWith(), 'node', 'en');

		expect(german.fields).toStrictEqual({
			member: [
				'Mitgliedsnummer',
				'Firma',
				'Vorname',
				'Nachname',
				'E-Mail',
				'Geschlecht',
				'Geburtsdatum',
				'Eintrittsdatum',
				'Austrittsdatum',
				'Straße',
				'PLZ',
				'Ort',
				'Abteilung',
				'T-Shirt-Größe',
			],
			partner: [
				'Kundennummer',
				'Firma',
				'Vorname',
				'Nachname',
				'E-Mail',
				'Rechnungs-E-Mail',
				'Geschlecht',
				'Geburtsdatum',
				'Straße',
				'PLZ',
				'Ort',
				'Branche',
			],
		});
		expect(english.fields?.member.slice(0, 2)).toStrictEqual(['Member number', 'Organization']);
		expect(english.fields?.member.slice(-2)).toStrictEqual(['Abteilung', 'T-Shirt-Größe']);
		expect(english.fields?.partner).toContain('Invoice e-mail');
	});

	it('holds no address, URL or secret of the configuration', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		await graphConnection(db, admin);
		await resendConnection(db, admin);
		const env = envWith({
			...MS_LOGIN,
			...S3,
			DATABASE_URL: NEON_URL,
			HEARTBEAT_URL,
		});

		const json = JSON.stringify(await instanceProfile(db, env, 'node', 'de'));

		for (const value of [
			NEON_URL,
			'ep-quiet-sky-123456',
			'neon-password-1',
			HEARTBEAT_URL,
			'heartbeat-token-1',
			BASE.APP_SECRET,
			BASE.CRON_SECRET,
			...Object.values(S3),
			...Object.values(MS_LOGIN),
			'graph-client-secret-1',
			're_test_key_1',
			'example.org',
		]) {
			expect(json).not.toContain(value);
		}

		expect(json).not.toContain('://');
	});
});

describe('the default retention periods of the templates', () => {
	it('are the app’s defaults', () => {
		// The website shows the templates without an instance; they must state the app's defaults.
		expect(TEMPLATE_DEFAULT_RETENTION).toStrictEqual(DEFAULT_RETENTION);
	});
});

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DAY = 86_400;
/** Better Auth fixes the validity of the record of a started sign-in; `sign-in-state.test.ts` reads that record and compares it. */
const OAUTH_STATE_MINUTES = 10;

describe('the sign-in periods of the templates', () => {
	it('are the app’s', () => {
		// The record names these periods of the short-lived sign-in data; they must be the ones the app uses.
		expect(SIGN_IN_PERIODS).toStrictEqual({
			loginLinkMinutes: LOGIN_LINK_TTL_SECONDS / SECONDS_PER_MINUTE,
			loginLinkWindowSeconds: LOGIN_LINK_WINDOW_SECONDS,
			oauthStateMinutes: OAUTH_STATE_MINUTES,
			rateLimitIdleSeconds: STALE_RATE_LIMIT_MS / MS_PER_SECOND,
			sessionDays: SESSION_TTL_SECONDS / SECONDS_PER_DAY,
			sessionRefreshDays: SESSION_REFRESH_AGE_SECONDS / SECONDS_PER_DAY,
		});
	});
});
