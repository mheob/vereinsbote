import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import type { AppContext } from '@/platform/context';
import { MAX_LENGTH } from '@/server/contacts/import/values';
import { DOCUMENT_TYPES } from '@/server/invoices/limits';
import type { OccasionFailure } from '@/server/occasions/failures';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { ActiveRule } from '@/server/occasions/overlaps';
import type { Principal } from '@/server/permissions/principal';

/*
 * The server functions of the occasion pages. Server modules are imported inside the handlers,
 * so they stay out of the client bundle. Each handler authorizes itself from the session
 * principal: server functions are reachable without their page. Expected refusals come back as
 * results.
 */

/** An area whose occasions the user may see. */
interface OccasionArea {
	readonly id: string;
	readonly name: string;
	/** `edit` in the area: create occasions in it. */
	readonly canEdit: boolean;
}

/** A template an occasion of its area can use. */
interface TemplateChoice {
	readonly id: string;
	readonly areaId: string;
	readonly name: string;
}

/** A sender released to an area, as the choice shows it: „Anzeigename <adresse>“. */
interface SenderChoice {
	readonly id: string;
	readonly areaId: string;
	readonly label: string;
}

/** The areas the user may read and what an occasion of each can choose from. */
interface OccasionChoices {
	readonly areas: readonly Readonly<OccasionArea>[];
	readonly templates: readonly Readonly<TemplateChoice>[];
	readonly senders: readonly Readonly<SenderChoice>[];
}

/** A listed occasion with whether the user may change and remove it (`occasionRights`). */
type ListedOccasion = Readonly<OccasionRecord> & { readonly canChange: boolean };

interface OccasionListPage extends OccasionChoices {
	readonly occasions: readonly ListedOccasion[];
}

/**
 * What the page „Neuer Anlass“ needs: the choices, the groups a date rule may pick and the
 * switched-on date rules its form compares with (Design 6.1).
 */
interface NewOccasionPage extends OccasionChoices {
	/** The groups of the members, as the contact list's group filter offers them. */
	readonly groups: readonly string[];
	/** The switched-on date rules of live occasions in the areas the form can choose. */
	readonly activeRules: readonly ActiveRule[];
}

interface OccasionPage extends NewOccasionPage {
	readonly occasion: Readonly<OccasionRecord>;
	/**
	 * Whether the user may change and remove the occasion: it is not archived, and the user has
	 * `edit` in its area, or `send` while it is switched on (Design 6.4).
	 */
	readonly canEdit: boolean;
	/** Whether the user may send waves of it by hand: a manual occasion, `send`, not archived. */
	readonly canSend: boolean;
	/** Whether the user may open the invoice flow of an invoice occasion: `send`, not archived. */
	readonly canSendInvoices: boolean;
	/** Whether the user may switch its date rule on and off: `send`, not archived. */
	readonly canSwitch: boolean;
	/** Whether the user edits the area but needs `send`, because the occasion is switched on. */
	readonly needsSend: boolean;
}

type CreateOccasionResult = Readonly<{ ok: true; id: string }> | OccasionFailure;
type SaveOccasionResult = Readonly<{ ok: true; version: number }> | OccasionFailure;
type RemoveOccasionResult =
	| Readonly<{ ok: true; result: 'archived' | 'deleted' }>
	| OccasionFailure;

/** The longest id the server looks at; ids are 36 characters. */
const MAX_ID_LENGTH = 100;
/** The longest name accepted before the occasion's own limit (100). */
const MAX_TEXT_INPUT = 10_000;
/** The longest field name or time of day the server looks at before the rule's own checks. */
const MAX_RULE_TEXT = 20;
/** The most single years the server looks at before the rule's own limit (20). */
const MAX_RULE_VALUES_INPUT = 100;

/** A date rule as the form sends it; `checkRule` and the time of day check it on the server. */
const dateRuleInput = z.object({
	field: z.string().max(MAX_RULE_TEXT),
	group: z.string().max(MAX_LENGTH.group).nullable(),
	sendTime: z.string().max(MAX_RULE_TEXT),
	start: z.int().nullable(),
	step: z.int().nullable(),
	values: z.array(z.int()).max(MAX_RULE_VALUES_INPUT),
});
const occasionInput = z.object({
	/** Absent or null: a manual occasion, as the form of sub-plan 4 sends it. */
	dateRule: dateRuleInput.nullable().default(null),
	/** Absent or null: no invoice occasion. A document type makes one (`createOccasion`). */
	documentType: z.enum(DOCUMENT_TYPES).nullable().default(null),
	kind: z.enum(['personal', 'circular']),
	name: z.string().max(MAX_TEXT_INPUT),
	senderId: z.uuid(),
	templateId: z.uuid(),
	unsubscribe: z.boolean(),
});
const createRequest = z.object({ areaId: z.uuid(), input: occasionInput });
const saveRequest = z.object({
	id: z.uuid(),
	input: occasionInput,
	version: z.int().min(1),
});
const removeRequest = z.object({ id: z.uuid(), version: z.int().min(1) });
const setActiveRequest = z.object({ active: z.boolean(), id: z.uuid(), version: z.int().min(1) });
const pageRequest = z.object({ id: z.string().max(MAX_ID_LENGTH) });

