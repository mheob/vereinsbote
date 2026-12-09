/*
 * Invoice numbers sent before (Design 8.4): the flow warns about a number a wave of the occasion
 * has an entry for that was neither cancelled nor skipped. The warning does not stop anything.
 * No rights check: the caller checks (`invoiceOccasion`).
 */
import { and, eq, inArray, max, notInArray } from 'drizzle-orm';

import type { Db } from '@/server/db/client';
import { invoiceEntries, outboxEntries, waves } from '@/server/db/schema';

/**
 * When each of some invoice numbers was last sent: the time of the newest wave of the occasion with
 * an entry of that number whose status is not `cancelled` and not `skipped`.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param numbers The invoice numbers.
 * @returns The time of the newest such wave by number; numbers never sent are missing.
 */
async function sentInvoiceNumbers(
	db: Db,
	occasionId: string,
	numbers: readonly string[],
): Promise<Map<string, Date>> {
	// PostgreSQL text holds no NUL: no entry has such a number, and a query with one fails.
	const asked = numbers.filter((number) => !number.includes('\u0000'));
	if (asked.length === 0) return new Map();
	const rows = await db
		.select({ at: max(waves.createdAt), number: invoiceEntries.number })
		.from(invoiceEntries)
		.innerJoin(outboxEntries, eq(outboxEntries.id, invoiceEntries.entryId))
		.innerJoin(waves, eq(waves.id, outboxEntries.waveId))
		.where(
			and(
				eq(invoiceEntries.occasionId, occasionId),
				eq(waves.occasionId, occasionId),
				inArray(invoiceEntries.number, asked),
				notInArray(outboxEntries.status, ['cancelled', 'skipped']),
			),
		)
		.groupBy(invoiceEntries.number);
	return new Map(rows.flatMap(({ at, number }) => (at === null ? [] : [[number, at] as const])));
}

export { sentInvoiceNumbers };
