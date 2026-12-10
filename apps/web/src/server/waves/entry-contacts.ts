import { asc, eq } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { waveContacts } from '@/server/db/schema';

/** A contact of an entry as the confirmation recorded it. */
interface EntryContact {
	readonly contactId: string | null;
	/** The address at the confirmation, normalized. */
	readonly email: string;
}

/**
 * The contacts of an entry as the confirmation recorded them, in their order.
 *
 * @param db The database.
 * @param entryId The entry.
 * @returns The contacts.
 */
async function recordedContacts(db: Db, entryId: string): Promise<EntryContact[]> {
	return db
		.select({ contactId: waveContacts.contactId, email: waveContacts.email })
		.from(waveContacts)
		.where(eq(waveContacts.entryId, entryId))
		.orderBy(asc(waveContacts.position));
}

export { recordedContacts };
export type { EntryContact };
