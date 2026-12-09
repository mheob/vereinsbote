/*
 * The files a mail of a wave carries, read from the storage: the files of a wave with the `.ics` of
 * its event (sub-plan 6b) and the own files of an entry of an invoice wave (Design 8.5, 10).
 */
import { and, asc, eq, isNull } from 'drizzle-orm';

import {
	AttachmentMissingError,
	readAttachments,
	toRecord,
} from '@/server/attachments/attachments';
import type { Db } from '@/server/db/client';
import { attachments } from '@/server/db/schema';
import type { MailAttachment } from '@/server/sending/transport';
import type { ObjectStorage } from '@/server/storage/storage';
import { StorageNotConfiguredError } from '@/server/storage/storage';

import type { WaveEvent } from './wave-event';
import { waveEventFiles } from './wave-event';

/**
 * Reads the files of a wave or of an entry from the storage, in the order they were uploaded.
 *
 * @param db The database.
 * @param which The wave (its files without an entry) or the entry.
 * @param storage The object storage, or null when none is set up.
 * @returns The files; null when one of them is gone from the storage.
 * @throws {StorageNotConfiguredError} When there are files but no storage is set up.
 */
// oxlint-disable-next-line max-params -- the database, which files and the storage
async function readFiles(
	db: Db,
	which: Readonly<{ waveId: string } | { entryId: string }>,
	storage: ObjectStorage | null,
): Promise<readonly MailAttachment[] | null> {
	const condition =
		'entryId' in which
			? eq(attachments.entryId, which.entryId)
			: and(eq(attachments.waveId, which.waveId), isNull(attachments.entryId));
	const rows = await db
		.select()
		.from(attachments)
		.where(condition)
		.orderBy(asc(attachments.createdAt), asc(attachments.id));
	if (rows.length === 0) return [];
	if (storage === null) throw new StorageNotConfiguredError();
	try {
		return await readAttachments(
			storage,
			rows.map((row) => toRecord(row)),
		);
	} catch (error) {
		if (error instanceof AttachmentMissingError) return null;
		throw error;
	}
}

/**
 * The files every mail of a wave carries: its stored files (not those of one entry) in the order
 * they were uploaded, then the `.ics` of its event (Design 11.3).
 *
 * @param db The database.
 * @param wave The wave: its id, its event and when it was made.
 * @param ctx The object storage (null when none is set up) and the host of `APP_URL`.
 * @returns The files; null when one of them is gone from the storage.
 * @throws {StorageNotConfiguredError} When the wave has files but no storage is set up.
 */
async function loadFiles(
	db: Db,
	wave: Readonly<{ id: string; event: WaveEvent | null; createdAt: Date }>,
	ctx: Readonly<{ storage: ObjectStorage | null; host: string }>,
): Promise<readonly MailAttachment[] | null> {
	const stored = await readFiles(db, { waveId: wave.id }, ctx.storage);
	return stored === null ? null : [...stored, ...waveEventFiles(wave, ctx.host)];
}

/**
 * The files of one entry of an invoice wave (Design 10), in the order they were uploaded.
 *
 * @param db The database.
 * @param entryId The entry.
 * @param storage The object storage, or null when none is set up.
 * @returns The files; null when one of them is gone from the storage.
 * @throws {StorageNotConfiguredError} When the entry has files but no storage is set up.
 */
async function entryFiles(
	db: Db,
	entryId: string,
	storage: ObjectStorage | null,
): Promise<readonly MailAttachment[] | null> {
	return readFiles(db, { entryId }, storage);
}

export { entryFiles, loadFiles };
