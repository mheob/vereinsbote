/*
 * Orphaned suppressions, opt-outs and bounce marks (design 8.1 and 8.2, plan decision 6). They hang
 * on a kind and a contact key, not on the contact, so they stay when the contact leaves the stock
 * and apply again when it comes back. One that no contact has any more is orphaned: the first task
 * of the daily retention run (`orphanMarks`) records since when, the last one (`orphans`) deletes
 * what has been orphaned longer than the period, under the import-state lock of its kind and only
 * if it is still orphaned then, so a contact that came back in between keeps it.
 */
import type { SQL } from 'drizzle-orm';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { ContactKind } from '@/server/contacts/fields';
import { CONTACT_KINDS } from '@/server/contacts/fields';
import { bumpStockVersion, lockImportState } from '@/server/contacts/import-state';
import type { Db } from '@/server/db/client';
import { contactBounces, contactOptOuts, contacts, contactSuppressions } from '@/server/db/schema';

import { monthsBefore } from './retention-limits';
import type { RetentionTask } from './retention-step';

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
			const count = await deleteDueRows(tx, entries, due);
			deleted += count;
			full ||= count >= due.limit;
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

export {
	createOrphansTask,
	orphanedBounce,
	orphanedOptOut,
	orphanedSuppression,
	orphanMarksTask,
	orphansTask,
};
