import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { todayInClubZone } from '@/server/contacts/calendar';
import { confirmMemberImport, previewMemberImport } from '@/server/contacts/import/members';
import type { ImportPayload } from '@/server/contacts/import/payload';
import { memberPayload } from '@/server/contacts/import/testing';
import { setUpClub, userWith } from '@/server/contacts/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { contacts, contactSuppressions } from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';

import { deleteOrphans, listOrphans, orphanMarksTask, orphansTask } from './orphans';
import { monthsBefore } from './retention-limits';
import { retentionContext } from './testing';

/*
 * Deleting orphaned entries on PostgreSQL. PGlite runs one statement at a time, so it cannot show
 * an import bringing a member back while the retention step deletes the member's suppression. It
 * needs `TEST_POSTGRES_URL`, a connection whose user may create databases (CI and
 * `docker/compose.dev.yml` provide one), and is skipped without it. It works in a database of its
 * own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const IMPORT_NOW = new Date('2026-11-24T10:00:00Z');
const ROUNDS = 8;
/** How much later the task starts in each round of the free race. */
const TASK_DELAY_STEP_MS = 2;

/**
 * The payload of the members with the given numbers; all data is invented.
 *
 * @param memberNumbers The member numbers.
 * @returns The payload.
 */
function membersPayload(memberNumbers: readonly number[]): ImportPayload {
	return memberPayload(
		memberNumbers.map((number) => [
			String(number),
			'Anna',
			`Beispiel ${number}`,
			`anna.${number}@example.org`,
			'17.05.1980',
			'-',
			'Fußball',
			'Aktiv',
			'weiblich',
		]),
	);
}

/**
 * The numbers of the stored members, sorted numerically.
 *
 * @param db The database.
 * @returns The numbers.
 */
async function storedNumbers(db: Db): Promise<number[]> {
	const rows = await db
		.select({ memberNumber: contacts.memberNumber })
		.from(contacts)
		.where(eq(contacts.kind, 'member'))
		.orderBy(asc(contacts.memberNumber));
	return rows.map((row) => Number(row.memberNumber)).toSorted((a, b) => a - b);
}

/**
 * Whether a member key has its suppression.
 *
 * @param db The database.
 * @param memberNumber The member number.
 * @returns True when it does.
 */
async function suppressed(db: Db, memberNumber: number): Promise<boolean> {
	const rows = await db
		.select({ key: contactSuppressions.contactKey })
		.from(contactSuppressions)
		.where(
			and(
				eq(contactSuppressions.kind, 'member'),
				eq(contactSuppressions.contactKey, `nr:${memberNumber}`),
			),
		);
	return rows.length > 0;
}

/**
 * A run of the task now, with the default period of 12 months.
 *
 * @param db The database.
 * @returns Whether the task is done.
 */
async function runOrphans(db: Db): Promise<Readonly<{ done: boolean }>> {
	const now = new Date();
	return orphansTask.run(retentionContext(db, { now, today: todayInClubZone(now) }));
}

