/*
 * Orphaned suppressions, opt-outs and bounce marks (design 8.1 and 8.2, plan decision 6). They hang
 * on a kind and a contact key, not on the contact, so they stay when the contact leaves the stock
 * and apply again when it comes back. One that no contact has any more is orphaned: the first task
 * of the daily retention run (`orphanMarks`) records since when, the last one (`orphans`) deletes
 * what has been orphaned longer than the period, under the import-state lock of its kind and only
 * if it is still orphaned then, so a contact that came back in between keeps it. The page
 * „Verwaiste Einträge“ (design 8.3) lists them live and deletes them by hand, under the same lock
 * and with the same check.
 */
import { and, count, eq, inArray, lt, or, type SQL, sql } from 'drizzle-orm';
import { alias, type AnyPgColumn, unionAll } from 'drizzle-orm/pg-core';

import { writeAudit } from '@/server/audit/audit';
import { assertCanManage, loadContactAccess } from '@/server/contacts/access';
import { todayInClubZone } from '@/server/contacts/calendar';
import { CONTACT_KINDS, type ContactKind } from '@/server/contacts/fields';
import { bumpStockVersion, lockImportState } from '@/server/contacts/import-state';
import { auditTargetsOfKeys } from '@/server/contacts/suppressions';
import type { Db } from '@/server/db/client';
import {
	areas,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	occasions,
} from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';

import { MAX_ORPHAN_REFS, type OrphanRef, ORPHANS_PAGE_SIZE } from './orphan-request';
import { monthsBefore } from './retention-limits';
import type { RetentionTask } from './retention-step';
import { getRetentionMonths } from './settings';

/**
 * Rows per table and transaction of the `orphans` task. The transaction holds the import-state
 * lock of the kind, so it stays short: an import or an edit of that kind waits for it.
 */
const ORPHANS_BATCH_SIZE = 200;

/**
 * No contact of the suppression's kind has its key. A condition on `contact_suppressions`.
 *
 * @returns The condition.
 */
function orphanedSuppression(): SQL {
	return sql`not exists (select 1 from ${contacts} where ${contacts.kind} = ${contactSuppressions.kind} and ${contacts.contactKey} = ${contactSuppressions.contactKey})`;
}

/**
 * No contact of the opt-out's kind has its key. A condition on `contact_opt_outs`.
 *
 * @returns The condition.
 */
function orphanedOptOut(): SQL {
	return sql`not exists (select 1 from ${contacts} where ${contacts.kind} = ${contactOptOuts.kind} and ${contacts.contactKey} = ${contactOptOuts.contactKey})`;
}

/**
 * No contact of the mark's kind and key has the marked address, neither as its address nor as its
 * invoice address: then the mark applies to no one (`isEmailInvalid`). A condition on
 * `contact_bounces`; the addresses are stored normalized on both sides.
 *
 * @returns The condition.
 */
function orphanedBounce(): SQL {
	return sql`not exists (select 1 from ${contacts} where ${contacts.kind} = ${contactBounces.kind} and ${contacts.contactKey} = ${contactBounces.contactKey} and (${contacts.email} = ${contactBounces.email} or ${contacts.invoiceEmail} = ${contactBounces.email}))`;
}

/** A table of entries that hang on a contact key. */
interface OrphanTable {
	readonly table: typeof contactBounces | typeof contactOptOuts | typeof contactSuppressions;
	/** When a row is orphaned. */
	readonly orphaned: () => SQL;
	/** The columns that identify a row among those of one kind. */
	readonly rowKey: readonly AnyPgColumn[];
}

const ORPHAN_TABLES: readonly OrphanTable[] = [
	{
		orphaned: orphanedSuppression,
		rowKey: [contactSuppressions.contactKey],
		table: contactSuppressions,
	},
	{ orphaned: orphanedOptOut, rowKey: [contactOptOuts.id], table: contactOptOuts },
	{
		orphaned: orphanedBounce,
		rowKey: [contactBounces.contactKey, contactBounces.email],
		table: contactBounces,
	},
];

