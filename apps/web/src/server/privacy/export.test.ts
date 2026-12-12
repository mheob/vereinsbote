import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { auditLog, contactSuppressions } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { Principal } from '@/server/permissions/principal';

import type { ExportDownload } from './export';
import { exportContact } from './export';

/** 14:00 in Berlin on 2027-06-30. */
const NOW = new Date('2027-06-30T12:00:00Z');
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type ExportLog = Pick<typeof auditLog.$inferSelect, 'actorUserId' | 'details' | 'target'>;

/** A club with a keeper of each kind and one of both. */
interface Club {
	readonly db: Db;
	/** `edit` in "Mitglieder", nothing in "Finanzen". */
	readonly memberKeeper: Principal;
	/** `edit` in "Mitglieder" and "Finanzen", the areas of both kinds. */
	readonly keeper: Principal;
}

/**
 * A club with the areas "Mitglieder" and "Finanzen" and its keepers, in a fresh test database.
 *
 * @returns The club.
 */
async function setUpExportClub(): Promise<Club> {
	const db = await createTestDb();
	const { membersAreaId, partnersAreaId } = await setUpClub(db);
	return {
		db,
		keeper: await userWith(db, { [membersAreaId]: 'edit', [partnersAreaId]: 'edit' }),
		memberKeeper: await userWith(db, { [membersAreaId]: 'edit' }),
	};
}

/**
 * The entries `contact.exported` of the log, oldest first.
 *
 * @param db The database.
 * @returns The actor, the details and the target of each.
 */
async function exportLogs(db: Db): Promise<ExportLog[]> {
	return db
		.select({
			actorUserId: auditLog.actorUserId,
			details: auditLog.details,
			target: auditLog.target,
		})
		.from(auditLog)
		.where(eq(auditLog.action, 'contact.exported'))
		.orderBy(asc(auditLog.id));
}

/**
 * The file of a download, which must have been made.
 *
 * @param download The result of the export.
 * @returns The file name and the HTML.
 */
function fileOf(download: ExportDownload): Readonly<{ fileName: string; html: string }> {
	if (!download.ok) throw new Error(`The export failed: ${download.failure}`);
	return download;
}

/**
 * A suppression of a key, so a former contact has data.
 *
 * @param db The database.
 * @param kind The kind.
 * @param contactKey The key.
 */
async function suppress(db: Db, kind: 'member' | 'partner', contactKey: string): Promise<void> {
	await db
		.insert(contactSuppressions)
		.values({ contactKey, createdAt: new Date('2027-01-10T09:00:00Z'), kind });
}

describe(exportContact, () => {
	it('hands out the file of a contact and logs it with the contact as target', async () => {
		const c = await setUpExportClub();
		const member = await insertContact(c.db, {
			firstName: 'Anna',
			kind: 'member',
			lastName: 'Ahrens',
			memberNumber: '4711',
		});
		const partner = await insertContact(c.db, { email: 'info@example.org', kind: 'partner' });

		const memberFile = await exportContact(
			c.db,
			c.keeper,
			{ by: 'contact', contactId: member },
			NOW,
		);
		const partnerFile = await exportContact(
			c.db,
			c.keeper,
			{ by: 'contact', contactId: partner },
			NOW,
		);

		expect(fileOf(memberFile).fileName).toBe('auskunft-mitglied-2027-06-30.html');
		expect(fileOf(memberFile).html).toContain('Ahrens');
		expect(fileOf(partnerFile).fileName).toBe('auskunft-partner-2027-06-30.html');
		await expect(exportLogs(c.db)).resolves.toStrictEqual([
			{ actorUserId: c.keeper.userId, details: null, target: 'member:4711' },
			{ actorUserId: c.keeper.userId, details: null, target: `contact:${partner}` },
		]);
	});

	it('logs a former contact by its number, or without a target by its address', async () => {
		const c = await setUpExportClub();
		await suppress(c.db, 'member', 'nr:7004');
		await suppress(c.db, 'partner', 'email:alt@example.org');

		const member = await exportContact(
			c.db,
			c.keeper,
			{ by: 'key', email: null, kind: 'member', number: '7004' },
			NOW,
		);
		const partner = await exportContact(
			c.db,
			c.keeper,
			{ by: 'key', email: 'alt@example.org', kind: 'partner', number: null },
			NOW,
		);

		expect(fileOf(member).html).toContain('nicht mehr im Bestand');
		expect(fileOf(partner).fileName).toBe('auskunft-partner-2027-06-30.html');
		await expect(exportLogs(c.db)).resolves.toStrictEqual([
			{ actorUserId: c.keeper.userId, details: { former: true }, target: 'member:7004' },
			{ actorUserId: c.keeper.userId, details: { former: true }, target: null },
		]);
	});

	it('names the areas it did not look at when nothing is known, and logs nothing', async () => {
		const c = await setUpExportClub();

		await expect(
			exportContact(
				c.db,
				c.memberKeeper,
				{ by: 'key', email: null, kind: 'member', number: '9999' },
				NOW,
			),
		).resolves.toStrictEqual({ areaNames: ['Finanzen'], failure: 'nothing', ok: false });
		await expect(
			exportContact(
				c.db,
				c.keeper,
				{ by: 'key', email: null, kind: 'member', number: '9999' },
				NOW,
			),
		).resolves.toStrictEqual({ areaNames: [], failure: 'nothing', ok: false });
		await expect(exportLogs(c.db)).resolves.toStrictEqual([]);
	});

	it('points to a contact of the stock and answers gone for an unknown one, and logs nothing', async () => {
		const c = await setUpExportClub();
		const anna = await insertContact(c.db, { kind: 'member', memberNumber: '4711' });

		await expect(
			exportContact(
				c.db,
				c.keeper,
				{ by: 'key', email: null, kind: 'member', number: '4711' },
				NOW,
			),
		).resolves.toStrictEqual({ contactId: anna, failure: 'current', ok: false });
		await expect(
			exportContact(c.db, c.keeper, { by: 'contact', contactId: UNKNOWN_ID }, NOW),
		).resolves.toStrictEqual({ failure: 'gone', ok: false });
		await expect(exportLogs(c.db)).resolves.toStrictEqual([]);
	});

	it('refuses as a result without edit in the area of the kind, and logs nothing', async () => {
		const c = await setUpExportClub();
		const partner = await insertContact(c.db, { customerNumber: 'K-7', kind: 'partner' });
		await suppress(c.db, 'partner', 'nr:K-8');

		await expect(
			exportContact(c.db, c.memberKeeper, { by: 'contact', contactId: partner }, NOW),
		).resolves.toStrictEqual({ failure: 'forbidden', ok: false });
		await expect(
			exportContact(
				c.db,
				c.memberKeeper,
				{ by: 'key', email: null, kind: 'partner', number: 'K-8' },
				NOW,
			),
		).resolves.toStrictEqual({ failure: 'forbidden', ok: false });
		await expect(exportLogs(c.db)).resolves.toStrictEqual([]);
	});
});