describe.skipIf(serverUrl === '')(
	'deleting orphaned entries on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let handle: DbHandle | undefined;
		let importer: Principal | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			handle = openPgDb(url.href);
			await runMigrations(handle.db);
			const { membersAreaId } = await setUpClub(handle.db);
			importer = await userWith(handle.db, { [membersAreaId]: 'edit' });
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await handle?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The database and the importer of this test.
		 *
		 * @returns The Drizzle client of the test database and a user with `edit` in "Mitglieder".
		 * @throws {Error} When the database was not set up.
		 */
		function testClub(): { db: Db; importer: Principal } {
			if (handle === undefined || importer === undefined) {
				throw new Error('The test database is not open.');
			}
			return { db: handle.db, importer };
		}

		/**
		 * Confirms an import of the given members against the stock version of its preview.
		 *
		 * @param payload The file.
		 * @param stockVersion The stock version of its preview.
		 * @returns The result of the confirm.
		 */
		async function confirm(
			payload: ImportPayload,
			stockVersion: number,
		): Promise<Awaited<ReturnType<typeof confirmMemberImport>>> {
			const { db, importer: principal } = testClub();
			return confirmMemberImport(
				db,
				principal,
				payload,
				{ confirmedDeletions: null, stockVersion },
				IMPORT_NOW,
			);
		}

		/**
		 * Gives a member who is not in the stock a suppression, orphaned for 13 months, and previews
		 * the import that brings the member back.
		 *
		 * @param memberNumber The member number.
		 * @returns The file and the stock version of its preview.
		 */
		async function orphanedMember(
			memberNumber: number,
		): Promise<{ payload: ImportPayload; stockVersion: number }> {
			const { db, importer: principal } = testClub();
			await db.insert(contactSuppressions).values({
				contactKey: `nr:${memberNumber}`,
				kind: 'member',
				orphanedSince: monthsBefore(new Date(), 13),
			});
			const payload = membersPayload([...(await storedNumbers(db)), memberNumber]);
			const preview = await previewMemberImport(db, principal, payload, IMPORT_NOW);
			return { payload, stockVersion: preview.stockVersion };
		}

		it('keeps the suppression of a member that an import brings back while the task waits', async () => {
			const { db } = testClub();
			const { payload, stockVersion } = await orphanedMember(1);

			// A gate holds back every audit entry, the last write of a confirm: the confirm holds the
			// import-state lock of the members while the task waits for it.
			const locked = Promise.withResolvers<boolean>();
			const release = Promise.withResolvers<boolean>();
			const gate = db.transaction(async (tx) => {
				await tx.execute(sql`lock table audit_log in share row exclusive mode`);
				locked.resolve(true);
				await release.promise;
			});
			await locked.promise;
			const imported = confirm(payload, stockVersion);
			let task: Promise<Readonly<{ done: boolean }>> | undefined;
			try {
				await waitForLockWaiters(db, 1);
				task = runOrphans(db);
				await waitForLockWaiters(db, 2);
			} finally {
				// Never leave the gate shut: a later test would wait for it.
				release.resolve(true);
				await gate;
			}

			await expect(imported).resolves.toMatchObject({ ok: true });
			await expect(task).resolves.toStrictEqual({ done: true });
			await expect(storedNumbers(db)).resolves.toContain(1);
			await expect(suppressed(db, 1)).resolves.toBe(true);

			// The next marking sees the member and clears the time.
			const now = new Date();
			await orphanMarksTask.run(retentionContext(db, { now, today: todayInClubZone(now) }));
			const [kept] = await db
				.select({ orphanedSince: contactSuppressions.orphanedSince })
				.from(contactSuppressions)
				.where(
					and(eq(contactSuppressions.kind, 'member'), eq(contactSuppressions.contactKey, 'nr:1')),
				);

			expect(kept).toStrictEqual({ orphanedSince: null });
		});

		it('keeps the suppression of a member that an import brings back while a deletion by hand waits', async () => {
			const { db, importer: principal } = testClub();
			const { payload, stockVersion } = await orphanedMember(2);
			const shown = await listOrphans(db, principal, 'member', 1);
			const refs = shown.rows.filter((row) => row.key.value === '2').map((row) => row.ref);

			expect(refs).toStrictEqual([{ contactKey: 'nr:2', type: 'suppression' }]);

			// The gate of the test above: the confirm holds the lock while the deletion waits for it.
			const locked = Promise.withResolvers<boolean>();
			const release = Promise.withResolvers<boolean>();
			const gate = db.transaction(async (tx) => {
				await tx.execute(sql`lock table audit_log in share row exclusive mode`);
				locked.resolve(true);
				await release.promise;
			});
			await locked.promise;
			const imported = confirm(payload, stockVersion);
			let deleted: Promise<number> | undefined;
			try {
				await waitForLockWaiters(db, 1);
				deleted = deleteOrphans(db, principal, 'member', refs);
				await waitForLockWaiters(db, 2);
			} finally {
				// Never leave the gate shut: a later test would wait for it.
				release.resolve(true);
				await gate;
			}

			await expect(imported).resolves.toMatchObject({ ok: true });
			await expect(deleted).resolves.toBe(0);
			await expect(suppressed(db, 2)).resolves.toBe(true);
		});

		it('never brings a member back without the suppression in a free race', async () => {
			const { db } = testClub();
			const outcomes = [];
			for (let round = 0; round < ROUNDS; round += 1) {
				const memberNumber = 100 + round;
				// oxlint-disable-next-line no-await-in-loop -- one race after another
				const { payload, stockVersion } = await orphanedMember(memberNumber);
				// The task starts later from round to round, so the races end both ways.
				const delayed = async (): Promise<unknown> => {
					await sleep(round * TASK_DELAY_STEP_MS);
					return runOrphans(db);
				};
				// oxlint-disable-next-line no-await-in-loop -- see above
				const [result] = await Promise.all([confirm(payload, stockVersion), delayed()]);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const stored = await storedNumbers(db);
				// oxlint-disable-next-line no-await-in-loop -- see above
				const kept = await suppressed(db, memberNumber);
				outcomes.push({ back: stored.includes(memberNumber), ok: result.ok, suppressed: kept });
			}
			// The import first: the member is back and keeps the suppression. The task first: it
			// deleted the suppression and bumped the stock version, so the import's preview is stale
			// and its confirm is refused.
			const allowed = [
				{ back: true, ok: true, suppressed: true },
				{ back: false, ok: false, suppressed: false },
			];

			expect(
				outcomes.filter((outcome) => !allowed.some((fine) => isDeepStrictEqual(fine, outcome))),
			).toStrictEqual([]);
		});
	},
);