/**
 * Sets `orphaned_since` to now on the rows of a table that became orphaned and clears it on those
 * whose contact is back, in one statement. A row that stays orphaned keeps its time, so its period
 * runs from the first run that saw it.
 *
 * @param db The database.
 * @param entries The table.
 * @param now The time of the run.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's tables are builder objects; they are only read
async function markTable(db: Db, entries: OrphanTable, now: Date): Promise<void> {
	const { orphaned, table } = entries;
	await db
		.update(table)
		.set({
			orphanedSince: sql`case when ${table.orphanedSince} is null then ${now.toISOString()}::timestamptz end`,
		})
		.where(sql`(${table.orphanedSince} is null) = (${orphaned()})`);
}

/**
 * The task that records since when an entry is orphaned. It changes only when an entry may be
 * deleted, not who gets mail, so it takes no import-state lock (plan decision 6); it deletes
 * nothing and so never counts.
 */
const orphanMarksTask: RetentionTask = {
	name: 'orphanMarks',
	async run(ctx) {
		const now = ctx.now();
		for (const entries of ORPHAN_TABLES) {
			if (ctx.now().getTime() >= ctx.deadline) return { done: false };
			// oxlint-disable-next-line no-await-in-loop -- one table after another
			await markTable(ctx.db, entries, now);
		}
		return { done: true };
	},
};

/** Which rows of a table a chunk deletes. */
interface DueRows {
	readonly kind: ContactKind;
	/** The rows orphaned before it are due. */
	readonly cutoff: Date;
	readonly limit: number;
}

/**
 * Deletes a chunk of the rows of a kind that are orphaned since before the cutoff and still are.
 *
 * @param tx The transaction, which holds the import-state lock of the kind.
 * @param entries The table.
 * @param due The kind, the cutoff and the most rows to delete.
 * @returns How many rows it deleted.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see markTable
async function deleteDueRows(tx: Db, entries: OrphanTable, due: DueRows): Promise<number> {
	const { orphaned, rowKey, table } = entries;
	const isDue = and(eq(table.kind, due.kind), lt(table.orphanedSince, due.cutoff), orphaned());
	const key = sql.join([...rowKey], sql`, `);
	const rows = await tx
		.delete(table)
		.where(
			and(sql`(${key}) in (select ${key} from ${table} where ${isDue} limit ${due.limit})`, isDue),
		)
		.returning({ kind: table.kind });
	return rows.length;
}

/**
 * Deletes a chunk of each table for one kind in one transaction. The import-state lock comes
 * first: an import or an edit that brings a contact back holds it until it commits, and the
 * conditions, checked after the lock, see that contact. A deletion counts as a change of the stock.
 *
 * @param db The database.
 * @param due The kind, the cutoff and the most rows to delete per table.
 * @returns How many rows it deleted, and whether a table filled its chunk (more may be due).
 */
async function deleteDueChunk(
	db: Db,
	due: DueRows,
): Promise<Readonly<{ deleted: number; full: boolean }>> {
	return db.transaction(async (tx) => {
		await lockImportState(tx, due.kind);
		let deleted = 0;
		let full = false;
		for (const entries of ORPHAN_TABLES) {
			// oxlint-disable-next-line no-await-in-loop -- a transaction runs one statement at a time
			const removed = await deleteDueRows(tx, entries, due);
			deleted += removed;
			full ||= removed >= due.limit;
		}
		if (deleted > 0) await bumpStockVersion(tx, due.kind);
		return { deleted, full };
	});
}

/**
 * Builds the task that deletes the entries orphaned longer than the period, kind by kind, in
 * chunks of one transaction each.
 *
 * @param batchSize Rows per table and chunk; tests make it small.
 * @returns The `orphans` retention task.
 */
