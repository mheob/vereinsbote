import { eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vite-plus/test';

import type { Platform } from '@/platform/platform';
import type { SubrequestBudget } from '@/platform/subrequests';
import { createSubrequestBudget } from '@/platform/subrequests';
import { compareCodePoints } from '@/server/compare-code-points';
import { insertContact, setUpClub } from '@/server/contacts/testing';
import { SecretDecryptError } from '@/server/crypto/secrets';
import type { Db, DbHandle } from '@/server/db/client';
import { mailConnections, outboxEntries, senders } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { TickStep } from '@/server/tick/tick';
import { getLastTick, runTick } from '@/server/tick/tick';
import { wavePreparer } from '@/server/waves/preparer';
import { resendUncertain, stopWave } from '@/server/waves/stop';
import type { WaveClub } from '@/server/waves/testing';
import { confirmTestWave, setUpWaveClub, waveEntryIds } from '@/server/waves/testing';

import { openSenderTransport } from './open-transport';
import type { ClaimedEntry, EntryPreparer, PreparedMail } from './outbox';
import { MAX_ATTEMPTS } from './outbox';
import type { OutboxDeps } from './outbox-step';
import { KICK_BUDGET_MS, createOutboxStep, kickOutbox, kickRun } from './outbox-step';
import { quotaToday, scopePause } from './quota';
import type { FakeCall } from './testing';
import { fakeProviders, graphConnection, resendConnection, senderOn, testEnv } from './testing';
import type { OutgoingMail, SendFailureClass, SendResult, Transport } from './transport';

const WAVE_ID = '00000000-0000-4000-8000-0000000000aa';
/** 10:00 in Berlin. */
const START = Date.parse('2026-11-25T09:00:00.000Z');
const BUDGET_MS = 240_000;
const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const OK: SendResult = { ok: true, providerId: 'provider-1' };
const MESSAGE_ID = /^<[\w-]{22}@example\.org>$/u;

type EntryRow = typeof outboxEntries.$inferSelect;

/** A clock the test moves; the step's `sleep` moves it too and is recorded. */
interface TestClock {
	readonly now: () => Date;
	readonly advance: (ms: number) => void;
	readonly sleep: (ms: number) => Promise<void>;
	readonly sleeps: readonly number[];
}

/**
 * A clock that starts at `START`.
 *
 * @returns The clock.
 */
function testClock(): TestClock {
	let current = START;
	const sleeps: number[] = [];
	return {
		advance(ms) {
			current += ms;
		},
		now: () => new Date(current),
		async sleep(ms) {
			sleeps.push(ms);
			current += ms;
			await Promise.resolve();
		},
		sleeps,
	};
}

/**
 * A refusal of the provider.
 *
 * @param failure The class.
 * @param code The code.
 * @returns The result.
 */
function refusal(failure: SendFailureClass, code: string): SendResult {
	return { code, failure, ok: false, retryAfterMs: null };
}

/** An answer that is a refusal until the test opens it. */
interface Gate {
	readonly answer: () => SendResult;
	readonly open: () => void;
}

/**
 * Answers with a refusal until opened, then with `OK`.
 *
 * @param refused The refusal.
 * @returns The gate.
 */
function gate(refused: Readonly<SendResult>): Gate {
	let accepting = false;
	return {
		answer: () => (accepting ? OK : refused),
		open() {
			accepting = true;
		},
	};
}

/** A transport double and the mails it was handed. */
interface TestTransport {
	readonly transport: Transport;
	readonly mails: readonly OutgoingMail[];
	readonly probes: () => number;
}

/**
 * A transport that answers as told.
 *
 * @param answer The answer to the n-th mail (from 0); `throws`: the transport throws an error
 *   that names the address.
 * @param probe The answer to a token check, or null for a transport without one (Resend).
 * @returns The double.
 */
function testTransport(
	answer: (index: number, mail: Readonly<OutgoingMail>) => SendResult | 'throws' = () => OK,
	probe: (() => SendResult) | null = null,
): TestTransport {
	const mails: OutgoingMail[] = [];
	let probes = 0;
	const probeOnce = async (): Promise<SendResult> => {
		probes += 1;
		await Promise.resolve();
		return probe?.() ?? OK;
	};
	return {
		mails,
		probes: () => probes,
		transport: {
			fetchBounces: null,
			probe: probe === null ? null : probeOnce,
			async send(mail) {
				mails.push(mail);
				const answered = answer(mails.length - 1, mail);
				await Promise.resolve();
				if (answered === 'throws') throw new Error(`hang up at ${mail.to}`);
				return answered;
			},
		},
	};
}

/**
 * The address the test preparer sends an entry to.
 *
 * @param entryId The entry.
 * @returns The address.
 */
function addressOf(entryId: string): string {
	return `${entryId}@example.org`;
}

/**
 * The addresses of entries.
 *
 * @param ids The entries.
 * @returns Their addresses.
 */
function addressesOf(ids: readonly string[]): string[] {
	return ids.map((id) => addressOf(id));
}

/**
 * The mail the test preparer makes for an entry.
 *
 * @param claim The entry.
 * @returns The mail.
 */
function testMail(claim: Readonly<ClaimedEntry>): OutgoingMail {
	return {
		attachments: [],
		bcc: null,
		from: { address: 'verein@example.org', name: 'Verein' },
		html: '<p>Hallo</p>',
		idempotencyKey: claim.id,
		kind: 'regular',
		listUnsubscribe: null,
		messageId: claim.messageId,
		replyTo: null,
		subject: 'Hallo',
		text: 'Hallo',
		to: addressOf(claim.id),
	};
}

/** A preparer double and the entries it was handed. */
interface TestPreparer extends EntryPreparer {
	readonly seen: readonly ClaimedEntry[];
}

/**
 * A preparer that hands the test mail, or the given answer for some entries.
 *
 * @param answers The answer per entry id (`throws`: the preparer throws); the test mail for the
 *   others.
 * @returns The preparer.
 */
function testPreparer(
	answers: ReadonlyMap<string, PreparedMail | 'throws'> = new Map(),
): TestPreparer {
	const seen: ClaimedEntry[] = [];
	return {
		async prepare(_db, claim) {
			seen.push({ ...claim });
			await Promise.resolve();
			const answer = answers.get(claim.id);
			if (answer === 'throws') throw new Error('connection lost');
			return answer ?? { kind: 'send', mail: testMail(claim), recipient: addressOf(claim.id) };
		},
		seen,
	};
}

interface StepOptions {
	readonly clock: TestClock;
	readonly transports: ReadonlyMap<string, Transport>;
	/** `null`: no preparer for waves. */
	readonly preparer?: EntryPreparer | null;
	readonly openTransport?: OutboxDeps['openTransport'];
	/** The `fetch` of real transports (`openTransport: openSenderTransport`). */
	readonly fetch?: typeof fetch;
}

/**
 * The outbox step with the transports of the test.
 *
 * @param options The clock, the transport per sender, the preparer and the `fetch`.
 * @returns The step.
 */
function outboxStep(options: Readonly<StepOptions>): TickStep {
	const { clock, preparer = testPreparer(), transports } = options;
	const withTestTransport: OutboxDeps['openTransport'] = async (...args) => {
		const opened = await openSenderTransport(...args);
		const transport = transports.get(opened.sender.id);
		if (transport === undefined) throw new Error('no transport for the sender');
		return { ...opened, transport };
	};
	return createOutboxStep({
		fetch: options.fetch ?? fakeProviders().fetch,
		openTransport: options.openTransport ?? withTestTransport,
		preparers: preparer === null ? {} : { wave: preparer },
		sleep: clock.sleep,
	});
}

/** The test database, the clock, and a run of the step. */
interface Harness {
	readonly db: Db;
	readonly clock: TestClock;
}

/**
 * Runs the step once.
 *
 * @param harness The database and the clock.
 * @param step The step.
 * @param budgetMs The time budget.
 * @param subrequests The subrequest budget of the invocation, or null for none.
 * @returns What the step reports.
 */
// oxlint-disable-next-line max-params -- the harness, the step and the two budgets
async function runStep(
	harness: Readonly<Harness>,
	step: TickStep,
	budgetMs = BUDGET_MS,
	subrequests: SubrequestBudget | null = null,
): Promise<{ moreWork: boolean }> {
	const { clock, db } = harness;
	return step.run({
		db,
		deadline: clock.now().getTime() + budgetMs,
		env: testEnv(),
		now: clock.now,
		storage: null,
		subrequests,
	});
}

type EntryValues = Partial<typeof outboxEntries.$inferInsert>;

/**
 * Plans entries of a sender, due at `START` unless told otherwise.
 *
 * @param db The test database.
 * @param senderId The sender.
 * @param count How many.
 * @param values What differs.
 * @returns Their ids.
 */
// oxlint-disable-next-line max-params -- the database, the sender, the count and the values
async function planEntries(
	db: Db,
	senderId: string | null,
	count: number,
	values: Readonly<EntryValues> = {},
): Promise<string[]> {
	const rows = await db
		.insert(outboxEntries)
		.values(
			Array.from({ length: count }, () => ({
				notBefore: new Date(START),
				priority: 'group' as const,
				senderId,
				source: 'wave' as const,
				sourceId: WAVE_ID,
				...values,
			})),
		)
		.returning({ id: outboxEntries.id });
	return rows.map((row) => row.id);
}

/**
 * Reads entries.
 *
 * @param db The test database.
 * @param ids The entries.
 * @returns The rows, in the order of the ids.
 */
async function readEntries(db: Db, ids: readonly string[]): Promise<EntryRow[]> {
	const rows = await db.select().from(outboxEntries).where(inArray(outboxEntries.id, ids));
	return ids.flatMap((id) => rows.filter((row) => row.id === id));
}

/**
 * Reads one entry.
 *
 * @param db The test database.
 * @param id The entry.
 * @returns The row.
 * @throws {Error} When it does not exist.
 */
async function readEntry(db: Db, id: string): Promise<EntryRow> {
	const [row] = await readEntries(db, [id]);
	if (row === undefined) throw new Error('no such entry');
	return row;
}

/**
 * Answers in turn, then with `OK`.
 *
 * @param answers The answers to the first mails.
 * @returns The answer to the n-th mail.
 */
function inTurn(
	answers: readonly (Readonly<SendResult> | 'throws')[],
): (index: number) => SendResult | 'throws' {
	return (index) => answers[index] ?? OK;
}

/**
 * The wait of a planned entry until its next attempt.
 *
 * @param harness The database and the clock.
 * @param id The entry.
 * @returns The milliseconds from now, or null when it waits for none.
 */
async function pendingWait(harness: Readonly<Harness>, id: string): Promise<number | null> {
	const row = await readEntry(harness.db, id);
	if (row.status !== 'planned' || row.nextAttemptAt === null) return null;
	return row.nextAttemptAt.getTime() - harness.clock.now().getTime();
}

/**
 * The wait of an entry that waits for its next attempt.
 *
 * @param harness The database and the clock.
 * @param id The entry.
 * @returns The milliseconds from now.
 * @throws {Error} When the entry waits for no attempt.
 */
async function waitOf(harness: Readonly<Harness>, id: string): Promise<number> {
	const wait = await pendingWait(harness, id);
	if (wait === null) throw new Error('the entry waits for no attempt');
	return wait;
}

/**
 * Runs the step at every next attempt of an entry until it waits for none.
 *
 * @param harness The database and the clock.
 * @param step The step.
 * @param id The entry.
 * @returns The waits it saw after each run.
 */
async function runUntilSettled(
	harness: Readonly<Harness>,
	step: TickStep,
	id: string,
): Promise<number[]> {
	const waits: number[] = [];
	for (;;) {
		// oxlint-disable-next-line no-await-in-loop -- the attempts follow one another
		await runStep(harness, step);
		// oxlint-disable-next-line no-await-in-loop -- see above
		const wait = await pendingWait(harness, id);
		if (wait === null) return waits;
		waits.push(wait);
		harness.clock.advance(wait);
	}
}

/** A club with a wave of one member's mail. */
interface WaveEntry {
	readonly c: WaveClub;
	readonly db: Db;
	readonly waveId: string;
	readonly id: string;
}

/**
 * A club whose occasion sends through a provider, with a wave to one member confirmed at `START`.
 *
 * @param provider The provider of the occasion's sender.
 * @returns The club, the wave and the id of its one entry.
 */
async function waveEntryOn(provider: 'graph' | 'resend'): Promise<WaveEntry> {
	const c = await setUpWaveClub({ provider });
	await insertContact(c.db, { email: 'mitglied-1@example.org', kind: 'member', memberNumber: '1' });
	const waveId = await confirmTestWave(c, new Date(START));
	const [id = ''] = await waveEntryIds(c.db, waveId);
	return { c, db: c.db, id, waveId };
}

/**
 * The outbox step with the wave preparer and real transports.
 *
 * @param fetchFn The `fetch` of the transports.
 * @param clock The clock.
 * @returns The step.
 */
function waveStep(fetchFn: typeof fetch, clock: TestClock): TickStep {
	return createOutboxStep({
		fetch: fetchFn,
		preparers: { wave: wavePreparer },
		sleep: clock.sleep,
	});
}

/**
 * How many mails went to a provider: Graph's `sendMail` and Resend's `/emails`.
 *
 * @param calls What the fake providers saw.
 * @returns The number of mail requests.
 */
function mailRequests(calls: readonly FakeCall[]): number {
	return calls.filter(({ url }) => url.endsWith('/emails') || url.endsWith('/sendMail')).length;
}

/**
 * The requests that reached Resend's `/emails`: their idempotency keys, how many bodies differ,
 * and the first body.
 *
 * @param calls What the fake providers saw.
 * @returns The keys, the number of distinct bodies and the first body.
 */
function resendRequests(calls: readonly FakeCall[]): {
	keys: (string | null)[];
	versions: number;
	first: string;
} {
	const sends = calls.filter(({ url }) => url.endsWith('/emails'));
	return {
		first: sends[0]?.body ?? '',
		keys: sends.map(({ headers }) => headers.get('idempotency-key')),
		versions: new Set(sends.map(({ body }) => body)).size,
	};
}

/**
 * A club with one Graph sender.
 *
 * @param db The test database.
 * @param values Columns of the sender to set (limits).
 * @returns The sender and its connection.
 */
async function graphSender(
	db: Db,
	values: Readonly<Partial<typeof senders.$inferInsert>> = {},
): Promise<{ senderId: string; connectionId: string }> {
	const { admin } = await setUpClub(db);
	const connectionId = await graphConnection(db, admin);
	const senderId = await senderOn(db, admin, connectionId, 'verein@example.org');
	await db
		.update(senders)
		.set({ ...values, updatedAt: new Date(START) })
		.where(eq(senders.id, senderId));
	return { connectionId, senderId };
}

/**
 * A club with one Resend connection and two senders on it.
 *
 * @param db The test database.
 * @returns The senders and the connection.
 */
async function resendSenders(
	db: Db,
): Promise<{ first: string; second: string; connectionId: string }> {
	const { admin } = await setUpClub(db);
	const connectionId = await resendConnection(db, admin);
	const first = await senderOn(db, admin, connectionId, 'a@example.org');
	const second = await senderOn(db, admin, connectionId, 'b@example.org');
	return { connectionId, first, second };
}

/**
 * Marks a connection as disturbed.
 *
 * @param db The test database.
 * @param connectionId The connection.
 * @param code The code of the refusal.
 * @returns Since when.
 */
async function disturbed(db: Db, connectionId: string, code: string): Promise<Date> {
	const since = new Date(START - HOUR_MS);
	await db
		.update(mailConnections)
		.set({ disturbedCode: code, disturbedSince: since })
		.where(eq(mailConnections.id, connectionId));
	return since;
}

/**
 * The disturbance of a connection.
 *
 * @param db The test database.
 * @param connectionId The connection.
 * @returns Since when and why it is disturbed.
 */
async function disturbance(
	db: Db,
	connectionId: string,
): Promise<{ since: Date | null; code: string | null }> {
	const [row] = await db
		.select({ code: mailConnections.disturbedCode, since: mailConnections.disturbedSince })
		.from(mailConnections)
		.where(eq(mailConnections.id, connectionId));
	return row ?? { code: null, since: null };
}

/**
 * The status, attempts and code of entries.
 *
 * @param rows The rows.
 * @returns One triple per row.
 */
function statesOf(rows: readonly EntryRow[]): [string, number, string | null][] {
	return rows.map((row) => [row.status, row.attempts, row.lastErrorCode]);
}

/**
 * The states of entries in a fixed order, for entries whose order of sending is free.
 *
 * @param rows The rows.
 * @returns The triples, sorted.
 */
function sortedStatesOf(rows: readonly EntryRow[]): [string, number, string | null][] {
	return statesOf(rows).toSorted((a, b) => compareCodePoints(JSON.stringify(a), JSON.stringify(b)));
}

/**
 * Sorts texts by code point.
 *
 * @param texts The texts.
 * @returns A sorted copy.
 */
function sorted(texts: readonly (string | null)[]): (string | null)[] {
	return texts.toSorted((a, b) => compareCodePoints(a ?? '', b ?? ''));
}

/**
 * The work of a kicked run that throws before it hands over a promise.
 *
 * @returns Never.
 * @throws {Error} Always.
 */
// oxlint-disable-next-line typescript/promise-function-async -- the test needs a function that throws before it returns a promise
function throwingRun(): Promise<unknown> {
	throw new Error('kaputt');
}

describe(createOutboxStep, () => {
	it('sends due entries and stores message id and provider id', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const { senderId } = await graphSender(db);
		const due = await planEntries(db, senderId, 2);
		const [later = ''] = await planEntries(db, senderId, 1, {
			notBefore: new Date(START + HOUR_MS),
		});
		const preparer = testPreparer();
		const { mails, transport } = testTransport((_index, mail) => ({
			ok: true,
			providerId: `provider-${mail.to}`,
		}));
		const step = outboxStep({
			clock: harness.clock,
			preparer,
			transports: new Map([[senderId, transport]]),
		});

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const rows = await readEntries(db, [...due, later]);

		expect(
			rows.map((row) => ({
				attempts: row.attempts,
				messageId: MESSAGE_ID.test(String(row.messageId)),
				providerId: row.providerId,
				recipient: row.recipient,
				sentAt: row.sentAt,
				status: row.status,
			})),
		).toStrictEqual([
			...due.map((id) => ({
				attempts: 1,
				messageId: true,
				providerId: `provider-${addressOf(id)}`,
				recipient: addressOf(id),
				sentAt: harness.clock.now(),
				status: 'sent',
			})),
			{
				attempts: 0,
				messageId: false,
				providerId: null,
				recipient: null,
				sentAt: null,
				status: 'planned',
			},
		]);
		expect(sorted(mails.map((mail) => `${mail.to} ${mail.messageId}`))).toStrictEqual(
			sorted(rows.slice(0, 2).map((row) => `${addressOf(row.id)} ${row.messageId}`)),
		);
		expect(preparer.seen.toSorted((a, b) => compareCodePoints(a.id, b.id))).toStrictEqual(
			rows
				.slice(0, 2)
				.toSorted((a, b) => compareCodePoints(a.id, b.id))
				.map((row) => ({
					attempts: 0,
					firstAttemptAt: null,
					id: row.id,
					messageId: row.messageId,
					priority: 'group',
					senderId,
					source: 'wave',
					sourceId: WAVE_ID,
				})),
		);
		await expect(quotaToday(db, `sender:${senderId}`, harness.clock.now())).resolves.toMatchObject({
			used: 2,
		});
	});

	it('sends with the message id, the key and the address of the entry whatever the mail says', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const claim = {
			attempts: 0,
			firstAttemptAt: null,
			id,
			messageId: '<x@example.org>',
			priority: 'group',
			senderId,
			source: 'wave',
			sourceId: WAVE_ID,
		} as const;
		const mail = {
			...testMail(claim),
			idempotencyKey: 'other-key',
			messageId: '<other@example.org>',
			to: 'x@example.org',
		};
		const preparer = testPreparer(
			new Map([[id, { kind: 'send', mail, recipient: addressOf(id) }]]),
		);
		const { mails, transport } = testTransport();
		const transports = new Map([[senderId, transport]]);
		await runStep(harness, outboxStep({ clock: harness.clock, preparer, transports }));
		const row = await readEntry(harness.db, id);

		expect(mails.map((sent) => [sent.to, sent.messageId, sent.idempotencyKey])).toStrictEqual([
			[addressOf(id), row.messageId, id],
		]);
		expect(row.messageId).toMatch(MESSAGE_ID);
	});

	it('throttles to perMinute per scope', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		await planEntries(harness.db, senderId, 31);
		const { mails, transport } = testTransport();
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });
		expect(mails).toHaveLength(31);
		expect(harness.clock.sleeps).toStrictEqual([MINUTE_MS]);
	});

	it('shares the throttle of a resend connection between its senders', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const { connectionId, first, second } = await resendSenders(db);
		await db
			.update(mailConnections)
			.set({ perMinute: 2 })
			.where(eq(mailConnections.id, connectionId));
		await planEntries(db, first, 3);
		await planEntries(db, second, 2);
		const one = testTransport();
		const other = testTransport();
		const transports = new Map([
			[first, one.transport],
			[second, other.transport],
		]);
		await runStep(harness, outboxStep({ clock: harness.clock, transports }));

		expect([one.mails.length, other.mails.length]).toStrictEqual([3, 2]);
		expect(harness.clock.sleeps).toStrictEqual([MINUTE_MS, MINUTE_MS]);
	});

	it('counts the sends of the last minute from an earlier run', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const { senderId } = await graphSender(db);
		await planEntries(db, senderId, 30);
		const { mails, transport } = testTransport();
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		await planEntries(db, senderId, 1, { notBefore: harness.clock.now() });
		harness.clock.advance(10 * SECOND_MS);
		await runStep(harness, step);

		expect(mails).toHaveLength(31);
		expect(harness.clock.sleeps).toStrictEqual([50 * SECOND_MS]);
	});

	it('reports more work when the budget ends before the next window', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		await planEntries(harness.db, senderId, 31);
		const { mails, transport } = testTransport();
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });

		await expect(runStep(harness, step, 30 * SECOND_MS)).resolves.toStrictEqual({
			moreWork: true,
		});
		expect(mails).toHaveLength(30);
		expect(harness.clock.sleeps).toStrictEqual([]);
	});

	it('stops at the subrequest budget of the invocation across senders and runs', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const { admin } = await setUpClub(db);
		const connectionId = await graphConnection(db, admin);
		const first = await senderOn(db, admin, connectionId, 'a@example.org');
		const second = await senderOn(db, admin, connectionId, 'b@example.org');
		const ids = [...(await planEntries(db, first, 3)), ...(await planEntries(db, second, 3))];
		const providers = fakeProviders();
		const step = outboxStep({
			clock: harness.clock,
			fetch: providers.fetch,
			openTransport: openSenderTransport,
			transports: new Map(),
		});
		const sendCalls = (): number =>
			providers.calls.filter((call) => call.url.endsWith('/sendMail')).length;
		// A token and a mail per sender, then a mail each: one request is left, too few for a mail.
		const invocation = createSubrequestBudget(7);

		await expect(runStep(harness, step, BUDGET_MS, invocation)).resolves.toStrictEqual({
			moreWork: false,
		});

		const firstTick = { left: invocation.left(), requests: providers.calls.length };
		await runStep(harness, step, BUDGET_MS, invocation);

		expect({ ...firstTick, mails: sendCalls(), requests: providers.calls.length }).toStrictEqual({
			left: 1,
			mails: 4,
			requests: 6,
		});
		expect(sortedStatesOf(await readEntries(db, ids))).toStrictEqual([
			['planned', 0, null],
			['planned', 0, null],
			['sent', 1, null],
			['sent', 1, null],
			['sent', 1, null],
			['sent', 1, null],
		]);

		await runStep(harness, step, BUDGET_MS, createSubrequestBudget(7));

		expect(sendCalls()).toBe(6);
	});

	it('puts an entry back without an attempt when the platform refuses the request', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { first, second } = await resendSenders(harness.db);
		const ids = [
			...(await planEntries(harness.db, first, 2)),
			...(await planEntries(harness.db, second, 2)),
		];
		const { mails, transport } = testTransport(() => refusal('transient', 'platform.subrequests'));
		const transports = new Map([
			[first, transport],
			[second, transport],
		]);
		const step = outboxStep({ clock: harness.clock, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const rows = await readEntries(harness.db, ids);

		expect({ mails: mails.length, states: sortedStatesOf(rows) }).toStrictEqual({
			mails: 1,
			states: [
				['planned', 0, 'platform.subrequests'],
				['planned', 0, null],
				['planned', 0, null],
				['planned', 0, null],
			],
		});
		expect(rows.map((row) => row.nextAttemptAt)).toStrictEqual([null, null, null, null]);
	});

	it.each([
		[BUDGET_MS, 220],
		[KICK_BUDGET_MS, 15],
	])(
		'leaves the later steps room before a deadline %i ms away (%i sends)',
		async (budgetMs, sends) => {
			const harness = { clock: testClock(), db: await createTestDb() };
			const { senderId } = await graphSender(harness.db, { perMinute: 1000 });
			await planEntries(harness.db, senderId, 250);
			const { mails, transport } = testTransport(() => {
				harness.clock.advance(SECOND_MS);
				return OK;
			});
			const step = outboxStep({
				clock: harness.clock,
				transports: new Map([[senderId, transport]]),
			});

			await expect(runStep(harness, step, budgetMs)).resolves.toStrictEqual({ moreWork: true });
			expect(mails).toHaveLength(sends);
		},
	);

	it('starts no send after the clock passed the deadline between two sends', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		await planEntries(harness.db, senderId, 3);
		const { mails, transport } = testTransport(() => {
			harness.clock.advance(31 * SECOND_MS);
			return OK;
		});
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });

		await expect(runStep(harness, step, 30 * SECOND_MS)).resolves.toStrictEqual({
			moreWork: true,
		});
		expect(mails).toHaveLength(1);
	});

	it('sends personal before group and keeps the reserve', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { senderId } = await graphSender(db, { dailyLimit: 3 });
		const groups = await planEntries(db, senderId, 3);
		const [personalNow = ''] = await planEntries(db, senderId, 1, { priority: 'personal' });
		// Due at 12:00 in Berlin: its share of the limit stays free all morning.
		const [personalLater = ''] = await planEntries(db, senderId, 1, {
			notBefore: new Date(START + 2 * HOUR_MS),
			priority: 'personal',
		});
		const { mails, transport } = testTransport();
		const step = outboxStep({ clock, transports: new Map([[senderId, transport]]) });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const morning = mails.map((mail) => mail.to);
		clock.advance(2 * HOUR_MS);

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const noon = mails.map((mail) => mail.to).slice(morning.length);
		clock.advance(DAY_MS);
		await runStep(harness, step);

		expect({ morning, noon }).toStrictEqual({
			morning: [addressOf(personalNow), expect.toBeOneOf(addressesOf(groups))],
			noon: [addressOf(personalLater)],
		});

		const rows = await readEntries(db, [...groups, personalNow, personalLater]);

		expect(rows.map((row) => row.status)).toStrictEqual(Array.from({ length: 5 }, () => 'sent'));
	});

	it('retries transient failures with growing delays and fails after five attempts', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const { mails, transport } = testTransport(() => refusal('transient', 'graph.server'));
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		const firstWait = await waitOf(harness, id);
		harness.clock.advance(firstWait - 1);
		await runStep(harness, step);

		expect(mails).toHaveLength(1);

		harness.clock.advance(1);
		const waits = [firstWait, ...(await runUntilSettled(harness, step, id))];

		expect(waits).toStrictEqual([300_000, 1_800_000, 7_200_000, 28_800_000]);

		harness.clock.advance(DAY_MS);
		await runStep(harness, step);

		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([
			['failed', 5, 'graph.server'],
		]);
		expect({
			ids: new Set(mails.map((mail) => mail.messageId)).size,
			mails: mails.length,
		}).toStrictEqual({
			ids: 1,
			mails: 5,
		});
	});

	it('fails rejected recipients at once', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const { mails, transport } = testTransport(() => refusal('rejected', 'graph.recipient'));
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		harness.clock.advance(DAY_MS);
		await runStep(harness, step);

		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([
			['failed', 1, 'graph.recipient'],
		]);
		expect(mails).toHaveLength(1);
	});

	it('marks a disturbed connection and keeps its entries without spending attempts', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, senderId } = await graphSender(db);
		const ids = await planEntries(db, senderId, 2);
		const refused = gate(refusal('unauthorized', 'graph.unauthorized'));
		const { mails, probes, transport } = testTransport(refused.answer, refused.answer);
		const step = outboxStep({ clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);
		const whileDisturbed = {
			disturbance: await disturbance(db, connectionId),
			entries: sortedStatesOf(await readEntries(db, ids)),
			mails: mails.length,
			probes: probes(),
		};

		expect(whileDisturbed).toStrictEqual({
			disturbance: { code: 'graph.unauthorized', since: new Date(START) },
			entries: [
				['planned', 0, 'graph.unauthorized'],
				['planned', 0, null],
			],
			mails: 1,
			probes: 1,
		});

		refused.open();
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);
		const afterwards = {
			disturbance: await disturbance(db, connectionId),
			entries: statesOf(await readEntries(db, ids)),
			mails: mails.length,
			probes: probes(),
		};

		expect(afterwards).toStrictEqual({
			disturbance: { code: null, since: null },
			entries: [
				['sent', 1, null],
				['sent', 1, null],
			],
			mails: 3,
			probes: 2,
		});
	});

	it('probes a refused mailbox with one entry instead of a token', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, senderId } = await graphSender(db);
		await planEntries(db, senderId, 3);
		const since = await disturbed(db, connectionId, 'graph.mailbox');
		const refused = gate(refusal('unauthorized', 'graph.mailbox'));
		const { mails, probes, transport } = testTransport(refused.answer, () => OK);
		const step = outboxStep({ clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		const whileRefused = {
			disturbance: await disturbance(db, connectionId),
			mails: mails.length,
			probes: probes(),
		};
		refused.open();
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);

		expect(whileRefused).toStrictEqual({
			disturbance: { code: 'graph.mailbox', since },
			mails: 1,
			probes: 0,
		});
		expect({
			disturbance: await disturbance(db, connectionId),
			mails: mails.length,
			probes: probes(),
		}).toStrictEqual({ disturbance: { code: null, since: null }, mails: 4, probes: 0 });
	});

	it('tries one entry per run on a disturbed resend connection', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, first, second } = await resendSenders(db);
		const since = await disturbed(db, connectionId, 'resend.unauthorized');
		const ids = [...(await planEntries(db, first, 2)), ...(await planEntries(db, second, 1))];
		const refused = gate(refusal('unauthorized', 'resend.unauthorized'));
		const one = testTransport(refused.answer);
		const other = testTransport(refused.answer);
		const transports = new Map([
			[first, one.transport],
			[second, other.transport],
		]);
		const step = outboxStep({ clock, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const tried = one.mails.length + other.mails.length;
		const stillDisturbed = await disturbance(db, connectionId);
		refused.open();
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);

		expect({ stillDisturbed, tried }).toStrictEqual({
			stillDisturbed: { code: 'resend.unauthorized', since },
			tried: 1,
		});
		expect(one.mails.length + other.mails.length).toBe(4);
		await expect(disturbance(db, connectionId)).resolves.toStrictEqual({ code: null, since: null });

		const rows = await readEntries(db, ids);

		expect(rows.map((row) => row.status)).toStrictEqual(['sent', 'sent', 'sent']);
	});

	it('marks the connection disturbed when the credentials cannot be opened', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const { connectionId, senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const openTransport = vi
			.fn<NonNullable<OutboxDeps['openTransport']>>()
			.mockRejectedValue(new SecretDecryptError());
		const step = outboxStep({ clock: harness.clock, openTransport, transports: new Map() });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });
		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([['planned', 0, null]]);
		await expect(disturbance(harness.db, connectionId)).resolves.toStrictEqual({
			code: 'outbox.credentials',
			since: new Date(START),
		});
		expect(log).toHaveBeenCalledWith('outbox transport not opened', 'SecretDecryptError');

		log.mockRestore();
	});

	it('leaves the connection alone when opening a transport fails for another reason', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { connectionId, senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const openTransport = vi
			.fn<NonNullable<OutboxDeps['openTransport']>>()
			.mockRejectedValue(new Error('connection reset'));
		const step = outboxStep({ clock: harness.clock, openTransport, transports: new Map() });

		await expect(runStep(harness, step)).rejects.toThrow('connection reset');
		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([['planned', 0, null]]);
		await expect(disturbance(harness.db, connectionId)).resolves.toStrictEqual({
			code: null,
			since: null,
		});
	});

	it('pauses the scope on a quota refusal without spending attempts', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, first, second } = await resendSenders(db);
		const ids = [...(await planEntries(db, first, 2)), ...(await planEntries(db, second, 2))];
		const { mails, transport } = testTransport(() => ({
			...refusal('quota', 'resend.quota'),
			retryAfterMs: 3 * HOUR_MS,
		}));
		const transports = new Map([
			[first, transport],
			[second, transport],
		]);
		const step = outboxStep({ clock, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		clock.advance(2 * HOUR_MS);

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const rows = await readEntries(db, ids);

		expect({
			claimed: rows.filter((row) => row.claimedAt !== null).length,
			mails: mails.length,
			pause: await scopePause(db, `connection:${connectionId}`),
			states: sortedStatesOf(rows),
		}).toStrictEqual({
			claimed: 1,
			mails: 1,
			pause: { code: 'resend.quota', until: new Date(START + 3 * HOUR_MS) },
			states: [
				['planned', 0, 'resend.quota'],
				['planned', 0, null],
				['planned', 0, null],
				['planned', 0, null],
			],
		});
	});

	it('probes a paused scope with one entry once the pause ends and lifts it on acceptance', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, first } = await resendSenders(db);
		const ids = await planEntries(db, first, 3);
		const refused = gate(refusal('quota', 'resend.quota'));
		const { mails, transport } = testTransport(refused.answer);
		const step = outboxStep({ clock, transports: new Map([[first, transport]]) });
		const scope = `connection:${connectionId}` as const;
		await runStep(harness, step);
		clock.advance(HOUR_MS);

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const whileRefused = { mails: mails.length, pause: await scopePause(db, scope) };
		refused.open();
		clock.advance(HOUR_MS);
		await runStep(harness, step);

		expect(whileRefused).toStrictEqual({
			mails: 2,
			pause: { code: 'resend.quota', until: new Date(START + 2 * HOUR_MS) },
		});
		await expect(scopePause(db, scope)).resolves.toBeNull();
		expect(mails).toHaveLength(5);
		expect(statesOf(await readEntries(db, ids))).toStrictEqual(ids.map(() => ['sent', 1, null]));
	});

	it('marks entries stuck in sending for ten minutes as uncertain and never resends them', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { senderId } = await graphSender(db);
		const [id = ''] = await planEntries(db, senderId, 1, {
			claimedAt: new Date(START),
			messageId: '<stuck@example.org>',
			status: 'sending',
		});
		const { mails, transport } = testTransport();
		const step = outboxStep({ clock, transports: new Map([[senderId, transport]]) });
		clock.advance(10 * MINUTE_MS);
		await runStep(harness, step);
		const atTenMinutes = statesOf([await readEntry(db, id)]);
		clock.advance(1);
		await runStep(harness, step);
		const afterwards = statesOf([await readEntry(db, id)]);
		clock.advance(DAY_MS);
		await runStep(harness, step);

		expect({ afterwards, atTenMinutes }).toStrictEqual({
			afterwards: [['uncertain', 0, 'outbox.interrupted']],
			atTenMinutes: [['sending', 0, null]],
		});
		expect(mails).toHaveLength(0);
	});

	it('marks an unclear send as uncertain at once and never resends it', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const { senderId } = await graphSender(harness.db);
		const ids = await planEntries(harness.db, senderId, 2);
		const answers = [refusal('uncertain', 'graph.timeout'), 'throws'] as const;
		const { mails, transport } = testTransport(inTurn(answers));
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });
		await runStep(harness, step);
		harness.clock.advance(DAY_MS);
		await runStep(harness, step);
		const states = statesOf(await readEntries(harness.db, ids));

		expect(states.map(([status, attempts]) => [status, attempts])).toStrictEqual([
			['uncertain', 1],
			['uncertain', 1],
		]);
		expect(sorted(states.map((state) => state[2]))).toStrictEqual(['graph.timeout', 'outbox.send']);
		expect(mails).toHaveLength(2);
		expect(JSON.stringify(log.mock.calls)).not.toContain('@example.org');

		log.mockRestore();
	});

	it('stops the connection after an unclear send and pauses its scope for a while', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const { connectionId, first, second } = await resendSenders(db);
		const ids = [...(await planEntries(db, first, 2)), ...(await planEntries(db, second, 2))];
		const { mails, transport } = testTransport(inTurn(['throws']));
		const transports = new Map([
			[first, transport],
			[second, transport],
		]);
		const step = outboxStep({ clock, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const afterIncident = {
			mails: mails.length,
			pause: await scopePause(db, `connection:${connectionId}`),
			states: sortedStatesOf(await readEntries(db, ids)),
		};
		clock.advance(10 * MINUTE_MS);
		await runStep(harness, step);
		const whilePaused = mails.length;
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);

		expect({ afterIncident, whilePaused }).toStrictEqual({
			afterIncident: {
				mails: 1,
				pause: { code: 'outbox.send', until: new Date(START + 15 * MINUTE_MS) },
				states: [
					['planned', 0, null],
					['planned', 0, null],
					['planned', 0, null],
					['uncertain', 1, 'outbox.send'],
				],
			},
			whilePaused: 1,
		});
		expect(mails).toHaveLength(4);
		await expect(scopePause(db, `connection:${connectionId}`)).resolves.toBeNull();

		log.mockRestore();
	});

	it('waits the retry-after of a transient answer with the whole scope', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { clock, db } = harness;
		const { connectionId, first, second } = await resendSenders(db);
		const ids = [...(await planEntries(db, first, 2)), ...(await planEntries(db, second, 2))];
		const throttled = { ...refusal('transient', 'resend.throttled'), retryAfterMs: 10 * MINUTE_MS };
		const { mails, transport } = testTransport(inTurn([throttled]));
		const transports = new Map([
			[first, transport],
			[second, transport],
		]);
		const step = outboxStep({ clock, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });

		const rows = await readEntries(db, ids);
		const throttledAt = {
			mails: mails.length,
			pause: await scopePause(db, `connection:${connectionId}`),
			states: sortedStatesOf(rows),
			waits: rows.map((row) => row.nextAttemptAt).filter((at) => at !== null),
		};
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);
		const whilePaused = mails.length;
		clock.advance(5 * MINUTE_MS);
		await runStep(harness, step);

		expect({ throttledAt, whilePaused }).toStrictEqual({
			throttledAt: {
				mails: 1,
				pause: { code: 'resend.throttled', until: new Date(START + 10 * MINUTE_MS) },
				states: [
					['planned', 0, null],
					['planned', 0, null],
					['planned', 0, null],
					['planned', 1, 'resend.throttled'],
				],
				waits: [new Date(START + 10 * MINUTE_MS)],
			},
			whilePaused: 1,
		});
		expect(mails).toHaveLength(5);
		expect(statesOf(await readEntries(db, ids)).map(([status]) => status)).toStrictEqual([
			'sent',
			'sent',
			'sent',
			'sent',
		]);
	});

	it('stops the scope for the run after a transient answer without retry-after', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const { senderId } = await graphSender(db);
		const ids = await planEntries(db, senderId, 3);
		const { mails, transport } = testTransport(inTurn([refusal('transient', 'graph.server')]));
		const step = outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });
		expect({
			mails: mails.length,
			pause: await scopePause(db, `sender:${senderId}`),
			states: sortedStatesOf(await readEntries(db, ids)),
		}).toStrictEqual({
			mails: 1,
			pause: null,
			states: [
				['planned', 0, null],
				['planned', 0, null],
				['planned', 1, 'graph.server'],
			],
		});
	});

	it('drops the lane of a sender for the run when its preparer throws', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const { first, second } = await resendSenders(db);
		const broken = await planEntries(db, first, 2);
		const working = await planEntries(db, second, 2);
		const preparer = testPreparer(new Map(broken.map((id) => [id, 'throws'] as const)));
		const { mails, transport } = testTransport();
		const transports = new Map([
			[first, transport],
			[second, transport],
		]);
		const step = outboxStep({ clock: harness.clock, preparer, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });
		expect({
			broken: sortedStatesOf(await readEntries(db, broken)),
			mails: mails.length,
			working: statesOf(await readEntries(db, working)),
		}).toStrictEqual({
			broken: [
				['planned', 0, null],
				['planned', 1, 'outbox.prepare'],
			],
			mails: 2,
			working: [
				['sent', 1, null],
				['sent', 1, null],
			],
		});
		expect(log).toHaveBeenCalledWith('outbox entry not prepared', 'Error');

		log.mockRestore();
	});

	it('keeps a state that was set while the mail was on its way', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { db } = harness;
		const warn = vi.spyOn(console, 'warn').mockReturnValue();
		const { senderId } = await graphSender(db);
		const [id = ''] = await planEntries(db, senderId, 1);
		const transport: Transport = {
			fetchBounces: null,
			probe: null,
			async send() {
				// Another run turned the entry uncertain in the meantime.
				await db.update(outboxEntries).set({ status: 'uncertain' }).where(eq(outboxEntries.id, id));
				return OK;
			},
		};
		await runStep(
			harness,
			outboxStep({ clock: harness.clock, transports: new Map([[senderId, transport]]) }),
		);

		expect(statesOf([await readEntry(db, id)])).toStrictEqual([['uncertain', 0, null]]);
		expect(warn).toHaveBeenCalledWith('outbox entry changed while sending', 'sent');
		await expect(quotaToday(db, `sender:${senderId}`, harness.clock.now())).resolves.toMatchObject({
			used: 1,
		});

		warn.mockRestore();
	});

	it('records skip and fail from the preparer', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		const [skipped = '', failed = ''] = await planEntries(harness.db, senderId, 2);
		const preparer = testPreparer(
			new Map<string, PreparedMail>([
				[skipped, { kind: 'skip', reason: 'suppressed' }],
				[failed, { code: 'missing:contact.firstName', kind: 'fail' }],
			]),
		);
		const { mails, transport } = testTransport();
		const transports = new Map([[senderId, transport]]);
		await runStep(harness, outboxStep({ clock: harness.clock, preparer, transports }));

		expect(mails).toHaveLength(0);
		expect(statesOf(await readEntries(harness.db, [skipped, failed]))).toStrictEqual([
			['skipped', 0, 'suppressed'],
			['failed', 0, 'missing:contact.firstName'],
		]);
	});

	it('fails an entry whose source has no preparer', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const { senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const { mails, transport } = testTransport();
		const transports = new Map([[senderId, transport]]);
		const step = outboxStep({ clock: harness.clock, preparer: null, transports });

		await expect(runStep(harness, step)).resolves.toStrictEqual({ moreWork: false });
		expect(mails).toHaveLength(0);
		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([
			['failed', 0, 'outbox.noSource'],
		]);
	});

	it('retries an entry whose preparer throws', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const { senderId } = await graphSender(harness.db);
		const [id = ''] = await planEntries(harness.db, senderId, 1);
		const preparer = testPreparer(new Map([[id, 'throws']]));
		const { mails, transport } = testTransport();
		const transports = new Map([[senderId, transport]]);
		await runStep(harness, outboxStep({ clock: harness.clock, preparer, transports }));

		expect(mails).toHaveLength(0);
		await expect(readEntry(harness.db, id)).resolves.toMatchObject({
			attempts: 1,
			lastErrorCode: 'outbox.prepare',
			nextAttemptAt: new Date(START + 5 * MINUTE_MS),
			status: 'planned',
		});
		expect(log).toHaveBeenCalledWith('outbox entry not prepared', 'Error');

		log.mockRestore();
	});

	it('retries a resend mail of a wave with the same message id, key and content, uncertain after 23 hours', async () => {
		const { db, id } = await waveEntryOn('resend');
		const providers = fakeProviders({ send: 500 });
		const clock = testClock();
		const harness = { clock, db };
		const step = waveStep(providers.fetch, clock);
		await runStep(harness, step);
		clock.advance(await waitOf(harness, id));
		await runStep(harness, step);
		const row = await readEntry(db, id);

		expect(row).toMatchObject({
			attempts: 2,
			firstAttemptAt: new Date(START),
			lastErrorCode: 'resend.server',
			status: 'planned',
		});
		expect(resendRequests(providers.calls)).toMatchObject({
			first: expect.stringContaining(`"Message-ID":"${row.messageId}"`) as unknown,
			keys: [id, id],
			versions: 1,
		});
		expect(resendRequests(providers.calls).first).toMatch(
			/"List-Unsubscribe":"<https:\/\/bote\.example\.org\/unsubscribe\/[\w-]+>"/u,
		);

		clock.advance(DAY_MS);
		await runStep(harness, step);
		clock.advance(DAY_MS);
		await runStep(harness, step);

		await expect(readEntry(db, id)).resolves.toMatchObject({
			attempts: 2,
			lastErrorCode: 'outbox.keyExpired',
			status: 'uncertain',
		});
		expect(resendRequests(providers.calls)).toMatchObject({ keys: [id, id], versions: 1 });
	});

	it.each([
		{
			provider: 'resend',
			requests: 0,
			state: { attempts: 1, lastErrorCode: 'outbox.keyExpired', status: 'uncertain' },
		},
		{ provider: 'graph', requests: 1, state: { attempts: 2, status: 'sent' } },
	] as const)(
		'stops a retry due 30 hours after the first attempt before any request: $provider',
		async ({ provider, requests, state }) => {
			const { db, id } = await waveEntryOn(provider);
			// Planned 22 hours after its first attempt, due 8 hours later.
			await db
				.update(outboxEntries)
				.set({
					attempts: 1,
					firstAttemptAt: new Date(START),
					lastErrorCode: 'resend.server',
					messageId: '<retry@example.org>',
					nextAttemptAt: new Date(START + 30 * HOUR_MS),
				})
				.where(eq(outboxEntries.id, id));
			const providers = fakeProviders();
			const clock = testClock();
			clock.advance(30 * HOUR_MS);
			await runStep({ clock, db }, waveStep(providers.fetch, clock));

			await expect(readEntry(db, id)).resolves.toMatchObject(state);
			expect(mailRequests(providers.calls)).toBe(requests);
		},
	);

	it.each([
		{ answer: 200, state: { attempts: 1, lastErrorCode: null, status: 'sent' } },
		{ answer: 500, state: { attempts: 1, lastErrorCode: 'resend.server', status: 'planned' } },
	] as const)(
		'sends a resent entry once with its key, past its attempts and its key window: $answer',
		async ({ answer, state }) => {
			const { c, db, id } = await waveEntryOn('resend');
			await db
				.update(outboxEntries)
				.set({
					attempts: MAX_ATTEMPTS,
					firstAttemptAt: new Date(START),
					lastErrorCode: 'outbox.keyExpired',
					messageId: '<resent@example.org>',
					status: 'uncertain',
				})
				.where(eq(outboxEntries.id, id));
			await resendUncertain(db, c.sender, id);
			const providers = fakeProviders({ send: answer });
			const clock = testClock();
			clock.advance(2 * DAY_MS);
			await runStep({ clock, db }, waveStep(providers.fetch, clock));

			await expect(readEntry(db, id)).resolves.toMatchObject({
				...state,
				firstAttemptAt: clock.now(),
				messageId: '<resent@example.org>',
			});
			expect(resendRequests(providers.calls)).toMatchObject({ keys: [id], versions: 1 });
		},
	);

	it('never sends an entry planned again after its wave was stopped', async () => {
		const { c, db, id, waveId } = await waveEntryOn('resend');

		await expect(stopWave(db, c.sender, waveId)).resolves.toStrictEqual({ cancelled: 1 });

		// What an outcome stored while the stop was still being made could leave behind.
		await db.update(outboxEntries).set({ status: 'planned' }).where(eq(outboxEntries.id, id));
		const providers = fakeProviders();
		const clock = testClock();
		await runStep({ clock, db }, waveStep(providers.fetch, clock));

		await expect(readEntry(db, id)).resolves.toMatchObject({ attempts: 0, status: 'cancelled' });
		expect(mailRequests(providers.calls)).toBe(0);
	});

	it('cancels an entry of a wave stopped while its mail was on the way instead of retrying it', async () => {
		const { c, db, waveId } = await waveEntryOn('resend');
		const providers = fakeProviders({ send: 500 });
		const stops: { cancelled: number }[] = [];
		const stopWhileSending: typeof fetch = async (input, init) => {
			stops.push(await stopWave(db, c.sender, waveId));
			return providers.fetch(input, init);
		};
		const clock = testClock();
		await runStep({ clock, db }, waveStep(stopWhileSending, clock));

		expect(stops).toStrictEqual([{ cancelled: 0 }]);

		const rows = await db.select().from(outboxEntries).where(eq(outboxEntries.waveId, waveId));

		expect(statesOf(rows)).toStrictEqual([['cancelled', 1, 'resend.server']]);
	});

	it('starts the run of a preparer once per run of the step', async () => {
		const db = await createTestDb();
		const { senderId } = await graphSender(db);
		await planEntries(db, senderId, 2);
		const clock = testClock();
		const preparer = testPreparer();
		const runs: number[] = [];
		const startRun = (): EntryPreparer['prepare'] => {
			runs.push(runs.length);
			return preparer.prepare;
		};
		const transports = new Map([[senderId, testTransport().transport]]);
		const step = outboxStep({ clock, preparer: { ...preparer, startRun }, transports });
		await runStep({ clock, db }, step);

		expect({ prepared: preparer.seen.length, runs: runs.length }).toStrictEqual({
			prepared: 2,
			runs: 1,
		});

		await planEntries(db, senderId, 1);
		await runStep({ clock, db }, step);

		expect({ prepared: preparer.seen.length, runs: runs.length }).toStrictEqual({
			prepared: 3,
			runs: 2,
		});
	});

	it('fails planned entries whose sender is gone', async () => {
		const harness = { clock: testClock(), db: await createTestDb() };
		await setUpClub(harness.db);
		const [id = ''] = await planEntries(harness.db, null, 1);
		await runStep(harness, outboxStep({ clock: harness.clock, transports: new Map() }));

		expect(statesOf([await readEntry(harness.db, id)])).toStrictEqual([
			['failed', 0, 'outbox.noSender'],
		]);
	});
});

