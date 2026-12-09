import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { userWith } from '@/server/contacts/testing';
import { attachments, occasions } from '@/server/db/schema';
import { INVOICE_MAX_FREE_FILES } from '@/server/invoices/limits';
import { OccasionInvalidError, OccasionNotFoundError } from '@/server/occasions/errors';
import { removeOccasion } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';
import type { ObjectStorage } from '@/server/storage/storage';
import { insertWave } from '@/server/waves/testing';

import type { AttachmentRecord } from './attachments';
import {
	checkRoom,
	deleteFreeAttachment,
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENTS,
	MAX_ATTACHMENTS_TOTAL,
	readAttachments,
	removeAttachment,
	storeAttachment,
} from './attachments';
import {
	AttachmentInvalidError,
	AttachmentLockedError,
	AttachmentMissingError,
	AttachmentNotFoundError,
} from './errors';
import { bytesOf, insertBareEntry, pdfBytes, setUpAttachments } from './testing';

const XML = new TextEncoder().encode('<?xml version="1.0"?><Invoice/>');

async function invoiceSetUp(): Promise<
	Awaited<ReturnType<typeof setUpAttachments>> & { invoiceId: string }
> {
	const setUp = await setUpAttachments();
	const invoiceId = await insertOccasion(setUp.db, setUp.admin, setUp.membersAreaId, 'Rechnung', {
		documentType: 'invoice',
	});
	return { ...setUp, invoiceId };
}

describe('files of an invoice occasion', () => {
	it('refuses XML in a manual occasion', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();

		await expect(
			storeAttachment(db, storage, sender, occasionId, { bytes: XML, name: 'rechnung.xml' }),
		).rejects.toMatchObject({ reason: 'type' });
	});

	it('stores XML as rechnung.xml', async () => {
		const { db, invoiceId, sender, storage } = await invoiceSetUp();

		await expect(
			storeAttachment(db, storage, sender, invoiceId, { bytes: XML, name: 'rechnung.xml' }),
		).resolves.toMatchObject({ name: 'rechnung.xml', type: 'application/xml' });
	});

	it('stores a PDF named .xml as a PDF with a .pdf name', async () => {
		const { db, invoiceId, sender, storage } = await invoiceSetUp();

		await expect(
			storeAttachment(db, storage, sender, invoiceId, { bytes: pdfBytes(), name: 'rechnung.xml' }),
		).resolves.toMatchObject({ name: 'rechnung.pdf', type: 'application/pdf' });
	});

	it('allows 20 free files per user and a second user has own room', async () => {
		const { db, invoiceId, membersAreaId, sender, storage } = await invoiceSetUp();
		const second = await userWith(db, { [membersAreaId]: 'send' });
		const add = async (user: typeof sender): Promise<AttachmentRecord> =>
			storeAttachment(db, storage, user, invoiceId, { bytes: pdfBytes(), name: 'a.pdf' });
		for (let index = 0; index < INVOICE_MAX_FREE_FILES; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, the count matters
			await add(sender);
		}

		await expect(add(sender)).rejects.toMatchObject({ reason: 'count' });
		await expect(add(second)).resolves.toBeDefined();
	});

	it('refuses more than 40 MiB of free files per user', async () => {
		const { db, invoiceId, membersAreaId, sender, storage } = await invoiceSetUp();
		const second = await userWith(db, { [membersAreaId]: 'send' });
		const add = async (user: typeof sender, length: number): Promise<AttachmentRecord> =>
			storeAttachment(db, storage, user, invoiceId, { bytes: pdfBytes(length), name: 'a.pdf' });
		for (let index = 0; index < 10; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await add(sender, MAX_ATTACHMENT_BYTES);
		}

		await expect(add(sender, 100)).rejects.toMatchObject({ reason: 'total' });
		await expect(add(second, 100)).resolves.toBeDefined();
	});

	it('keeps 5 files and 20 MiB per occasion across users in a manual occasion', async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const second = await userWith(db, { [membersAreaId]: 'send' });
		const add = async (user: typeof sender): Promise<AttachmentRecord> =>
			storeAttachment(db, storage, user, occasionId, { bytes: pdfBytes(), name: 'a.pdf' });
		for (let index = 0; index < MAX_ATTACHMENTS - 1; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await add(sender);
		}
		await add(second);

		await expect(
			storeAttachment(db, storage, second, occasionId, { bytes: pdfBytes(), name: 'a.pdf' }),
		).rejects.toMatchObject({ reason: 'count' });
	});

	it('rejects an entry file without a wave in the database', async () => {
		const { db, invoiceId, sender, storage } = await invoiceSetUp();
		const record = await storeAttachment(db, storage, sender, invoiceId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		const entryId = await insertBareEntry(db);

		await expect(
			db.update(attachments).set({ entryId }).where(eq(attachments.id, record.id)),
		).rejects.toThrow();

		const waveId = await insertWave(db, invoiceId);
		await db.update(attachments).set({ entryId, waveId }).where(eq(attachments.id, record.id));
		const [row] = await db.select().from(attachments).where(eq(attachments.id, record.id));

		expect(row?.entryId).toBe(entryId);
	});
});

