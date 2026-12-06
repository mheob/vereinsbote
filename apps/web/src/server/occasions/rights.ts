/*
 * Who may do what with an occasion (Design 6.4, ruling R4): change and remove it with `edit` in its
 * area, but with `send` while its date rule is switched on, since the tick then sends its mails;
 * switch a date rule, send a manual occasion by hand and open the invoice flow of an invoice
 * occasion (sub-plan 6; it has no date rule, so it changes with `edit`) with `send`. An archived
 * occasion allows none of it, and the admin role alone gives nothing. The server functions check
 * the same levels; the loaders hand the pages these flags, so the browser offers only what the
 * server would allow and never repeats the rule.
 */
import type { AccessLevel } from '@/server/permissions/levels';
import type { Principal } from '@/server/permissions/principal';
import { canAccessArea } from '@/server/permissions/principal';

import type { OccasionRecord } from './occasions';

/** What a user may do with an occasion on its page. */
interface OccasionRights {
	/** Change and remove it. */
	readonly canEdit: boolean;
	/** Send a wave of a manual occasion by hand. */
	readonly canSend: boolean;
	/** Open the invoice flow of an invoice occasion. */
	readonly canSendInvoices: boolean;
	/** Switch its date rule on and off. */
	readonly canSwitch: boolean;
	/**
	 * The user edits the area but may not change the occasion, because it is switched on and that
	 * needs `send`: the page says why it is read only.
	 */
	readonly needsSend: boolean;
}

/** What an occasion needs for the rights. */
type RightsSubject = Readonly<
	Pick<OccasionRecord, 'activeSince' | 'archivedAt' | 'areaId' | 'dateRule' | 'trigger'>
>;

const NO_RIGHTS: OccasionRights = {
	canEdit: false,
	canSend: false,
	canSendInvoices: false,
	canSwitch: false,
	needsSend: false,
};

/**
 * The level a user needs to change or remove an occasion: `send` while it is switched on.
 *
 * @param occasion Since when the occasion is switched on.
 * @param occasion.activeSince The club day it was switched on; null while it is off.
 * @returns The level.
 */
function levelToChange(occasion: Readonly<{ activeSince: string | null }>): AccessLevel {
	return occasion.activeSince === null ? 'edit' : 'send';
}

/**
 * What a user may do with an occasion.
 *
 * @param principal Who asks.
 * @param occasion The occasion: its area, trigger, date rule, whether it is on and whether
 *   archived.
 * @returns The rights.
 */
function occasionRights(principal: Principal, occasion: RightsSubject): OccasionRights {
	if (occasion.archivedAt !== null) return NO_RIGHTS;
	const maySend = canAccessArea(principal, occasion.areaId, 'send');
	const canEdit = canAccessArea(principal, occasion.areaId, levelToChange(occasion));
	return {
		canEdit,
		canSend: maySend && occasion.trigger === 'manual',
		canSendInvoices: maySend && occasion.trigger === 'invoice',
		canSwitch: maySend && occasion.dateRule !== null,
		needsSend: !canEdit && canAccessArea(principal, occasion.areaId, 'edit'),
	};
}

/**
 * Listed occasions, each with whether the user may change and remove it (`canEdit` of
 * `occasionRights`), for the actions of the list.
 *
 * @param principal Who asks.
 * @param occasions The occasions.
 * @returns The occasions with `canChange`.
 */
function withChangeRights<T extends RightsSubject>(
	principal: Principal,
	occasions: readonly T[],
): (T & { readonly canChange: boolean })[] {
	return occasions.map((occasion) => ({
		...occasion,
		canChange: occasionRights(principal, occasion).canEdit,
	}));
}

export { levelToChange, occasionRights, withChangeRights };
export type { OccasionRights };
