import { PGlite } from '@electric-sql/pglite';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { applyMigrations } from '@/server/db/apply-migrations';
import type { Db } from '@/server/db/client';
import { migrationsFolder } from '@/server/db/migrate';
// oxlint-disable-next-line import/no-namespace -- Drizzle needs the whole schema module
import * as schema from '@/server/db/schema';

// A fresh PGlite runs `initdb`, which takes seconds while all workers are busy (see test-db.ts).
const freshDatabaseTimeout = 30_000;

/** The token columns of `account` and a value each can hold. */
const TOKEN_COLUMNS = [
	['access_token', `'at-1'`],
	['access_token_expires_at', `'2030-01-01T00:00:00Z'`],
	['id_token', `'id-1'`],
	['refresh_token', `'rt-1'`],
	['refresh_token_expires_at', `'2030-01-01T00:00:00Z'`],
] as const;

/** The row id of the account that holds no token. */
const WITHOUT_TOKENS = 'without-tokens';

/** A row of `account`, as the database returns it. */
interface AccountRow {
	readonly id: string;
	readonly account_id: string;
	readonly provider_id: string;
	readonly user_id: string;
	readonly scope: string | null;
	readonly updated_at: Date;
	readonly access_token: string | null;
	readonly access_token_expires_at: Date | null;
	readonly id_token: string | null;
	readonly refresh_token: string | null;
	readonly refresh_token_expires_at: Date | null;
}

/** What the test reads and writes around the migration. */
interface State {
	/** The accounts before the migration. */
	before: readonly AccountRow[];
	/** The accounts after it. */
	after: readonly AccountRow[];
	/** The statements of the migration, to run it a second time. */
	statements: readonly string[];
}

const ACCOUNTS_QUERY = 'select * from account order by id';

/** What a cleared row holds in its token columns. */
const NO_TOKENS = {
	access_token: null,
	access_token_expires_at: null,
	id_token: null,
	refresh_token: null,
	refresh_token_expires_at: null,
};

/**
 * The token columns of a row.
 *
 * @param row The row.
 * @returns The five token columns.
 */
function tokensOf(row: Readonly<AccountRow>): Record<string, unknown> {
	return {
		access_token: row.access_token,
		access_token_expires_at: row.access_token_expires_at,
		id_token: row.id_token,
		refresh_token: row.refresh_token,
		refresh_token_expires_at: row.refresh_token_expires_at,
	};
}

/**
 * The columns that identify the link to the Microsoft account, and the scope.
 *
 * @param row The row.
 * @returns The id, account id, provider, user and scope of the row.
 */
function linkOf(row: Readonly<AccountRow>): Record<string, unknown> {
	return {
		account_id: row.account_id,
		id: row.id,
		provider_id: row.provider_id,
		scope: row.scope,
		user_id: row.user_id,
	};
}

/**
 * The accounts that hold at least one token.
 *
 * @param rows All accounts.
 * @returns The rows without the one that holds no token.
 */
function withTokens(rows: readonly AccountRow[]): AccountRow[] {
	return rows.filter((row) => row.id !== WITHOUT_TOKENS);
}

/**
 * The account that holds no token.
 *
 * @param rows All accounts.
 * @returns The row, or undefined.
 */
function untouched(rows: readonly AccountRow[]): AccountRow | undefined {
	return rows.find((row) => row.id === WITHOUT_TOKENS);
}

/**
 * The SQL that inserts one user and the accounts the migration meets: one with every token, one
 * for each token column alone, and one without a token (its `updated_at` fixed, to see it stay).
 *
 * @returns The statements.
 */
function seedSql(): string {
	const all = TOKEN_COLUMNS.map(([column]) => column).join(', ');
	const values = TOKEN_COLUMNS.map(([, value]) => value).join(', ');
	const single = TOKEN_COLUMNS.map(
		([column, value]) => `
		insert into account (id, account_id, provider_id, user_id, scope, ${column})
			values ('only-${column}', 'ms-oid-${column}', 'microsoft', 'user-1', 'openid', ${value});`,
	);
	return `
		insert into "user" (id, name, email) values ('user-1', 'Anna', 'anna@example.org');
		insert into account (id, account_id, provider_id, user_id, scope, ${all})
			values ('with-all', 'ms-oid-all', 'microsoft', 'user-1', 'openid profile', ${values});
		insert into account (id, account_id, provider_id, user_id, scope, updated_at)
			values ('${WITHOUT_TOKENS}', 'ms-oid-none', 'microsoft', 'user-1', 'openid', '2026-01-01T00:00:00Z');
		${single.join('')}`;
}

describe('the migration that clears the stored Microsoft tokens', () => {
	const client = new PGlite();
	const db: Db = drizzle(client, { schema });
	const state: State = { after: [], before: [], statements: [] };

	beforeAll(async () => {
		const migrations = readMigrationFiles({ migrationsFolder });
		const added = migrations.findIndex((migration) =>
			migration.sql.some(
				(statement) => statement.includes('"account"') && statement.includes('"id_token" = NULL'),
			),
		);
		if (added < 1) throw new Error('No migration clears the stored Microsoft tokens.');

		await applyMigrations(db, migrations.slice(0, added));
		await client.exec(seedSql());
		const seeded = await client.query<AccountRow>(ACCOUNTS_QUERY);
		state.before = seeded.rows;
		await applyMigrations(db, migrations);
		const migrated = await client.query<AccountRow>(ACCOUNTS_QUERY);
		state.after = migrated.rows;
		state.statements = migrations.slice(added).flatMap((migration) => migration.sql);
	}, freshDatabaseTimeout);

	afterAll(async () => {
		await client.close();
	});

	it('starts from accounts that hold tokens', () => {
		const held = withTokens(state.before);

		expect(state.before).toHaveLength(TOKEN_COLUMNS.length + 2);
		expect(held.map((row) => tokensOf(row))).not.toContainEqual(NO_TOKENS);
	});

	it('clears every token column of every account that holds any, even a single one', () => {
		const held = withTokens(state.after);

		expect(held).toHaveLength(TOKEN_COLUMNS.length + 1);
		expect(held.map((row) => tokensOf(row))).toStrictEqual(held.map(() => NO_TOKENS));
	});

	it('keeps the link to the account, the provider, the user and the scope', () => {
		expect(state.after.map((row) => linkOf(row))).toStrictEqual(
			state.before.map((row) => linkOf(row)),
		);
	});

	it('leaves an account without tokens as it was, down to the update time', () => {
		expect(untouched(state.after)).toStrictEqual(untouched(state.before));
		expect(untouched(state.after)?.updated_at).toStrictEqual(new Date('2026-01-01T00:00:00Z'));
	});

	it('changes nothing when it runs a second time', async () => {
		await client.exec(state.statements.join('\n'));

		await expect(client.query<AccountRow>(ACCOUNTS_QUERY)).resolves.toMatchObject({
			rows: state.after,
		});
	});
});
