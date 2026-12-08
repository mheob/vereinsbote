/*
 * What the wave preparer and the test mail read besides the wave itself, in one module so that
 * they stay small: the files of a wave (with the `.ics` of its event, sub-plan 6b) and (Design 8.5,
 * 8.7) the values, the partner and the own files of an invoice entry, and the checks of the
 * invoice values and files of a test mail.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';

import {
	AttachmentMissingError,
	readAttachments,
	toRecord,
} from '@/server/attachments/attachments';
import type { Db } from '@/server/db/client';
import { attachments, invoiceEntries } from '@/server/db/schema';
import { filesFit } from '@/server/invoices/confirm';
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import type { InvoiceRecipient } from '@/server/invoices/recipient';
import { invoiceRecipients } from '@/server/invoices/recipient';
import { invalidValueKeys, invoiceValues } from '@/server/invoices/values';
import type { MailAttachment } from '@/server/sending/transport';
import type { ObjectStorage } from '@/server/storage/storage';
import { StorageNotConfiguredError } from '@/server/storage/storage';

import type { WaveEvent } from './wave-event';
import { waveEventFiles } from './wave-event';
import type { WaveAttachment } from './waves';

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

/**
 * The invoice values of an entry, from its row.
 *
 * @param db The database.
 * @param entryId The outbox entry.
 * @returns The values by placeholder key; null when the entry has no row.
 */
async function invoiceValuesOfEntry(db: Db, entryId: string): Promise<Map<string, string> | null> {
	const [row] = await db
		.select({
			amount: invoiceEntries.amount,
			currency: invoiceEntries.currency,
			date: invoiceEntries.invoiceDate,
			dueDate: invoiceEntries.dueDate,
			note: invoiceEntries.note,
			number: invoiceEntries.number,
		})
		.from(invoiceEntries)
		.where(eq(invoiceEntries.entryId, entryId));
	return row === undefined ? null : invoiceValues(row);
}

/**
 * The partner with the current invoice address and block, or none when it is gone or no partner.
 *
 * @param db The database.
 * @param contactId The contact the confirmation recorded; null once it was deleted.
 * @returns The partner, or undefined.
 */
async function partnerOf(db: Db, contactId: string | null): Promise<InvoiceRecipient | undefined> {
	if (contactId === null) return undefined;
	const found = await invoiceRecipients(db, [contactId]);
	return found.get(contactId);
}

/**
 * The invoice values of a test mail that are invalid, by placeholder key.
 *
 * @param invoice The values; none for an occasion that is no invoice occasion.
 * @returns The keys; none when the values are fit.
 */
function invalidTestValues(invoice: Readonly<InvoiceValuesInput> | undefined): string[] {
	return invoice === undefined ? [] : invalidValueKeys(invoice);
}

/**
 * Whether the files of an invoice's test mail are fit: none, or the user's own, PDF or XML, one of
 * each type at most (Design 8.6, ruling R10: the rule a confirmation applies).
 *
 * @param files The free files the test mail names.
 * @param userId Who tests.
 * @returns True when fit.
 */
function testFilesFit(files: readonly WaveAttachment[], userId: string): boolean {
	return files.length === 0 || filesFit(files, userId);
}

export { entryFiles, invalidTestValues, invoiceValuesOfEntry, loadFiles, partnerOf, testFilesFit };
export type { InvoiceValuesInput } from '@/server/invoices/limits';