describe(storeAttachment, () => {
	it('stores the object under attachments/<id> and the row', async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const record = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: '../Anmeldung "Süd".pdf',
		});

		expect(record).toMatchObject({
			areaId: membersAreaId,
			name: 'Anmeldung Süd.pdf',
			size: 100,
			type: 'application/pdf',
			waveId: null,
		});
		expect(record.id).toMatch(/^[\w-]{22}$/u);
		await expect(storage.get(`attachments/${record.id}`)).resolves.toMatchObject({
			contentType: 'application/pdf',
			size: 100,
		});

		const [row] = await db.select().from(attachments).where(eq(attachments.id, record.id));

		expect(row).toMatchObject({ createdByUserId: sender.userId, occasionId });
	});

	it('refuses a renamed html file even with a pdf name', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();

		await expect(
			storeAttachment(db, storage, sender, occasionId, {
				bytes: bytesOf('<html><body>x</body></html>'),
				name: 'rechnung.pdf',
			}),
		).rejects.toMatchObject({ reason: 'type' });
		await expect(db.select().from(attachments)).resolves.toHaveLength(0);
	});

	it('refuses files over 4 MiB and a sixth file, but takes five of 4 MiB', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const add = async (length: number): Promise<AttachmentRecord> =>
			storeAttachment(db, storage, sender, occasionId, {
				bytes: pdfBytes(length),
				name: 'a.pdf',
			});

		await expect(add(MAX_ATTACHMENT_BYTES + 1)).rejects.toMatchObject({ reason: 'size' });

		for (let index = 0; index < MAX_ATTACHMENTS; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, the count matters
			await add(MAX_ATTACHMENT_BYTES);
		}

		await expect(add(10)).rejects.toMatchObject({ reason: 'count' });
	});

	it('does not count attachments of a wave or of another occasion', async () => {
		const { admin, db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const other = await insertOccasion(db, admin, membersAreaId, 'Andere');
		const add = async (id: string): Promise<AttachmentRecord> =>
			storeAttachment(db, storage, sender, id, { bytes: pdfBytes(), name: 'x.pdf' });
		for (let index = 0; index < MAX_ATTACHMENTS; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another
			await add(other);
		}

		await expect(add(occasionId)).resolves.toBeDefined();

		await db
			.update(attachments)
			.set({ waveId: await insertWave(db, other) })
			.where(eq(attachments.occasionId, other));

		await expect(add(other)).resolves.toBeDefined();
	});

	it('needs send in the area', async () => {
		const { db, membersAreaId, occasionId, partnersAreaId, storage } = await setUpAttachments();
		const editor = await userWith(db, { [membersAreaId]: 'edit' });
		const elsewhere = await userWith(db, { [partnersAreaId]: 'send' });
		const file = { bytes: pdfBytes(), name: 'a.pdf' };

		await expect(storeAttachment(db, storage, editor, occasionId, file)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(storeAttachment(db, storage, elsewhere, occasionId, file)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it('refuses an unknown occasion', async () => {
		const { db, sender, storage } = await setUpAttachments();

		await expect(
			storeAttachment(db, storage, sender, randomUUID(), { bytes: pdfBytes(), name: 'a.pdf' }),
		).rejects.toBeInstanceOf(OccasionNotFoundError);
	});

	it('refuses a file for an archived occasion and leaves no object behind', async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const editor = await userWith(db, { [membersAreaId]: 'edit' });
		await insertWave(db, occasionId);

		await expect(removeOccasion(db, editor, occasionId, 1)).resolves.toBe('archived');

		const written: string[] = [];
		const watching: ObjectStorage = {
			...storage,
			async put(key, bytes, options): Promise<void> {
				written.push(key);
				await storage.put(key, bytes, options);
			},
		};
		const refused = storeAttachment(db, watching, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});

		await expect(refused).rejects.toBeInstanceOf(OccasionInvalidError);
		await expect(refused).rejects.toMatchObject({ problem: 'archived' });
		expect(written).toStrictEqual([]);
	});

	it('deletes the object again when the row cannot be written', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const deleted: string[] = [];
		const watching: ObjectStorage = {
			...storage,
			async delete(key: string): Promise<void> {
				deleted.push(key);
				await storage.delete(key);
			},
		};
		// The occasion disappears between the permission check and the transaction.
		const racing: ObjectStorage = {
			...watching,
			async put(key, bytes, options): Promise<void> {
				await storage.put(key, bytes, options);
				await db.delete(occasions).where(eq(occasions.id, occasionId));
			},
		};

		await expect(
			storeAttachment(db, racing, sender, occasionId, { bytes: pdfBytes(), name: 'a.pdf' }),
		).rejects.toBeInstanceOf(OccasionNotFoundError);
		expect(deleted).toHaveLength(1);
		await expect(storage.get(deleted.join(''))).resolves.toBeNull();
	});

	describe('when the cleanup fails too', () => {
		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('keeps the refusal and logs the cleanup by its label only', async () => {
			const { db, occasionId, sender, storage } = await setUpAttachments();
			const logged = vi.spyOn(console, 'error').mockReturnValue();
			for (let stored = 0; stored < MAX_ATTACHMENTS; stored += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one file after another
				await storeAttachment(db, storage, sender, occasionId, {
					bytes: pdfBytes(),
					name: `${stored}.pdf`,
				});
			}
			const failing: ObjectStorage = {
				...storage,
				async delete(key: string): Promise<void> {
					await Promise.reject(new Error(`storage down at ${key}`));
				},
			};
			const refused = storeAttachment(db, failing, sender, occasionId, {
				bytes: pdfBytes(),
				name: 'sixth.pdf',
			});

			await expect(refused).rejects.toBeInstanceOf(AttachmentInvalidError);
			await expect(refused).rejects.toMatchObject({ reason: 'count' });
			expect(logged).toHaveBeenCalledOnce();
			expect(JSON.stringify(logged.mock.calls)).not.toContain('attachments/');
		});
	});
});

