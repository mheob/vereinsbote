import type { Translate } from '@/i18n/translate';
import { OPTIONAL_SLOT_KEYS } from '@/mail/placeholders/registry';
import type { PlaceholderRef } from '@/mail/placeholders/syntax';

/**
 * A placeholder and what happens when its value is missing, in words. An optional key (the
 * personal note) is never required: without a value and a fallback text its own paragraph is
 * left out.
 *
 * @param ref The placeholder.
 * @param name Its name.
 * @param t The translation function.
 * @returns E.g. „Vorname, Pflicht“ or „Vorname, sonst leer“.
 */
function describePlaceholder(ref: Readonly<PlaceholderRef>, name: string, t: Translate): string {
	const noText = ref.fallback === null || ref.fallback === '';
	if (noText && OPTIONAL_SLOT_KEYS.has(ref.key)) return t('editor.placeholderOmitted', { name });
	if (ref.fallback === null) return t('editor.placeholderRequired', { name });
	if (ref.fallback === '') return t('editor.placeholderOptional', { name });
	return t('editor.placeholderWithFallback', { fallback: ref.fallback, name });
}

export { describePlaceholder };