function createOrphansTask(batchSize: number = ORPHANS_BATCH_SIZE): RetentionTask {
	return {
		name: 'orphans',
		async run(ctx) {
			const cutoff = monthsBefore(ctx.now(), ctx.months.orphanMonths);
			for (const kind of CONTACT_KINDS) {
				for (;;) {
					if (ctx.now().getTime() >= ctx.deadline) return { done: false };
					// oxlint-disable-next-line no-await-in-loop -- one chunk after another
					const { deleted, full } = await deleteDueChunk(ctx.db, {
						cutoff,
						kind,
						limit: batchSize,
					});
					ctx.recordDeleted(deleted);
					if (!full) break;
				}
			}
			return { done: true };
		},
	};
}

const orphansTask = createOrphansTask();

/** The types of the entries, in the order the view lists them for one key; the index is the rank. */
const ENTRY_TYPES = ['suppression', 'areaOptOut', 'occasionOptOut', 'bounce'] as const;

type OrphanEntryType = (typeof ENTRY_TYPES)[number];

/** What an orphaned entry is, as the view names it. */
type OrphanEntry =
	| { readonly type: 'suppression' }
	| { readonly type: 'areaOptOut'; readonly areaName: string }
	| { readonly type: 'occasionOptOut'; readonly occasionName: string; readonly areaName: string }
	| { readonly type: 'bounce'; readonly email: string };

/** One row of the view. */
interface OrphanRow {
	readonly ref: OrphanRef;
	/** The number without `nr:`, or the address of an `email:` key (a partner without number). */
	readonly key: Readonly<{ type: 'number' | 'email'; value: string }>;
	readonly entry: OrphanEntry;
	readonly createdAt: string;
	/** Null while the daily run has not recorded it yet. */
	readonly orphanedSince: string | null;
	/** `YYYY-MM-DD`: the club day of `orphanedSince` plus `orphanMonths`; null while not recorded. */
	readonly deletesOn: string | null;
}

/** One page of the orphaned entries of a kind. */
interface OrphanPage {
	readonly rows: readonly OrphanRow[];
	readonly total: number;
	readonly page: number;
	readonly pageSize: typeof ORPHANS_PAGE_SIZE;
}

/** The area of the occasion of an opt-out, next to the area of an area opt-out. */
const occasionAreas = alias(areas, 'occasion_areas');

