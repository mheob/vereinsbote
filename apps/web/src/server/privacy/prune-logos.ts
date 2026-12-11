/*
 * The retention of replaced logos (design 7.7, plan decision 5): a brand image older than a day
 * that neither the stored brand, a layout nor a stored wave shows goes, its object first. A
 * stored wave counts whatever its state, so a planned one keeps its logo and a logo lives as long
 * as a wave in the send log shows it. A younger image may be an upload the admin has not saved
 * yet. Library images stay until a person deletes them: one no template shows is material for
 * later, not a leftover.
 */
import type { SQL } from 'drizzle-orm';
import { and, asc, eq, lt, sql } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { brandSettings, layouts, media, waves } from '@/server/db/schema';
import { errorLabelWithCause } from '@/server/error-label';
import { mediaStorageKey } from '@/server/media/ids';
import type { ObjectStorage } from '@/server/storage/storage';

import type { RetentionContext, RetentionTask } from './retention-step';

/** Logos per query of the task (each logo is deleted in a transaction of its own). */
const LOGOS_BATCH_SIZE = 20;
const DAY_MS = 86_400_000;
/** A logo younger than this may be an upload the admin is about to save. */
const LOGO_MIN_AGE_DAYS = 1;

/*
 * Where a logo is shown: its id (22 random characters) anywhere in the stored brand (its header
 * and its footer logo), in the HTML of a layout or in the compiled mail of a stored wave, which
 * holds the URL `/media/<id>.<ext>`.
 */
const inBrand = sql`exists (select 1 from ${brandSettings} where position(${media.id} in ${brandSettings.settings}::text) > 0)`;
const inLayout = sql`exists (select 1 from ${layouts} where position(${media.id} in ${layouts.html}) > 0)`;
const inWave = sql`exists (select 1 from ${waves} where position(${media.id} in ${waves.compiled}::text) > 0)`;

/**
 * The condition of a logo the task deletes, on the table `media`.
 *
 * @param cutoff Logos uploaded before it are old enough.
 * @returns The condition.
 */
function unshownLogo(cutoff: Date): SQL | undefined {
	return and(
		eq(media.purpose, 'brand'),
		lt(media.createdAt, cutoff),
		sql`not ${inBrand}`,
		sql`not ${inLayout}`,
		sql`not ${inWave}`,
	);
}

/**
 * The logos nothing shows, the oldest first.
 *
 * @param db The database.
 * @param cutoff Logos uploaded before it are old enough.
 * @param limit The most logos to list.
 * @returns Their ids.
 */
async function unshownLogoIds(db: Db, cutoff: Date, limit: number): Promise<string[]> {
	const rows = await db
		.select({ id: media.id })
		.from(media)
		.where(unshownLogo(cutoff))
		.orderBy(asc(media.createdAt), asc(media.id))
		.limit(limit);
	return rows.map(({ id }) => id);
}

/**
 * Deletes a logo nothing shows in one transaction. It locks the brand row first, as `saveBrand`
 * does before it reads its logos, then the logo's row, which `saveBrand` reads `for share` (that
 * covers a first save, which has no brand row to lock yet), and tests the condition again under
 * the locks. So a save either waits and then refuses the gone logo with `UnknownLogoError`, or
 * saves first and keeps it. Then the object goes, then the row; a failing storage rolls the
 * transaction back and the row stays for the next run.
 *
 * @param db The database.
 * @param storage The object storage.
 * @param logo The logo and the cutoff of the task.
 * @param logo.id The logo.
 * @param logo.cutoff Logos uploaded before it are old enough.
 * @returns `deleted`, or `kept` when the logo is shown again or gone.
 */
async function deleteUnshownLogo(
	db: Db,
	storage: ObjectStorage,
	logo: Readonly<{ id: string; cutoff: Date }>,
): Promise<'deleted' | 'kept'> {
	return db.transaction(async (tx) => {
		await tx.select({ id: brandSettings.id }).from(brandSettings).for('update');
		const [locked] = await tx
			.select({ id: media.id })
			.from(media)
			.where(eq(media.id, logo.id))
			.for('update');
		if (locked === undefined) return 'kept';
		const [still] = await tx
			.select({ id: media.id })
			.from(media)
			.where(and(eq(media.id, logo.id), unshownLogo(logo.cutoff)));
		if (still === undefined) return 'kept';
		await storage.delete(mediaStorageKey(logo.id));
		await tx.delete(media).where(eq(media.id, logo.id));
		return 'deleted';
	});
}

