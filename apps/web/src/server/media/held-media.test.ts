import { describe, expect, it } from 'vite-plus/test';

import type { CompiledMail } from '@/mail/render/compile';
import { setUpClub } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { createTestDb } from '@/server/db/test-db';
import { storeImage } from '@/server/media/media';
import { pngBytes } from '@/server/media/testing';
import { createMemoryStorage } from '@/server/storage/memory';

import { compiledMediaIds, existingMediaIds, holdMedia } from './held-media';

const ORIGIN = 'https://verein.example.org';
const LOGO = 'aaaaaaaaaaaaaaaaaaaaaa';
const PHOTO = 'bbbbbbbbbbbbbbbbbbbbbb';
const NOTE = 'cccccccccccccccccccccc';

/**
 * A compiled mail with the given HTML and text parts.
 *
 * @param mail The parts of the mail; empty by default.
 * @returns The mail.
 */
function mailOf(mail: Partial<CompiledMail>): CompiledMail {
	return { html: [], preheader: [], slots: [], subject: [], text: [], ...mail };
}

describe(compiledMediaIds, () => {
	it('finds the images of the app in the HTML, in the text and in sections, each once', () => {
		const mail = mailOf({
			html: [
				{ kind: 'text', value: `<img src="${ORIGIN}/media/${LOGO}.png" alt="">` },
				{ index: 0, kind: 'slot' },
				{
					index: 0,
					kind: 'section',
					parts: [{ kind: 'text', value: `<img src="${ORIGIN}/media/${PHOTO}.jpg">` }],
				},
				{ kind: 'text', value: `<img src="${ORIGIN}/media/${LOGO}.png" alt="">` },
			],
			text: [{ kind: 'text', value: `Bild: ${ORIGIN}/media/${NOTE}.png` }],
		});

		expect(compiledMediaIds(mail, ORIGIN)).toStrictEqual([LOGO, PHOTO, NOTE]);
	});

	it('ignores images of other sites and names the app does not make', () => {
		const mail = mailOf({
			html: [
				{
					kind: 'text',
					value: [
						`<img src="https://cdn.example.net/media/${LOGO}.png">`,
						`<img src="${ORIGIN}/media/kurz.png">`,
						`<img src="${ORIGIN}/media/${PHOTO}.gif">`,
						`<a href="${ORIGIN}/media/">Bilder</a>`,
					].join(''),
				},
			],
		});

		expect(compiledMediaIds(mail, ORIGIN)).toStrictEqual([]);
	});
});

/**
 * A club with a brand image and a library image.
 *
 * @returns The database and the ids of both images.
 */
async function withImages(): Promise<{ db: Db; brand: string; library: string }> {
	const db = await createTestDb();
	const { admin, membersAreaId } = await setUpClub(db);
	const storage = createMemoryStorage();
	const image = { bytes: pngBytes(20, 10), name: 'bild.png' };
	const brand = await storeImage(db, storage, admin, { purpose: 'brand' }, image);
	const library = await storeImage(
		db,
		storage,
		admin,
		{ areaId: membersAreaId, purpose: 'library' },
		image,
	);
	return { brand: brand.id, db, library: library.id };
}

describe('holding images', () => {
	it('tells which images exist, in the given order', async () => {
		const { brand, db, library } = await withImages();

		await expect(existingMediaIds(db, [library, NOTE, brand])).resolves.toStrictEqual([
			library,
			brand,
		]);
		await expect(existingMediaIds(db, [])).resolves.toStrictEqual([]);
	});

	it('holds the images that exist, only brand images when asked for them', async () => {
		const { brand, db, library } = await withImages();

		await db.transaction(async (tx) => {
			await expect(holdMedia(tx, [brand, library, NOTE])).resolves.toStrictEqual(
				new Set([brand, library]),
			);
			await expect(holdMedia(tx, [brand, library], 'brand')).resolves.toStrictEqual(
				new Set([brand]),
			);
			await expect(holdMedia(tx, [])).resolves.toStrictEqual(new Set());
		});
	});
});
