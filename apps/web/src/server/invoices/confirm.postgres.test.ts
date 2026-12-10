import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { deleteFreeAttachment, storeAttachment } from '@/server/attachments/attachments';
import { pdfBytes } from '@/server/attachments/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { attachments, waves } from '@/server/db/schema';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import { APP_ORIGIN } from '@/server/templates/testing';

import { confirmInvoices } from './confirm';
import type { InvoiceClub } from './testing';
import { insertInvoicePartner, setUpInvoiceClub } from './testing';

/*
 * `confirmInvoices` on PostgreSQL, racing the deletion of a free file. PGlite runs one statement at
 * a time, so it cannot show the race. It needs `TEST_POSTGRES_URL` (a user who may create
 * databases) and is skipped without it. It works in a database of its own, which it drops at the
 * end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const ROUNDS = 20;
const MAX_DELAY_MS = 25;
const VALUES = {
	amount: '10.00',
	currency: 'EUR',
	date: '2026-11-30',
	dueDate: '2026-12-14',
	note: '',
};

/** What one round of the race needs. */
interface Round {
	readonly c: InvoiceClub;
	readonly memory: ObjectStorage;
	readonly one: Db;
	readonly other: Db;
	readonly round: number;
}

/**
 * Deletes a free file after a random pause. The pause is blind: it does not wait for any step of
 * the confirmation, it only makes the deletion land at different points over the rounds (before
 * the checks, between them and the transaction, or at the lock inside it). Either outcome of the
 * race is valid; the rounds assert only consistency.
 *
 * @param db The database.
 * @param storage The storage.
 * @param id The file.
 * @returns What `deleteFreeAttachment` answered.
 */
async function deletedAfterPause(
	db: Db,
	storage: ObjectStorage,
	id: string,
): ReturnType<typeof deleteFreeAttachment> {
	await delay(Math.random() * MAX_DELAY_MS);
	return deleteFreeAttachment(db, storage, id);
}

/**
 * Confirms an invoice with a new file while the file is deleted, and tells what became of it:
 * `confirmed` when the file hangs on its entry with its object, `refused` when the confirmation
 * refused it and it is gone with its object, else what went wrong.
 *
 * @param race The databases, the storage, the club and the number of the round.
 * @returns `confirmed`, `refused` or a description of the inconsistency.
 */
async function raceRound(race: Readonly<Round>): Promise<string> {
	const { c, memory, one, other, round } = race;
	const contactId = await insertInvoicePartner(one, `K-R${round}`);
	const file = await storeAttachment(one, memory, c.sender, c.occasionId, {
		bytes: pdfBytes(),
		name: `r${round}.pdf`,
	});
	const invoice = {
		attachmentIds: [file.id],
		contactId,
		values: { ...VALUES, number: `R-${round}` },
	};
	const input = {
		invoices: [invoice],
		notBefore: null,
		occasionId: c.occasionId,
		requestId: randomUUID(),
	};
	const [confirmed, deleted] = await Promise.all([
		confirmInvoices(other, c.sender, input, APP_ORIGIN, new Date()),
		deletedAfterPause(one, memory, file.id),
	]);
	const [row] = await one.select().from(attachments).where(eq(attachments.id, file.id));
	const object = await memory.get(`attachments/${file.id}`);
	if ('waveId' in confirmed) {
		const linked =
			row?.entryId !== undefined && row.entryId !== null && row.waveId === confirmed.waveId;
		return deleted === 'locked' && linked && object !== null
			? 'confirmed'
			: `confirmed, ${deleted}`;
	}
	const gone = row === undefined && object === null && deleted === 'deleted';
	return gone && confirmed.refused.reason === 'files' ? 'refused' : `refused, ${deleted}`;
}

/**
 * Runs the rounds one after the other.
 *
 * @param base What each round needs but its number.
 * @returns The outcome of every round.
 */
async function raceRounds(base: Readonly<Omit<Round, 'round'>>): Promise<string[]> {
	const outcomes: string[] = [];
	for (let round = 0; round < ROUNDS; round += 1) {
		// oxlint-disable-next-line no-await-in-loop -- the race is the point of each round
		outcomes.push(await raceRound({ ...base, round }));
	}
	return outcomes;
}

