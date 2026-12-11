import { eq, inArray } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Brand, BrandLogo } from '@/mail/brand/brand-schema';
import { DEFAULT_BRAND } from '@/mail/brand/brand-schema';
import { getBrand, saveBrand, UnknownLogoError } from '@/server/brand/brand';
import { insertContact } from '@/server/contacts/testing';
import { layouts, media, outboxEntries, waves } from '@/server/db/schema';
import { mediaStorageKey } from '@/server/media/ids';
import { storeImage } from '@/server/media/media';
import { pngBytes } from '@/server/media/testing';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import type { WaveClub } from '@/server/waves/testing';
import { confirmTestWave, setUpWaveClub } from '@/server/waves/testing';

import { createLogosTask, logosTask } from './prune-logos';
import { retentionContext } from './testing';

const NOW = new Date('2026-12-11T12:00:00Z');
const TODAY = '2026-12-11';
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const TWO_DAYS_MS = 2 * DAY_MS;

/** A brand image, or a library image of an area. */
type MediaTarget = Parameters<typeof storeImage>[3];

/** A club with a storage of its own. */
interface LogoClub extends WaveClub {
	readonly storage: ObjectStorage;
}

async function setUpLogoClub(): Promise<LogoClub> {
	return { ...(await setUpWaveClub()), storage: createMemoryStorage() };
}

/**
 * Uploads an image and dates it back.
 *
 * @param c The club.
 * @param options How old the image is (two days by default) and what it is (a brand image by default).
 * @param options.ageMs Its age at `NOW`.
 * @param options.target A brand image or a library image of an area.
 * @returns The id of the image.
 */
async function upload(
	c: LogoClub,
	options: Readonly<{ ageMs?: number; target?: MediaTarget }> = {},
): Promise<string> {
	const { ageMs = TWO_DAYS_MS, target = { purpose: 'brand' } } = options;
	const actor = target.purpose === 'brand' ? c.admin : c.editor;
	const record = await storeImage(c.db, c.storage, actor, target, {
		bytes: pngBytes(200, 60),
		name: 'logo.png',
	});
	await c.db
		.update(media)
		.set({ createdAt: new Date(NOW.getTime() - ageMs) })
		.where(eq(media.id, record.id));
	return record.id;
}

function logoOf(mediaId: string): BrandLogo {
	return { alt: 'Logo', height: 60, mediaId, type: 'png', width: 200 };
}

/**
 * Saves the brand with the given logos on top of the stored version.
 *
 * @param c The club.
 * @param logos The ids of the header and the footer logo; null for none.
 * @param logos.header The header logo.
 * @param logos.footer The footer logo.
 */
async function saveLogos(
	c: LogoClub,
	logos: Readonly<{ header: string | null; footer?: string | null }>,
): Promise<void> {
	const { version } = await getBrand(c.db);
	const brand: Brand = {
		...DEFAULT_BRAND,
		footerLogo: logos.footer === undefined || logos.footer === null ? null : logoOf(logos.footer),
		headerLogo: logos.header === null ? null : logoOf(logos.header),
		name: 'Musterverein',
	};
	await saveBrand(c.db, c.admin, { brand, version });
}

/**
 * Which images still have their row and their object.
 *
 * @param c The club.
 * @param ids The images.
 * @returns The ids with a row and the ids with an object, each in the given order.
 */
async function left(
	c: LogoClub,
	ids: readonly string[],
): Promise<Readonly<{ rows: string[]; objects: string[] }>> {
	const rows = await c.db
		.select({ id: media.id })
		.from(media)
		.where(inArray(media.id, [...ids]));
	const objects = await Promise.all(
		ids.map(async (id) => ((await c.storage.get(mediaStorageKey(id))) === null ? null : id)),
	);
	return {
		objects: objects.filter((id) => id !== null),
		rows: ids.filter((id) => rows.some((row) => row.id === id)),
	};
}