/**
 * A text column that a branch of the union does not have.
 *
 * @param name The column's name in the union.
 * @returns The aliased null.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Drizzle's aliased SQL type
function noText(name: string) {
	return sql<string | null>`null::text`.as(name);
}

/**
 * The orphaned entries of a kind as one union: suppressions, opt-outs and bounce marks with what
 * the view shows of them. The conditions are the live ones (`orphanedSuppression` and the others),
 * not `orphaned_since`: an entry is listed as soon as its contact is gone.
 *
 * @param db The database.
 * @param kind The kind.
 * @returns The union as a subquery named `orphans`.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Drizzle's subquery type
function orphanUnion(db: Db, kind: ContactKind) {
	const suppressions = db
		.select({
			areaName: noText('area_name'),
			contactKey: sql<string>`${contactSuppressions.contactKey}`.as('contact_key'),
			createdAt: sql`${contactSuppressions.createdAt}`
				.mapWith(contactSuppressions.createdAt)
				.as('created_at'),
			email: noText('email'),
			occasionName: noText('occasion_name'),
			optOutId: noText('opt_out_id'),
			orphanedSince: sql`${contactSuppressions.orphanedSince}`
				.mapWith(contactSuppressions.orphanedSince)
				.as('orphaned_since'),
			rank: sql<number>`0`.mapWith(Number).as('entry_rank'),
		})
		.from(contactSuppressions)
		.where(and(eq(contactSuppressions.kind, kind), orphanedSuppression()));
	const optOuts = db
		.select({
			areaName: sql<string | null>`coalesce(${areas.name}, ${occasionAreas.name})`.as('area_name'),
			contactKey: sql<string>`${contactOptOuts.contactKey}`.as('contact_key'),
			createdAt: sql`${contactOptOuts.createdAt}`
				.mapWith(contactOptOuts.createdAt)
				.as('created_at'),
			email: noText('email'),
			occasionName: sql<string | null>`${occasions.name}`.as('occasion_name'),
			optOutId: sql<string | null>`${contactOptOuts.id}::text`.as('opt_out_id'),
			orphanedSince: sql`${contactOptOuts.orphanedSince}`
				.mapWith(contactOptOuts.orphanedSince)
				.as('orphaned_since'),
			rank: sql<number>`case when ${contactOptOuts.scope} = 'area' then 1 else 2 end`
				.mapWith(Number)
				.as('entry_rank'),
		})
		.from(contactOptOuts)
		.leftJoin(areas, eq(areas.id, contactOptOuts.areaId))
		.leftJoin(occasions, eq(occasions.id, contactOptOuts.occasionId))
		.leftJoin(occasionAreas, eq(occasionAreas.id, occasions.areaId))
		.where(and(eq(contactOptOuts.kind, kind), orphanedOptOut()));
	const bounces = db
		.select({
			areaName: noText('area_name'),
			contactKey: sql<string>`${contactBounces.contactKey}`.as('contact_key'),
			createdAt: sql`${contactBounces.createdAt}`
				.mapWith(contactBounces.createdAt)
				.as('created_at'),
			email: sql<string | null>`${contactBounces.email}`.as('email'),
			occasionName: noText('occasion_name'),
			optOutId: noText('opt_out_id'),
			orphanedSince: sql`${contactBounces.orphanedSince}`
				.mapWith(contactBounces.orphanedSince)
				.as('orphaned_since'),
			rank: sql<number>`3`.mapWith(Number).as('entry_rank'),
		})
		.from(contactBounces)
		.where(and(eq(contactBounces.kind, kind), orphanedBounce()));
	return unionAll(suppressions, optOuts, bounces).as('orphans');
}

type OrphanUnionRow = Readonly<{
	areaName: string | null;
	contactKey: string;
	createdAt: Date;
	email: string | null;
	occasionName: string | null;
	optOutId: string | null;
	orphanedSince: Date | null;
	rank: number;
}>;

/**
 * A value the union fills for the rank of a row; it is never null there.
 *
 * @param value The value.
 * @returns The value.
 * @throws {Error} When it is null after all.
 */
function filled(value: string | null): string {
	if (value === null) throw new Error('An orphaned entry lacks a value of its type.');
	return value;
}

/** The start of the key of a contact with a member or customer number. */
const NUMBER_KEY_PREFIX = 'nr:';
/** The start of the key of a partner without customer number. */
const EMAIL_KEY_PREFIX = 'email:';

/**
 * The key as the view shows it: the number, or the address of a partner without number.
 *
 * @param contactKey The key.
 * @returns The kind of key and its value.
 * @throws {Error} For a key of another form (the generated column has none).
 */
function shownKey(contactKey: string): OrphanRow['key'] {
	if (contactKey.startsWith(NUMBER_KEY_PREFIX)) {
		return { type: 'number', value: contactKey.slice(NUMBER_KEY_PREFIX.length) };
	}
	if (contactKey.startsWith(EMAIL_KEY_PREFIX)) {
		return { type: 'email', value: contactKey.slice(EMAIL_KEY_PREFIX.length) };
	}
	throw new Error('A contact key has an unknown form.');
}

/**
 * The entry and its ref of an opt-out of the union.
 *
 * @param row The row.
 * @param type Whether it is an opt-out of an area or of an occasion.
 * @returns What the view shows and how a deletion names it.
 */
