import { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';

import type { ContactKind } from '@/server/contacts/fields';
import { getImportState } from '@/server/contacts/import-state';
import type { PartnerInput } from '@/server/contacts/partner-form';
import { updatePartner } from '@/server/contacts/partners';
import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import { applyMigrations } from '@/server/db/apply-migrations';
import type { Db } from '@/server/db/client';
import { migrationsFolder } from '@/server/db/migrate';
// oxlint-disable-next-line import/no-namespace -- Drizzle needs the whole schema module
import * as schema from '@/server/db/schema';
import { contactBounces, contactOptOuts, contacts, contactSuppressions } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';

import {
	createOrphansTask,
	orphanedBounce,
	orphanedOptOut,
	orphanedSuppression,
	orphanMarksTask,
	orphansTask,
} from './orphans';
import { monthsBefore } from './retention-limits';
import type { RetentionContext } from './retention-step';
import { retentionContext } from './testing';

const NOW = new Date('2027-06-30T12:00:00Z');
const TODAY = '2027-06-30';
const LATER = new Date('2027-07-01T12:00:00Z');
const LATER_DAY = '2027-07-01';
/** Orphaned for 13 months at `NOW`: past the period of 12. */
const DUE = monthsBefore(NOW, 13);
/** Orphaned for 11 months at `NOW`: within the period of 12. */
const RECENT = monthsBefore(NOW, 11);

/** Where the entries of a test hang: a kind, a key, the area of an opt-out and a marked address. */
interface Owner {
	readonly kind: ContactKind;
	readonly key: string;
	readonly areaId: string;
	readonly email: string;
}

/**
 * The context of a run at `NOW`, or at another time with its club day.
 *
 * @param db The database.
 * @param options The clock and club day, the deadline and the recorder.
 * @returns The context.
 */
function context(
	db: Db,
	options: Readonly<{
		now?: Date;
		today?: string;
		deadline?: number;
		record?: (count: number) => void;
	}> = {},
): RetentionContext {
	return retentionContext(db, { now: NOW, today: TODAY, ...options });
}

/**
 * Gives a key a suppression, an opt-out of an area and a bounce mark.
 *
 * @param db The database.
 * @param owner The kind, key, area and marked address.
 * @param orphanedSince Since when they are orphaned; null when not marked.
 */
async function addEntries(db: Db, owner: Owner, orphanedSince: Date | null): Promise<void> {
	const { areaId, email, key: contactKey, kind } = owner;
	await db.insert(contactSuppressions).values({ contactKey, kind, orphanedSince });
	await db
		.insert(contactOptOuts)
		.values({ areaId, contactKey, kind, orphanedSince, scope: 'area' });
	await db
		.insert(contactBounces)
		.values({ contactKey, email, kind, orphanedSince, source: 'graph' });
}

/**
 * The `orphaned_since` of every entry, keyed by the table, kind and key (and the address of a
 * mark).
 *
 * @param db The database.
 * @returns The times, sorted by key.
 */
async function orphanTimes(db: Db): Promise<Record<string, Date | null>> {
	const suppressions = await db.select().from(contactSuppressions);
	const optOuts = await db.select().from(contactOptOuts);
	const bounces = await db.select().from(contactBounces);
	const entries: [string, Date | null][] = [
		...suppressions.map((row): [string, Date | null] => [
			`suppression ${row.kind} ${row.contactKey}`,
			row.orphanedSince,
		]),
		...optOuts.map((row): [string, Date | null] => [
			`optOut ${row.kind} ${row.contactKey}`,
			row.orphanedSince,
		]),
		...bounces.map((row): [string, Date | null] => [
			`bounce ${row.kind} ${row.contactKey} ${row.email}`,
			row.orphanedSince,
		]),
	];
	return Object.fromEntries(entries.toSorted(([a], [b]) => a.localeCompare(b)));
}

/**
 * The entries of each table, as `kind key` (and the address of a mark), sorted.
 *
 * @param db The database.
 * @returns The keys per table.
 */
async function entryKeys(
	db: Db,
): Promise<Record<'bounces' | 'optOuts' | 'suppressions', string[]>> {
	const suppressions = await db.select().from(contactSuppressions);
	const optOuts = await db.select().from(contactOptOuts);
	const bounces = await db.select().from(contactBounces);
	return {
		bounces: bounces.map((row) => `${row.kind} ${row.contactKey} ${row.email}`).toSorted(),
		optOuts: optOuts.map((row) => `${row.kind} ${row.contactKey}`).toSorted(),
		suppressions: suppressions.map((row) => `${row.kind} ${row.contactKey}`).toSorted(),
	};
}

/**
 * The stock versions of both kinds.
 *
 * @param db The database.
 * @returns Member and partner version.
 */
async function stockVersions(db: Db): Promise<{ member: number; partner: number }> {
	const member = await getImportState(db, 'member');
	const partner = await getImportState(db, 'partner');
	return { member: member.stockVersion, partner: partner.stockVersion };
}

describe('the orphan marks retention task', () => {
	it('marks the entries of a deleted member with the time of the run and keeps it on later runs', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const memberId = await insertContact(db, {
			email: 'anna@example.org',
			kind: 'member',
			memberNumber: '4711',
		});
		const owner = {
			areaId: membersAreaId,
			email: 'anna@example.org',
			key: 'nr:4711',
			kind: 'member',
		} as const;
		await addEntries(db, owner, null);
		const recorded: number[] = [];
		const record = (count: number): void => {
			recorded.push(count);
		};

		await expect(orphanMarksTask.run(context(db, { record }))).resolves.toStrictEqual({
			done: true,
		});
		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': null,
			'optOut member nr:4711': null,
			'suppression member nr:4711': null,
		});

		await db.delete(contacts).where(eq(contacts.id, memberId));
		await orphanMarksTask.run(context(db, { record }));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': NOW,
			'optOut member nr:4711': NOW,
			'suppression member nr:4711': NOW,
		});

		await orphanMarksTask.run(context(db, { now: LATER, record, today: LATER_DAY }));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': NOW,
			'optOut member nr:4711': NOW,
			'suppression member nr:4711': NOW,
		});
		// Marking deletes nothing, so it never counts.
		expect(recorded).toStrictEqual([]);
	});

	it('clears the mark when the member comes back', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const owner = {
			areaId: membersAreaId,
			email: 'anna@example.org',
			key: 'nr:4711',
			kind: 'member',
		} as const;
		await addEntries(db, owner, null);
		await orphanMarksTask.run(context(db));
		await insertContact(db, { email: 'anna@example.org', kind: 'member', memberNumber: '4711' });

		await orphanMarksTask.run(context(db, { now: LATER, today: LATER_DAY }));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': null,
			'optOut member nr:4711': null,
			'suppression member nr:4711': null,
		});
	});

	it('marks a mark whose address the partner no longer has, and clears it when an address is the marked one again', async () => {
		const db = await createTestDb();
		const partnerId = await insertContact(db, {
			customerNumber: '100009',
			email: 'alt@example.org',
			kind: 'partner',
		});
		await db.insert(contactSuppressions).values({ contactKey: 'nr:100009', kind: 'partner' });
		await db.insert(contactBounces).values({
			contactKey: 'nr:100009',
			email: 'alt@example.org',
			kind: 'partner',
			source: 'resend',
		});
		const setAddresses = async (email: string, invoiceEmail: string | null): Promise<void> => {
			await db.update(contacts).set({ email, invoiceEmail }).where(eq(contacts.id, partnerId));
		};

		await setAddresses('neu@example.org', null);
		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce partner nr:100009 alt@example.org': NOW,
			'suppression partner nr:100009': null,
		});

		await setAddresses('neu@example.org', 'alt@example.org');
		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce partner nr:100009 alt@example.org': null,
			'suppression partner nr:100009': null,
		});

		await setAddresses('neu@example.org', null);
		await orphanMarksTask.run(context(db));
		await setAddresses('alt@example.org', null);
		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce partner nr:100009 alt@example.org': null,
			'suppression partner nr:100009': null,
		});
	});

	it('matches the kind: a partner with the key of a member does not keep the member entries', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		await insertContact(db, { customerNumber: '4711', email: 'anna@example.org', kind: 'partner' });
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'anna@example.org', key: 'nr:4711', kind: 'member' },
			null,
		);

		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': NOW,
			'optOut member nr:4711': NOW,
			'suppression member nr:4711': NOW,
		});
	});

	it('changes nothing once the deadline has passed', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'anna@example.org', key: 'nr:4711', kind: 'member' },
			null,
		);

		const late = context(db, { deadline: NOW.getTime() });

		await expect(orphanMarksTask.run(late)).resolves.toStrictEqual({ done: false });
		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': null,
			'optOut member nr:4711': null,
			'suppression member nr:4711': null,
		});
	});

	it('leaves the column empty on rows from before the migration; the first run marks them with its time', async () => {
		const client = new PGlite();
		onTestFinished(async () => {
			await client.close();
		});
		const db: Db = drizzle(client, { schema });
		const migrations = readMigrationFiles({ migrationsFolder });
		const added = migrations.findIndex((migration) =>
			migration.sql.some((statement) => statement.includes('"orphaned_since"')),
		);

		expect(added).toBeGreaterThan(0);

		await applyMigrations(db, migrations.slice(0, added));
		await client.exec(`
			insert into areas (id, name) values ('00000000-0000-4000-8000-000000000001', 'Mitglieder');
			insert into contact_suppressions (kind, contact_key) values ('member', 'nr:4711');
			insert into contact_opt_outs (kind, contact_key, scope, area_id)
				values ('member', 'nr:4711', 'area', '00000000-0000-4000-8000-000000000001');
			insert into contact_bounces (kind, contact_key, email, source)
				values ('member', 'nr:4711', 'anna@example.org', 'graph');
		`);
		await applyMigrations(db, migrations);

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': null,
			'optOut member nr:4711': null,
			'suppression member nr:4711': null,
		});

		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce member nr:4711 anna@example.org': NOW,
			'optOut member nr:4711': NOW,
			'suppression member nr:4711': NOW,
		});
	});
});

