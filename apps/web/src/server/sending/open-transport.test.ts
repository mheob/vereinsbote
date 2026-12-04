import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setUpClub, userWith } from '@/server/contacts/testing';
import { auditLog, mailConnections } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { ForbiddenError } from '@/server/permissions/principal';

import { updateConnection } from './connections';
import { SenderInvalidError, SenderNotFoundError } from './errors';
import { checkConnectionCredentials, openSenderTransport, runSelfTest } from './open-transport';
import { quotaToday } from './quota';
import {
	fakeProviders,
	graphConnection,
	resendConnection,
	senderOn,
	testEnv,
	testKey,
} from './testing';

const NOW = new Date('2026-11-25T10:00:00Z');
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const DISTURBED_SINCE = new Date('2026-11-20T00:00:00Z');

/**
 * A club with a Graph sender whose connection is marked disturbed.
 *
 * @returns The database, the admin and the ids.
 */
async function disturbedGraphClub(): Promise<{
	db: Awaited<ReturnType<typeof createTestDb>>;
	admin: Awaited<ReturnType<typeof setUpClub>>['admin'];
	connectionId: string;
	senderId: string;
}> {
	const db = await createTestDb();
	const { admin } = await setUpClub(db);
	const connectionId = await graphConnection(db, admin);
	const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');
	await db
		.update(mailConnections)
		.set({ disturbedCode: 'graph.unauthorized', disturbedSince: DISTURBED_SINCE })
		.where(eq(mailConnections.id, connectionId));
	return { admin, connectionId, db, senderId };
}

describe(openSenderTransport, () => {
	it('opens a graph transport with scope sender:<id>', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const graphId = await graphConnection(db, admin);
		const sender = await senderOn(db, admin, graphId, 'graph@example.org');
		const opened = await openSenderTransport(db, testEnv(), sender, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});

		expect(opened).toMatchObject({
			connectionId: graphId,
			dailyLimit: null,
			perMinute: 30,
			scope: `sender:${sender}`,
		});
		expect(opened.transport.probe).not.toBeNull();
	});

	it('opens a resend transport with scope connection:<id> and the limits of the connection', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const resendId = await resendConnection(db, admin);
		const sender = await senderOn(db, admin, resendId, 'resend@example.org');
		const opened = await openSenderTransport(db, testEnv(), sender, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});

		expect(opened).toMatchObject({
			connectionId: resendId,
			dailyLimit: 100,
			perMinute: 60,
			scope: `connection:${resendId}`,
		});
		expect(opened.sender.email).toBe('resend@example.org');
		expect(opened.transport.probe).toBeNull();
	});

	it('uses the default limit of a resend account when the connection sets none', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const resendId = await resendConnection(db, admin);
		await db
			.update(mailConnections)
			.set({ dailyLimit: null, perMinute: null })
			.where(eq(mailConnections.id, resendId));
		const sender = await senderOn(db, admin, resendId, 'resend@example.org');
		const opened = await openSenderTransport(db, testEnv(), sender, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});

		expect(opened.perMinute).toBe(600);
		expect(opened.dailyLimit).toBeNull();
	});

	it('refuses an unknown sender', async () => {
		const db = await createTestDb();

		await expect(
			openSenderTransport(db, testEnv(), UNKNOWN_ID, {
				fetch: fakeProviders().fetch,
				now: () => NOW,
			}),
		).rejects.toThrow(SenderNotFoundError);
	});
});

