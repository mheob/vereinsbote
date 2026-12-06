import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { insertBareEntry } from '@/server/attachments/testing';
import { userWith } from '@/server/contacts/testing';
import { attachments, invoiceEntries, outboxEntries } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { ForbiddenError } from '@/server/permissions/principal';
import { createMemoryStorage } from '@/server/storage/memory';
import { insertWave } from '@/server/waves/testing';

import { checkInvoiceNumbers, discardOwnInvoiceFiles } from './flow-requests';
import { setUpInvoiceClub, uploadInvoicePdf } from './testing';

describe(checkInvoiceNumbers, () => {
	it('gives the numbers sent before with the time of their wave', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const at = new Date('2026-11-20T10:00:00.000Z');
		const waveId = await insertWave(c.db, c.occasionId, { createdAt: at });
		const entryId = await insertBareEntry(c.db);
		await c.db
			.update(outboxEntries)
			.set({ status: 'sent', waveId })
			.where(eq(outboxEntries.id, entryId));
		await c.db.insert(invoiceEntries).values({ entryId, number: 'RE-1', occasionId: c.occasionId });

		await expect(
			checkInvoiceNumbers(c.db, c.sender, c.occasionId, ['RE-1', 'RE-2']),
		).resolves.toStrictEqual([{ at: at.toISOString(), number: 'RE-1' }]);
	});

	it('needs the right to send', async () => {
		const c = await setUpInvoiceClub(await createTestDb());

		await expect(checkInvoiceNumbers(c.db, c.editor, c.occasionId, ['RE-1'])).rejects.toThrow(
			ForbiddenError,
		);
	});
});

describe(discardOwnInvoiceFiles, () => {
	it('removes the free files of the user but those of the run', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const storage = createMemoryStorage();
		const colleague = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		await uploadInvoicePdf(c.db, c.sender, c.occasionId, { name: 'alt.pdf', storage });
		const kept = await uploadInvoicePdf(c.db, c.sender, c.occasionId, { name: 'neu.pdf', storage });
		const others = await uploadInvoicePdf(c.db, colleague, c.occasionId, { storage });
		const removed = await discardOwnInvoiceFiles(c.db, storage, c.sender, c.occasionId, [kept]);

		expect(removed).toBe(1);

		const left = await c.db.select({ id: attachments.id }).from(attachments);

		expect(left.map(({ id }) => id).toSorted()).toStrictEqual([kept, others].toSorted());
	});
});
