import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Db } from '@/server/db/client';
import { auditLog } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { getState } from '@/server/system-state';

import { WARNING_RETRY_MS, deliverNotice, waitInMap } from './notice-delivery';
import type { Notice, Recipient } from './notice-delivery';
import type { SystemMailer } from './system-mailer';
import { CapturingMailer } from './testing';

const NOW = new Date('2026-11-29T10:00:00Z');
const RECIPIENTS: readonly Recipient[] = [
	{ email: 'eva@example.org', locale: 'de', name: 'Eva' },
	{ email: 'zoe@example.org', locale: 'en', name: 'Zoe' },
];

/**
 * An async step that records its name.
 *
 * @param record Where the step goes.
 * @param step The name of the step.
 * @returns The step.
 */
function recording(record: (step: string) => void, step: string): () => Promise<void> {
	return async () => {
		record(step);
		await Promise.resolve();
	};
}

/**
 * A notice whose claim, give-back and wait record their steps.
 *
 * @param mailer The mailer.
 * @param record Where the steps go, in order.
 * @param claimed What the claim answers.
 * @returns The notice.
 */
function noticeFor(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer records what it sends
	mailer: SystemMailer,
	record: (step: string) => void,
	claimed = true,
): Notice {
	return {
		audit: { action: 'import.stale_warning', details: { kind: 'test' }, target: 'area:x' },
		claim: async () => {
			record('claim');
			await Promise.resolve();
			return claimed;
		},
		giveBack: recording(record, 'giveBack'),
		logLabel: 'test notice failed',
		mail: (recipient) => ({
			content: { button: null, heading: 'Hinweis', paragraphs: [] },
			locale: recipient.locale,
			subject: 'Hinweis',
			to: recipient.email,
		}),
		mailer,
		recipients: RECIPIENTS,
		wait: { clear: recording(record, 'clear'), start: recording(record, 'start') },
	};
}

/**
 * The activity log entries of the test notices.
 *
 * @param db The database.
 * @returns The entries.
 */
async function entries(db: Db): Promise<(typeof auditLog.$inferSelect)[]> {
	return db.select().from(auditLog).where(eq(auditLog.action, 'import.stale_warning'));
}

/**
 * A mailer whose provider refuses every mail.
 *
 * @returns The mailer.
 */
function refusingMailer(): CapturingMailer {
	const mailer = new CapturingMailer();
	mailer.send = async () => {
		await Promise.resolve();
		throw Object.assign(new Error('refused'), { code: 'graph.unavailable' });
	};
	return mailer;
}

describe(deliverNotice, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('claims, mails every recipient, logs the outcome and ends the wait', async () => {
		const db = await createTestDb();
		const mailer = new CapturingMailer();
		const journal: string[] = [];
		const record = (step: string): void => {
			journal.push(step);
		};
		await expect(deliverNotice(db, noticeFor(mailer, record))).resolves.toBe(true);
		expect(journal).toStrictEqual(['claim', 'clear']);
		expect(mailer.sent.map(({ to }) => to)).toStrictEqual(['eva@example.org', 'zoe@example.org']);
		await expect(entries(db)).resolves.toMatchObject([
			{ actorUserId: null, details: { failed: 0, kind: 'test', sent: 2 }, target: 'area:x' },
		]);
	});

	it('sends nothing when the claim is refused', async () => {
		const db = await createTestDb();
		const mailer = new CapturingMailer();
		const journal: string[] = [];
		const record = (step: string): void => {
			journal.push(step);
		};
		await expect(deliverNotice(db, noticeFor(mailer, record, false))).resolves.toBe(false);
		expect({ journal, sent: mailer.sent }).toStrictEqual({ journal: ['claim'], sent: [] });
		await expect(entries(db)).resolves.toStrictEqual([]);
	});

	it('gives the claim back and waits when nobody was reached, logging codes only', async () => {
		const db = await createTestDb();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const journal: string[] = [];
		const record = (step: string): void => {
			journal.push(step);
		};
		const notice = noticeFor(refusingMailer(), record);
		await expect(deliverNotice(db, notice)).resolves.toBe(false);
		expect(journal).toStrictEqual(['claim', 'giveBack', 'start']);
		expect(errors.mock.calls).toStrictEqual([
			['test notice failed', 'graph.unavailable'],
			['test notice failed', 'graph.unavailable'],
		]);
		await expect(entries(db)).resolves.toStrictEqual([]);
	});

	it('gives the claim back and throws when the log entry fails', async () => {
		const db = await createTestDb();
		await db.execute(sql`alter table audit_log rename to audit_log_gone`);
		const journal: string[] = [];
		const record = (step: string): void => {
			journal.push(step);
		};
		const notice = noticeFor(new CapturingMailer(), record);
		await expect(deliverNotice(db, notice)).rejects.toThrow();
		expect(journal).toStrictEqual(['claim', 'giveBack']);
	});
});

describe(waitInMap, () => {
	it('waits an hour from the failed try and keeps the waits of the other notices', async () => {
		const db = await createTestDb();
		const at = (now: Date, retryKey = 'a'): ReturnType<typeof waitInMap> =>
			waitInMap(db, { map: 'sending_warning_retry', now, retryKey });
		await at(NOW, 'b').start();
		await at(NOW).start();
		const later = new Date(NOW.getTime() + WARNING_RETRY_MS - 1);
		const anHourLater = new Date(NOW.getTime() + WARNING_RETRY_MS);
		const waits = {
			afterAnHour: await at(anHourLater).isWaiting(),
			before: await at(NOW, 'c').isWaiting(),
			withinTheHour: await at(later).isWaiting(),
		};
		await at(NOW).clear();
		await at(NOW, 'c').clear();
		expect(waits).toStrictEqual({ afterAnHour: false, before: false, withinTheHour: true });
		const end = new Date(NOW.getTime() + WARNING_RETRY_MS).toISOString();
		await expect(getState(db, 'sending_warning_retry')).resolves.toStrictEqual({ b: end });
	});
});