describe(runSelfTest, () => {
	it('runs the self test and stores the restriction result', async () => {
		const { admin, connectionId, db, senderId } = await disturbedGraphClub();
		const restricted = fakeProviders({ probe: HTTP_FORBIDDEN });
		const outcome = await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: restricted.fetch,
			now: () => NOW,
		});

		expect(outcome).toStrictEqual({ restriction: 'restricted', testMail: 'sent', token: 'ok' });

		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(stored).toMatchObject({ restriction: 'restricted', restrictionCheckedAt: NOW });
	});

	it('mails the sender address to the admin and probes the admin mailbox by default', async () => {
		const { admin, db, senderId } = await disturbedGraphClub();
		const providers = fakeProviders();
		await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: providers.fetch,
			now: () => NOW,
		});
		const urls = providers.calls.map((call) => call.url);

		expect(urls.some((url) => url.endsWith('/users/verein%40example.org/sendMail'))).toBe(true);
		expect(urls.some((url) => url.includes('/users/admin%40example.org/messages'))).toBe(true);
	});

	it('stores a readable restriction for a chosen mailbox and ends the disturbance', async () => {
		const { admin, connectionId, db, senderId } = await disturbedGraphClub();
		const readable = fakeProviders({ probe: HTTP_OK });
		const outcome = await runSelfTest(db, testEnv(), admin, senderId, ' Other@example.org ', {
			fetch: readable.fetch,
			now: () => NOW,
		});
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(outcome.restriction).toBe('readable');
		expect(
			readable.calls.some((call) => call.url.includes('/users/other%40example.org/messages')),
		).toBe(true);
		expect(stored).toMatchObject({
			disturbedCode: null,
			disturbedSince: null,
			restriction: 'readable',
		});
	});

	it('logs the outcome without any address', async () => {
		const { admin, db, senderId } = await disturbedGraphClub();
		await runSelfTest(db, testEnv(), admin, senderId, 'other@example.org', {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});
		const entries = await db.select().from(auditLog);
		const logged = entries.filter((entry) => entry.action === 'sender.self_tested');

		expect(logged).toHaveLength(1);
		expect(JSON.stringify(logged)).not.toContain('@');
		expect(logged[0]?.details).toStrictEqual({
			restriction: 'restricted',
			testMail: 'sent',
			token: 'ok',
		});
	});

	it('does not send or clear the disturbance when the token is refused', async () => {
		const { admin, connectionId, db, senderId } = await disturbedGraphClub();
		const refused = fakeProviders({ token: HTTP_UNAUTHORIZED });
		const outcome = await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: refused.fetch,
			now: () => NOW,
		});
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(outcome).toStrictEqual({ restriction: null, testMail: 'failed', token: 'failed' });
		expect(refused.calls.some((call) => call.url.endsWith('/sendMail'))).toBe(false);
		expect(stored?.disturbedSince).toStrictEqual(DISTURBED_SINCE);
	});

	it('counts an accepted test mail against the daily limit of its scope (Design 8.3)', async () => {
		const { admin, db, senderId } = await disturbedGraphClub();
		await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});
		await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: fakeProviders({ token: HTTP_UNAUTHORIZED }).fetch,
			now: () => NOW,
		});

		await expect(quotaToday(db, `sender:${senderId}`, NOW)).resolves.toMatchObject({ used: 1 });
	});

	it('reports a refused test mail of a resend sender', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const resendId = await resendConnection(db, admin);
		const senderId = await senderOn(db, admin, resendId, 'resend@example.org');
		const failing = fakeProviders({ send: HTTP_UNAUTHORIZED });
		const outcome = await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: failing.fetch,
			now: () => NOW,
		});

		expect(outcome).toStrictEqual({ restriction: null, testMail: 'failed', token: 'unchecked' });
	});

	it('sends the test mail of a resend sender to the admin', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const resendId = await resendConnection(db, admin);
		const senderId = await senderOn(db, admin, resendId, 'resend@example.org');
		const working = fakeProviders();
		const outcome = await runSelfTest(db, testEnv(), admin, senderId, null, {
			fetch: working.fetch,
			now: () => NOW,
		});
		const sent = working.calls.find((call) => call.url.endsWith('/emails'));

		expect(outcome).toStrictEqual({ restriction: null, testMail: 'sent', token: 'unchecked' });
		expect(sent?.body).toContain('"to":["admin@example.org"]');
		await expect(quotaToday(db, `connection:${resendId}`, NOW)).resolves.toMatchObject({
			used: 1,
		});
	});

	it('needs an admin', async () => {
		const db = await createTestDb();
		const { admin, membersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [membersAreaId]: 'send' });
		const connectionId = await graphConnection(db, admin);
		const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');

		await expect(
			runSelfTest(db, testEnv(), editor, senderId, null, {
				fetch: fakeProviders().fetch,
				now: () => NOW,
			}),
		).rejects.toThrow(ForbiddenError);
	});

	it('refuses an unknown sender and an invalid probe address', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');
		const deps = { fetch: fakeProviders().fetch, now: () => NOW };

		await expect(runSelfTest(db, testEnv(), admin, UNKNOWN_ID, null, deps)).rejects.toThrow(
			SenderNotFoundError,
		);
		await expect(runSelfTest(db, testEnv(), admin, senderId, 'nope', deps)).rejects.toThrow(
			SenderInvalidError,
		);
	});
});

