/*
 * The images a stored mail or layout shows, held while it is written. The daily `logos` task
 * (`server/privacy/prune-logos.ts`) deletes a brand image nothing shows; it locks the image's row
 * `for update`. A writer that read the images before its transaction (a wave confirmation compiles
 * its template, a layout import checks its images) locks them `for key share` inside it: that
 * conflicts with the task's lock and its delete, takes no brand row lock and so adds no lock cycle.
 * Either the task waits and then sees the stored wave or layout and keeps the image, or the writer
 * waits, finds the row gone and refuses.
 */
import { and, eq, inArray } from 'drizzle-orm';

import type { CompiledMail } from '@/mail/render/compile';
import type { Part } from '@/mail/render/parts';
import type { Db } from '@/server/db/client';
import { media } from '@/server/db/schema';

import { parseMediaFileName } from './ids';

/** A file name the app makes, at the start of a text: 22 characters and the extension. */
const FILE_AT_START = /^[\w-]{22}\.(?:jpg|png)/u;

/**
 * The text of parts, a slot as a line break so no address runs across it.
 *
 * @param parts The parts.
 * @returns The text.
 */
function textOf(parts: readonly Part[]): string {
	return parts
		.map((part) => {
			if (part.kind === 'text') return part.value;
			if (part.kind === 'section') return `\n${textOf(part.parts)}\n`;
			return '\n';
		})
		.join('');
}

/**
 * The images of the app a compiled mail shows: every `<origin>/media/<file>` in its subject,
 * preheader, HTML and text, the brand's logos included (the compiler puts brand values in).
 *
 * @param mail The compiled mail.
 * @param appOrigin The origin of the app (`APP_URL`); images of other sites do not count.
 * @returns The media ids, each once, in the order they first appear.
 */
function compiledMediaIds(mail: Readonly<CompiledMail>, appOrigin: string): string[] {
	const prefix = `${appOrigin}/media/`;
	const ids = new Set<string>();
	for (const parts of [mail.subject, mail.preheader, mail.html, mail.text]) {
		// Every piece after the first starts right behind an address of the app's images.
		for (const rest of textOf(parts).split(prefix).slice(1)) {
			const file = FILE_AT_START.exec(rest)?.[0];
			const parsed = file === undefined ? null : parseMediaFileName(file);
			if (parsed !== null) ids.add(parsed.id);
		}
	}
	return [...ids];
}

/**
 * Which of the images exist. A plain read for the moment a mail is compiled: an image that is
 * already gone then is no reason to refuse the mail later.
 *
 * @param db The database.
 * @param ids The images.
 * @returns The ids of those that exist, in the given order.
 */
async function existingMediaIds(db: Db, ids: readonly string[]): Promise<string[]> {
	if (ids.length === 0) return [];
	const rows = await db
		.select({ id: media.id })
		.from(media)
		.where(inArray(media.id, [...ids]));
	const found = new Set(rows.map(({ id }) => id));
	return ids.filter((id) => found.has(id));
}

/**
 * Keeps the images until the transaction ends (`for key share`), so the `logos` task waits for
 * the commit instead of deleting one.
 *
 * @param tx The transaction.
 * @param ids The images.
 * @param purpose Only images of this purpose; any by default.
 * @returns The ids of those that exist (of that purpose) and are now held.
 */
async function holdMedia(
	tx: Db,
	ids: readonly string[],
	purpose?: 'brand',
): Promise<ReadonlySet<string>> {
	if (ids.length === 0) return new Set();
	const rows = await tx
		.select({ id: media.id })
		.from(media)
		.where(
			and(
				inArray(media.id, [...ids]),
				purpose === undefined ? undefined : eq(media.purpose, purpose),
			),
		)
		.for('key share');
	return new Set(rows.map(({ id }) => id));
}

export { compiledMediaIds, existingMediaIds, holdMedia };
