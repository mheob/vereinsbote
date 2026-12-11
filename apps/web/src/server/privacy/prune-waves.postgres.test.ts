import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { attachmentStorageKey } from '@/server/attachments/attachments';
import { pdfBytes } from '@/server/attachments/testing';
import { insertContact } from '@/server/contacts/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { attachments, outboxEntries, waves } from '@/server/db/schema';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import { WaveEntryNotFoundError } from '@/server/waves/errors';
import { resendUncertain } from '@/server/waves/stop';
import type { WaveClub } from '@/server/waves/testing';
import { confirmTestWave, setUpWaveClubOn, waveEntryIds } from '@/server/waves/testing';

import { deleteExpiredWave } from './prune-waves';
import { monthsBefore } from './retention-limits';

/*
 * Deleting expired waves on PostgreSQL. PGlite runs one statement at a time, so it cannot show a
 * person sending an uncertain entry again while the retention step deletes its wave. It needs
 * `TEST_POSTGRES_URL`, a connection whose user may create databases (CI and
 * `docker/compose.dev.yml` provide one), and is skipped without it. It works in a database of its
 * own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const MEMBERS = 3;
const SEND_LOG_MONTHS = 6;
const ROUNDS = 5;

/** A wave whose period has passed, with one uncertain entry, and where its parts are. */
interface ExpiredWave {
	readonly waveId: string;
	readonly uncertainId: string;
	readonly cutoff: Date;
}

/**
 * The status of an entry.
 *
 * @param db The database.
 * @param id The entry.
 * @returns Its status, or undefined when it is gone.
 */
async function statusOf(db: Db, id: string): Promise<string | undefined> {
	const [row] = await db
		.select({ status: outboxEntries.status })
		.from(outboxEntries)
		.where(eq(outboxEntries.id, id));
	return row?.status;
}

/**
 * Whether a wave exists.
 *
 * @param db The database.
 * @param id The wave.
 * @returns True when it does.
 */
async function waveExists(db: Db, id: string): Promise<boolean> {
	const rows = await db.select({ id: waves.id }).from(waves).where(eq(waves.id, id));
	return rows.length > 0;
}

/**
 * A wave to every member, made and sent seven months ago, with one entry uncertain.
 *
 * @param c The club.
 * @returns The wave, its uncertain entry and the cutoff of the period.
 * @throws {Error} When the wave has no entry.
 */
async function expiredWave(c: WaveClub): Promise<ExpiredWave> {
	const now = new Date();
	const longAgo = monthsBefore(now, SEND_LOG_MONTHS + 1);
	const waveId = await confirmTestWave(c, now);
	await c.db.update(waves).set({ createdAt: longAgo }).where(eq(waves.id, waveId));
	await c.db
		.update(outboxEntries)
		.set({ sentAt: longAgo, status: 'sent' })
		.where(eq(outboxEntries.waveId, waveId));
	const [uncertainId] = await waveEntryIds(c.db, waveId);
	if (uncertainId === undefined) throw new Error('The wave has no entry.');
	await c.db
		.update(outboxEntries)
		.set({ sentAt: null, status: 'uncertain' })
		.where(eq(outboxEntries.id, uncertainId));
	return { cutoff: monthsBefore(now, SEND_LOG_MONTHS), uncertainId, waveId };
}

/**
 * What became of a resend: done, refused because the entry is gone, or something else.
 *
 * @param resend The resend.
 * @returns Its outcome; never rejects.
 */
async function resendOutcome(resend: Promise<void>): Promise<'gone' | 'other' | 'resent'> {
	try {
		await resend;
		return 'resent';
	} catch (error) {
		return error instanceof WaveEntryNotFoundError ? 'gone' : 'other';
	}
}

/**
 * What became of a deletion: its answer, or `threw`.
 *
 * @param deletion The deletion.
 * @returns Its outcome; never rejects.
 */
async function deletionOutcome(
	deletion: Promise<'deleted' | 'kept'>,
): Promise<'deleted' | 'kept' | 'threw'> {
	try {
		return await deletion;
	} catch {
		return 'threw';
	}
}

/**
 * Deletes an expired wave and sends its uncertain entry again at the same time, on two pools.
 *
 * @param c The club.
 * @param deleting The pool of the deletion.
 * @param resending The pool of the resend.
 * @returns What each did, whether the wave exists and the status of the entry.
 */
async function race(
	c: WaveClub,
	deleting: Db,
	resending: Db,
): Promise<
	Readonly<{ deleted: string; exists: boolean; resent: string; status: string | undefined }>
