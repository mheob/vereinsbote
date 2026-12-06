/*
 * What the invoice flow asks besides its page: which numbers of the run a wave of the occasion sent
 * before (Design 8.4, „schon verschickt“), and the removal of the user's free files of an earlier
 * run that was never confirmed (8.1, „Verwerfen“). Both need `send` in the occasion's area and the
 * contact list (`invoiceOccasion`).
 */
import { freeAttachmentsOf, removeAttachment } from '@/server/attachments/attachments';
import { AttachmentLockedError, AttachmentNotFoundError } from '@/server/attachments/errors';
import type { Db } from '@/server/db/client';
import type { Principal } from '@/server/permissions/principal';
import type { ObjectStorage } from '@/server/storage/storage';

import { sentInvoiceNumbers } from './sent-numbers';
import { invoiceOccasion } from './suggest';

/** A number of the run that a wave of the occasion sent before, with the wave's time. */
interface SentNumber {
	readonly number: string;
	/** The time of the wave as an ISO instant. */
	readonly at: string;
}

/**
 * Waits for the removal of a file.
 *
 * @param removal The removal.
 * @returns True when it removed the file; false when the file was gone or a wave took it meanwhile.
 * @throws {Error} Any other failure.
 */
async function removedNow(removal: Promise<unknown>): Promise<boolean> {
	try {
		await removal;
		return true;
	} catch (error) {
		if (error instanceof AttachmentNotFoundError || error instanceof AttachmentLockedError) {
			return false;
		}
		throw error;
	}
}

/**
 * The numbers of a run that a wave of the occasion sent before (Design 8.4, „schon verschickt“).
 *
 * @param db The database.
 * @param actor Who sends.
 * @param occasionId The invoice occasion.
 * @param numbers The numbers of the run, trimmed.
 * @returns The numbers sent before with the time of the newest wave that sent each.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the numbers
async function checkInvoiceNumbers(
	db: Db,
	actor: Principal,
	occasionId: string,
	numbers: readonly string[],
): Promise<SentNumber[]> {
	await invoiceOccasion(db, actor, occasionId);
	const sent = await sentInvoiceNumbers(db, occasionId, numbers);
	return [...sent].map(([number, at]) => ({ at: at.toISOString(), number }));
}

/**
 * Removes the free files of the occasion that the user uploaded, but those of the current run
 * (Design 8.1, „Verwerfen“). A file that is gone or that a wave took meanwhile is passed over.
 *
 * @param db The database.
 * @param storage The object storage.
 * @param actor Who removes.
 * @param occasionId The invoice occasion.
 * @param keep The files of the current run.
 * @returns How many files were removed.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the database, the storage, the user, the occasion and the run's files
async function discardOwnInvoiceFiles(
	db: Db,
	storage: ObjectStorage,
	actor: Principal,
	occasionId: string,
	keep: readonly string[],
): Promise<number> {
	await invoiceOccasion(db, actor, occasionId);
	const kept = new Set(keep);
	const files = await freeAttachmentsOf(db, occasionId, actor.userId);
	let removed = 0;
	for (const { id } of files.filter(({ id: fileId, own }) => own && !kept.has(fileId))) {
		// oxlint-disable-next-line no-await-in-loop -- one file after the other, each in its own transaction
		if (await removedNow(removeAttachment(db, storage, actor, id))) removed += 1;
	}
	return removed;
}

export { checkInvoiceNumbers, discardOwnInvoiceFiles };
export type { SentNumber };
