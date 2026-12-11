import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import {
	auditLog,
	contactOptOuts,
	dateRuleDays,
	dateRuleMails,
	occasions,
} from '@/server/db/schema';
import { insertOccasion } from '@/server/occasions/testing';
import { insertWave, setUpWaveClub } from '@/server/waves/testing';

import { createArchivedOccasionsTask, deleteArchivedOccasion } from './prune-occasions';
import { retentionContext } from './testing';

const ARCHIVED = new Date('2027-01-01T10:00:00Z');

describe('the archived occasions retention task', () => {
	it('deletes an archived occasion without waves with its opt-outs, logbook and days, and logs it', async () => {
		const c = await setUpWaveClub();
		await c.db
			.update(occasions)
			.set({ archivedAt: ARCHIVED })
			.where(eq(occasions.id, c.occasionId));
		await c.db.insert(contactOptOuts).values({
			contactKey: 'nr:1',
			kind: 'member',
			occasionId: c.occasionId,
			scope: 'occasion',
		});
		await c.db.insert(dateRuleMails).values({
			contactKey: 'nr:1',
			occasionDate: '2026-03-12',
			occasionId: c.occasionId,
			state: 'stopped',
			year: 2026,
			years: 40,
		});
		await c.db
			.insert(dateRuleDays)
			.values({ day: '2026-03-12', occasionId: c.occasionId, status: 'done' });
		const recorded: number[] = [];

		const result = await createArchivedOccasionsTask(10).run(
			retentionContext(c.db, {
				record: (n) => {
					recorded.push(n);
				},
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([1]);
		await expect(
			Promise.all([
				c.db.select().from(occasions),
				c.db.select().from(contactOptOuts),
				c.db.select().from(dateRuleMails),
				c.db.select().from(dateRuleDays),
			]),
		).resolves.toStrictEqual([[], [], [], []]);

		const entries = await c.db
			.select()
			.from(auditLog)
			.where(eq(auditLog.action, 'occasion.deleted'));

		expect(entries).toMatchObject([
			{
				actorUserId: null,
				details: { areaId: c.membersAreaId },
				target: `occasion:${c.occasionId}`,
			},
		]);
	});

	it('keeps an archived occasion that has a wave', async () => {
		const c = await setUpWaveClub();
		await insertWave(c.db, c.occasionId);
		await c.db
			.update(occasions)
			.set({ archivedAt: ARCHIVED })
			.where(eq(occasions.id, c.occasionId));

		await expect(
			createArchivedOccasionsTask(10).run(retentionContext(c.db)),
		).resolves.toStrictEqual({ done: true });
		await expect(c.db.select().from(occasions)).resolves.toHaveLength(1);
	});

	it('keeps an active occasion without waves', async () => {
		const c = await setUpWaveClub();

		await createArchivedOccasionsTask(10).run(retentionContext(c.db));

		await expect(c.db.select().from(occasions)).resolves.toHaveLength(1);
		await expect(
			c.db.select().from(auditLog).where(eq(auditLog.action, 'occasion.deleted')),
		).resolves.toHaveLength(0);
	});

	it('works in chunks until no archived occasion without waves is left', async () => {
		const c = await setUpWaveClub();
		await insertOccasion(c.db, c.admin, c.membersAreaId, 'Sommerfest');
		await insertOccasion(c.db, c.admin, c.membersAreaId, 'Jahresfeier');
		await c.db.update(occasions).set({ archivedAt: ARCHIVED });
		const recorded: number[] = [];

		const result = await createArchivedOccasionsTask(1).run(
			retentionContext(c.db, {
				record: (n) => {
					recorded.push(n);
				},
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([1, 1, 1]);
		await expect(c.db.select().from(occasions)).resolves.toHaveLength(0);
	});

	it('refuses to delete an archived occasion that has a wave, as the listing would', async () => {
		const c = await setUpWaveClub();
		await insertWave(c.db, c.occasionId);
		await c.db
			.update(occasions)
			.set({ archivedAt: ARCHIVED })
			.where(eq(occasions.id, c.occasionId));

		await expect(deleteArchivedOccasion(c.db, c.occasionId)).resolves.toBe(false);
		await expect(c.db.select().from(occasions)).resolves.toHaveLength(1);
		await expect(
			c.db.select().from(auditLog).where(eq(auditLog.action, 'occasion.deleted')),
		).resolves.toHaveLength(0);
	});

	it('stops at the deadline and reports more work', async () => {
		const c = await setUpWaveClub();
		await c.db
			.update(occasions)
			.set({ archivedAt: ARCHIVED })
			.where(eq(occasions.id, c.occasionId));

		const result = await createArchivedOccasionsTask(10).run(
			retentionContext(c.db, { deadline: 0 }),
		);

		expect(result).toStrictEqual({ done: false });
		await expect(c.db.select().from(occasions)).resolves.toHaveLength(1);
	});
});
