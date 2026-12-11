import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import type { RetentionMonths, RetentionSetting } from '@/server/privacy/retention-limits';

/*
 * The server functions of the privacy page. Server modules are imported inside the handlers, so
 * they stay out of the client bundle. Each handler checks the session itself, the domain
 * functions check the admin role: server functions are reachable without their page.
 */

/** What the privacy page shows. */
interface PrivacyPage {
	retention: RetentionMonths;
}

/** The periods; the server names the first one that is no whole number inside its range. */
type RetentionResult =
	| Readonly<{ ok: true }>
	| Readonly<{ ok: false; failure: 'invalid'; setting: RetentionSetting }>;

const SAVED: RetentionResult = { ok: true };

/** Whole numbers only; the domain refuses what is out of range, as a result. */
const retentionRequest = z.object({
	auditLogMonths: z.number().int(),
	orphanMonths: z.number().int(),
	sendLogMonths: z.number().int(),
});

/** The retention periods; for admins only. */
const loadPrivacyPage = createServerFn({ method: 'GET' }).handler(
	async (): Promise<PrivacyPage> => {
		const [{ requireRequestPrincipal }, { assertAdmin }, { getRetentionMonths }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/permissions/principal'),
				import('@/server/privacy/settings'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		// The reader of the periods does not check the role; the page is for admins only.
		assertAdmin(principal);
		return { retention: await getRetentionMonths(context.db) };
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

export { loadPrivacyPage, submitRetention };
export type { PrivacyPage };
