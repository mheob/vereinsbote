import { eq } from 'drizzle-orm';
import type { Mock } from 'vite-plus/test';
import { describe, expect, it, vi } from 'vite-plus/test';

import type { Db } from '@/server/db/client';
import { auditLog } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { parseEnv } from '@/server/env';
import { getState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';

import type { RetentionContext, RetentionTask } from './retention-step';
import { createRetentionStep, RETENTION_TASKS } from './retention-step';

const env = parseEnv({
	APP_SECRET: Buffer.alloc(32, 5).toString('base64'),
	APP_URL: 'https://bote.example.org',
	CRON_SECRET: 'c'.repeat(32),
	DATABASE_URL: 'postgres://x@localhost/x',
});

const HOUR_MS = 3_600_000;
const NOON = new Date('2026-12-11T12:00:00Z');

function context(db: Db, now: Date, deadline: number = now.getTime() + HOUR_MS): TickContext {
	return { db, deadline, env, now: () => now, storage: null, subrequests: null };
}

type Run = Mock<RetentionTask['run']>;

interface Probe {
	readonly run: Run;
	readonly task: RetentionTask;
}

/**
 * A mocked `run` whose body may record deletions and may throw (as a rejection).
 *
 * @param body What the task does.
 * @returns The mock.
 */
function runOf(body: (ctx: RetentionContext) => Readonly<{ done: boolean }>): Run {
	// oxlint-disable-next-line typescript/promise-function-async, typescript/require-await -- a plain arrow keeps a throw a rejection without an await
	return vi.fn<RetentionTask['run']>().mockImplementation((ctx) => {
		try {
			return Promise.resolve(body(ctx));
		} catch (error) {
			return Promise.reject(error instanceof Error ? error : new Error('failed'));
		}
	});
}

function probe(name: string, outcome: Readonly<{ deleted: number; done: boolean }>): Probe {
	const run = runOf((ctx) => {
		if (outcome.deleted > 0) ctx.recordDeleted(outcome.deleted);
		return { done: outcome.done };
	});
	return { run, task: { name, run } };
}

function failingProbe(name: string, message: string): Probe {
	const run: Run = vi.fn<RetentionTask['run']>().mockRejectedValue(new Error(message));
	return { run, task: { name, run } };
}

function deletingThenFailingProbe(name: string, deleted: number): Probe {
	const run = runOf((ctx) => {
		ctx.recordDeleted(deleted);
		throw new Error('boom');
	});
	return { run, task: { name, run } };
}

async function auditEntries(db: Db): Promise<(typeof auditLog.$inferSelect)[]> {
	return db.select().from(auditLog).where(eq(auditLog.action, 'retention.ran'));
}

const DONE = { deleted: 0, done: true };

describe('the retention tasks', () => {
	it('lists the tasks in their order', () => {
		expect(RETENTION_TASKS.map(({ name }) => name)).toStrictEqual([
			'orphanMarks',
			'waves',
			'archivedOccasions',
			'dateRuleMails',
			'dateRuleDays',
			'auditLog',
			'processedIds',
			'senderMarkers',
			'testMailClaims',
			'quotaDays',
			'logos',
			'orphans',
		]);
	});

	it('names every task once, because the counts are keyed by name', () => {
		const names = RETENTION_TASKS.map(({ name }) => name);

		expect(new Set(names).size).toBe(names.length);
	});
});

describe('the retention step', () => {
	it('is named retention', () => {
		expect(createRetentionStep([]).name).toBe('retention');
	});

	it('runs the tasks in order and remembers the club day', async () => {
		const db = await createTestDb();
		const first = probe('first', DONE);
		const second = probe('second', DONE);
		const step = createRetentionStep([first.task, second.task]);
		const result = await step.run(context(db, NOON));

		expect(result).toStrictEqual({ moreWork: false });
		expect(Math.min(...second.run.mock.invocationCallOrder)).toBeGreaterThan(
			Math.max(...first.run.mock.invocationCallOrder),
		);
		await expect(getState(db, 'retention_day')).resolves.toBe('2026-12-11');
	});

	it('runs nothing a second time on the same club day', async () => {
		const db = await createTestDb();
		const first = probe('first', DONE);
		const step = createRetentionStep([first.task]);
		await step.run(context(db, NOON));
		// 22:59 UTC is still the 11th in Berlin.
		const result = await step.run(context(db, new Date('2026-12-11T22:59:00Z')));

		expect(result).toStrictEqual({ moreWork: false });
		expect(first.run).toHaveBeenCalledOnce();
	});

	it('runs again on the next club day, which starts at midnight in Berlin', async () => {
		const db = await createTestDb();
		const first = probe('first', DONE);
		const step = createRetentionStep([first.task]);
		await step.run(context(db, NOON));
		await step.run(context(db, new Date('2026-12-11T23:00:00Z')));

		expect(first.run).toHaveBeenCalledTimes(2);
		await expect(getState(db, 'retention_day')).resolves.toBe('2026-12-12');
	});

	it('hands the periods and the club day to the tasks', async () => {
		const db = await createTestDb();
		const first = probe('first', DONE);
		await createRetentionStep([first.task]).run(context(db, NOON));

		expect(first.run).toHaveBeenCalledWith(
			expect.objectContaining({
				months: { auditLogMonths: 12, orphanMonths: 12, sendLogMonths: 6 },
				today: '2026-12-11',
			}),
		);
	});

	it('stops at a task that is not done, asks for a follow-up and leaves the day unset', async () => {
		const db = await createTestDb();
		const first = probe('first', { deleted: 2, done: false });
		const second = probe('second', DONE);
		const step = createRetentionStep([first.task, second.task]);
		const result = await step.run(context(db, NOON));

		expect(result).toStrictEqual({ moreWork: true });
		expect(second.run).not.toHaveBeenCalled();
		await expect(getState(db, 'retention_day')).resolves.toBeNull();
	});

	it('continues with the unfinished task on the next tick', async () => {
		const db = await createTestDb();
		const first = probe('first', { deleted: 2, done: false });
		const step = createRetentionStep([first.task]);
		await step.run(context(db, NOON));
		await step.run(context(db, NOON));

		expect(first.run).toHaveBeenCalledTimes(2);
	});

	it('goes on after a failing task and throws an AggregateError that names it', async () => {
		const db = await createTestDb();
		const first = failingProbe('first', 'boom ann@example.org');
		const second = probe('second', { deleted: 4, done: true });
		const step = createRetentionStep([first.task, second.task]);
		const failure = await step.run(context(db, NOON)).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(AggregateError);
		expect(failure).toHaveProperty('errors.0.message', 'retention task first failed');
		expect(second.run).toHaveBeenCalledOnce();
	});

	it('leaves the day unset after a failure but still logs what was deleted', async () => {
		const db = await createTestDb();
		const first = failingProbe('first', 'boom');
		const second = probe('second', { deleted: 4, done: true });
		await createRetentionStep([first.task, second.task])
			.run(context(db, NOON))
			.catch(() => null);

		await expect(getState(db, 'retention_day')).resolves.toBeNull();
		await expect(auditEntries(db)).resolves.toHaveLength(1);
	});

	it('counts what a task deleted before it threw and still throws', async () => {
		const db = await createTestDb();
		const first = deletingThenFailingProbe('first', 7);
		const step = createRetentionStep([first.task, probe('second', DONE).task]);
		const failure = await step.run(context(db, NOON)).catch((error: unknown) => error);
		const entries = await auditEntries(db);

		expect(failure).toBeInstanceOf(AggregateError);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ details: { first: 7 } });
		await expect(getState(db, 'retention_day')).resolves.toBeNull();
	});

	it('sums several recordings of one task', async () => {
		const db = await createTestDb();
		const run = runOf((ctx) => {
			ctx.recordDeleted(2);
			ctx.recordDeleted(3);
			return { done: true };
		});
		await createRetentionStep([{ name: 'sum', run }]).run(context(db, NOON));
		const entries = await auditEntries(db);

		expect(entries[0]).toMatchObject({ details: { sum: 5 } });
	});

	it('writes one retention.ran entry with the counts above zero', async () => {
		const db = await createTestDb();
		const step = createRetentionStep([
			probe('one', { deleted: 3, done: true }).task,
			probe('two', DONE).task,
		]);
		await step.run(context(db, NOON));
		const entries = await auditEntries(db);

		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ actorUserId: null, details: { one: 3 }, target: null });
	});

	it('writes no entry when nothing was deleted', async () => {
		const db = await createTestDb();
		await createRetentionStep([probe('one', DONE).task]).run(context(db, NOON));

		await expect(auditEntries(db)).resolves.toHaveLength(0);
	});

	it('starts no task once the deadline has passed', async () => {
		const db = await createTestDb();
		const first = probe('first', DONE);
		const result = await createRetentionStep([first.task]).run(context(db, NOON, NOON.getTime()));

		expect(result).toStrictEqual({ moreWork: true });
		expect(first.run).not.toHaveBeenCalled();
	});
});