/**
 * Confirms the same run twice at once and tells what the two answers were: `same` when both carry
 * one wave, whose entries exist once, `same, existing` when one of them was marked `existing`.
 *
 * @param race The databases, the storage, the club and the number of the round.
 * @returns `same`, `same, existing` or a description of the inconsistency.
 */
async function doubleClickRound(race: Readonly<Round>): Promise<string> {
	const { c, memory, one, other, round } = race;
	const contactId = await insertInvoicePartner(one, `K-D${round}`);
	const file = await storeAttachment(one, memory, c.sender, c.occasionId, {
		bytes: pdfBytes(),
		name: `d${round}.pdf`,
	});
	const invoice = {
		attachmentIds: [file.id],
		contactId,
		values: { ...VALUES, number: `D-${round}` },
	};
	const input = {
		invoices: [invoice],
		notBefore: null,
		occasionId: c.occasionId,
		requestId: randomUUID(),
	};
	const answers = await Promise.all([
		confirmInvoices(one, c.sender, input, APP_ORIGIN, new Date()),
		confirmInvoices(other, c.sender, input, APP_ORIGIN, new Date()),
	]);
	const ids = new Set(answers.map((answer) => ('waveId' in answer ? answer.waveId : 'refused')));
	const [made] = await one
		.select({ n: count() })
		.from(waves)
		.where(eq(waves.requestId, input.requestId));
	if (ids.size !== 1 || ids.has('refused') || made?.n !== 1)
		return `inconsistent ${[...ids].join(',')}`;
	return answers.some((answer) => 'existing' in answer && answer.existing) ? 'existing' : 'same';
}

/**
 * The outcomes that are neither a clean confirmation nor a clean refusal.
 *
 * @param outcomes The outcomes of the rounds.
 * @param clean The outcomes that are consistent.
 * @returns The inconsistent ones.
 */
function inconsistent(outcomes: readonly string[], clean: readonly string[]): string[] {
	return outcomes.filter((outcome) => !clean.includes(outcome));
}

/**
 * Runs the double-click rounds one after the other.
 *
 * @param base What each round needs but its number.
 * @returns The outcome of every round.
 */
async function doubleClickRounds(base: Readonly<Omit<Round, 'round'>>): Promise<string[]> {
	const outcomes: string[] = [];
	for (let round = 0; round < ROUNDS; round += 1) {
		// oxlint-disable-next-line no-await-in-loop -- the race is the point of each round
		outcomes.push(await doubleClickRound({ ...base, round }));
	}
	return outcomes;
}

describe.skipIf(serverUrl === '')(
	'confirmInvoices on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let first: DbHandle | undefined;
		let second: DbHandle | undefined;
		let club: InvoiceClub | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			first = openPgDb(url.href);
			second = openPgDb(url.href);
			await runMigrations(first.db);
			club = await setUpInvoiceClub(first.db);
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await first?.end();
			await second?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		}, SETUP_TIMEOUT_MS);

		/**
		 * What the race needs: the club and both connections.
		 *
		 * @returns The club, the two databases and a storage.
		 * @throws {Error} When the test database is not set up.
		 */
		const setUp = (): Omit<Round, 'round'> => {
			if (club === undefined || first === undefined || second === undefined) {
				throw new Error('The test database is not set up.');
			}
			return { c: club, memory: createMemoryStorage(), one: first.db, other: second.db };
		};

		it('keeps a file with its object or refuses it, never both gone and linked (a smoke test: confirm.test.ts pins the race)', async () => {
			const outcomes = await raceRounds(setUp());

			expect(inconsistent(outcomes, ['confirmed', 'refused'])).toStrictEqual([]);
		});

		it('gives both of two confirmations of one flow at once the same single wave', async () => {
			const outcomes = await doubleClickRounds(setUp());

			expect(inconsistent(outcomes, ['same', 'existing'])).toStrictEqual([]);
			expect(outcomes).toContain('existing');
		});
	},
);
