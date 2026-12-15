/*
 * The log of the key changes of a contact (#40). A partner's `contact_key` follows its customer
 * number or address, and suppressions, opt-outs and bounce marks follow it (`rekeyContactKey`,
 * `copyContactKey`). Mails sent before do not: the sealed unsubscribe link and `wave_contacts`
 * (read by a bounce and a complaint) still name the old key. `recordKeyChange` writes the old key
 * of a contact when its key changes, and `followKeyChanges` adds the contact's current key to an
 * old one, so a link, a bounce or a complaint of an older mail reaches the contact where it is now.
 * A row goes with its contact, so an old link works as long as the contact exists.
 */
import { and, eq, inArray } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { contactKeyChanges, contacts } from '@/server/db/schema';

import type { ContactKind } from './fields';
import { CONTACT_KINDS } from './fields';

/** A contact by kind and key, as a sealed token or `wave_contacts` names it. */
type KeyedContact = Readonly<{ kind: ContactKind; key: string }>;

/**
 * Records that a contact's key changed. The caller does it in the transaction that changed the
 * key, under the import-state lock of the kind. A change to the same key writes nothing, and the
 * same change twice changes nothing.
 *
 * @param tx The transaction.
 * @param change The contact, its kind and the key before and after the change.
 * @param change.contactId The contact.
 * @param change.kind Its kind.
 * @param change.from The key before the change.
 * @param change.to The key after the change.
 */
async function recordKeyChange(
	tx: Db,
	change: Readonly<{ contactId: string; kind: ContactKind; from: string; to: string }>,
): Promise<void> {
	const { contactId, from, kind, to } = change;
	if (from === to) return;
	await tx
		.insert(contactKeyChanges)
		.values({ contactId, fromKey: from, kind, toKey: to })
		.onConflictDoNothing();
}

/**
 * The current keys of the contacts of a kind that once had one of the keys.
 *
 * @param tx The transaction.
 * @param kind The kind.
 * @param keys The old keys.
 * @returns Their current keys, each once, in key order; none without a key.
 */
async function currentKeysOf(
	tx: Db,
	kind: ContactKind,
	keys: readonly string[],
): Promise<string[]> {
	if (keys.length === 0) return [];
	const rows = await tx
		.selectDistinct({ key: contacts.contactKey })
		.from(contactKeyChanges)
		.innerJoin(contacts, eq(contacts.id, contactKeyChanges.contactId))
		.where(and(eq(contactKeyChanges.kind, kind), inArray(contactKeyChanges.fromKey, [...keys])))
		.orderBy(contacts.contactKey);
	return rows.map(({ key }) => key);
}

/**
 * Adds the current keys of the contacts that once had one of the given keys. The given contacts
 * stay in their order and always remain: another contact may still hold the key (a copy), and an
 * opt-out of a key without a contact holds for a contact that comes back. The current key of a
 * contact that changed its key several times is the same for every one of its old keys, so no
 * chain is followed. The caller holds the import-state locks of the kinds, so a change in flight
 * is either in the log or not yet visible, never half.
 *
 * @param tx The transaction.
 * @param keyed The contacts of an old mail by kind and key.
 * @returns The given contacts, then the current key of each contact that had one of them, each
 *   kind and key once.
 */
async function followKeyChanges(
	tx: Db,
	keyed: readonly KeyedContact[],
): Promise<{ kind: ContactKind; key: string }[]> {
	const seen = new Set<string>();
	const followed: { kind: ContactKind; key: string }[] = [];
	const add = (contact: KeyedContact): void => {
		const id = `${contact.kind}/${contact.key}`;
		if (seen.has(id)) return;
		seen.add(id);
		followed.push({ key: contact.key, kind: contact.kind });
	};
	for (const contact of keyed) add(contact);
	for (const kind of CONTACT_KINDS) {
		const keys = keyed.filter((each) => each.kind === kind).map(({ key }) => key);
		// oxlint-disable-next-line no-await-in-loop -- a transaction runs one statement at a time
		for (const key of await currentKeysOf(tx, kind, keys)) add({ key, kind });
	}
	return followed;
}

export { followKeyChanges, recordKeyChange };
export type { KeyedContact };