function optOutEntryOf(
	row: OrphanUnionRow,
	type: 'areaOptOut' | 'occasionOptOut',
): Pick<OrphanRow, 'entry' | 'ref'> {
	const ref = { id: filled(row.optOutId), type: 'optOut' } as const;
	const areaName = filled(row.areaName);
	return type === 'areaOptOut'
		? { entry: { areaName, type }, ref }
		: { entry: { areaName, occasionName: filled(row.occasionName), type }, ref };
}

/**
 * The entry and its ref of a row of the union.
 *
 * @param row The row.
 * @returns What the view shows and how a deletion names it.
 * @throws {Error} For a rank of no entry type.
 */
function entryOf(row: OrphanUnionRow): Pick<OrphanRow, 'entry' | 'ref'> {
	const type: OrphanEntryType | undefined = ENTRY_TYPES[row.rank];
	const { contactKey } = row;
	if (type === undefined) throw new Error('An orphaned entry has an unknown rank.');
	if (type === 'suppression') return { entry: { type }, ref: { contactKey, type } };
	if (type === 'bounce') {
		const email = filled(row.email);
		return { entry: { email, type }, ref: { contactKey, email, type } };
	}
	return optOutEntryOf(row, type);
}

/**
 * The day from which the daily run deletes an entry: the club day of the moment it was recorded
 * plus the period, the way the `orphans` task compares (`monthsBefore`, whole months in UTC).
 *
 * @param orphanedSince Since when the entry is orphaned.
 * @param orphanMonths The period.
 * @returns The day as `YYYY-MM-DD`.
 */
function deletionDay(orphanedSince: Date, orphanMonths: number): string {
	// Going back a negative number of months goes forward, with the same clamping of the day.
	return todayInClubZone(monthsBefore(orphanedSince, -orphanMonths));
}

/**
 * A row of the view.
 *
 * @param row The row of the union.
 * @param orphanMonths The period.
 * @returns The row.
 */
function rowOf(row: OrphanUnionRow, orphanMonths: number): OrphanRow {
	const { entry, ref } = entryOf(row);
	const { orphanedSince } = row;
	return {
		createdAt: row.createdAt.toISOString(),
		deletesOn: orphanedSince === null ? null : deletionDay(orphanedSince, orphanMonths),
		entry,
		key: shownKey(row.contactKey),
		orphanedSince: orphanedSince === null ? null : orphanedSince.toISOString(),
		ref,
	};
}

/**
 * Requires the right to see and delete the orphaned entries of a kind: `edit` in its area, the
 * right to keep its suppressions and opt-outs (`canManage`). The admin role gives nothing.
 *
 * @param db The database; never a transaction (`loadContactAccess` runs queries in parallel).
 * @param principal Who asks.
 * @param kind The kind.
 * @throws {ForbiddenError} Without the right.
 */
async function assertCanManageOrphans(
	db: Db,
	principal: Principal,
	kind: ContactKind,
): Promise<void> {
	assertCanManage(await loadContactAccess(db, principal), kind);
}

/**
 * One page of the orphaned entries of a kind, live: what no contact of the kind has any more,
 * whether the daily run has recorded it or not. Sorted by key (numbers in numeric order before
 * addresses), then suppression, opt-outs of areas, of occasions and bounce marks.
 *
 * @param db The database.
 * @param principal Who asks; needs `edit` in the area of the kind.
 * @param kind The kind.
 * @param page The page, from 1.
 * @returns The page with the number of all entries.
 * @throws {ForbiddenError} Without the right.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function listOrphans(
	db: Db,
	principal: Principal,
	kind: ContactKind,
	page: number,
): Promise<OrphanPage> {
	await assertCanManageOrphans(db, principal, kind);
	const { orphanMonths } = await getRetentionMonths(db);
	const all = orphanUnion(db, kind);
	const isNumber = sql`left(${all.contactKey}, ${NUMBER_KEY_PREFIX.length}) = ${NUMBER_KEY_PREFIX}`;
	const found = await db
		.select()
		.from(all)
		.orderBy(
			sql`case when ${isNumber} then 0 else 1 end`,
			sql`case when ${isNumber} then length(${all.contactKey}) end`,
			all.contactKey,
			all.rank,
			all.areaName,
			all.occasionName,
			all.email,
			all.optOutId,
		)
		.limit(ORPHANS_PAGE_SIZE)
		.offset((page - 1) * ORPHANS_PAGE_SIZE);
	const [counted] = await db.select({ total: count() }).from(all);
	return {
		page,
		pageSize: ORPHANS_PAGE_SIZE,
		rows: found.map((row) => rowOf(row, orphanMonths)),
		total: counted?.total ?? 0,
	};
}

/**
 * How many orphaned entries of a kind there are, for the link on the contact list.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param kind The kind.
 * @returns The number; null without `edit` in the area of the kind.
 */
