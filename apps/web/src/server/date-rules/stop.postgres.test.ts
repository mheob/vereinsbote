import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { userWith } from '@/server/contacts/testing';
import type { Db, DbHandle } from '@/server/db/client';
import { runMigrations } from '@/server/db/migrate';
import { openPgDb } from '@/server/db/pg-client';
import { dateRuleMails, outboxEntries, waves } from '@/server/db/schema';
import { testEnv } from '@/server/sending/testing';

import type { DayOutcome } from './step';
import { runDay } from './step';
import { stopDateRuleMail } from './stop';
import type { DateRuleClub } from './testing';
import { insertMember, setUpDateRuleClubOn } from './testing';

/*
 * Stopping a single automatic mail on PostgreSQL. PGlite runs one statement at a time, so it cannot
 * show a stop while the day is being made. It needs `TEST_POSTGRES_URL`, a connection whose user
 * may create databases (CI and `docker/compose.dev.yml` provide one), and is skipped without it. It
 * works in a database of its own, which it drops at the end.
 */

// oxlint-disable-next-line node/no-process-env -- the test runs only where a PostgreSQL server is offered
const serverUrl = process.env.TEST_POSTGRES_URL ?? '';
const SETUP_TIMEOUT_MS = 60_000;
const RACE_TIMEOUT_MS = 120_000;
const REPETITIONS = 20;
/**
 * The repetitions start the stop and the day's run up to this many milliseconds apart, one way and
 * the other (a run of a day takes a few milliseconds on a local server).
 */
const MAX_OFFSET_MS = 5;
/** The day of the birthdays, today in the tests. */
const DAY = '2026-03-11';
/** 40 years before `DAY`: the rule (from 30, every 10 years) names it. */
const BORN = '1986-03-11';
/** The year of `DAY`. */
const YEAR = 2026;
/** 10:00 on `DAY` in Berlin, after the occasion's time: the mails may go at once. */
const NOW = new Date('2026-03-11T09:00:00.000Z');
/** The statuses of an entry whose mail waits or went out. */
const UNSAFE_STATUSES: ReadonlySet<string> = new Set(['planned', 'sent']);

/** What the race left: what must be empty, and the number of logbook rows. */
interface RaceState {
	/** Stops that gave neither `stopped` nor `cancelled`. */
	readonly failedStops: readonly string[];
	/** Logbook rows that are not stopped. */
	readonly notStopped: readonly string[];
	/** Stopped rows whose entry is planned or sent. */
	readonly unsafe: readonly string[];
	/** Entries of the waves that are not cancelled. */
	readonly uncancelled: readonly string[];
	readonly rows: number;
}

/**
 * What the race left in the database.
 *
 * @param db The database.
 * @param stops What the stops gave.
 * @returns The state.
 */
async function raceState(db: Db, stops: readonly string[]): Promise<RaceState> {
	const rows = await db
		.select({ entryStatus: outboxEntries.status, state: dateRuleMails.state })
		.from(dateRuleMails)
		.leftJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId));
	const entries = await db
		.select({ status: outboxEntries.status })
		.from(outboxEntries)
		.innerJoin(waves, eq(waves.id, outboxEntries.waveId));
	return {
		failedStops: stops.filter((stop) => !['cancelled', 'stopped'].includes(stop)),
		notStopped: rows.filter(({ state }) => state !== 'stopped').map(({ state }) => state),
		rows: rows.length,
		uncancelled: entries.filter(({ status }) => status !== 'cancelled').map(({ status }) => status),
		unsafe: rows
			.filter(
				({ entryStatus, state }) => state === 'stopped' && UNSAFE_STATUSES.has(entryStatus ?? ''),
			)
			.map(({ entryStatus }) => entryStatus ?? '-'),
	};
}

/**
 * Runs something after a pause.
 *
 * @param ms The pause in milliseconds.
 * @param run What to run.
 * @returns What it gave.
 */
async function after<T>(ms: number, run: () => Promise<T>): Promise<T> {
	await sleep(ms);
	return run();
}

/**
 * Starts a stop and the day's run a few milliseconds apart and waits for both.
 *
 * @param pools The two databases: the stop's and the run's.
 * @param c The club.
 * @param race The member, the user who stops and the offset (positive: the stop starts later).
 * @returns What the stop gave and what became of the day.
 */
async function stopWhileTheDayRuns(
	pools: readonly [Db, Db],
	c: DateRuleClub,
	race: Readonly<{
		contactId: string;
		sender: Parameters<typeof stopDateRuleMail>[1];
		offset: number;
	}>,
): Promise<[string, DayOutcome]> {
	const [one, other] = pools;
	const input = { contactId: race.contactId, occasionId: c.occasion.id, year: YEAR };
	const ctx = { appOrigin: testEnv().appUrl.origin, now: NOW };
	return Promise.all([
		after(Math.max(race.offset, 0), async () => stopDateRuleMail(one, race.sender, input, NOW)),
		after(Math.max(-race.offset, 0), async () => runDay(other, c.occasion, DAY, ctx)),
	]);
}

describe.skipIf(serverUrl === '')(
	'stopping single automatic mails on PostgreSQL (skipped without TEST_POSTGRES_URL)',
	() => {
		const name = `vereinsbote_test_${randomUUID().replaceAll('-', '')}`;
		let server: DbHandle | undefined;
		let first: DbHandle | undefined;
		let second: DbHandle | undefined;

		beforeAll(async () => {
			server = openPgDb(serverUrl);
			await server.db.execute(sql.raw(`create database "${name}"`));
			const url = new URL(serverUrl);
			url.pathname = `/${name}`;
			first = openPgDb(url.href);
			second = openPgDb(url.href);
			await runMigrations(first.db);
		}, SETUP_TIMEOUT_MS);

		afterAll(async () => {
			await first?.end();
			await second?.end();
			await server?.db.execute(sql.raw(`drop database if exists "${name}" with (force)`));
			await server?.end();
		});

		/**
		 * The two connection pools of the test.
		 *
		 * @returns The stop's database and the run's.
		 * @throws {Error} When the database was not set up.
		 */
		function pools(): [Db, Db] {
			if (first === undefined || second === undefined) {
				throw new Error('The database was not set up.');
			}
			return [first.db, second.db];
		}

		it(
			'never leaves a mail planned or sent for a stopped row while the day is made at the same time',
			async () => {
				const [one, other] = pools();
				const c = await setUpDateRuleClubOn(one, { activeSince: DAY });
				const sender = await userWith(one, { [c.membersAreaId]: 'send' });
				const stops: string[] = [];
				const days: DayOutcome[] = [];
				for (let index = 0; index < REPETITIONS; index += 1) {
					// oxlint-disable-next-line no-await-in-loop -- one member per repetition
					const contactId = await insertMember(one, String(index + 1), { birthDate: BORN });
					// The stop starts at a different moment of the day's run each time, before or after it.
					const offset = (index % (2 * MAX_OFFSET_MS + 1)) - MAX_OFFSET_MS;
					// oxlint-disable-next-line no-await-in-loop -- the repetitions one after another
					const [stopped, day] = await stopWhileTheDayRuns([one, other], c, {
						contactId,
						offset,
						sender,
					});
					stops.push(stopped);
					days.push(day);
				}

				expect({ days: new Set(days), ...(await raceState(one, stops)) }).toStrictEqual({
					days: new Set(['done']),
					failedStops: [],
					notStopped: [],
					rows: REPETITIONS,
					uncancelled: [],
					unsafe: [],
				});
			},
			RACE_TIMEOUT_MS,
		);
	},
);
