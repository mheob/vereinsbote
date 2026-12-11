import { describe, expect, it } from 'vite-plus/test';

import { auditLog } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { parseEnv } from '@/server/env';

import { createAuditLogTask } from './prune-audit-log';
import { monthsBefore } from './retention-limits';
import type { RetentionContext } from './retention-step';

const env = parseEnv({
	APP_SECRET: Buffer.alloc(32, 5).toString('base64'),
	APP_URL: 'https://bote.example.org',
	CRON_SECRET: 'c'.repeat(32),
	DATABASE_URL: 'postgres://x@localhost/x',
});

const NOW = new Date('2026-12-11T12:00:00Z');

/**
 * A context for the task.
 *
 * @param db The database.
 * @param deadline The tick's deadline.
 * @param record Receives every `recordDeleted` call.
 * @returns The context.
 */
function context(
	db: RetentionContext['db'],
	deadline = NOW.getTime() + 3_600_000,
	record: (count: number) => void = () => null,
): RetentionContext {
	return {
		db,
		deadline,
		env,
		months: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
		now: () => NOW,
		recordDeleted: record,
		storage: null,
		subrequests: null,
		today: '2026-12-11',
	};
}

describe('the audit log retention task', () => {
	it('deletes entries before the cutoff and keeps the one a second after it', async () => {
		const db = await createTestDb();
		const cutoff = monthsBefore(NOW, 12);
		await db.insert(auditLog).values([
			{ action: 'area.created', at: new Date(cutoff.getTime() - 1000) },
			{ action: 'area.created', at: new Date(cutoff.getTime() + 1000) },
		]);
		const recorded: number[] = [];
		const result = await createAuditLogTask(10).run(
			context(db, undefined, (n) => {
				recorded.push(n);
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([1]);

		const rest = await db.select().from(auditLog);

		expect(rest).toHaveLength(1);
		expect(rest[0]?.at).toStrictEqual(new Date(cutoff.getTime() + 1000));
	});

	it('works in chunks until nothing old is left', async () => {
		const db = await createTestDb();
		const old = new Date(monthsBefore(NOW, 13));
		await db
			.insert(auditLog)
			.values(Array.from({ length: 5 }, () => ({ action: 'area.created', at: old })));
		const task = createAuditLogTask(2);

		const recorded: number[] = [];

		// One chunk per call is not required; the task loops until done or the deadline.
		await expect(
			task.run(
				context(db, undefined, (n) => {
					recorded.push(n);
				}),
			),
		).resolves.toStrictEqual({
			done: true,
		});
		expect(recorded).toStrictEqual([2, 2, 1]);
	});

	it('stops at the deadline with done false', async () => {
		const db = await createTestDb();
		const old = monthsBefore(NOW, 13);
		await db
			.insert(auditLog)
			.values(Array.from({ length: 3 }, () => ({ action: 'area.created', at: old })));
		const recorded: number[] = [];
		const result = await createAuditLogTask(2).run(
			context(db, NOW.getTime(), (n) => {
				recorded.push(n);
			}),
		);

		expect(result).toStrictEqual({ done: false });
		expect(recorded).toStrictEqual([]);
		await expect(db.select().from(auditLog)).resolves.toHaveLength(3);
	});

	it('reports done when a chunk fills exactly and the next is empty', async () => {
		const db = await createTestDb();
		const old = monthsBefore(NOW, 13);
		await db
			.insert(auditLog)
			.values(Array.from({ length: 4 }, () => ({ action: 'area.created', at: old })));

		const recorded: number[] = [];

		await expect(
			createAuditLogTask(2).run(
				context(db, undefined, (n) => {
					recorded.push(n);
				}),
			),
		).resolves.toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([2, 2, 0]);
	});
});