async function orphanCount(
	db: Db,
	principal: Principal,
	kind: ContactKind,
): Promise<number | null> {
	const access = await loadContactAccess(db, principal);
	if (!access.canManage[kind]) return null;
	const [counted] = await db.select({ total: count() }).from(orphanUnion(db, kind));
	return counted?.total ?? 0;
}

/** A deleted entry: its key and the details of its log entry (never an address). */
type DeletedOrphan = Readonly<{
	contactKey: string;
	details: Readonly<{ entry: OrphanEntryType; areaId?: string; occasionId?: string }>;
}>;

/**
 * Deletes the named suppressions of a kind that are still orphaned.
 *
 * @param tx The transaction, which holds the import-state lock of the kind.
 * @param kind The kind.
 * @param keys The keys.
 * @returns The deleted entries.
 */
async function deleteSuppressions(
	tx: Db,
	kind: ContactKind,
	keys: readonly string[],
): Promise<DeletedOrphan[]> {
	if (keys.length === 0) return [];
	const deleted = await tx
		.delete(contactSuppressions)
		.where(
			and(
				eq(contactSuppressions.kind, kind),
				inArray(contactSuppressions.contactKey, [...keys]),
				orphanedSuppression(),
			),
		)
		.returning({ contactKey: contactSuppressions.contactKey });
	return deleted.map(({ contactKey }) => ({ contactKey, details: { entry: 'suppression' } }));
}

/**
 * Deletes the named opt-outs of a kind that are still orphaned.
 *
 * @param tx The transaction, which holds the import-state lock of the kind.
 * @param kind The kind.
 * @param ids The opt-outs.
 * @returns The deleted entries, with their area or occasion.
 */
async function deleteOptOuts(
	tx: Db,
	kind: ContactKind,
	ids: readonly string[],
): Promise<DeletedOrphan[]> {
	if (ids.length === 0) return [];
	const deleted = await tx
		.delete(contactOptOuts)
		.where(
			and(eq(contactOptOuts.kind, kind), inArray(contactOptOuts.id, [...ids]), orphanedOptOut()),
		)
		.returning({
			areaId: contactOptOuts.areaId,
			contactKey: contactOptOuts.contactKey,
			occasionId: contactOptOuts.occasionId,
		});
	return deleted.map(({ areaId, contactKey, occasionId }) => ({
		contactKey,
		details:
			occasionId === null
				? { areaId: filled(areaId), entry: 'areaOptOut' }
				: { entry: 'occasionOptOut', occasionId },
	}));
}

/**
 * Deletes the named bounce marks of a kind that are still orphaned.
 *
 * @param tx The transaction, which holds the import-state lock of the kind.
 * @param kind The kind.
 * @param marks The keys and addresses.
 * @returns The deleted entries.
 */
async function deleteBounces(
	tx: Db,
	kind: ContactKind,
	marks: readonly Readonly<{ contactKey: string; email: string }>[],
): Promise<DeletedOrphan[]> {
	if (marks.length === 0) return [];
	const named = marks.map(({ contactKey, email }) =>
		and(eq(contactBounces.contactKey, contactKey), eq(contactBounces.email, email)),
	);
	const deleted = await tx
		.delete(contactBounces)
		.where(and(eq(contactBounces.kind, kind), or(...named), orphanedBounce()))
		.returning({ contactKey: contactBounces.contactKey });
	return deleted.map(({ contactKey }) => ({ contactKey, details: { entry: 'bounce' } }));
}