/**
 * The areas the user may read with their templates and released senders.
 *
 * @param context The app context.
 * @param principal Who asks.
 * @returns The choices.
 */
async function loadChoices(
	context: Pick<AppContext, 'db'>,
	principal: Principal,
): Promise<OccasionChoices> {
	const [{ listAreas }, { listTemplates }, { sendersForArea }, { levelAtLeast }] =
		await Promise.all([
			import('@/server/areas/areas'),
			import('@/server/templates/templates'),
			import('@/server/sending/senders'),
			import('@/server/permissions/levels'),
		]);
	const listed = await listAreas(context.db, principal);
	const areas = listed
		.filter(({ level }) => level !== null)
		.map(({ id, level, name }) => ({ canEdit: levelAtLeast(level, 'edit'), id, name }));
	const readable = await listTemplates(context.db, principal);
	const templates = readable.map(({ areaId, id, name }) => ({ areaId, id, name }));
	const perArea = await Promise.all(
		areas.map(async ({ id: areaId }) => {
			const released = await sendersForArea(context.db, areaId);
			return released.map((sender) => ({
				areaId,
				id: sender.id,
				label: `${sender.displayName} <${sender.email}>`,
			}));
		}),
	);
	const senders = perArea.flat();
	return { areas, senders, templates };
}

/**
 * The occasions of the areas the user may read, each with whether the user may change it, with
 * the areas and what an occasion can use.
 */
