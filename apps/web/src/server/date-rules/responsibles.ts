import { and, eq, sql } from 'drizzle-orm';

import { normalizeEmail } from '@/server/auth/email';
import type { Recipient } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { areaMemberships, areas, user } from '@/server/db/schema';

/**
 * Who gets the preview and the warnings of an area: every active user with `send` in it, each in
 * their own language, and the area's notice address (German, no name) unless a user has that
 * address already. The admin role alone gives no place. It has no authorization of its own: the
 * tick calls it, never a server function with a client's id.
 *
 * @param db The database.
 * @param areaId The id of the area.
 * @returns The recipients, users by address, then the notice address.
 */
async function areaResponsibles(db: Db, areaId: string): Promise<Recipient[]> {
	const users = await db
		.select({ email: user.email, locale: user.locale, name: user.name })
		.from(areaMemberships)
		.innerJoin(user, eq(user.id, areaMemberships.userId))
		.where(
			and(
				eq(areaMemberships.areaId, areaId),
				eq(areaMemberships.level, 'send'),
				eq(user.status, 'active'),
			),
		)
		.orderBy(sql`lower(${user.email})`);
	const [area] = await db
		.select({ noticeEmail: areas.noticeEmail })
		.from(areas)
		.where(eq(areas.id, areaId));
	const notice = area?.noticeEmail ?? null;
	if (notice === null) return users;
	const address = normalizeEmail(notice);
	if (users.some((one) => normalizeEmail(one.email) === address)) return users;
	return [...users, { email: address, locale: 'de', name: '' }];
}

export { areaResponsibles };
