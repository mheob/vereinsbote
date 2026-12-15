import { eq } from 'drizzle-orm';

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

export { setLastMemberImport };
