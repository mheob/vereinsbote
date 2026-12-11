import { describe, expect, it } from 'vite-plus/test';

import { setUpClub } from '@/server/contacts/testing';
import { sendQuotaDays, systemState, testMailClaims } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { graphConnection, senderOn } from '@/server/sending/testing';
import { markerKey } from '@/server/system-state';

import {
	createQuotaDaysTask,
	createSenderMarkersTask,
	createTestMailClaimsTask,
} from './prune-leftovers';
import { retentionContext } from './testing';

const NOW = new Date('2026-12-11T12:00:00Z');
const HOUR_MS = 3_600_000;
const GONE_ID = '00000000-0000-4000-8000-000000000000';

describe('the sender markers retention task', () => {
	it('deletes the markers of senders that are gone and keeps the others', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const id = await senderOn(db, admin, await graphConnection(db, admin), 'v@example.org');
		const value = { since: '2026-01-01T00:00:00Z' };
		await db.insert(systemState).values([
			{ key: markerKey(id), value },
			{ key: markerKey(GONE_ID), value },
			{ key: markerKey('00000000-0000-4000-8000-000000000001'), value },
			{ key: 'last_tick', value: 'x' },
			{ key: 'date_rule_preview:area:2026-12-06', value: {} },
			{ key: 'retention_day', value: '2026-12-10' },
		]);
		let total = 0;

		const result = await createSenderMarkersTask(1).run(
			retentionContext(db, {
				now: NOW,
				record: (n) => {
					total += n;
				},
				today: '2026-12-11',
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(total).toBe(2);

		const rows = await db.select().from(systemState);
		const keys = rows.map((row) => row.key).toSorted();

		expect(keys).toStrictEqual(
			[
				markerKey(id),
				'date_rule_preview:area:2026-12-06',
				'last_tick',
				'retention_day',
				'setup_completed_at',
			].toSorted(),
		);
	});

	it('does not treat the underscore of the prefix as a wildcard', async () => {
		const db = await createTestDb();
		await db.insert(systemState).values({ key: 'graphXbouncesXsince:abc', value: 1 });

		await createSenderMarkersTask().run(retentionContext(db, { now: NOW, today: '2026-12-11' }));

		await expect(db.select().from(systemState)).resolves.toHaveLength(1);
	});

	it('stops at the deadline and reports more work', async () => {
		const db = await createTestDb();

		await expect(
			createSenderMarkersTask(1).run(retentionContext(db, { deadline: 0 })),
		).resolves.toStrictEqual({ done: false });
	});
});

describe('the test mail claims retention task', () => {
	it('deletes claims older than a day and keeps the younger', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		await db.insert(testMailClaims).values([
			{ at: new Date(NOW.getTime() - 25 * HOUR_MS), userId: admin.userId },
			{ at: new Date(NOW.getTime() - 26 * HOUR_MS), userId: admin.userId },
			{ at: new Date(NOW.getTime() - 23 * HOUR_MS), userId: admin.userId },
		]);
		let total = 0;

		const result = await createTestMailClaimsTask(1).run(
			retentionContext(db, {
				now: NOW,
				record: (n) => {
					total += n;
				},
				today: '2026-12-11',
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(total).toBe(2);
		await expect(db.select().from(testMailClaims)).resolves.toHaveLength(1);
	});

	it('stops at the deadline and reports more work', async () => {
		const db = await createTestDb();

		await expect(
			createTestMailClaimsTask(1).run(retentionContext(db, { deadline: 0 })),
		).resolves.toStrictEqual({ done: false });
	});
});

describe('the quota days retention task', () => {
	it('deletes days more than seven club days back and keeps the others', async () => {
		const db = await createTestDb();
		await db.insert(sendQuotaDays).values([
			{ count: 1, day: '2026-12-02', scope: 'sender:a' },
			{ count: 1, day: '2026-12-03', scope: 'sender:a' },
			{ count: 1, day: '2026-12-03', scope: 'connection:b' },
			{ count: 1, day: '2026-12-04', scope: 'sender:a' },
			{ count: 1, day: '2026-12-11', scope: 'sender:a' },
		]);
		let total = 0;

		const result = await createQuotaDaysTask(1).run(
			retentionContext(db, {
				now: NOW,
				record: (n) => {
					total += n;
				},
				today: '2026-12-11',
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(total).toBe(3);

		const rows = await db.select().from(sendQuotaDays);
		const days = rows.map((row) => row.day).toSorted();

		expect(days).toStrictEqual(['2026-12-04', '2026-12-11']);
	});

	it('stops at the deadline and reports more work', async () => {
		const db = await createTestDb();

		await expect(
			createQuotaDaysTask(1).run(retentionContext(db, { deadline: 0 })),
		).resolves.toStrictEqual({ done: false });
	});
});
