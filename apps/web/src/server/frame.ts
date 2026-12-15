import { loadContactAccess } from '@/server/contacts/access';
import { getContactSettings } from '@/server/contacts/settings';
import { getImportFreshness } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import type { Principal } from '@/server/permissions/principal';
import { canAccessArea } from '@/server/permissions/principal';
import { bounceCount } from '@/server/waves/overview';

type FrameNotice =
	| Readonly<{ kind: 'stale'; lastImportAt: string; weeks: number; canImport: boolean }>
	| Readonly<{ kind: 'firstImport'; canImport: boolean }>;

/** What the page frame needs besides the language and the session. */
interface FrameInfo {
	readonly nav: Readonly<{
		admin: boolean;
		/** The bounce marks of the areas the user reads, shown at „Versand“ (Design 13). */
		bounces: number;
		contacts: boolean;
		importMembers: boolean;
		importPartners: boolean;
		/** Occasions: `read` in any area (the admin role alone gives none). */
		occasions: boolean;
		/** The sending overview: `read` in any area (the admin role alone gives none). */
		sending: boolean;
		/** Templates and image library: `read` in any area (the admin role alone gives none). */
		templates: boolean;
	}>;
	/** Only for readers of the members area and for admins. */
	readonly notice: FrameNotice | null;
}

/**
 * The data notice of the page frame: before the first member import, or when the member data is
 * old; only for readers of the members area and for admins.
 *
 * @param db The database.
 * @param principal Who looks at the page.
 * @param at Whether the user may import members, and the instant to judge the import at.
 * @param at.canImport Whether the user may import members.
 * @param at.now The instant.
 * @returns The notice, or null.
 */
async function frameNotice(
	db: Db,
	principal: Principal,
	{ canImport, now }: Readonly<{ canImport: boolean; now: Date }>,
): Promise<FrameNotice | null> {
	const settings = await getContactSettings(db);
	const { membersAreaId } = settings;
	const readsMembers = membersAreaId !== null && canAccessArea(principal, membersAreaId, 'read');
	if (!readsMembers && !principal.isAdmin) return null;
	const freshness = await getImportFreshness(db, now, settings);
	if (freshness.lastImportAt === null) return { canImport, kind: 'firstImport' };
	if (!freshness.stale) return null;
	return {
		canImport,
		kind: 'stale',
		lastImportAt: freshness.lastImportAt.toISOString(),
		weeks: freshness.weeks,
	};
}

/**
 * Loads the navigation and the data notice of the page frame. The system sender and the
 * connections are no part of it: the dashboard's operations section shows them to admins.
 *
 * @param db The database.
 * @param principal Who looks at the page.
 * @param now The instant to judge the age of the import at.
 * @returns The links to show and the data notice, if any.
 */
async function loadFrameInfo(db: Db, principal: Principal, now: Date): Promise<FrameInfo> {
	// Not inside a transaction: the access loads its parts in parallel.
	const [access, bounces] = await Promise.all([
		loadContactAccess(db, principal),
		bounceCount(db, principal),
	]);
	const nav = {
		admin: principal.isAdmin,
		bounces,
		contacts: access.canList,
		importMembers: access.canManage.member,
		importPartners: access.canManage.partner,
		occasions: principal.areas.size > 0,
		sending: principal.areas.size > 0,
		templates: principal.areas.size > 0,
	};
	const notice = await frameNotice(db, principal, { canImport: access.canManage.member, now });
	return { nav, notice };
}

export { loadFrameInfo };
export type { FrameInfo, FrameNotice };
