/*
 * Fixtures of the PostgreSQL tests of the `logos` task against the writers that read a logo before
 * their transaction (a wave confirmation, a layout import; issue #88). For tests only.
 */
import { isDeepStrictEqual } from 'node:util';

import { eq } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { waitForLockWaiters } from '@/server/db/postgres-testing';
import { media } from '@/server/db/schema';
import { storeImage } from '@/server/media/media';
import { pngBytes } from '@/server/media/testing';
import type { Principal } from '@/server/permissions/principal';
import type { ObjectStorage } from '@/server/storage/storage';

const DAY_MS = 86_400_000;
/** The size of the test logo in pixels. */
const LOGO_WIDTH = 200;
const LOGO_HEIGHT = 60;

/** What became of a write: stored, refused because a logo is gone, or something else. */
type WriteOutcome = 'other' | 'refused' | 'stored';

/** What one round of a free race left. */
interface RaceOutcome {
	readonly deleted: 'deleted' | 'kept' | 'threw';
	/** Whether the logo still has its row. */
	readonly exists: boolean;
	/** Whether the wave or the layout was stored. */
	readonly stored: boolean;
	readonly written: WriteOutcome;
}

/** The two outcomes a race may have: the logo gone and the write refused, or both kept. */
const ALLOWED_OUTCOMES: readonly RaceOutcome[] = [
	{ deleted: 'deleted', exists: false, stored: false, written: 'refused' },
	{ deleted: 'kept', exists: true, stored: true, written: 'stored' },
];

/**
 * The rounds of a free race that ended otherwise: a stored write that shows a deleted logo, or a
 * step that failed.
 *
 * @param outcomes The rounds.
 * @returns Those that are not allowed.
 */
function wrongOutcomes(outcomes: readonly RaceOutcome[]): RaceOutcome[] {
	return outcomes.filter(
		(outcome) => !ALLOWED_OUTCOMES.some((fine) => isDeepStrictEqual(fine, outcome)),
	);
}

/**
 * The cutoff of the task: a day before now.
 *
 * @returns The cutoff.
 */
function logoCutoff(): Date {
	return new Date(Date.now() - DAY_MS);
}

/**
 * Uploads a brand image two days ago, old enough for the task.
 *
 * @param db The database.
 * @param storage The storage.
 * @param admin An admin.
 * @returns Its id.
 */
async function oldLogo(db: Db, storage: ObjectStorage, admin: Principal): Promise<string> {
	const record = await storeImage(
		db,
		storage,
		admin,
		{ purpose: 'brand' },
		{ bytes: pngBytes(LOGO_WIDTH, LOGO_HEIGHT), name: 'logo.png' },
	);
	await db
		.update(media)
		.set({ createdAt: new Date(Date.now() - 2 * DAY_MS) })
		.where(eq(media.id, record.id));
	return record.id;
}

/**
 * Whether an image has its row.
 *
 * @param db The database.
 * @param id The image.
 * @returns True when it does.
 */
async function logoExists(db: Db, id: string): Promise<boolean> {
	const rows = await db.select({ id: media.id }).from(media).where(eq(media.id, id));
	return rows.length > 0;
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
 * A storage that starts a write while the deletion holds its locks and lets the deletion go on
 * once the write waits for one of them.
 *
 * @param db A pool of the test's database, to see the waiting write.
 * @param storage The storage the deletion uses.
 * @param write Starts the write.
 * @returns The storage and the outcome of the write, once started.
 */
function holdingStorage(
	db: Db,
	storage: ObjectStorage,
	write: () => Promise<WriteOutcome>,
): { storage: ObjectStorage; written: () => Promise<WriteOutcome> } {
	let writing: Promise<WriteOutcome> | null = null;
	return {
		storage: {
			...storage,
			async delete(key) {
				writing = write();
				await waitForLockWaiters(db, 1);
				await storage.delete(key);
			},
		},
		async written() {
			if (writing === null) throw new Error('The write did not start.');
			return writing;
		},
	};
}

export { deletionOutcome, holdingStorage, logoCutoff, logoExists, oldLogo, wrongOutcomes };
export type { RaceOutcome, WriteOutcome };