/** What one run of the task carries from logo to logo. */
interface RunState {
	readonly storage: ObjectStorage;
	readonly cutoff: Date;
	/** Logos of this run that stay (kept on the second test, or failed): later queries skip them. */
	readonly passed: ReadonlySet<string>;
	/** Remembers a logo that stays. */
	readonly pass: (id: string) => void;
	/** Collects the failure of a logo. */
	readonly fail: (error: unknown) => void;
}

/**
 * Tells whether the tick's deadline has passed.
 *
 * @param ctx The context of the run.
 * @returns True when no more work may start.
 */
function pastDeadline(ctx: RetentionContext): boolean {
	return ctx.now().getTime() >= ctx.deadline;
}

/**
 * Deletes one logo and records it; a logo that stays or fails is remembered as passed, a failure
 * is collected and logged by the kind and its codes only, never the key.
 *
 * @param ctx The context of the run.
 * @param state The state of the run.
 * @param id The logo.
 */
async function deleteOne(ctx: RetentionContext, state: RunState, id: string): Promise<void> {
	try {
		const outcome = await deleteUnshownLogo(ctx.db, state.storage, { cutoff: state.cutoff, id });
		if (outcome === 'deleted') {
			ctx.recordDeleted(1);
			return;
		}
	} catch (error) {
		// oxlint-disable-next-line no-console -- the codes only: a message may name a storage key
		console.error('unshown logo not deleted', errorLabelWithCause(error));
		state.fail(error);
	}
	state.pass(id);
}

/**
 * Deletes the unshown logos chunk after chunk, until none is left or the deadline passes.
 *
 * @param ctx The context of the run.
 * @param state The state of the run.
 * @param batchSize Logos per query.
 * @returns True when no logo this run could delete is left.
 */
async function deleteUnshownLogos(
	ctx: RetentionContext,
	state: RunState,
	batchSize: number,
): Promise<boolean> {
	for (;;) {
		if (pastDeadline(ctx)) return false;
		// The passed logos are still unshown: ask for as many more, so a chunk holds new ones.
		const limit = batchSize + state.passed.size;
		// oxlint-disable-next-line no-await-in-loop -- one chunk after another
		const found = await unshownLogoIds(ctx.db, state.cutoff, limit);
		const fresh = found.filter((id) => !state.passed.has(id));
		for (const id of fresh) {
			if (pastDeadline(ctx)) return false;
			// oxlint-disable-next-line no-await-in-loop -- one logo after another keeps the load low
			await deleteOne(ctx, state, id);
		}
		if (found.length < limit) return true;
	}
}

/**
 * Builds the task that deletes the logos nothing shows any more, the oldest first, each with its
 * object in a transaction of its own. A logo whose object cannot be deleted keeps its row; the
 * task goes on with the next and throws an `AggregateError` of the failures at the end. Without a
 * storage it deletes nothing: a row must not go while its object stays.
 *
 * @param batchSize Logos per query; tests make it small.
 * @returns The `logos` retention task.
 */
function createLogosTask(batchSize: number = LOGOS_BATCH_SIZE): RetentionTask {
	return {
		name: 'logos',
		async run(ctx) {
			if (ctx.storage === null) return { done: true };
			const passed = new Set<string>();
			const failures: unknown[] = [];
			const state: RunState = {
				cutoff: new Date(ctx.now().getTime() - LOGO_MIN_AGE_DAYS * DAY_MS),
				fail: (error) => {
					failures.push(error);
				},
				pass: (id) => {
					passed.add(id);
				},
				passed,
				storage: ctx.storage,
			};
			const done = await deleteUnshownLogos(ctx, state, batchSize);
			if (failures.length > 0) {
				throw new AggregateError(failures, 'Deleting unshown logos failed.');
			}
			return { done };
		},
	};
}

const logosTask = createLogosTask();

export { createLogosTask, deleteUnshownLogo, logosTask };