/**
 * A recorder of the counts a task reports.
 *
 * @returns The counts and the function that records them.
 */
function recorder(): { counts: number[]; record: (count: number) => void } {
	const counts: number[] = [];
	return {
		counts,
		record: (count) => {
			counts.push(count);
		},
	};
}

/**
 * A storage whose `delete` fails for one key.
 *
 * @param inner The storage that does the rest.
 * @param failingKey The key that cannot be deleted.
 * @returns The storage.
 */
function failingFor(inner: ObjectStorage, failingKey: string): ObjectStorage {
	return {
		...inner,
		async delete(key) {
			if (key === failingKey) throw new Error(`storage down at ${key}`);
			await inner.delete(key);
		},
	};
}

describe('the logos retention task', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('deletes a logo of two days ago that the brand replaced, its object and its row', async () => {
		const c = await setUpLogoClub();
		const replaced = await upload(c);
		const current = await upload(c);
		await saveLogos(c, { header: replaced });
		await saveLogos(c, { header: current });
		const { counts, record } = recorder();

		await expect(
			logosTask.run(retentionContext(c.db, { now: NOW, record, storage: c.storage, today: TODAY })),
		).resolves.toStrictEqual({ done: true });
		expect(counts).toStrictEqual([1]);
		await expect(left(c, [replaced, current])).resolves.toStrictEqual({
			objects: [current],
			rows: [current],
		});
	});

	it('keeps the logos of the brand, in its header and its footer', async () => {
		const c = await setUpLogoClub();
		const header = await upload(c);
		const footer = await upload(c);
		await saveLogos(c, { footer, header });

		await expect(
			logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY })),
		).resolves.toStrictEqual({ done: true });
		await expect(left(c, [header, footer])).resolves.toStrictEqual({
			objects: [header, footer],
			rows: [header, footer],
		});
	});

	it('keeps a logo a layout shows', async () => {
		const c = await setUpLogoClub();
		const shown = await upload(c);
		await c.db.insert(layouts).values({
			html: `<div><img src="/media/${shown}.png" alt="">{{content}}</div>`,
			name: 'Rahmen',
		});

		await logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY }));

		await expect(left(c, [shown])).resolves.toStrictEqual({ objects: [shown], rows: [shown] });
	});

	it('keeps the logos a sent and a planned wave show after the brand replaced them', async () => {
		const c = await setUpLogoClub();
		await insertContact(c.db, { email: 'anna@example.org', kind: 'member', memberNumber: '1' });
		const ofSent = await upload(c);
		const ofPlanned = await upload(c);
		const current = await upload(c);
		await saveLogos(c, { header: ofSent });
		const sent = await confirmTestWave(c, NOW);
		await c.db
			.update(outboxEntries)
			.set({ sentAt: NOW, status: 'sent' })
			.where(eq(outboxEntries.waveId, sent));
		await saveLogos(c, { header: ofPlanned });
		const planned = await confirmTestWave(c, NOW);
		await c.db
			.update(waves)
			.set({ notBefore: new Date(NOW.getTime() + DAY_MS) })
			.where(eq(waves.id, planned));
		await saveLogos(c, { header: current });
		const { counts, record } = recorder();

		await expect(
			logosTask.run(retentionContext(c.db, { now: NOW, record, storage: c.storage, today: TODAY })),
		).resolves.toStrictEqual({ done: true });
		expect(counts).toStrictEqual([]);
		await expect(left(c, [ofSent, ofPlanned])).resolves.toStrictEqual({
			objects: [ofSent, ofPlanned],
			rows: [ofSent, ofPlanned],
		});
	});

	it('keeps a logo uploaded two hours ago and not saved yet', async () => {
		const c = await setUpLogoClub();
		const fresh = await upload(c, { ageMs: 2 * HOUR_MS });

		await logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY }));

		await expect(left(c, [fresh])).resolves.toStrictEqual({ objects: [fresh], rows: [fresh] });
	});

	it('never deletes an image of the library, even one nothing shows', async () => {
		const c = await setUpLogoClub();
		const image = await upload(c, { target: { areaId: c.membersAreaId, purpose: 'library' } });

		await logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY }));

		await expect(left(c, [image])).resolves.toStrictEqual({ objects: [image], rows: [image] });
	});

	it('keeps the row of a logo whose object cannot be deleted, goes on and throws', async () => {
		const failed = vi.spyOn(console, 'error').mockReturnValue();
		const c = await setUpLogoClub();
		const stuck = await upload(c, { ageMs: 3 * DAY_MS });
		const next = await upload(c);
		const storage = failingFor(c.storage, mediaStorageKey(stuck));
		const { counts, record } = recorder();

		const failure = await logosTask
			.run(retentionContext(c.db, { now: NOW, record, storage, today: TODAY }))
			.catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(AggregateError);
		expect(counts).toStrictEqual([1]);
		await expect(left(c, [stuck, next])).resolves.toStrictEqual({
			objects: [stuck],
			rows: [stuck],
		});
		// The kind and the codes only, never the key.
		expect(failed).toHaveBeenCalledExactlyOnceWith('unshown logo not deleted', 'Error');
		expect(JSON.stringify(failed.mock.calls)).not.toContain(stuck);
	});

	it('deletes nothing without a storage', async () => {
		const c = await setUpLogoClub();
		const unshown = await upload(c);

		await expect(
			logosTask.run(retentionContext(c.db, { now: NOW, storage: null, today: TODAY })),
		).resolves.toStrictEqual({ done: true });
		await expect(left(c, [unshown])).resolves.toStrictEqual({
			objects: [unshown],
			rows: [unshown],
		});
	});

	it('deletes more logos than a chunk in one run', async () => {
		const c = await setUpLogoClub();
		const ids = [await upload(c), await upload(c), await upload(c)];
		const { counts, record } = recorder();

		await expect(
			createLogosTask(1).run(
				retentionContext(c.db, { now: NOW, record, storage: c.storage, today: TODAY }),
			),
		).resolves.toStrictEqual({ done: true });
		expect(counts).toStrictEqual([1, 1, 1]);
		await expect(left(c, ids)).resolves.toStrictEqual({ objects: [], rows: [] });
	});

	it('stops at the deadline and reports more work', async () => {
		const c = await setUpLogoClub();
		const unshown = await upload(c);

		await expect(
			logosTask.run(
				retentionContext(c.db, { deadline: 0, now: NOW, storage: c.storage, today: TODAY }),
			),
		).resolves.toStrictEqual({ done: false });
		await expect(left(c, [unshown])).resolves.toStrictEqual({
			objects: [unshown],
			rows: [unshown],
		});
	});
});

describe('the logos retention task and a save of the brand', () => {
	it('refuses a save of a logo the task deleted before', async () => {
		const c = await setUpLogoClub();
		const replaced = await upload(c);
		const current = await upload(c);
		await saveLogos(c, { header: replaced });
		await saveLogos(c, { header: current });

		await logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY }));

		await expect(saveLogos(c, { header: replaced })).rejects.toThrow(UnknownLogoError);
		await expect(getBrand(c.db)).resolves.toMatchObject({
			brand: { headerLogo: { mediaId: current } },
		});
	});

	it('keeps a logo a save put back before the task ran', async () => {
		const c = await setUpLogoClub();
		const replaced = await upload(c);
		const current = await upload(c);
		await saveLogos(c, { header: replaced });
		await saveLogos(c, { header: current });
		await saveLogos(c, { header: replaced });

		await logosTask.run(retentionContext(c.db, { now: NOW, storage: c.storage, today: TODAY }));

		await expect(getBrand(c.db)).resolves.toMatchObject({
			brand: { headerLogo: { mediaId: replaced } },
		});
		await expect(left(c, [replaced, current])).resolves.toStrictEqual({
			objects: [replaced],
			rows: [replaced],
		});
	});
});
