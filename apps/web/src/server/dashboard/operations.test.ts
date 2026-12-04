import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { recordConfirmedImport } from '@/server/contacts/import-state';
import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { mailConnections, outboxEntries, waveContacts } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { Env } from '@/server/env';
import { ForbiddenError } from '@/server/permissions/principal';
import { setSystemSender } from '@/server/sending/senders';
import { graphConnection, senderOn, testEnv } from '@/server/sending/testing';
import { setState } from '@/server/system-state';
import type { CompletedTick } from '@/server/tick/tick';
import type { WaveClub } from '@/server/waves/testing';
import { insertWave, setUpWaveClub } from '@/server/waves/testing';

import { operationsOverview, TICK_STALE_MS } from './operations';

/** 11:00 on Thursday, 2026-12-03, in Berlin. */
const NOW = new Date('2026-12-03T10:00:00.000Z');
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** Tomorrow at the time of `NOW`. */
const TOMORROW = new Date(NOW.getTime() + DAY_MS);
/** 29 and 31 days before `NOW`: within and beyond the 30 days of the bounces. */
const DAYS_29_AGO = new Date(NOW.getTime() - 29 * DAY_MS);
const DAYS_31_AGO = new Date(NOW.getTime() - 31 * DAY_MS);
/** The environment of the tests: without a heartbeat URL. */
const ENV: Env = testEnv();

/**
 * An instant some minutes before `NOW`.
 *
 * @param minutes The minutes.
 * @returns The instant.
 */
function minutesAgo(minutes: number): Date {
	return new Date(NOW.getTime() - minutes * MINUTE_MS);
}

/**
 * Stores the report of a tick that ended at an instant.
 *
 * @param db The database.
 * @param finishedAt When it ended.
 * @param steps The outcome of each step.
 */
async function lastTickAt(
	db: Db,
	finishedAt: Date,
	steps: CompletedTick['steps'] = [{ name: 'outbox', outcome: 'done' }],
): Promise<void> {
	const report: CompletedTick = {
		finishedAt: finishedAt.toISOString(),
		moreWork: false,
		startedAt: new Date(finishedAt.getTime() - MINUTE_MS).toISOString(),
		status: 'completed',
		steps,
	};
	await setState(db, 'last_tick', report);
}

/**
 * A member and a mail of a wave to it that the provider refused.
 *
 * @param c The club.
 * @param waveId The wave.
 * @param name The member's names; its address is made from them.
 * @param name.firstName The first name.
 * @param name.lastName The last name.
 * @throws {Error} When the entry was not inserted.
 */
async function failedMailTo(
	c: WaveClub,
	waveId: string,
	name: Readonly<{ firstName: string; lastName: string }>,
): Promise<void> {
	const email = `${name.firstName}.${name.lastName}@example.org`.toLowerCase();
	const contactId = await insertContact(c.db, { ...name, email, kind: 'member' });
	const [entry] = await c.db
		.insert(outboxEntries)
		.values({
			lastErrorCode: 'graph.recipient',
			priority: 'group',
			recipient: email,
			senderId: c.senderId,
			source: 'wave',
			sourceId: waveId,
			status: 'failed',
			waveId,
		})
		.returning({ id: outboxEntries.id });
	if (entry === undefined) throw new Error('The test entry was not inserted.');
	await c.db.insert(waveContacts).values({
		contactId,
		contactKey: `contact:${contactId}`,
		email,
		entryId: entry.id,
		kind: 'member',
		position: 0,
	});
}

