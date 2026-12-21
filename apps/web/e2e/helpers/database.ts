import { eq, sql } from 'drizzle-orm';

import { openPgDb } from '@/server/db/pg-client';
import { importState } from '@/server/db/schema';

/**
 * Sets the instant the last member import was confirmed, which no page can age: the stale-data
 * banner needs an import older than the configured weeks, and the tests do not wait for weeks.
 *
 * @param databaseUrl The database of the app under test (`E2E_DATABASE_URL`).
 * @param at The new instant.
 * @returns The instant it replaced, for the test to put back; null when there was none.
 */
async function setLastMemberImport(databaseUrl: string, at: Date | null): Promise<Date | null> {
	const { db, end } = openPgDb(databaseUrl);
	try {
		const [current] = await db
			.select({ lastConfirmedAt: importState.lastConfirmedAt })
			.from(importState)
			.where(eq(importState.kind, 'member'));
		await db.update(importState).set({ lastConfirmedAt: at }).where(eq(importState.kind, 'member'));
		return current?.lastConfirmedAt ?? null;
	} finally {
		await end();
	}
}

/** The SQLSTATE `refuseAreaName` raises: a check violation, which the app does not handle. */
const REFUSED_AREA_NAME_CODE = '23514';

/**
 * Makes the database refuse an insert of an area with exactly this name, with a SQLSTATE the app
 * does not know: the way to provoke an unexpected failure of a query that carries the typed name
 * among its parameters, whatever the validation lets through. The name is a fixed test value.
 *
 * @param databaseUrl The database of the app under test (`E2E_DATABASE_URL`).
 * @param name The name to refuse; it must hold no quote.
 * @returns A function that lifts the refusal again.
 */
async function refuseAreaName(databaseUrl: string, name: string): Promise<() => Promise<void>> {
	const { db, end } = openPgDb(databaseUrl);
	try {
		await db.execute(
			sql.raw(`
				create or replace function e2e_refuse_area_name() returns trigger language plpgsql as $$
				begin
					if new.name = '${name}' then
						raise exception 'e2e: refused' using errcode = '${REFUSED_AREA_NAME_CODE}';
					end if;
					return new;
				end $$;
				drop trigger if exists e2e_refuse_area_name on areas;
				create trigger e2e_refuse_area_name before insert on areas
					for each row execute function e2e_refuse_area_name();
			`),
		);
	} finally {
		await end();
	}
	return async () => {
		const reopened = openPgDb(databaseUrl);
		try {
			await reopened.db.execute(sql.raw('drop trigger if exists e2e_refuse_area_name on areas'));
			await reopened.db.execute(sql.raw('drop function if exists e2e_refuse_area_name()'));
		} finally {
			await reopened.end();
		}
	};
}

export { REFUSED_AREA_NAME_CODE, refuseAreaName, setLastMemberImport };