describe(checkRoom, () => {
	it('refuses a sixth file and more than 20 MiB together', () => {
		expect(() => {
			checkRoom(MAX_ATTACHMENTS, 0, 1);
		}).toThrow(AttachmentInvalidError);
		expect(() => {
			checkRoom(1, MAX_ATTACHMENTS_TOTAL - 9, 10);
		}).toThrow(AttachmentInvalidError);
		expect(() => {
			checkRoom(1, MAX_ATTACHMENTS_TOTAL - 10, 10);
		}).not.toThrow();
	});
});

describe(removeAttachment, () => {
	it('removes the row and the object', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		await removeAttachment(db, storage, sender, id);

		await expect(db.select().from(attachments)).resolves.toHaveLength(0);
		await expect(storage.get(`attachments/${id}`)).resolves.toBeNull();
	});

	it('refuses an attachment of a wave, an unknown one and an editor', async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		const editor = await userWith(db, { [membersAreaId]: 'edit' });

		await expect(removeAttachment(db, storage, editor, id)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(removeAttachment(db, storage, sender, 'x'.repeat(22))).rejects.toBeInstanceOf(
			AttachmentNotFoundError,
		);

		const waveId = await insertWave(db, occasionId);
		await db.update(attachments).set({ waveId }).where(eq(attachments.id, id));

		await expect(removeAttachment(db, storage, sender, id)).rejects.toBeInstanceOf(
			AttachmentLockedError,
		);
		await expect(storage.get(`attachments/${id}`)).resolves.not.toBeNull();
	});

	it("refuses a colleague's free file of an invoice occasion as gone and keeps it", async () => {
		const { db, invoiceId, membersAreaId, sender, storage } = await invoiceSetUp();
		const colleague = await userWith(db, { [membersAreaId]: 'send' });
		const { id } = await storeAttachment(db, storage, sender, invoiceId, {
			bytes: pdfBytes(),
			name: 'rechnung.pdf',
		});

		await expect(removeAttachment(db, storage, colleague, id)).rejects.toBeInstanceOf(
			AttachmentNotFoundError,
		);
		await expect(db.select({ id: attachments.id }).from(attachments)).resolves.toStrictEqual([
			{ id },
		]);
		await expect(storage.get(`attachments/${id}`)).resolves.not.toBeNull();

		await removeAttachment(db, storage, sender, id);

		await expect(db.select().from(attachments)).resolves.toStrictEqual([]);
	});

	it('lets a colleague remove a free file of a manual occasion, whose files are shared', async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const colleague = await userWith(db, { [membersAreaId]: 'send' });
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});

		await removeAttachment(db, storage, colleague, id);

		await expect(db.select().from(attachments)).resolves.toStrictEqual([]);
	});

	it("refuses a colleague's free file once its occasion is gone, but not its uploader's", async () => {
		const { db, membersAreaId, occasionId, sender, storage } = await setUpAttachments();
		const colleague = await userWith(db, { [membersAreaId]: 'send' });
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		await db.delete(occasions).where(eq(occasions.id, occasionId));

		await expect(removeAttachment(db, storage, colleague, id)).rejects.toBeInstanceOf(
			AttachmentNotFoundError,
		);

		await removeAttachment(db, storage, sender, id);

		await expect(db.select().from(attachments)).resolves.toStrictEqual([]);
	});

	it('keeps the row when the object cannot be deleted, so the removal can be repeated', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		const failing: ObjectStorage = {
			...storage,
			async delete(): Promise<void> {
				await Promise.reject(new Error('storage down'));
			},
		};

		await expect(removeAttachment(db, failing, sender, id)).rejects.toThrow('storage down');
		await expect(db.select({ id: attachments.id }).from(attachments)).resolves.toStrictEqual([
			{ id },
		]);

		await removeAttachment(db, storage, sender, id);

		await expect(db.select().from(attachments)).resolves.toStrictEqual([]);
	});
});

