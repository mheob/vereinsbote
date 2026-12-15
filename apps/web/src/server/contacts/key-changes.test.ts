import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { contactKeyChanges, contacts } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';

import { followKeyChanges, recordKeyChange } from './key-changes';
import { insertContact, renumberPartner } from './testing';

const OLD_ADDRESS = 'info@stadtwerke.example';
const OLD_KEY = `email:${OLD_ADDRESS}`;

describe(recordKeyChange, () => {
	it('writes the old and the new key of the contact', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');
		const rows = await db.select().from(contactKeyChanges);

		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			contactId: id,
			fromKey: OLD_KEY,
			kind: 'partner',
			toKey: 'nr:100001',
		});
		expect(rows[0]?.changedAt).toBeInstanceOf(Date);
	});

	it('writes nothing when the key stays', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await recordKeyChange(db, { contactId: id, from: OLD_KEY, kind: 'partner', to: OLD_KEY });

		await expect(db.select().from(contactKeyChanges)).resolves.toStrictEqual([]);
	});

	it('changes nothing when the same change is recorded again', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		const change = { contactId: id, from: OLD_KEY, kind: 'partner', to: 'nr:100001' } as const;
		await recordKeyChange(db, change);
		await recordKeyChange(db, change);

		await expect(db.select().from(contactKeyChanges)).resolves.toHaveLength(1);
	});

	it('goes with the contact', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');
		await db.delete(contacts).where(eq(contacts.id, id));

		await expect(db.select().from(contactKeyChanges)).resolves.toStrictEqual([]);
	});
});

describe(followKeyChanges, () => {
	it('gives the contacts back as they are when no key changed', async () => {
		const db = await createTestDb();
		const keyed = [
			{ key: 'nr:4711', kind: 'member' },
			{ key: OLD_KEY, kind: 'partner' },
		] as const;

		await expect(followKeyChanges(db, keyed)).resolves.toStrictEqual(keyed);
		await expect(followKeyChanges(db, [])).resolves.toStrictEqual([]);
	});

	it('adds the current key of a contact whose key changed', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');

		await expect(followKeyChanges(db, [{ key: OLD_KEY, kind: 'partner' }])).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'partner' },
			{ key: 'nr:100001', kind: 'partner' },
		]);
	});

	it('leads every old key through several changes to the current one, once', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');
		await renumberPartner(db, id, '100002');
		const keyed = [
			{ key: OLD_KEY, kind: 'partner' },
			{ key: 'nr:100001', kind: 'partner' },
		] as const;

		await expect(followKeyChanges(db, keyed)).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'partner' },
			{ key: 'nr:100001', kind: 'partner' },
			{ key: 'nr:100002', kind: 'partner' },
		]);
	});

	it('does not repeat a key when the contact came back to it', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');
		await renumberPartner(db, id, null);

		await expect(followKeyChanges(db, [{ key: OLD_KEY, kind: 'partner' }])).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'partner' },
		]);
		await expect(
			followKeyChanges(db, [{ key: 'nr:100001', kind: 'partner' }]),
		).resolves.toStrictEqual([
			{ key: 'nr:100001', kind: 'partner' },
			{ key: OLD_KEY, kind: 'partner' },
		]);
	});

	it('takes the current key of every contact that had the key', async () => {
		const db = await createTestDb();
		const first = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		const second = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, first, '100001');
		await renumberPartner(db, second, '100002');

		await expect(followKeyChanges(db, [{ key: OLD_KEY, kind: 'partner' }])).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'partner' },
			{ key: 'nr:100001', kind: 'partner' },
			{ key: 'nr:100002', kind: 'partner' },
		]);
	});

	it('keeps the kinds apart', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');

		await expect(followKeyChanges(db, [{ key: OLD_KEY, kind: 'member' }])).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'member' },
		]);
	});

	it('gives the old key back alone once the contact is gone', async () => {
		const db = await createTestDb();
		const id = await insertContact(db, { email: OLD_ADDRESS, kind: 'partner' });
		await renumberPartner(db, id, '100001');
		await db.delete(contacts).where(eq(contacts.id, id));

		await expect(followKeyChanges(db, [{ key: OLD_KEY, kind: 'partner' }])).resolves.toStrictEqual([
			{ key: OLD_KEY, kind: 'partner' },
		]);
	});
});
