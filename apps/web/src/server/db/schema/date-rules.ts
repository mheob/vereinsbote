import {
	check,
	date,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm/sql';

import { user } from './auth';
import { occasions } from './occasions';
import { outboxEntries } from './sending';

/**
 * What became of a member on the day of an occasion with a date rule: a mail was planned
 * (`mail`, with its outbox entry), a person stopped it for this year (`stopped`), or the member
 * has no address to send to (`noAddress`, „bitte anders gratulieren“, with its `reason`).
 */
const DATE_RULE_MAIL_STATES = ['mail', 'stopped', 'noAddress'] as const;
/** Why a member has no address to send to: none at all, or one marked invalid by a bounce. */
const DATE_RULE_ADDRESS_REASONS = ['noEmail', 'invalidEmail'] as const;
/**
 * The state of a day of an occasion with a date rule: its waves were made (`done`), a problem
 * kept them back and the day stays open (`blocked`, with `problem`), or it passed unrun for longer
 * than the catch-up window (`missed`).
 */
const DATE_RULE_DAY_STATES = ['done', 'blocked', 'missed'] as const;

/**
 * The logbook of the date rules (Design 8.2): one row per occasion, contact key and year, unique
 * in the database, so no member gets a second mail of the same occasion in a year, also after a
 * corrected date. A row is made with the wave and its entry (`mail`), by a stop (`stopped`) or for
 * a member without address (`noAddress`). It records the occasion's date and the years, which the
 * outbox fills in; `contact_id` has no foreign key, as in `wave_contacts`. `reported_at` is when a
 * warning named the case (sub-plan 5b).
 */
export const dateRuleMails = pgTable(
	'date_rule_mails',
	{
		contactId: uuid('contact_id'),
		contactKey: text('contact_key').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		entryId: uuid('entry_id').references(() => outboxEntries.id, { onDelete: 'set null' }),
		id: uuid('id').primaryKey().defaultRandom(),
		occasionDate: date('occasion_date', { mode: 'string' }).notNull(),
		occasionId: uuid('occasion_id')
			.notNull()
			.references(() => occasions.id, { onDelete: 'cascade' }),
		reason: text('reason', { enum: DATE_RULE_ADDRESS_REASONS }),
		reportedAt: timestamp('reported_at', { withTimezone: true }),
		state: text('state', { enum: DATE_RULE_MAIL_STATES }).notNull(),
		stoppedByUserId: text('stopped_by_user_id').references(() => user.id, {
			onDelete: 'set null',
		}),
		year: integer('year').notNull(),
		years: integer('years').notNull(),
	},
	(table) => [
		check('date_rule_mails_state_check', sql`${table.state} in ('mail', 'stopped', 'noAddress')`),
		check(
			'date_rule_mails_reason_check',
			sql`(${table.state} = 'noAddress') = (${table.reason} is not null) and (${table.reason} is null or ${table.reason} in ('noEmail', 'invalidEmail'))`,
		),
		uniqueIndex('date_rule_mails_key_idx').on(table.occasionId, table.contactKey, table.year),
		index('date_rule_mails_entry_idx').on(table.entryId),
	],
);

/**
 * The days of the occasions with a date rule that the tick ran, keeps open or missed (Design 8.3).
 * A day without a row is not run yet; `problem` is the code that blocks a day (a blocked day that
 * leaves the catch-up window becomes missed and keeps it), `warned_at` when the responsibles were
 * warned about it.
 */
export const dateRuleDays = pgTable(
	'date_rule_days',
	{
		day: date('day', { mode: 'string' }).notNull(),
		occasionId: uuid('occasion_id')
			.notNull()
			.references(() => occasions.id, { onDelete: 'cascade' }),
		problem: text('problem'),
		status: text('status', { enum: DATE_RULE_DAY_STATES }).notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
		warnedAt: timestamp('warned_at', { withTimezone: true }),
	},
	(table) => [
		primaryKey({ columns: [table.occasionId, table.day] }),
		check('date_rule_days_status_check', sql`${table.status} in ('done', 'blocked', 'missed')`),
		check(
			'date_rule_days_problem_check',
			sql`(${table.status} <> 'blocked' or ${table.problem} is not null) and (${table.status} <> 'done' or ${table.problem} is null)`,
		),
	],
);

export { DATE_RULE_ADDRESS_REASONS, DATE_RULE_DAY_STATES, DATE_RULE_MAIL_STATES };
