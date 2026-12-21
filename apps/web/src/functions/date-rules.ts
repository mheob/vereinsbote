import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import { MAX_SEARCH_LENGTH } from '@/server/contacts/list-query';
import type {
	ReleaseDateRuleMailResult,
	StopDateRuleMailResult,
} from '@/server/date-rules/failures';
import type { AutomaticPreviewSource } from '@/server/date-rules/preview';
import type { Upcoming, UpcomingMail } from '@/server/date-rules/upcoming';
import type { Db } from '@/server/db/client';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import type { SendTestMailResult } from '@/server/waves/failures';
import type { WaveRow } from '@/server/waves/overview';
import type { RecipientChoice } from '@/server/waves/recipient-search';
import { searchText } from '@/validation/text';

/*
 * The server functions of the automatic parts of an occasion's page (Design 6.5, 9.1, 9.2): the
 * coming mails with stopping and releasing a single mail, the preview with a member and its test
 * mail, and the last waves. Server modules are imported inside the handlers, so they stay out of
 * the client bundle. Each handler authorizes itself from the session principal: the preview and
 * the list need `read` in the occasion's area, the test mail, a stop and a release `send`. Expected
 * refusals come back as results. The search terms go by POST, never into a URL.
 */

/**
 * The coming mails of an area or of one occasion, with the occasions whose field the area no
 * longer sees; the field problem when it sees the field of none of them (ruling R25).
 */
type UpcomingResult = Upcoming<UpcomingMail>;

/** The values the preview shows for a member, or the member or the occasion is gone. */
type AutomaticPreviewResult =
	| Readonly<{ ok: true; values: Readonly<Record<string, string>> }>
	| Readonly<{ ok: false; failure: 'contactGone' | 'gone' }>;

/** The members a search of the preview found, or the occasion is gone. */
type PreviewMembersResult =
	| Readonly<{ ok: true; contacts: readonly RecipientChoice[] }>
	| Readonly<{ ok: false; failure: 'gone' }>;

/** What the page of an occasion with a date rule shows besides the occasion. */
interface AutomaticSection {
	/** What the browser compiles the preview from. */
	readonly preview: AutomaticPreviewSource;
	/** The origin of the app, for the preview's image addresses. */
	readonly appOrigin: string;
	/** Where the test mail goes: the user's own address; null for a user who may not send one. */
	readonly ownAddress: string | null;
	/** Today's and the next days' mails of the occasion. */
	readonly upcoming: UpcomingResult;
	/** The newest waves of the occasion. */
	readonly waves: readonly WaveRow[];
}

/** The longest id the page looks at; ids are 36 characters. */
const MAX_ID_LENGTH = 100;
/**
 * The bounds of a year of the logbook as the server reads it; a year outside the club's year and
 * the next is refused as not due before anything else (`stopDateRuleMailResult`).
 */
const MIN_YEAR = 1;
const MAX_YEAR = 9999;

const sectionRequest = z.object({ id: z.string().max(MAX_ID_LENGTH) });
const upcomingRequest = z.object({ areaId: z.uuid(), occasionId: z.uuid().optional() });
const mailRequest = z.object({
	contactId: z.uuid(),
	occasionId: z.uuid(),
	year: z.int().min(MIN_YEAR).max(MAX_YEAR),
});
const memberRequest = z.object({ contactId: z.uuid(), occasionId: z.uuid() });
const searchRequest = z.object({ occasionId: z.uuid(), term: searchText(MAX_SEARCH_LENGTH) });

/**
 * The coming mails of an area for a user with `read` in it, from today on for the days the pages
 * list (`comingDays`), or only those of one occasion.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param areaId The area.
 * @param occasionId Only this occasion of the area, when given.
 * @returns The mails and the hidden occasions, or the field problem.
 * @throws {ForbiddenError} Without `read` in the area.
 */
// oxlint-disable-next-line max-params -- the database, the user, the area and the occasion
async function upcomingOf(
	db: Db,
	principal: Principal,
	areaId: string,
	occasionId?: string,
): Promise<UpcomingResult> {
	const { comingDays, upcomingMails } = await import('@/server/date-rules/upcoming');
	return upcomingMails(db, principal, areaId, comingDays(new Date()), occasionId);
}

/**
 * Loads the automatic parts of an occasion's page.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param occasion The occasion, with a date rule, read with `read` in its area.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns The section.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the origin
async function sectionOf(
	db: Db,
	principal: Principal,
	occasion: Readonly<OccasionRecord>,
	appOrigin: string,
): Promise<AutomaticSection> {
	const [{ automaticPreviewSource }, { occasionRights }, { ownAddress }, { recentWaves }] =
		await Promise.all([
			import('@/server/date-rules/preview'),
			import('@/server/occasions/rights'),
			import('@/server/waves/test-mail-content'),
			import('@/server/waves/overview'),
		]);
	// Whoever may switch the rule may send its test mail too: both need `send` (Design 11).
	const { canSwitch } = occasionRights(principal, occasion);
	return {
		appOrigin,
		ownAddress: canSwitch ? await ownAddress(db, principal.userId) : null,
		preview: await automaticPreviewSource(db, principal, occasion, appOrigin),
		upcoming: await upcomingOf(db, principal, occasion.areaId, occasion.id),
		waves: await recentWaves(db, principal, occasion, new Date()),
	};
}

/**
 * The automatic parts of an occasion's page: the preview's source, the coming mails and the last
 * waves; null for a manual occasion. An occasion that does not exist, or one in an area the user
 * may not read, is "not found", like the page itself.
 */
