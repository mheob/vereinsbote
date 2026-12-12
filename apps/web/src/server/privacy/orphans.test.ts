import { PGlite } from '@electric-sql/pglite';
import { and, asc, eq } from 'drizzle-orm';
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
import {
	auditLog,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	privacySettings,
} from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { insertOccasion } from '@/server/occasions/testing';

import type { OrphanRef } from './orphans';
import {
	createOrphansTask,
	deleteOrphans,
	listOrphans,
	orphanCount,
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

/** When the entries of the view tests were made. */
const CREATED = new Date('2026-05-02T08:00:00Z');
/** When the daily run marked them: 00:30 the next day in the club's zone. */
const MARKED = new Date('2026-07-14T22:30:00Z');

type OrphanLog = Pick<typeof auditLog.$inferSelect, 'actorUserId' | 'details' | 'target'>;

/** The admin of `setUpClub`, who edits „Mitglieder“. */
type Admin = Awaited<ReturnType<typeof setUpClub>>['admin'];

/** The order of the entry types in the log rows of a test. */
const ENTRY_ORDER = ['suppression', 'areaOptOut', 'occasionOptOut', 'bounce'];

/**
 * The entries `contact.orphan_deleted` of the log, in the order of their entry type.
 *
 * @param db The database.
 * @returns The actor, the details and the target of each.
 */
async function orphanLogs(db: Db): Promise<OrphanLog[]> {
	const rows = await db
		.select({
			actorUserId: auditLog.actorUserId,
			details: auditLog.details,
			target: auditLog.target,
		})
		.from(auditLog)
		.where(eq(auditLog.action, 'contact.orphan_deleted'))
		.orderBy(asc(auditLog.id));
	const rank = (row: OrphanLog): number => {
		const { details } = row;
		const entry =
			typeof details === 'object' && details !== null && 'entry' in details ? details.entry : '';
		return ENTRY_ORDER.indexOf(String(entry));
	};
	return rows.toSorted((a, b) => rank(a) - rank(b));
}

/**
 * The statements that lock the import state or delete entries, in their order.
 *
 * @param statements The SQL of every statement.
 * @returns `lock` or `delete` per such statement.
 */
function locksAndDeletes(statements: readonly string[]): ('delete' | 'lock')[] {
	return statements.flatMap((query): ('delete' | 'lock')[] => {
		if (/from "import_state" .*for update/u.test(query)) return ['lock'];
		return query.startsWith('delete from "contact_') ? ['delete'] : [];
	});
}

/**
 * Gives the member key `nr:4711` (no member has it) a suppression, an opt-out of the members area,
 * an opt-out of an occasion and a bounce mark, all made at `CREATED`.
 *
 * @param db The database.
 * @param club The admin and the members area.
 * @param orphanedSince Since when the suppression is orphaned; the others are not marked.
 * @returns The refs of the four entries and the ids of the area and the occasion.
 */
async function addMemberOrphans(
	db: Db,
	club: Readonly<{ admin: Admin; membersAreaId: string }>,
	orphanedSince: Date | null,
): Promise<{ refs: OrphanRef[]; areaId: string; occasionId: string }> {
	const { admin, membersAreaId: areaId } = club;
	const occasionId = await insertOccasion(db, admin, areaId, 'Sommerfest');
	const contactKey = 'nr:4711';
	const kind = 'member';
	await db
		.insert(contactSuppressions)
		.values({ contactKey, createdAt: CREATED, kind, orphanedSince });
	const [areaOptOut, occasionOptOut] = await db
		.insert(contactOptOuts)
		.values([
			{ areaId, contactKey, createdAt: CREATED, kind, scope: 'area' },
			{ contactKey, createdAt: CREATED, kind, occasionId, scope: 'occasion' },
		])
		.returning({ id: contactOptOuts.id });
	if (areaOptOut === undefined || occasionOptOut === undefined) {
		throw new Error('The opt-outs were not stored.');
	}
	const email = 'anna@example.org';
	await db
		.insert(contactBounces)
		.values({ contactKey, createdAt: CREATED, email, kind, source: 'graph' });
	return {
		areaId,
		occasionId,
		refs: [
			{ contactKey, type: 'suppression' },
			{ id: areaOptOut.id, type: 'optOut' },
			{ id: occasionOptOut.id, type: 'optOut' },
			{ contactKey, email, type: 'bounce' },
		],
	};
}

describe(listOrphans, () => {
	it('lists the orphaned entries of the kind, unmarked ones too, with the day they go', async () => {
		const db = await createTestDb();
		const { admin, membersAreaId } = await setUpClub(db);
		const { refs } = await addMemberOrphans(db, { admin, membersAreaId }, MARKED);
		await insertContact(db, { email: 'ben@example.org', kind: 'member', memberNumber: '1' });
		await db.insert(contactSuppressions).values([
			// Its member is in the stock.
			{ contactKey: 'nr:1', kind: 'member' },
			// The other kind.
			{ contactKey: 'nr:4711', kind: 'partner' },
		]);
		await db.insert(contactBounces).values([
			// Member 1 has another address now: this mark is orphaned, the member is not.
			{
				contactKey: 'nr:1',
				createdAt: CREATED,
				email: 'ben.alt@example.org',
				kind: 'member',
				orphanedSince: MARKED,
				source: 'resend',
			},
			{ contactKey: 'nr:1', email: 'ben@example.org', kind: 'member', source: 'resend' },
		]);
		const key = { type: 'number', value: '4711' } as const;
		const created = CREATED.toISOString();
		const marked = {
			createdAt: created,
			deletesOn: '2027-07-15',
			orphanedSince: MARKED.toISOString(),
		};
		const unmarked = { createdAt: created, deletesOn: null, orphanedSince: null };

		await expect(listOrphans(db, admin, 'member', 1)).resolves.toStrictEqual({
			page: 1,
			pageSize: 100,
			rows: [
				{
					...marked,
					entry: { email: 'ben.alt@example.org', type: 'bounce' },
					key: { type: 'number', value: '1' },
					ref: { contactKey: 'nr:1', email: 'ben.alt@example.org', type: 'bounce' },
				},
				{ ...marked, entry: { type: 'suppression' }, key, ref: refs[0] },
				{ ...unmarked, entry: { areaName: 'Mitglieder', type: 'areaOptOut' }, key, ref: refs[1] },
				{
					...unmarked,
					entry: { areaName: 'Mitglieder', occasionName: 'Sommerfest', type: 'occasionOptOut' },
					key,
					ref: refs[2],
				},
				{ ...unmarked, entry: { email: 'anna@example.org', type: 'bounce' }, key, ref: refs[3] },
			],
			total: 5,
		});
		await expect(orphanCount(db, admin, 'member')).resolves.toBe(5);

		// The day follows the period.
		await db.insert(privacySettings).values({ orphanMonths: 3 });
		const { rows } = await listOrphans(db, admin, 'member', 1);

		expect(rows.map((row) => row.deletesOn)).toStrictEqual([
			'2026-10-15',
			'2026-10-15',
			null,
			null,
			null,
		]);
	});

	it('names a partner without number by its address', async () => {
		const db = await createTestDb();
		const { partnersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [partnersAreaId]: 'edit' });
		const contactKey = 'email:presse@example.org';
		await db
			.insert(contactSuppressions)
			.values({ contactKey, createdAt: CREATED, kind: 'partner' });

		await expect(listOrphans(db, editor, 'partner', 1)).resolves.toStrictEqual({
			page: 1,
			pageSize: 100,
			rows: [
				{
					createdAt: CREATED.toISOString(),
					deletesOn: null,
					entry: { type: 'suppression' },
					key: { type: 'email', value: 'presse@example.org' },
					orphanedSince: null,
					ref: { contactKey, type: 'suppression' },
				},
			],
			total: 1,
		});
	});

	it('pages by 100 entries, member numbers in numeric order', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		await db.insert(contactSuppressions).values(
			Array.from({ length: 101 }, (_unused, index) => ({
				contactKey: `nr:${101 - index}`,
				kind: 'member' as const,
			})),
		);

		const first = await listOrphans(db, admin, 'member', 1);
		const second = await listOrphans(db, admin, 'member', 2);

		expect(first.total).toBe(101);
		expect(first.rows.map((row) => row.key.value)).toStrictEqual(
			Array.from({ length: 100 }, (_unused, index) => String(index + 1)),
		);
		expect(second).toMatchObject({ page: 2, total: 101 });
		expect(second.rows.map((row) => row.key.value)).toStrictEqual(['101']);
	});

	it('refuses users without edit in the area of the kind, admins too', async () => {
		const db = await createTestDb();
		const { membersAreaId, partnersAreaId } = await setUpClub(db);
		await db.insert(contactSuppressions).values({ contactKey: 'nr:1', kind: 'member' });
		const reader = await userWith(db, { [membersAreaId]: 'read' });
		const partnerEditor = await userWith(db, { [partnersAreaId]: 'edit' });
		const admin = await userWith(db, {}, { isAdmin: true });
		const ref: OrphanRef = { contactKey: 'nr:1', type: 'suppression' };

		for (const user of [reader, partnerEditor, admin]) {
			// oxlint-disable-next-line no-await-in-loop -- one user after another
			await expect(listOrphans(db, user, 'member', 1)).rejects.toHaveProperty(
				'name',
				'ForbiddenError',
			);
			// oxlint-disable-next-line no-await-in-loop -- see above
			await expect(orphanCount(db, user, 'member')).resolves.toBeNull();
			// oxlint-disable-next-line no-await-in-loop -- see above
			await expect(deleteOrphans(db, user, 'member', [ref])).rejects.toHaveProperty(
				'name',
				'ForbiddenError',
			);
		}

		await expect(orphanCount(db, partnerEditor, 'partner')).resolves.toBe(0);
		await expect(entryKeys(db)).resolves.toMatchObject({ suppressions: ['member nr:1'] });
	});
});

