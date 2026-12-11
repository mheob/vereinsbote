import { desc } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { setUpClub, userWith } from '@/server/contacts/testing';
import { auditLog, privacySettings } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import { ForbiddenError } from '@/server/permissions/principal';

import { getRetentionMonths, RetentionMonthsInvalidError, setRetentionMonths } from './settings';

const CUSTOM = { auditLogMonths: 24, orphanMonths: 3, sendLogMonths: 12 };

/**
 * Waits for a promise that must reject.
 *
 * @param promise The promise.
 * @returns The rejection reason.
 */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error('The promise resolved.');
}

describe(getRetentionMonths, () => {
	it('returns the defaults without a row', async () => {
		const db = await createTestDb();

		await expect(getRetentionMonths(db)).resolves.toStrictEqual({
			auditLogMonths: 12,
			orphanMonths: 12,
			sendLogMonths: 6,
		});
	});
});

describe(setRetentionMonths, () => {
	it('stores the periods, overwrites them and writes the audit entry', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		await setRetentionMonths(db, admin, CUSTOM);

		await expect(getRetentionMonths(db)).resolves.toStrictEqual(CUSTOM);

		const second = { auditLogMonths: 6, orphanMonths: 1, sendLogMonths: 2 };
		await setRetentionMonths(db, admin, second);

		await expect(getRetentionMonths(db)).resolves.toStrictEqual(second);

		const [entry] = await db
			.select()
			.from(auditLog)
			.orderBy(desc(auditLog.at), desc(auditLog.id))
			.limit(1);

		expect(entry?.action).toBe('privacy.settings_changed');
		expect(entry?.actorUserId).toBe(admin.userId);
		expect(entry?.details).toStrictEqual(second);
	});

	it('refuses a user who is no admin and stores nothing', async () => {
		const db = await createTestDb();
		const { membersAreaId } = await setUpClub(db);
		const editor = await userWith(db, { [membersAreaId]: 'send' });

		await expect(failureOf(setRetentionMonths(db, editor, CUSTOM))).resolves.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(db.select().from(privacySettings)).resolves.toHaveLength(0);
	});

	it('names the first invalid setting and stores nothing', async () => {
		const db = await createTestDb();
		const { admin } = await setUpClub(db);

		const error = await failureOf(
			setRetentionMonths(db, admin, { auditLogMonths: 2, orphanMonths: 12, sendLogMonths: 25 }),
		);

		expect(error).toBeInstanceOf(RetentionMonthsInvalidError);
		expect(error).toHaveProperty('setting', 'sendLogMonths');
		await expect(db.select().from(privacySettings)).resolves.toHaveLength(0);
	});

	it('lets the database check refuse a period below its range', async () => {
		const db = await createTestDb();

		await expect(db.insert(privacySettings).values({ auditLogMonths: 2 })).rejects.toThrow();
	});
});
