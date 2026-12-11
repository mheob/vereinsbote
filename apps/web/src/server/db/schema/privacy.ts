import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable } from 'drizzle-orm/pg-core';

import { RETENTION_LIMITS } from '@/server/privacy/retention-limits';

/** The one settings row: after how many months old data is deleted. */
export const privacySettings = pgTable(
	'privacy_settings',
	{
		auditLogMonths: integer('audit_log_months')
			.notNull()
			.default(RETENTION_LIMITS.auditLogMonths.default),
		id: boolean('id').primaryKey().default(true),
		orphanMonths: integer('orphan_months').notNull().default(RETENTION_LIMITS.orphanMonths.default),
		sendLogMonths: integer('send_log_months')
			.notNull()
			.default(RETENTION_LIMITS.sendLogMonths.default),
	},
	(table) => [
		check('privacy_settings_singleton_check', sql`${table.id}`),
		check('privacy_settings_send_log_months_check', sql`${table.sendLogMonths} between 1 and 24`),
		check('privacy_settings_audit_log_months_check', sql`${table.auditLogMonths} between 3 and 36`),
		check('privacy_settings_orphan_months_check', sql`${table.orphanMonths} between 1 and 36`),
	],
);
