/*
 * Whether a compiled mail has a slot for the values of a placeholder group that only some occasions
 * fill: the occasion values (`occasion.*`, a date rule), the invoice values (`invoice.*`, an
 * invoice occasion) and the event values (`event.*`, a manual wave with an event; with the event
 * they are no slots, so a slot of the group means a missing event). It lives apart from the
 * placeholder registry because `compile.ts` imports the registry: a function on `CompiledMail`
 * there would be an import cycle. An occasion that does not fill a group refuses a mail that uses
 * it (`compileTemplate`).
 */
import type { PlaceholderGroup } from '@/mail/placeholders/registry';
import { BUILTIN_PLACEHOLDERS } from '@/mail/placeholders/registry';

import type { CompiledMail } from './compile';

/** The groups whose values only some occasions have. */
type OccasionBoundGroup = Extract<PlaceholderGroup, 'occasion' | 'invoice' | 'event'>;

/**
 * The keys of a group.
 *
 * @param group The group.
 * @returns Its keys.
 */
function keysOf(group: OccasionBoundGroup): ReadonlySet<string> {
	return new Set(
		BUILTIN_PLACEHOLDERS.filter((entry) => entry.group === group).map(({ key }) => key),
	);
}

const GROUP_KEYS: Readonly<Record<OccasionBoundGroup, ReadonlySet<string>>> = {
	event: keysOf('event'),
	invoice: keysOf('invoice'),
	occasion: keysOf('occasion'),
};

/**
 * Whether the mail has a slot with a key of the group.
 *
 * @param mail The compiled mail.
 * @param group The group, e.g. `occasion` for `occasion.years`.
 * @returns True when a slot stands for a value of the group.
 */
function usesGroupValues(mail: CompiledMail, group: OccasionBoundGroup): boolean {
	const keys = GROUP_KEYS[group];
	return mail.slots.some(({ key }) => keys.has(key));
}

export { usesGroupValues };
export type { OccasionBoundGroup };