describe('the orphans retention task', () => {
	it('deletes what is orphaned longer than the period and bumps the stock version of the kind', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const entry = (key: string): Owner => ({
			areaId: membersAreaId,
			email: 'anna@example.org',
			key,
			kind: 'member',
		});
		await addEntries(db, entry('nr:1'), DUE);
		await addEntries(db, entry('nr:2'), RECENT);
		await addEntries(db, entry('nr:3'), DUE);
		await addEntries(db, entry('nr:4'), null);
		// The member of nr:3 came back after the mark; the marks task has not cleared it yet.
		await insertContact(db, { email: 'anna@example.org', kind: 'member', memberNumber: '3' });
		const before = await stockVersions(db);
		const recorded: number[] = [];

		await expect(
			createOrphansTask(10).run(
				context(db, {
					record: (count) => {
						recorded.push(count);
					},
				}),
			),
		).resolves.toStrictEqual({ done: true });

		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: [
				'member nr:2 anna@example.org',
				'member nr:3 anna@example.org',
				'member nr:4 anna@example.org',
			],
			optOuts: ['member nr:2', 'member nr:3', 'member nr:4'],
			suppressions: ['member nr:2', 'member nr:3', 'member nr:4'],
		});
		expect(recorded.reduce((sum, count) => sum + count, 0)).toBe(3);

		const after = await stockVersions(db);

		expect(after.member).toBeGreaterThan(before.member);
		expect(after.partner).toBe(before.partner);
	});

	it('deletes a due mark at an address the partner no longer has, keeps what its key still holds, and matches the kind', async () => {
		const db = await createTestDb();
		const { membersAreaId, partnersAreaId } = await setUpClub(db);
		await addEntries(
			db,
			{ areaId: partnersAreaId, email: 'alt@example.org', key: 'nr:100009', kind: 'partner' },
			DUE,
		);
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'alt@example.org', key: 'nr:100009', kind: 'member' },
			DUE,
		);
		// A partner with the key, but at another address: the suppression and the opt-out are back,
		// the mark is not.
		await insertContact(db, {
			customerNumber: '100009',
			email: 'neu@example.org',
			kind: 'partner',
		});

		await orphansTask.run(context(db));

		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: [],
			optOuts: ['partner nr:100009'],
			suppressions: ['partner nr:100009'],
		});
	});

	it('deletes nothing and keeps the stock version when nothing is due', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'anna@example.org', key: 'nr:1', kind: 'member' },
			RECENT,
		);
		const before = await stockVersions(db);
		const recorded: number[] = [];

		await expect(
			orphansTask.run(
				context(db, {
					record: (count) => {
						recorded.push(count);
					},
				}),
			),
		).resolves.toStrictEqual({ done: true });
		await expect(stockVersions(db)).resolves.toStrictEqual(before);
		expect(recorded.filter((count) => count > 0)).toStrictEqual([]);
	});

	it('works in chunks, one transaction each, until nothing due is left', async () => {
		const db = await createTestDb();
		await db.insert(contactSuppressions).values(
			Array.from({ length: 5 }, (_unused, index) => ({
				contactKey: `nr:${index + 1}`,
				kind: 'member' as const,
				orphanedSince: DUE,
			})),
		);
		const recorded: number[] = [];

		await expect(
			createOrphansTask(2).run(
				context(db, {
					record: (count) => {
						recorded.push(count);
					},
				}),
			),
		).resolves.toStrictEqual({ done: true });
		expect(recorded.filter((count) => count > 0)).toStrictEqual([2, 2, 1]);
		await expect(db.select().from(contactSuppressions)).resolves.toStrictEqual([]);
		await expect(stockVersions(db)).resolves.toStrictEqual({ member: 3, partner: 0 });
	});

	it('stops at the deadline with done false', async () => {
		const db = await createTestDb();
		await db
			.insert(contactSuppressions)
			.values({ contactKey: 'nr:1', kind: 'member', orphanedSince: DUE });

		const late = context(db, { deadline: NOW.getTime() });

		await expect(createOrphansTask(2).run(late)).resolves.toStrictEqual({ done: false });
		await expect(db.select().from(contactSuppressions)).resolves.toHaveLength(1);
	});

	it('keeps the entries a key change brings back to a partner before the next mark', async () => {
		const db = await createTestDb();
		const { partnersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [partnersAreaId]: 'edit' });
		await addEntries(
			db,
			{
				areaId: partnersAreaId,
				email: 'presse@example.org',
				key: 'email:presse@example.org',
				kind: 'partner',
			},
			DUE,
		);
		const partnerId = await insertContact(db, { email: 'info@example.org', kind: 'partner' });
		const input: PartnerInput = {
			customerNumber: '',
			email: 'presse@example.org',
			firstName: '',
			gender: 'unspecified',
			invoiceEmail: '',
			lastName: '',
			organization: 'Stadtwerke',
			tags: [],
		};
		await updatePartner(db, editor, partnerId, input);

		await orphansTask.run(context(db));

		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: ['partner email:presse@example.org presse@example.org'],
			optOuts: ['partner email:presse@example.org'],
			suppressions: ['partner email:presse@example.org'],
		});

		await orphanMarksTask.run(context(db));

		await expect(orphanTimes(db)).resolves.toStrictEqual({
			'bounce partner email:presse@example.org presse@example.org': null,
			'optOut partner email:presse@example.org': null,
			'suppression partner email:presse@example.org': null,
		});
	});
});

