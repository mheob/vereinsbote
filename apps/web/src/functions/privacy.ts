import { createServerFn } from '@tanstack/react-start';
import type { PrivacyProfile } from '@vereinsbote/privacy';
import { z } from 'zod';

import type { Locale } from '@/i18n/locale';
import { CONTACT_KINDS } from '@/server/contacts/fields';
import type { ExportDownload } from '@/server/privacy/export';
import { contactExportRequest, formerExportRequest } from '@/server/privacy/export-request';
import { orphanDeletionRequest, orphanPageRequest } from '@/server/privacy/orphan-request';
import type { OrphanPage } from '@/server/privacy/orphans';
import type { RetentionMonths, RetentionSetting } from '@/server/privacy/retention-limits';

/*
 * The server functions of the privacy page, of the page of orphaned entries and of the contact
 * export. Server modules are imported inside the handlers, so they stay out of the client bundle.
 * Each handler checks the session itself, the domain functions check the admin role or the access
 * to contacts: server functions are reachable without their page.
 */

/** HTTP status of the page of orphaned entries for a user without the right. */
const HTTP_FORBIDDEN = 403;

/** What the privacy page shows: the periods, and the profile of the templates in a language. */
interface PrivacyPage {
	retention: RetentionMonths;
	profile: PrivacyProfile;
	/** The language of the request, which the profile's field labels are in. */
	locale: Locale;
}

/** The periods; the server names the first one that is no whole number inside its range. */
type RetentionResult =
	| Readonly<{ ok: true }>
	| Readonly<{ ok: false; failure: 'invalid'; setting: RetentionSetting }>;

const SAVED: RetentionResult = { ok: true };

/** A deletion by hand: how many of the named entries were still orphaned and are gone. */
type OrphanDeletionResult = Readonly<{ ok: true; deleted: number }>;

const kindRequest = z.object({ kind: z.enum(CONTACT_KINDS) });

/** Whole numbers only; the domain refuses what is out of range, as a result. */
const retentionRequest = z.object({
	auditLogMonths: z.number().int(),
	orphanMonths: z.number().int(),
	sendLogMonths: z.number().int(),
});

/**
 * The retention periods and the profile of this instance for the privacy templates (design 10.3),
 * in the language of the request; for admins only.
 */
const loadPrivacyPage = createServerFn({ method: 'GET' }).handler(
	async (): Promise<PrivacyPage> => {
		const [
			{ getRequest },
			{ requireRequestPrincipal },
			{ getRequestLocale },
			{ assertAdmin },
			{ getRetentionMonths },
			{ instanceProfile },
		] = await Promise.all([
			import('@tanstack/react-start/server'),
			import('@/platform/request-principal'),
			import('@/server/i18n/request-locale'),
			import('@/server/permissions/principal'),
			import('@/server/privacy/settings'),
			import('@/server/privacy/profile'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		// Neither reader checks the role; the page is for admins only.
		assertAdmin(principal);
		const locale = getRequestLocale(getRequest().headers);
		const [retention, profile] = await Promise.all([
			getRetentionMonths(context.db),
			instanceProfile(context.db, context.env, context.platform.name, locale),
		]);
		return { locale, profile, retention };
	},
);

/** Sets the retention periods; a period out of range comes back with its name. */
const submitRetention = createServerFn({ method: 'POST' })
	.validator(retentionRequest)
	.handler(async ({ data }): Promise<RetentionResult> => {
		const [{ requireRequestPrincipal }, settings] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/privacy/settings'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			await settings.setRetentionMonths(context.db, principal, data);
			return SAVED;
		} catch (error) {
			if (error instanceof settings.RetentionMonthsInvalidError) {
				return { failure: 'invalid', ok: false, setting: error.setting };
			}
			throw error;
		}
	});

/**
 * One page of the orphaned entries of a kind (design 8.3). A POST, like the contact list. Without
 * `edit` in the area of the kind it answers null, and the page is "no access" with status 403.
 */
const loadOrphans = createServerFn({ method: 'POST' })
	.validator(orphanPageRequest)
	.handler(async ({ data }): Promise<OrphanPage | null> => {
		const [
			{ setResponseStatus },
			{ requireRequestPrincipal },
			{ listOrphans },
			{ ForbiddenError },
		] = await Promise.all([
			import('@tanstack/react-start/server'),
			import('@/platform/request-principal'),
			import('@/server/privacy/orphans'),
			import('@/server/permissions/principal'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			return await listOrphans(context.db, principal, data.kind, data.page);
		} catch (error) {
			if (!(error instanceof ForbiddenError)) throw error;
			// The status of the page when the server renders it; a client-side call ignores it.
			setResponseStatus(HTTP_FORBIDDEN);
			return null;
		}
	});

/** The number of orphaned entries of a kind for the link on the contact list; null without the right. */
const loadOrphanCount = createServerFn({ method: 'GET' })
	.validator(kindRequest)
	.handler(async ({ data }): Promise<number | null> => {
		const [{ requireRequestPrincipal }, { orphanCount }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/privacy/orphans'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return orphanCount(context.db, principal, data.kind);
	});

/**
 * Deletes orphaned entries of a kind by hand, at most one page. What a contact has got back in the
 * meantime stays; the result says how many went.
 */
const submitOrphanDeletion = createServerFn({ method: 'POST' })
	.validator(orphanDeletionRequest)
	.handler(async ({ data }): Promise<OrphanDeletionResult> => {
		const [{ requireRequestPrincipal }, { deleteOrphans }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/privacy/orphans'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		const deleted = await deleteOrphans(context.db, principal, data.kind, data.refs);
		return { deleted, ok: true };
	});

/**
 * The export file of a contact of the stock (design 9.1), from its page: the HTML as the result of
 * a POST, never at a URL. Logged as `contact.exported`; a refusal (no right, contact gone) is a
 * result.
 */
const downloadContactExport = createServerFn({ method: 'POST' })
	.validator(contactExportRequest)
	.handler(async ({ data }): Promise<ExportDownload> => {
		const [{ requireRequestPrincipal }, { exportContact }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/privacy/export'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		const subject = { by: 'contact', contactId: data.contactId } as const;
		return exportContact(context.db, principal, subject, new Date());
	});

/**
 * The export file of a former contact (design 9.4) by its number or, for a partner without
 * customer number, its address; both only in the POST body. A key that a contact of the stock
 * holds answers `current`, one without data the person may see `nothing`.
 */
const downloadFormerContactExport = createServerFn({ method: 'POST' })
	.validator(formerExportRequest)
	.handler(async ({ data }): Promise<ExportDownload> => {
		const [{ requireRequestPrincipal }, { exportContact }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/privacy/export'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return exportContact(context.db, principal, { by: 'key', ...data }, new Date());
	});

export {
	downloadContactExport,
	downloadFormerContactExport,
	loadOrphanCount,
	loadOrphans,
	loadPrivacyPage,
	submitOrphanDeletion,
	submitRetention,
};
export type { ExportDownload } from '@/server/privacy/export';
export type { OrphanDeletionResult, PrivacyPage };
