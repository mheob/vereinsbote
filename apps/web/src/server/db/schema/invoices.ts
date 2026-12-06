import { check, date, index, numeric, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm/sql';

// oxlint-disable-next-line import/no-cycle -- the schema modules reference each other lazily only
import { occasions } from './occasions';
// oxlint-disable-next-line import/no-cycle -- the schema modules reference each other lazily only
import { outboxEntries } from './sending';

/**
 * The values of one invoice or credit note (sub-plan 6a): one row per outbox entry of an invoice
 * occasion's wave. The entry's mail is filled from it (`invoice.*`), so the row decides which mails
 * are invoice mails. `number` is the invoice number; `amount` is always positive, also for a credit
 * note, and has a currency exactly when it is set. Both modules it points to are only referenced
 * lazily: they import this one's neighbours in turn.
 */
export const invoiceEntries = pgTable(
	'invoice_entries',
	{
		amount: numeric('amount', { mode: 'string', precision: 14, scale: 2 }),
		currency: text('currency'),
		dueDate: date('due_date', { mode: 'string' }),
		entryId: uuid('entry_id')
			.primaryKey()
			.references(() => outboxEntries.id, { onDelete: 'cascade' }),
		invoiceDate: date('invoice_date', { mode: 'string' }),
		note: text('note').notNull().default(''),
		number: text('number').notNull(),
		occasionId: uuid('occasion_id')
			.notNull()
			.references(() => occasions.id, { onDelete: 'cascade' }),
	},
	(table) => [
		check(
			'invoice_entries_amount_currency_check',
			sql`(${table.amount} is null) = (${table.currency} is null)`,
		),
		check('invoice_entries_amount_check', sql`${table.amount} is null or ${table.amount} > 0`),
		check(
			'invoice_entries_currency_check',
			sql`${table.currency} is null or ${table.currency} ~ '^[A-Z]{3}$'`,
		),
		index('invoice_entries_occasion_number_idx').on(table.occasionId, table.number),
	],
);
