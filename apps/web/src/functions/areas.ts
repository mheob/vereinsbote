import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

/*
 * The server functions of the area management. Server modules are imported inside the handlers,
 * so they stay out of the client bundle. Each handler checks the session itself, the domain
 * functions check the admin role: server functions are reachable without their page.
 */

/** Why the server refused an area name: its length, or another area has it. */
type AreaNameFailure = 'exists' | 'invalid';

/** The notice address was refused because it is no e-mail address. */
type AreaNoticeResult = Readonly<{ ok: true } | { ok: false; failure: 'invalid' }>;

type AreaNameResult = Readonly<{ ok: true } | { ok: false; failure: AreaNameFailure }>;

/** The result of a rename; the area may be gone, removed in another tab. */
type AreaRenameResult = AreaNameResult | Readonly<{ ok: false; failure: 'gone' }>;

const createRequest = z.object({ name: z.string() });
const noticeRequest = z.object({ areaId: z.uuid(), email: z.string() });
const renameRequest = z.object({ areaId: z.uuid(), name: z.string() });

/** All areas, by name. */
const loadAreasPage = createServerFn({ method: 'GET' }).handler(async () => {
	const [{ requireRequestPrincipal }, { areaNoticeEmails, listAreas }] = await Promise.all([
		import('@/platform/request-principal'),
		import('@/server/areas/areas'),
	]);
	const { context, principal } = await requireRequestPrincipal();
	const [areas, noticeEmails] = await Promise.all([
		listAreas(context.db, principal),
		areaNoticeEmails(context.db, principal),
	]);
	return {
		areas: areas.map(({ id, name }) => ({ id, name, noticeEmail: noticeEmails[id] ?? '' })),
	};
});

/** Creates an area; a refused name comes back with its reason. */
const submitCreateArea = createServerFn({ method: 'POST' })
	.validator(createRequest)
	.handler(async ({ data }): Promise<AreaNameResult> => {
		const [{ requireRequestPrincipal }, areas] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/areas/areas'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			await areas.createArea(context.db, principal, data.name);
			return { ok: true };
		} catch (error) {
			if (error instanceof areas.AreaExistsError) return { failure: 'exists', ok: false };
			if (error instanceof areas.AreaNameInvalidError) return { failure: 'invalid', ok: false };
			throw error;
		}
	});

/** Renames an area; a refused name comes back with its reason, an area that is gone as `gone`. */
const submitRenameArea = createServerFn({ method: 'POST' })
	.validator(renameRequest)
	.handler(async ({ data }): Promise<AreaRenameResult> => {
		const [{ requireRequestPrincipal }, areas] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/areas/areas'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			await areas.renameArea(context.db, principal, data.areaId, data.name);
			return { ok: true };
		} catch (error) {
			if (error instanceof areas.AreaNotFoundError) return { failure: 'gone', ok: false };
			if (error instanceof areas.AreaExistsError) return { failure: 'exists', ok: false };
			if (error instanceof areas.AreaNameInvalidError) return { failure: 'invalid', ok: false };
			throw error;
		}
	});

/** Sets or clears the notice address of an area; an address that is none comes back as refused. */
const submitAreaNoticeEmail = createServerFn({ method: 'POST' })
	.validator(noticeRequest)
	.handler(async ({ data }): Promise<AreaNoticeResult> => {
		const [{ requireRequestPrincipal }, areas] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/areas/areas'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			await areas.setAreaNoticeEmail(context.db, principal, data.areaId, data.email);
			return { ok: true };
		} catch (error) {
			if (error instanceof areas.AreaNoticeEmailInvalidError)
				return { failure: 'invalid', ok: false };
			throw error;
		}
	});

export { loadAreasPage, submitAreaNoticeEmail, submitCreateArea, submitRenameArea };
export type { AreaNameFailure, AreaRenameResult };