/**
 * The dependencies of a test run whose restriction probe answers with a status.
 *
 * @param probe The status.
 * @returns `fetch` and the clock.
 */
function probeDeps(probe: number): { fetch: typeof fetch; now: () => Date } {
	return { fetch: fakeProviders({ probe }).fetch, now: () => NOW };
}

describe('restriction warning', () => {
	it('stays when a later test cannot check the restriction', async () => {
		const { admin, connectionId, db, senderId } = await disturbedGraphClub();
		await runSelfTest(db, testEnv(), admin, senderId, null, probeDeps(HTTP_OK));
		await runSelfTest(db, testEnv(), admin, senderId, null, probeDeps(HTTP_NOT_FOUND));
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(stored?.restriction).toBe('readable');
	});

	it('is replaced by a test that finds the restriction in place', async () => {
		const { admin, connectionId, db, senderId } = await disturbedGraphClub();
		await runSelfTest(db, testEnv(), admin, senderId, null, probeDeps(HTTP_OK));
		await runSelfTest(db, testEnv(), admin, senderId, null, probeDeps(HTTP_FORBIDDEN));
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(stored?.restriction).toBe('restricted');
	});
});

describe(checkConnectionCredentials, () => {
	it('ends the disturbance of a graph connection whose token works', async () => {
		const { admin, connectionId, db } = await disturbedGraphClub();
		const result = await checkConnectionCredentials(db, testEnv(), admin, connectionId, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(result).toBe('ok');
		expect(stored?.disturbedSince).toBeNull();
	});

	it('marks a graph connection whose token is refused as disturbed', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		const result = await checkConnectionCredentials(db, testEnv(), admin, connectionId, {
			fetch: fakeProviders({ token: HTTP_UNAUTHORIZED }).fetch,
			now: () => NOW,
		});
		const [stored] = await db
			.select()
			.from(mailConnections)
			.where(eq(mailConnections.id, connectionId));

		expect(result).toBe('failed');
		expect(stored?.disturbedSince).toStrictEqual(NOW);
	});

	it('cannot check a resend connection', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await resendConnection(db, admin);
		const result = await checkConnectionCredentials(db, testEnv(), admin, connectionId, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});

		expect(result).toBe('unchecked');
	});
});

describe('secrets after an update', () => {
	it('opens the transport with the replaced secret', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');
		await updateConnection(
			db,
			admin,
			connectionId,
			{
				clientId: 'client-id-2',
				clientSecret: 'a-new-secret',
				kind: 'graph',
				name: 'Renamed',
				secretExpiresOn: '2028-01-31',
				tenantId: 'tenant-1',
			},
			1,
			await testKey(),
		);
		const opened = await openSenderTransport(db, testEnv(), senderId, {
			fetch: fakeProviders().fetch,
			now: () => NOW,
		});

		expect(opened.connectionId).toBe(connectionId);
	});
});
