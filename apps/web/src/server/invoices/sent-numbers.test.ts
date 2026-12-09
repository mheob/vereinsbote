import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { insertBareEntry } from '@/server/attachments/testing';
import type { Db } from '@/server/db/client';
import { invoiceEntries, outboxEntries } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { insertOccasion } from '@/server/occasions/testing';
import { insertWave } from '@/server/waves/testing';

import { sentInvoiceNumbers } from './sent-numbers';
import { setUpInvoiceClub } from './testing';

/**
 * Inserts an entry of a wave with an invoice number and a status.
 *
 * @param db The database.
 * @param occasionId The occasion of the invoice row.
 * @param waveId The wave of the entry.
 * @param number The invoice number.
 * @param status The status of the entry.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of an entry
async function entryWith(
	db: Db,
	occasionId: string,
	waveId: string,
	number: string,
	status: typeof outboxEntries.$inferSelect.status,
): Promise<void> {
	const entryId = await insertBareEntry(db);
	await db.update(outboxEntries).set({ status, waveId }).where(eq(outboxEntries.id, entryId));
	await db.insert(invoiceEntries).values({ entryId, number, occasionId });
}

describe(sentInvoiceNumbers, () => {
	it('gives the time of the wave that sent a number', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const at = new Date('2026-11-20T10:00:00.000Z');
		const waveId = await insertWave(c.db, c.occasionId, { createdAt: at });
		await entryWith(c.db, c.occasionId, waveId, 'RE-1', 'sent');

		await expect(sentInvoiceNumbers(c.db, c.occasionId, ['RE-1', 'RE-2'])).resolves.toStrictEqual(
			new Map([['RE-1', at]]),
		);
	});

	it('gives the newest wave when a number went out twice', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const older = new Date('2026-11-01T10:00:00.000Z');
		const newer = new Date('2026-11-20T10:00:00.000Z');
		await entryWith(
			c.db,
			c.occasionId,
			await insertWave(c.db, c.occasionId, { createdAt: older }),
			'RE-1',
			'sent',
		);
		await entryWith(
			c.db,
			c.occasionId,
			await insertWave(c.db, c.occasionId, { createdAt: newer }),
			'RE-1',
			'failed',
		);

		await expect(sentInvoiceNumbers(c.db, c.occasionId, ['RE-1'])).resolves.toStrictEqual(
			new Map([['RE-1', newer]]),
		);
	});

	it('does not count a cancelled or a skipped entry', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const waveId = await insertWave(c.db, c.occasionId);
		await entryWith(c.db, c.occasionId, waveId, 'RE-1', 'cancelled');
		await entryWith(c.db, c.occasionId, waveId, 'RE-2', 'skipped');

		await expect(sentInvoiceNumbers(c.db, c.occasionId, ['RE-1', 'RE-2'])).resolves.toStrictEqual(
			new Map(),
		);
	});

	it('does not count the same number in another occasion', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const other = await insertOccasion(c.db, c.admin, c.partnersAreaId, 'Andere', {
			documentType: 'invoice',
		});
		await entryWith(c.db, other, await insertWave(c.db, other), 'RE-1', 'sent');

		await expect(sentInvoiceNumbers(c.db, c.occasionId, ['RE-1'])).resolves.toStrictEqual(
			new Map(),
		);
		await expect(sentInvoiceNumbers(c.db, c.occasionId, [])).resolves.toStrictEqual(new Map());
	});

	it('passes over a number with a NUL, which no entry can hold', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const at = new Date('2026-11-20T10:00:00.000Z');
		await entryWith(
			c.db,
			c.occasionId,
			await insertWave(c.db, c.occasionId, { createdAt: at }),
			'RE-1',
			'sent',
		);

		await expect(
			sentInvoiceNumbers(c.db, c.occasionId, ['RE-\u00001', 'RE-1']),
		).resolves.toStrictEqual(new Map([['RE-1', at]]));
	});
});