describe('the orphan conditions', () => {
	it('select the orphaned rows of their tables', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		await insertContact(db, { email: 'anna@example.org', kind: 'member', memberNumber: '1' });
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'anna@example.org', key: 'nr:1', kind: 'member' },
			null,
		);
		await addEntries(
			db,
			{ areaId: membersAreaId, email: 'ben@example.org', key: 'nr:2', kind: 'member' },
			null,
		);
		await db.insert(contactBounces).values({
			contactKey: 'nr:1',
			email: 'alt@example.org',
			kind: 'member',
			source: 'graph',
		});

		const suppressions = await db
			.select({ key: contactSuppressions.contactKey })
			.from(contactSuppressions)
			.where(orphanedSuppression());
		const optOuts = await db
			.select({ key: contactOptOuts.contactKey })
			.from(contactOptOuts)
			.where(and(eq(contactOptOuts.kind, 'member'), orphanedOptOut()));
		const bounces = await db
			.select({ email: contactBounces.email, key: contactBounces.contactKey })
			.from(contactBounces)
			.where(orphanedBounce());

		expect(suppressions).toStrictEqual([{ key: 'nr:2' }]);
		expect(optOuts).toStrictEqual([{ key: 'nr:2' }]);
		expect(bounces.map(({ email, key }) => `${key} ${email}`).toSorted()).toStrictEqual([
			'nr:1 alt@example.org',
			'nr:2 ben@example.org',
		]);
	});
});
