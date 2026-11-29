/*
 * Who may do what with an occasion (Design 6.4, ruling R4): change and remove it with `edit` in its
 * area, but with `send` while its date rule is switched on, since the tick then sends its mails;
 * switch a date rule and send a manual occasion by hand with `send`. An archived occasion allows
 * none of it, and the admin role alone gives nothing. The server functions check the same levels;
 * the pages use them to offer only what the server would allow.
 */
import type { AccessLevel } from '@/server/permissions/levels';
import { canAccessArea } from '@/server/permissions/principal';
import type { Principal } from '@/server/permissions/principal';

import type { OccasionRecord } from './occasions';

/** What a user may do with an occasion on its page. */
interface OccasionRights {
	/** Change and remove it. */
	readonly canEdit: boolean;
	/** Send a wave of a manual occasion by hand. */
	readonly canSend: boolean;
	/** Switch its date rule on and off. */
	readonly canSwitch: boolean;
}

const NO_RIGHTS: OccasionRights = { canEdit: false, canSend: false, canSwitch: false };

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
 * @param occasion The occasion: its area, its date rule, whether it is on and whether archived.
 * @returns The rights.
 */
function occasionRights(
	principal: Principal,
	occasion: Readonly<Pick<OccasionRecord, 'activeSince' | 'archivedAt' | 'areaId' | 'dateRule'>>,
): OccasionRights {
	if (occasion.archivedAt !== null) return NO_RIGHTS;
	const maySend = canAccessArea(principal, occasion.areaId, 'send');
	const manual = occasion.dateRule === null;
	return {
		canEdit: canAccessArea(principal, occasion.areaId, levelToChange(occasion)),
		canSend: maySend && manual,
		canSwitch: maySend && !manual,
	};
}

export { levelToChange, occasionRights };
export type { OccasionRights };