describe(kickOutbox, () => {
	it('runs the work in the background of the platform', async () => {
		const handed: Promise<unknown>[] = [];
		const platform: Platform = {
			name: 'cloudflare',
			waitUntil(promise) {
				handed.push(promise);
			},
		};
		const run = vi.fn<() => Promise<string>>().mockResolvedValue('done');
		kickOutbox(platform, run);

		expect(() => {
			kickOutbox(platform, throwingRun);
		}).not.toThrow();
		await expect(Promise.allSettled(handed)).resolves.toStrictEqual([
			{ status: 'fulfilled', value: 'done' },
			{ reason: new Error('kaputt'), status: 'rejected' },
		]);
		// Workers keep work after the response for 30 seconds only.
		expect(KICK_BUDGET_MS).toBeLessThan(30 * SECOND_MS);
	});
});

/**
 * A kick run on a test database that records what its step saw and the end of the database.
 *
 * @param db The database the run opens.
 * @returns The run, its step, the end of its database and its budget.
 */
function recordingKick(db: Db): {
	run: () => Promise<unknown>;
	step: ReturnType<typeof vi.fn<TickStep['run']>>;
	end: ReturnType<typeof vi.fn<() => Promise<void>>>;
	subrequests: SubrequestBudget;
} {
	const step = vi.fn<TickStep['run']>().mockResolvedValue({ moreWork: false });
	const end = vi.fn<() => Promise<void>>().mockResolvedValue();
	const subrequests = createSubrequestBudget(10);
	const run = kickRun({
		env: { ...testEnv(), heartbeatUrl: 'https://heartbeat.example.org/ping' },
		openDb: vi.fn<() => Promise<DbHandle>>().mockResolvedValue({ db, end }),
		steps: [{ name: 'outbox', run: step }],
		storage: null,
		subrequests,
	});
	return { end, run, step, subrequests };
}

