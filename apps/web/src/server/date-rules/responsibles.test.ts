import { describe, expect, it } from 'vite-plus/test';

import { createArea, setAreaNoticeEmail } from '@/server/areas/areas';
import type { Db } from '@/server/db/client';
import { areaMemberships, user } from '@/server/db/schema';
import { createTestDb } from '@/server/db/test-db';
import type { AccessLevel } from '@/server/permissions/levels';
import { loadPrincipal } from '@/server/permissions/principal';
import type { UserStatus } from '@/server/users/repo';
import { insertUser } from '@/server/users/repo';

import { areaResponsibles } from './responsibles';

async function setup(
	db: Db,
): Promise<{ areaId: string; admin: Parameters<typeof setAreaNoticeEmail>[1] }> {
	const { id } = await insertUser(db, {
		email: 'admin@example.org',
		isAdmin: true,
		name: 'Admin',
		status: 'active',
	});
	const admin = await loadPrincipal(db, id);
	if (admin === null) throw new Error('no principal');
	const { areaId } = await createArea(db, admin, 'Mitglieder');
	return { admin, areaId };
}

// oxlint-disable-next-line max-params -- a test helper, the options are optional
async function member(
	db: Db,
	areaId: string,
	email: string,
	options: Readonly<{ level?: AccessLevel; status?: UserStatus; locale?: 'de' | 'en' }> = {},
): Promise<void> {
	const { id } = await insertUser(db, {
		email,
		locale: options.locale ?? 'de',
		name: email.split('@')[0] ?? '',
		status: options.status ?? 'active',
	});
	await db.insert(areaMemberships).values({ areaId, level: options.level ?? 'send', userId: id });
}

describe(areaResponsibles, () => {
	it('lists only active users with send, each in their language, by address', async () => {
		const db = await createTestDb();
		const { areaId } = await setup(db);
		await member(db, areaId, 'zoe@example.org', { locale: 'en' });
		await member(db, areaId, 'eva@example.org');
		await member(db, areaId, 'ed@example.org', { level: 'edit' });
		await member(db, areaId, 'rea@example.org', { level: 'read' });
		await member(db, areaId, 'neu@example.org', { status: 'invited' });

		await expect(areaResponsibles(db, areaId)).resolves.toStrictEqual([
			{ email: 'eva@example.org', locale: 'de', name: 'eva' },
			{ email: 'zoe@example.org', locale: 'en', name: 'zoe' },
		]);
	});

	it('gives the admin role no place without a level in the area', async () => {
		const db = await createTestDb();
		const { areaId } = await setup(db);

		await expect(areaResponsibles(db, areaId)).resolves.toStrictEqual([]);
	});

	it('adds the notice address in German with an empty name', async () => {
		const db = await createTestDb();
		const { admin, areaId } = await setup(db);
		await member(db, areaId, 'eva@example.org');
		await setAreaNoticeEmail(db, admin, areaId, 'Hinweise@example.org');

		await expect(areaResponsibles(db, areaId)).resolves.toStrictEqual([
			{ email: 'eva@example.org', locale: 'de', name: 'eva' },
			{ email: 'hinweise@example.org', locale: 'de', name: '' },
		]);
	});

	it('lists the notice address once when a responsible user has it', async () => {
		const db = await createTestDb();
		const { admin, areaId } = await setup(db);
		await member(db, areaId, 'eva@example.org', { locale: 'en' });
		await setAreaNoticeEmail(db, admin, areaId, 'EVA@example.org');

		await expect(areaResponsibles(db, areaId)).resolves.toStrictEqual([
			{ email: 'eva@example.org', locale: 'en', name: 'eva' },
		]);
	});

	it('keeps the areas apart', async () => {
		const db = await createTestDb();
		const { admin, areaId } = await setup(db);
		const { areaId: other } = await createArea(db, admin, 'Finanzen');
		await member(db, other, 'eva@example.org');
		await setAreaNoticeEmail(db, admin, other, 'hinweise@example.org');

		await expect(areaResponsibles(db, areaId)).resolves.toStrictEqual([]);
		await expect(db.select().from(user)).resolves.toHaveLength(2);
	});
});
