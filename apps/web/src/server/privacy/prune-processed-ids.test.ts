import { describe, expect, it } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import { processedReports, webhookEvents } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { graphConnection } from '@/server/sending/testing';

import { createProcessedIdsTask } from './prune-processed-ids';
import { monthsBefore } from './retention-limits';
import { retentionContext } from './testing';

const NOW = new Date('2027-06-30T12:00:00Z');
const CUTOFF = monthsBefore(NOW, 6);

describe('the processed ids retention task', () => {
	it('deletes reports and events before the cutoff, counts both and keeps the younger', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		const before = new Date(CUTOFF.getTime() - 1000);
		const after = new Date(CUTOFF.getTime() + 1000);
		await db.insert(processedReports).values([
			{ connectionId, processedAt: before, reportId: 'old-1' },
			{ connectionId, processedAt: before, reportId: 'old-2' },
			{ connectionId, processedAt: before, reportId: 'old-3' },
			{ connectionId, processedAt: after, reportId: 'new-1' },
		]);
		await db.insert(webhookEvents).values([
			{ id: 'msg_old-1', receivedAt: before },
			{ id: 'msg_old-2', receivedAt: before },
			{ id: 'msg_old-3', receivedAt: before },
			{ id: 'msg_new-1', receivedAt: after },
		]);
		let total = 0;

		const result = await createProcessedIdsTask(2).run(
			retentionContext(db, {
				now: NOW,
				record: (n) => {
					total += n;
				},
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(total).toBe(6);
		await expect(db.select().from(processedReports)).resolves.toMatchObject([
			{ reportId: 'new-1' },
		]);
		await expect(db.select().from(webhookEvents)).resolves.toMatchObject([{ id: 'msg_new-1' }]);
	});

	it('stops at the deadline and reports more work', async () => {
		const db = await createTestDb();

		await expect(
			createProcessedIdsTask(2).run(retentionContext(db, { deadline: 0 })),
		).resolves.toStrictEqual({ done: false });
	});
});