describe(kickRun, () => {
	it('runs the steps on a database of its own with the budget of the invocation', async () => {
		const db = await createTestDb();
		const kick = recordingKick(db);

		// Nothing is opened before the run starts, after the response.
		expect(kick.end).not.toHaveBeenCalled();

		const before = Date.now();

		await expect(kick.run()).resolves.toMatchObject({ status: 'completed' });

		const seen = kick.step.mock.calls.map(([ctx]) => ({
			db: ctx.db,
			kickBudget: ctx.deadline - before >= KICK_BUDGET_MS,
			subrequests: ctx.subrequests,
		}));

		expect(seen).toStrictEqual([{ db, kickBudget: true, subrequests: kick.subrequests }]);
		expect(kick.end).toHaveBeenCalledOnce();
	});

	it('leaves the last run of the ticks as it was: the dashboard shows the scheduler (ruling R24)', async () => {
		const db = await createTestDb();
		vi.spyOn(console, 'error').mockReturnValue();
		// The last tick of the scheduler, with a failed step.
		const failing = vi.fn<TickStep['run']>().mockRejectedValue(new Error('kaputt'));
		const lastTick = await runTick({
			db,
			env: testEnv(),
			steps: [{ name: 'graph-bounces', run: failing }],
			storage: null,
		});
		const kick = recordingKick(db);

		await expect(kick.run()).resolves.toMatchObject({ status: 'completed' });
		expect(kick.step).toHaveBeenCalledOnce();
		await expect(getLastTick(db)).resolves.toStrictEqual(lastTick);
		expect(lastTick).toMatchObject({ steps: [{ name: 'graph-bounces', outcome: 'error' }] });

		vi.restoreAllMocks();
	});

	it('pings no heartbeat: only the ticks report to the monitor', async () => {
		const kick = recordingKick(await createTestDb());
		const pinged = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
		await kick.run();

		expect(pinged).not.toHaveBeenCalled();

		pinged.mockRestore();
	});

	it('ends its database when the run fails', async () => {
		const db = await createTestDb();
		// Without the table of the tick lock no run can start.
		await db.execute(sql`drop table system_state`);
		const kick = recordingKick(db);

		await expect(kick.run()).rejects.toThrow();
		expect(kick.step).not.toHaveBeenCalled();
		expect(kick.end).toHaveBeenCalledOnce();
	});
});