const loadOccasionList = createServerFn({ method: 'GET' }).handler(
	async (): Promise<OccasionListPage> => {
		const [{ requireRequestPrincipal }, { listOccasions }, { withChangeRights }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/occasions/occasions'),
				import('@/server/occasions/rights'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		const choices = await loadChoices(context, principal);
		const occasions = await listOccasions(context.db, principal);
		return { ...choices, occasions: withChangeRights(principal, occasions) };
	},
);

/**
 * The switched-on date rules of live occasions in some areas, for the hint on overlapping
 * occasions (Design 6.1). The user reads every area named.
 *
 * @param context The app context.
 * @param principal Who asks.
 * @param areaIds The areas.
 * @returns The rules.
 */
async function switchedOnRules(
	context: Pick<AppContext, 'db'>,
	principal: Principal,
	areaIds: ReadonlySet<string>,
): Promise<ActiveRule[]> {
	if (areaIds.size === 0) return [];
	const [{ listOccasions }, { activeRules }] = await Promise.all([
		import('@/server/occasions/occasions'),
		import('@/server/occasions/overlaps'),
	]);
	const rules = activeRules(await listOccasions(context.db, principal));
	return rules.filter(({ areaId }) => areaIds.has(areaId));
}

/**
 * The groups of the members, as the contact list's group filter offers them: a date rule may pick
 * one. Group names are a base field, which `read` in any area shows in the contact list; only
 * users who may edit an area ask for them here.
 *
 * @param context The app context.
 * @returns The groups, by name.
 */
async function memberGroups(context: Pick<AppContext, 'db'>): Promise<string[]> {
	const { listGroups } = await import('@/server/contacts/contacts');
	return listGroups(context.db, 'member');
}

/**
 * What the page „Neuer Anlass“ needs: the areas, their templates, their released senders, the
 * groups of the members and the switched-on date rules of the areas the user may edit.
 */
const loadNewOccasion = createServerFn({ method: 'GET' }).handler(
	async (): Promise<NewOccasionPage> => {
		const { requireRequestPrincipal } = await import('@/platform/request-principal');
		const { context, principal } = await requireRequestPrincipal();
		const choices = await loadChoices(context, principal);
		const editable = new Set(choices.areas.filter(({ canEdit }) => canEdit).map(({ id }) => id));
		return {
			...choices,
			activeRules: await switchedOnRules(context, principal, editable),
			groups: editable.size > 0 ? await memberGroups(context) : [],
		};
	},
);

/**
 * Loads the occasion of a page with the choices around it.
 *
 * @param context The app context.
 * @param principal Who asks.
 * @param id The occasion.
 * @returns The page.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `read` in the occasion's area.
 */
async function readOccasionPage(
	context: Pick<AppContext, 'db'>,
	principal: Principal,
	id: string,
): Promise<OccasionPage> {
	const [{ getOccasion }, { occasionRights }] = await Promise.all([
		import('@/server/occasions/occasions'),
		import('@/server/occasions/rights'),
	]);
	const occasion = await getOccasion(context.db, principal, id);
	const choices = await loadChoices(context, principal);
	const rights = occasionRights(principal, occasion);
	// Only a live date rule can overlap: an archived occasion is off for good.
	const ruled = occasion.dateRule !== null && occasion.archivedAt === null;
	const activeRules = ruled
		? await switchedOnRules(context, principal, new Set([occasion.areaId]))
		: [];
	const groups = ruled && rights.canEdit ? await memberGroups(context) : [];
	return { ...choices, ...rights, activeRules, groups, occasion };
}

/**
 * One occasion for its page. An occasion that does not exist, or one in an area the user may not
 * read, is "not found": the page does not tell the two apart.
 */
const loadOccasionPage = createServerFn({ method: 'GET' })
	.validator(pageRequest)
	.handler(async ({ data }): Promise<OccasionPage> => {
		const [{ requireRequestPrincipal }, { ForbiddenError }, { OccasionNotFoundError }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/permissions/principal'),
				import('@/server/occasions/errors'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		// oxlint-disable-next-line typescript/only-throw-error -- the router shows its not-found page
		if (!z.uuid().safeParse(data.id).success) throw notFound();
		try {
			return await readOccasionPage(context, principal, data.id);
		} catch (error) {
			if (error instanceof OccasionNotFoundError || error instanceof ForbiddenError) {
				// oxlint-disable-next-line typescript/only-throw-error -- see above
				throw notFound();
			}
			throw error;
		}
	});

/** Creates an occasion in an area where the user edits. */
const submitCreateOccasion = createServerFn({ method: 'POST' })
	.validator(createRequest)
	.handler(async ({ data }): Promise<CreateOccasionResult> => {
		const [{ requireRequestPrincipal }, occasions, { occasionFailure }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/occasions/occasions'),
			import('@/server/occasions/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const created = await occasions.createOccasion(
				context.db,
				principal,
				data.areaId,
				data.input,
				context.env.appUrl.origin,
			);
			return { id: created.id, ok: true };
		} catch (error) {
			const failure = occasionFailure(error);
			if (failure === null) throw error;
			return failure;
		}
	});

/** Saves an occasion with the version the page loaded or last saved. */
const submitUpdateOccasion = createServerFn({ method: 'POST' })
	.validator(saveRequest)
	.handler(async ({ data }): Promise<SaveOccasionResult> => {
		const [{ requireRequestPrincipal }, occasions, { occasionFailure }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/occasions/occasions'),
			import('@/server/occasions/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const saved = await occasions.updateOccasion(
				context.db,
				principal,
				data.id,
				data.input,
				data.version,
				context.env.appUrl.origin,
			);
			return { ok: true, version: saved.version };
		} catch (error) {
			const failure = occasionFailure(error);
			if (failure === null) throw error;
			return failure;
		}
	});

/**
 * Switches an occasion with a date rule on or off (`send` in its area); a newer version refuses
 * it.
 */
const submitSetOccasionActive = createServerFn({ method: 'POST' })
	.validator(setActiveRequest)
	.handler(async ({ data }): Promise<SaveOccasionResult> => {
		const [{ requireRequestPrincipal }, occasions, { occasionFailure }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/occasions/occasions'),
			import('@/server/occasions/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const saved = await occasions.setOccasionActive(
				context.db,
				principal,
				data.id,
				data.active,
				data.version,
				new Date(),
			);
			return { ok: true, version: saved.version };
		} catch (error) {
			const failure = occasionFailure(error);
			if (failure === null) throw error;
			return failure;
		}
	});

/** Deletes an occasion without waves or archives one with waves; a newer version refuses it. */
const submitRemoveOccasion = createServerFn({ method: 'POST' })
	.validator(removeRequest)
	.handler(async ({ data }): Promise<RemoveOccasionResult> => {
		const [{ requireRequestPrincipal }, occasions, { occasionFailure }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/occasions/occasions'),
			import('@/server/occasions/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const result = await occasions.removeOccasion(context.db, principal, data.id, data.version);
			return { ok: true, result };
		} catch (error) {
			const failure = occasionFailure(error);
			if (failure === null) throw error;
			return failure;
		}
	});

export {
	loadNewOccasion,
	loadOccasionList,
	loadOccasionPage,
	submitCreateOccasion,
	submitRemoveOccasion,
	submitSetOccasionActive,
	submitUpdateOccasion,
};
export type {
	CreateOccasionResult,
	ListedOccasion,
	NewOccasionPage,
	OccasionArea,
	OccasionChoices,
	OccasionListPage,
	OccasionPage,
	RemoveOccasionResult,
	SaveOccasionResult,
	SenderChoice,
	TemplateChoice,
};
