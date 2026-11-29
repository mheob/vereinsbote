/*
 * Whether a compiled mail has a slot for an occasion value. It lives apart from the placeholder
 * registry because `compile.ts` imports the registry: a function on `CompiledMail` there would be
 * an import cycle. A manual occasion has no occasion values, so a mail that uses them is invalid
 * for it.
 */
import { BUILTIN_PLACEHOLDERS } from '@/mail/placeholders/registry';

import type { CompiledMail } from './compile';

const OCCASION_KEYS: ReadonlySet<string> = new Set(
	BUILTIN_PLACEHOLDERS.filter(({ group }) => group === 'occasion').map(({ key }) => key),
);

/**
 * Whether the mail has a slot with a key `occasion.*`.
 *
 * @param mail The compiled mail.
 * @returns True when a slot stands for an occasion value.
 */
function usesOccasionValues(mail: CompiledMail): boolean {
	return mail.slots.some(({ key }) => OCCASION_KEYS.has(key));
}

export { usesOccasionValues };