/**
 * Logs every deleted entry as `contact.orphan_deleted`, its target like `auditTargetsOfKeys`: the
 * number of a key without a contact, nothing for an address. A bounce mark whose key a contact
 * still has (at another address) names that contact, one entry per contact.
 *
 * @param tx The transaction.
 * @param input Who deleted, the kind and the deleted entries.
 */
async function logDeleted(
	tx: Db,
	input: Readonly<{ actor: Principal; kind: ContactKind; deleted: readonly DeletedOrphan[] }>,
): Promise<void> {
	const { actor, deleted, kind } = input;
	const targets = new Map<string, (string | null)[]>();
	for (const key of new Set(deleted.map(({ contactKey }) => contactKey))) {
		// oxlint-disable-next-line no-await-in-loop -- a transaction runs one statement at a time
		targets.set(key, await auditTargetsOfKeys(tx, [{ key, kind }]));
	}
	for (const { contactKey, details } of deleted) {
		const logged = {
			action: 'contact.orphan_deleted',
			actorUserId: actor.userId,
			details,
		} as const;
		for (const target of targets.get(contactKey) ?? [null]) {
			// oxlint-disable-next-line no-await-in-loop -- see above
			await writeAudit(tx, target === null ? logged : { ...logged, target });
		}
	}
}

/**
 * Deletes orphaned entries of a kind by hand (design 8.3), what of them is still orphaned. The
 * import-state lock comes first, as in the `orphans` task: an import or an edit that brings a
 * contact back holds it until it commits, and the conditions, checked after the lock, see that
 * contact; its entries stay. A deletion counts as a change of the stock and is logged per entry.
 *
 * @param db The database.
 * @param principal Who deletes; needs `edit` in the area of the kind.
 * @param kind The kind.
 * @param refs The entries, as the view named them; at most `MAX_ORPHAN_REFS`.
 * @returns How many entries it deleted.
 * @throws {ForbiddenError} Without the right.
 * @throws {RangeError} For more than `MAX_ORPHAN_REFS` entries.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function deleteOrphans(
	db: Db,
	principal: Principal,
	kind: ContactKind,
	refs: readonly OrphanRef[],
): Promise<number> {
	if (refs.length > MAX_ORPHAN_REFS) {
		throw new RangeError(`A deletion takes at most ${MAX_ORPHAN_REFS} entries.`);
	}
	// Outside the transaction: the access check runs queries in parallel.
	await assertCanManageOrphans(db, principal, kind);
	if (refs.length === 0) return 0;
	const keys = refs.flatMap((ref) => (ref.type === 'suppression' ? [ref.contactKey] : []));
	const ids = refs.flatMap((ref) => (ref.type === 'optOut' ? [ref.id] : []));
	const marks = refs.flatMap((ref) => (ref.type === 'bounce' ? [ref] : []));
	return db.transaction(async (tx) => {
		await lockImportState(tx, kind);
		const deleted = [
			...(await deleteSuppressions(tx, kind, keys)),
			...(await deleteOptOuts(tx, kind, ids)),
			...(await deleteBounces(tx, kind, marks)),
		];
		if (deleted.length === 0) return 0;
		await bumpStockVersion(tx, kind);
		await logDeleted(tx, { actor: principal, deleted, kind });
		return deleted.length;
	});
}

export {
	createOrphansTask,
	deleteOrphans,
	listOrphans,
	orphanCount,
	orphanedBounce,
	orphanedOptOut,
	orphanedSuppression,
	orphanMarksTask,
	orphansTask,
};
export type { OrphanEntry, OrphanPage, OrphanRow };
export type { OrphanRef } from './orphan-request';
