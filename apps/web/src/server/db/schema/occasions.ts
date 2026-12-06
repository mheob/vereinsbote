import {
	boolean,
	check,
	date,
	index,
	integer,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm/sql';

import { DATE_FIELDS } from '@/server/date-rules/limits';
import { DOCUMENT_TYPES } from '@/server/invoices/limits';

import { areas } from './areas';
import { user } from './auth';
// oxlint-disable-next-line import/no-cycle -- a lazy reference only, see the note in `./waves`
import { senders } from './sending';
import { templates } from './templates';

/** The kinds of an occasion (Design 9): `personal` mails go per contact, `circular` per address. */
const OCCASION_KINDS = ['personal', 'circular'] as const;
/**
 * The triggers of an occasion: a person confirms each wave (`manual`), or the tick makes a wave on
 * each day a member's date field matches the rule (`dateRule`, sub-plan 5), or a person sends the
 * invoices or credit notes of the flow (`invoice`, sub-plan 6; `document_type` says which).
 */
const OCCASION_TRIGGERS = ['manual', 'dateRule', 'invoice'] as const;

/**
 * The name Drizzle gives the foreign key of `template_id` (`<table>_<column>_<target>_<column>_fk`);
 * `deleteTemplate` recognizes its violation by it.
 */
const OCCASION_TEMPLATE_FK = 'occasions_template_id_templates_id_fk';
/** The name Drizzle gives the foreign key of `sender_id`. */
const OCCASION_SENDER_FK = 'occasions_sender_id_senders_id_fk';

/**
 * An occasion of an area (Design 9): a recurring kind of mail („Einladungen“), each event a new
 * wave. It uses a template of its own area and a sender released to that area. The name is
 * stored trimmed and unique in the area ignoring case; `archived_at` marks an occasion with
 * waves that was removed (it keeps its history and its opt-outs); `version` is the optimistic
 * lock of its form. Template and sender cannot be deleted while an occasion uses them.
 *
 * An occasion with a date rule (sub-plan 5, Design 6.1) is personal and follows a date field of
 * the members (`date_field`): from `rule_start` every `rule_step` years and the single years in
 * `rule_values`, sent at `send_time` (`HH:MM`, club clock), to the members of `group_name` only
 * when set. `active_since` is the club day it was switched on; null means off. A manual occasion
 * has none of these (`occasions_date_rule_check`). An invoice occasion (sub-plan 6) has a
 * `document_type`, is personal, carries no unsubscribe link and has no date rule either; the other
 * two triggers have no document type.
 */
export const occasions = pgTable(
	'occasions',
	{
		activeSince: date('active_since', { mode: 'string' }),
		archivedAt: timestamp('archived_at', { withTimezone: true }),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'restrict' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		createdByUserId: text('created_by_user_id').references(() => user.id, {
			onDelete: 'set null',
		}),
		dateField: text('date_field', { enum: DATE_FIELDS }),
		documentType: text('document_type', { enum: DOCUMENT_TYPES }),
		groupName: text('group_name'),
		id: uuid('id').primaryKey().defaultRandom(),
		kind: text('kind', { enum: OCCASION_KINDS }).notNull(),
		name: text('name').notNull(),
		ruleStart: integer('rule_start'),
		ruleStep: integer('rule_step'),
		ruleValues: integer('rule_values')
			.array()
			.notNull()
			.default(sql`'{}'::integer[]`),
		sendTime: text('send_time'),
		senderId: uuid('sender_id')
			.notNull()
			.references(() => senders.id, { onDelete: 'restrict' }),
		templateId: uuid('template_id')
			.notNull()
			.references(() => templates.id, { onDelete: 'restrict' }),
		trigger: text('trigger', { enum: OCCASION_TRIGGERS }).notNull().default('manual'),
		unsubscribe: boolean('unsubscribe').notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
		updatedByUserId: text('updated_by_user_id').references(() => user.id, {
			onDelete: 'set null',
		}),
		version: integer('version').notNull().default(1),
	},
	(table) => [
		check('occasions_kind_check', sql`${table.kind} in ('personal', 'circular')`),
		check('occasions_trigger_check', sql`${table.trigger} in ('manual', 'dateRule', 'invoice')`),
		check('occasions_date_field_check', sql`${table.dateField} in ('birthDate', 'entryDate')`),
		check('occasions_document_type_check', sql`${table.documentType} in ('invoice', 'creditNote')`),
		check(
			'occasions_date_rule_check',
			sql`(${table.trigger} = 'manual' and ${table.documentType} is null and ${table.dateField} is null and ${table.ruleStart} is null and ${table.ruleStep} is null and ${table.sendTime} is null and ${table.groupName} is null and ${table.activeSince} is null and ${table.ruleValues} = '{}') or (${table.trigger} = 'dateRule' and ${table.documentType} is null and ${table.dateField} is not null and ${table.sendTime} is not null and ${table.kind} = 'personal' and (${table.ruleStart} is null) = (${table.ruleStep} is null) and (${table.ruleStart} is not null or cardinality(${table.ruleValues}) > 0)) or (${table.trigger} = 'invoice' and ${table.documentType} is not null and ${table.kind} = 'personal' and ${table.unsubscribe} = false and ${table.dateField} is null and ${table.ruleStart} is null and ${table.ruleStep} is null and ${table.sendTime} is null and ${table.groupName} is null and ${table.activeSince} is null and ${table.ruleValues} = '{}')`,
		),
		uniqueIndex('occasions_area_name_lower_idx').on(table.areaId, sql`lower(${table.name})`),
		index('occasions_template_idx').on(table.templateId),
		index('occasions_sender_idx').on(table.senderId),
	],
);

export { OCCASION_KINDS, OCCASION_SENDER_FK, OCCASION_TEMPLATE_FK, OCCASION_TRIGGERS };