describe(deleteFreeAttachment, () => {
	it('deletes the object and the row of a file without a wave', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});

		await expect(deleteFreeAttachment(db, storage, id)).resolves.toBe('deleted');
		await expect(storage.get(`attachments/${id}`)).resolves.toBeNull();
		await expect(deleteFreeAttachment(db, storage, id)).resolves.toBe('gone');
	});

	it('leaves a file that a wave holds, with its object', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const { id } = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		const waveId = await insertWave(db, occasionId);
		await db.update(attachments).set({ waveId }).where(eq(attachments.id, id));

		await expect(deleteFreeAttachment(db, storage, id)).resolves.toBe('locked');
		await expect(storage.get(`attachments/${id}`)).resolves.not.toBeNull();
		await expect(db.select({ id: attachments.id }).from(attachments)).resolves.toStrictEqual([
			{ id },
		]);
	});
});

describe(readAttachments, () => {
	it('reads the bytes with the name and type of each record', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const record = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(30),
			name: 'Plan.pdf',
		});
		const read = await readAttachments(storage, [record]);

		expect(read).toHaveLength(1);
		expect(read[0]).toMatchObject({ contentType: 'application/pdf', filename: 'Plan.pdf' });
		expect(read[0]?.bytes).toHaveLength(30);
	});

	it('throws when an object is missing', async () => {
		const { db, occasionId, sender, storage } = await setUpAttachments();
		const record = await storeAttachment(db, storage, sender, occasionId, {
			bytes: pdfBytes(),
			name: 'a.pdf',
		});
		await storage.delete(`attachments/${record.id}`);

		await expect(readAttachments(storage, [record])).rejects.toBeInstanceOf(AttachmentMissingError);
	});
});