describe(deleteOrphans, () => {
	it('deletes under the import-state lock and bumps the stock version once', async () => {
		const statements: string[] = [];
		const db = await createTestDb({
			logQuery: (query) => {
				statements.push(query);
			},
		});
		const { admin, membersAreaId } = await setUpClub(db);
		const { refs } = await addMemberOrphans(db, { admin, membersAreaId }, MARKED);
		await db.insert(contactSuppressions).values({ contactKey: 'nr:4712', kind: 'member' });
		const before = await stockVersions(db);
		statements.length = 0;

		await expect(deleteOrphans(db, admin, 'member', refs)).resolves.toBe(4);
		// The lock of the kind first, then one delete per table.
		expect(locksAndDeletes(statements)).toStrictEqual(['lock', 'delete', 'delete', 'delete']);
		await expect(stockVersions(db)).resolves.toStrictEqual({
			member: before.member + 1,
			partner: before.partner,
		});
		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: [],
			optOuts: [],
			suppressions: ['member nr:4712'],
		});
	});

	it('logs each deleted entry by its number, with its area or occasion and no address', async () => {
		const db = await createTestDb();
		const { admin, membersAreaId } = await setUpClub(db);
		const { areaId, occasionId, refs } = await addMemberOrphans(
			db,
			{ admin, membersAreaId },
			MARKED,
		);

		await deleteOrphans(db, admin, 'member', refs);

		const logs = await orphanLogs(db);
		const logged = { actorUserId: admin.userId, target: 'member:4711' };

		expect(logs).toStrictEqual([
			{ ...logged, details: { entry: 'suppression' } },
			{ ...logged, details: { areaId, entry: 'areaOptOut' } },
			{ ...logged, details: { entry: 'occasionOptOut', occasionId } },
			{ ...logged, details: { entry: 'bounce' } },
		]);
		expect(JSON.stringify(logs)).not.toContain('@');
	});

	it('logs the entries of a key with an address without a target', async () => {
		const db = await createTestDb();
		const { partnersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [partnersAreaId]: 'edit' });
		const contactKey = 'email:presse@example.org';
		await db.insert(contactSuppressions).values({ contactKey, kind: 'partner' });
		await db
			.insert(contactBounces)
			.values({ contactKey, email: 'presse@example.org', kind: 'partner', source: 'resend' });

		await expect(
			deleteOrphans(db, editor, 'partner', [
				{ contactKey, type: 'suppression' },
				{ contactKey, email: 'presse@example.org', type: 'bounce' },
			]),
		).resolves.toBe(2);
		await expect(orphanLogs(db)).resolves.toStrictEqual([
			{ actorUserId: editor.userId, details: { entry: 'suppression' }, target: null },
			{ actorUserId: editor.userId, details: { entry: 'bounce' }, target: null },
		]);
	});

	it('deletes nothing whose contact came back or that belongs to the other kind', async () => {
		const db = await createTestDb();
		const { admin, membersAreaId } = await setUpClub(db);
		const { refs } = await addMemberOrphans(db, { admin, membersAreaId }, MARKED);
		await db.insert(contactSuppressions).values({ contactKey: 'nr:9', kind: 'partner' });
		// The member is back, with the marked address, after the page was shown.
		await insertContact(db, { email: 'anna@example.org', kind: 'member', memberNumber: '4711' });
		const before = await stockVersions(db);

		await expect(
			deleteOrphans(db, admin, 'member', [...refs, { contactKey: 'nr:9', type: 'suppression' }]),
		).resolves.toBe(0);
		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: ['member nr:4711 anna@example.org'],
			optOuts: ['member nr:4711', 'member nr:4711'],
			suppressions: ['member nr:4711', 'partner nr:9'],
		});
		await expect(stockVersions(db)).resolves.toStrictEqual(before);
		await expect(orphanLogs(db)).resolves.toStrictEqual([]);
	});

	it('keeps an orphaned entry of the other kind that is named by an id or a key and address', async () => {
		const db = await createTestDb();
		const { membersAreaId, partnersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [membersAreaId]: 'edit' });
		const partnerOptOuts = await db
			.insert(contactOptOuts)
			.values({ areaId: partnersAreaId, contactKey: 'nr:9', kind: 'partner', scope: 'area' })
			.returning({ id: contactOptOuts.id });
		await db
			.insert(contactBounces)
			.values({ contactKey: 'nr:9', email: 'info@example.org', kind: 'partner', source: 'graph' });
		// A member holds the key at the marked address, so this mark is not orphaned.
		await insertContact(db, { email: 'anna@example.org', kind: 'member', memberNumber: '4711' });
		await db.insert(contactBounces).values({
			contactKey: 'nr:4711',
			email: 'anna@example.org',
			kind: 'member',
			source: 'graph',
		});
		const before = await stockVersions(db);

		await expect(
			deleteOrphans(db, editor, 'member', [
				...partnerOptOuts.map(({ id }) => ({ id, type: 'optOut' as const })),
				{ contactKey: 'nr:9', email: 'info@example.org', type: 'bounce' },
				{ contactKey: 'nr:4711', email: 'anna@example.org', type: 'bounce' },
			]),
		).resolves.toBe(0);
		await expect(entryKeys(db)).resolves.toStrictEqual({
			bounces: ['member nr:4711 anna@example.org', 'partner nr:9 info@example.org'],
			optOuts: ['partner nr:9'],
			suppressions: [],
		});
		await expect(stockVersions(db)).resolves.toStrictEqual(before);
		await expect(orphanLogs(db)).resolves.toStrictEqual([]);
	});

	it('takes at most 100 refs', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		await db.insert(contactSuppressions).values({ contactKey: 'nr:1', kind: 'member' });
		const ref: OrphanRef = { contactKey: 'nr:1', type: 'suppression' };

		await expect(
			deleteOrphans(
				db,
				admin,
				'member',
				Array.from({ length: 101 }, () => ref),
			),
		).rejects.toThrow(RangeError);
		await expect(entryKeys(db)).resolves.toMatchObject({ suppressions: ['member nr:1'] });
	});
});
