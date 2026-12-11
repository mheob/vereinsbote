import { writeAudit } from '@/server/audit/audit';
import type { Db } from '@/server/db/client';
import { privacySettings } from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';
import { assertAdmin } from '@/server/permissions/principal';

import type { RetentionMonths, RetentionSetting } from './retention-limits';
import { DEFAULT_RETENTION, isValidRetentionMonths } from './retention-limits';

const SETTINGS_IN_ORDER: readonly RetentionSetting[] = [
	'sendLogMonths',
	'auditLogMonths',
	'orphanMonths',
];

/** A retention period is outside its range or not a whole number. */
class RetentionMonthsInvalidError extends Error {
	public readonly setting: RetentionSetting;

	public constructor(setting: RetentionSetting) {
		super(`The retention period ${setting} is outside its range.`);
		this.name = 'RetentionMonthsInvalidError';
		this.setting = setting;
	}
}

/**
 * Reads the retention periods.
 *
 * @param db The database.
 * @returns The periods; without a row the defaults.
 */
async function getRetentionMonths(db: Db): Promise<RetentionMonths> {
	const [row] = await db.select().from(privacySettings).limit(1);
	if (row === undefined) return DEFAULT_RETENTION;
	return {
		auditLogMonths: row.auditLogMonths,
		orphanMonths: row.orphanMonths,
		sendLogMonths: row.sendLogMonths,
	};
}

/**
 * Stores the retention periods and writes an audit entry, in one transaction.
 *
 * @param db The database.
 * @param actor Who changes them; must be an admin.
 * @param months The three periods.
 * @throws {ForbiddenError} When the actor is no admin.
 * @throws {RetentionMonthsInvalidError} When a period is out of range; names the first one.
 */
async function setRetentionMonths(
	db: Db,
	actor: Principal,
	months: RetentionMonths,
): Promise<void> {
	assertAdmin(actor);
	for (const setting of SETTINGS_IN_ORDER) {
		if (!isValidRetentionMonths(setting, months[setting])) {
			throw new RetentionMonthsInvalidError(setting);
		}
	}
	const values = {
		auditLogMonths: months.auditLogMonths,
		orphanMonths: months.orphanMonths,
		sendLogMonths: months.sendLogMonths,
	};
	await db.transaction(async (tx) => {
		await tx
			.insert(privacySettings)
			.values(values)
			.onConflictDoUpdate({ set: values, target: privacySettings.id });
		await writeAudit(tx, {
			action: 'privacy.settings_changed',
			actorUserId: actor.userId,
			details: values,
		});
	});
}

export { getRetentionMonths, RetentionMonthsInvalidError, setRetentionMonths };