describe(operationsOverview, () => {
	it('names the last tick, a disturbance when it is older than an hour or never ran, and its failed steps', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			lastTick: { at: null, failedSteps: [], stale: true },
		});

		await lastTickAt(db, minutesAgo(61), [
			{ name: 'prune-auth-records', outcome: 'done' },
			{ error: 'Database unavailable', name: 'date-rules', outcome: 'error' },
			{ name: 'outbox', outcome: 'skipped' },
			{ error: 'Timeout', name: 'graph-bounces', outcome: 'error' },
		]);

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			lastTick: {
				at: minutesAgo(61).toISOString(),
				failedSteps: ['date-rules', 'graph-bounces'],
				stale: true,
			},
		});

		await lastTickAt(db, new Date(NOW.getTime() - TICK_STALE_MS));

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			lastTick: { at: minutesAgo(60).toISOString(), failedSteps: [], stale: false },
		});
	});

	it('counts the outbox: planned and due, sending, uncertain, failed, and bounced in 30 days', async () => {
		const c = await setUpWaveClub();
		const waveId = await insertWave(c.db, c.occasionId);
		const entry = (
			status: (typeof outboxEntries.$inferSelect)['status'],
			values: Partial<typeof outboxEntries.$inferInsert> = {},
		): typeof outboxEntries.$inferInsert => ({
			priority: 'group',
			senderId: c.senderId,
			source: 'wave',
			sourceId: waveId,
			status,
			waveId,
			...values,
		});
		await c.db
			.insert(outboxEntries)
			.values([
				entry('planned', { notBefore: minutesAgo(5) }),
				entry('planned', { notBefore: NOW }),
				entry('planned', { notBefore: TOMORROW }),
				entry('sending', { notBefore: minutesAgo(5) }),
				entry('uncertain'),
				entry('failed', { lastErrorCode: 'graph.recipient' }),
				entry('failed', { lastErrorCode: 'missing:contact.firstName' }),
				entry('bounced', { sentAt: DAYS_29_AGO }),
				entry('bounced', { sentAt: DAYS_31_AGO }),
				entry('sent', { sentAt: minutesAgo(5) }),
				entry('skipped', { lastErrorCode: 'noEmail' }),
				entry('cancelled'),
			]);

		await expect(operationsOverview(c.db, c.admin, ENV, NOW)).resolves.toMatchObject({
			outbox: { bounced30d: 1, due: 2, failed: 2, planned: 3, sending: 1, uncertain: 1 },
		});
	});

	it('says whether a heartbeat URL is set', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			heartbeat: false,
		});

		const withHeartbeat = { ...ENV, heartbeatUrl: 'https://monitor.example.org/ping/vereinsbote' };

		await expect(operationsOverview(db, admin, withHeartbeat, NOW)).resolves.toMatchObject({
			heartbeat: true,
		});
	});

	it('tells about the connections, the system sender and the age of the imports', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			imports: {
				members: { lastImportAt: null, stale: false, weeks: 8 },
				partners: { lastImportAt: null },
			},
			noSystemSender: true,
			sending: null,
		});

		const connectionId = await graphConnection(db, admin);
		const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');
		await setSystemSender(db, admin, senderId);
		await db
			.update(mailConnections)
			.set({ disturbedCode: 'graph.unauthorized', disturbedSince: NOW })
			.where(eq(mailConnections.id, connectionId));
		const members = new Date(NOW.getTime() - 63 * DAY_MS);
		const partners = new Date(NOW.getTime() - 3 * DAY_MS);
		await recordConfirmedImport(db, 'member', { at: members, mapping: null });
		await recordConfirmedImport(db, 'partner', { at: partners, mapping: null });

		await expect(operationsOverview(db, admin, ENV, NOW)).resolves.toMatchObject({
			imports: {
				members: { lastImportAt: members, stale: true, weeks: 8 },
				partners: { lastImportAt: partners.toISOString() },
			},
			noSystemSender: false,
			sending: { disturbed: true, secretExpiring: false },
		});
	});

	it('is for admins only', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const sender = await userWith(db, { [membersAreaId]: 'send' });

		await expect(operationsOverview(db, sender, ENV, NOW)).rejects.toThrow(ForbiddenError);

		// An admin without any area sees the section: it holds no contact data.
		const adminWithoutArea = await userWith(db, {}, { isAdmin: true });

		await expect(operationsOverview(db, adminWithoutArea, ENV, NOW)).resolves.toMatchObject({
			noSystemSender: true,
		});
	});

	it('holds no address and no name', async () => {
		const c = await setUpWaveClub();
		const waveId = await insertWave(c.db, c.occasionId);
		await failedMailTo(c, waveId, { firstName: 'Erika', lastName: 'Muster' });
		await c.db
			.update(mailConnections)
			.set({ disturbedCode: 'graph.unauthorized', disturbedSince: NOW })
			.where(eq(mailConnections.id, c.connectionId));
		await lastTickAt(c.db, minutesAgo(5));
		const overview = await operationsOverview(c.db, c.admin, ENV, NOW);

		expect(overview.outbox.failed).toBe(1);

		const json = JSON.stringify(overview);
		for (const secret of ['@', 'Erika', 'Muster', 'Test Admin', 'Microsoft 365', 'Einladungen']) {
			expect(json).not.toContain(secret);
		}
	});
});