const loadAutomaticSection = createServerFn({ method: 'GET' })
	.validator(sectionRequest)
	.handler(async ({ data }): Promise<AutomaticSection | null> => {
		const [
			{ requireRequestPrincipal },
			{ getOccasion },
			{ ForbiddenError },
			{ OccasionNotFoundError },
		] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/occasions/occasions'),
			import('@/server/permissions/principal'),
			import('@/server/occasions/errors'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		// oxlint-disable-next-line typescript/only-throw-error -- the router shows its not-found page
		if (!z.uuid().safeParse(data.id).success) throw notFound();
		try {
			const occasion = await getOccasion(context.db, principal, data.id);
			if (occasion.dateRule === null) return null;
			return await sectionOf(context.db, principal, occasion, context.env.appUrl.origin);
		} catch (error) {
			if (error instanceof OccasionNotFoundError || error instanceof ForbiddenError) {
				// oxlint-disable-next-line typescript/only-throw-error -- see above
				throw notFound();
			}
			throw error;
		}
	});

/** The coming mails of an area, or of one of its occasions; needs `read` in the area. */
const loadUpcoming = createServerFn({ method: 'GET' })
	.validator(upcomingRequest)
	.handler(async ({ data }): Promise<UpcomingResult> => {
		const { requireRequestPrincipal } = await import('@/platform/request-principal');
		const { context, principal } = await requireRequestPrincipal();
		return upcomingOf(context.db, principal, data.areaId, data.occasionId);
	});

/**
 * Stops a member's automatic mail of a year (Design 9.2): before its wave, or while it waits in
 * the outbox as planned. Needs `send` in the occasion's area.
 */
const submitStopDateRuleMail = createServerFn({ method: 'POST' })
	.validator(mailRequest)
	.handler(async ({ data }): Promise<StopDateRuleMailResult> => {
		const [{ requireRequestPrincipal }, { stopDateRuleMailResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/date-rules/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return stopDateRuleMailResult(context.db, principal, data, new Date());
	});

/**
 * Releases a member's stopped mail until the end of its day (Design 9.2): the next run makes it.
 * Needs `send` in the occasion's area.
 */
const submitReleaseDateRuleMail = createServerFn({ method: 'POST' })
	.validator(mailRequest)
	.handler(async ({ data }): Promise<ReleaseDateRuleMailResult> => {
		const [{ requireRequestPrincipal }, { releaseDateRuleMailResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/date-rules/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return releaseDateRuleMailResult(context.db, principal, data, new Date());
	});

/** Searches the members for the preview; needs `read` in the occasion's area. */
const searchPreviewMembers = createServerFn({ method: 'POST' })
	.validator(searchRequest)
	.handler(async ({ data }): Promise<PreviewMembersResult> => {
		const [{ requireRequestPrincipal }, preview, { OccasionNotFoundError }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/date-rules/preview'),
			import('@/server/occasions/errors'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const contacts = await preview.searchPreviewMembers(
				context.db,
				principal,
				data.occasionId,
				data.term,
			);
			return { contacts, ok: true };
		} catch (error) {
			if (error instanceof OccasionNotFoundError) return { failure: 'gone', ok: false };
			throw error;
		}
	});

/**
 * The values the preview shows for a member: those the user may see and the occasion values of its
 * next anniversary. Needs `read` in the occasion's area; a partner counts as gone.
 */
const loadAutomaticPreview = createServerFn({ method: 'GET' })
	.validator(memberRequest)
	.handler(async ({ data }): Promise<AutomaticPreviewResult> => {
		const [
			{ requireRequestPrincipal },
			{ automaticPreviewValues },
			{ todayInClubZone },
			{ ContactNotFoundError },
			{ OccasionNotFoundError },
		] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/date-rules/preview'),
			import('@/server/contacts/calendar'),
			import('@/server/contacts/errors'),
			import('@/server/occasions/errors'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		try {
			const today = todayInClubZone(new Date());
			const { contactId, occasionId } = data;
			const values = await automaticPreviewValues(
				context.db,
				principal,
				occasionId,
				contactId,
				today,
			);
			return { ok: true, values };
		} catch (error) {
			if (error instanceof ContactNotFoundError) return { failure: 'contactGone', ok: false };
			if (error instanceof OccasionNotFoundError) return { failure: 'gone', ok: false };
			throw error;
		}
	});

/**
 * Sends the test mail of an occasion with a date rule to the signed-in user, at once through the
 * occasion's sender and without files; the request waits for the provider's answer. Needs `send`
 * in the occasion's area; a partner counts as gone.
 */
const submitAutomaticTestMail = createServerFn({ method: 'POST' })
	.validator(memberRequest)
	.handler(async ({ data }): Promise<SendTestMailResult> => {
		const [{ requireRequestPrincipal }, { sendTestMailResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/waves/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		const deps = {
			db: context.db,
			env: context.env,
			fetch: globalThis.fetch,
			now: () => new Date(),
			storage: context.storage,
		};
		return sendTestMailResult(deps, principal, { ...data, attachmentIds: [] });
	});

export {
	loadAutomaticPreview,
	loadAutomaticSection,
	loadUpcoming,
	searchPreviewMembers,
	submitAutomaticTestMail,
	submitReleaseDateRuleMail,
	submitStopDateRuleMail,
};
export type { AutomaticPreviewResult, AutomaticSection, PreviewMembersResult, UpcomingResult };