> {
	const wave = await expiredWave(c);
	const [deleted, resent] = await Promise.all([
		deletionOutcome(deleteExpiredWave(deleting, null, wave.waveId, wave.cutoff)),
		resendOutcome(resendUncertain(resending, c.sender, wave.uncertainId)),
	]);
	const exists = await waveExists(c.db, wave.waveId);
	const status = await statusOf(c.db, wave.uncertainId);
	return { deleted, exists, resent, status };
}

describe.skipIf(serverUrl === '')(
	'deleting expired waves on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let first: DbHandle | undefined;
		let second: DbHandle | undefined;
		let third: DbHandle | undefined;
		let club: WaveClub | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			first = openPgDb(url.href);
			second = openPgDb(url.href);
			third = openPgDb(url.href);
			await runMigrations(first.db);
			club = await setUpWaveClubOn(first.db);
			for (let index = 1; index <= MEMBERS; index += 1) {
				// oxlint-disable-next-line no-await-in-loop -- members one after another
				await insertContact(first.db, {
					email: `mitglied-${index}@example.org`,
					kind: 'member',
					memberNumber: String(index),
				});
			}
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await first?.end();
			await second?.end();
			await third?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The three connection pools of the test and its club.
		 *
		 * @returns The pools and the club.
		 * @throws {Error} When the database was not set up.
		 */
		function pools(): { one: Db; two: Db; three: Db; c: WaveClub } {
			if (first === undefined || second === undefined || third === undefined) {
				throw new Error('The database was not set up.');
			}
			if (club === undefined) throw new Error('The club was not set up.');
			return { c: club, one: first.db, three: third.db, two: second.db };
		}

		it('deletes the wave while a resend waits for it, and the resend finds the entry gone', async () => {
			const { c, one, two } = pools();
			const wave = await expiredWave(c);
			const memory = createMemoryStorage();
			const fileId = randomUUID().replaceAll('-', '').slice(0, 22);
			await memory.put(attachmentStorageKey(fileId), pdfBytes(), {
				contentType: 'application/pdf',
			});
			await one.insert(attachments).values({
				areaId: c.membersAreaId,
				id: fileId,
				name: 'flyer.pdf',
				occasionId: c.occasionId,
				size: 100,
				type: 'application/pdf',
				waveId: wave.waveId,
			});
			let resending: Promise<string> | undefined;
			// The deletion holds the wave and its entries when it deletes the files.
			const storage: ObjectStorage = {
				...memory,
				async delete(key) {
					resending = resendOutcome(resendUncertain(two, c.sender, wave.uncertainId));
					await waitForLockWaiters(one, 1);
					await memory.delete(key);
				},
			};

			await expect(deleteExpiredWave(one, storage, wave.waveId, wave.cutoff)).resolves.toBe(
				'deleted',
			);
			await expect(resending).resolves.toBe('gone');
			await expect(waveExists(one, wave.waveId)).resolves.toBe(false);
			await expect(memory.get(attachmentStorageKey(fileId))).resolves.toBeNull();
		});

		it('keeps the wave when a resend holds it, and the entry is planned', async () => {
			const { c, one, three, two } = pools();
			const wave = await expiredWave(c);
			let resending: Promise<void> | undefined;
			let deleting: Promise<'deleted' | 'kept'> | undefined;
			// The resend has locked the wave and waits for its entry; the deletion waits for the wave.
			await one.transaction(async (tx) => {
				await tx
					.select({ id: outboxEntries.id })
					.from(outboxEntries)
					.where(eq(outboxEntries.id, wave.uncertainId))
					.for('update');
				resending = resendUncertain(two, c.sender, wave.uncertainId);
				await waitForLockWaiters(one, 1);
				deleting = deleteExpiredWave(three, createMemoryStorage(), wave.waveId, wave.cutoff);
				await waitForLockWaiters(one, 2);
			});

			await expect(resending).resolves.toBeUndefined();
			await expect(deleting).resolves.toBe('kept');
			await expect(statusOf(one, wave.uncertainId)).resolves.toBe('planned');
			await expect(waveExists(one, wave.waveId)).resolves.toBe(true);
		});

		it('ends a free race either with the wave gone or with the entry planned', async () => {
			const { c, three, two } = pools();
			const outcomes = [];
			for (let round = 0; round < ROUNDS; round += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one race after another
				outcomes.push(await race(c, three, two));
			}
			const allowed = [
				{ deleted: 'deleted', exists: false, resent: 'gone', status: undefined },
				{ deleted: 'kept', exists: true, resent: 'resent', status: 'planned' },
			];

			// Any other outcome is a wave half deleted or an entry resent into a deleted wave.
			expect(
				outcomes.filter((outcome) => !allowed.some((fine) => isDeepStrictEqual(fine, outcome))),
			).toStrictEqual([]);
		});
	},
);
