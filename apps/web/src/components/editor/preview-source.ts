/*
 * The values the editor's preview fills in by default: those of a sample contact (the invented
 * member Anna Beispiel, who has every built-in value), a sample anniversary for the occasion
 * values and a sample invoice for the invoice values. The preview compiles the template with
 * `mailSourceOf` (`@/mail/templates/mail-source`), the same function the sending uses.
 */
import { contactPlaceholderValues } from '@/mail/placeholders/contact-values';
import type { SalutationTexts } from '@/mail/placeholders/salutation';
import type { SampleContactKind } from '@/mail/sample';
import { SAMPLE_CONTACTS } from '@/mail/sample';
import { BUILTIN_PROTECTED_FIELD_KEYS } from '@/server/contacts/fields';
import {
	occasionValues,
	SAMPLE_OCCASION_DAY,
	SAMPLE_OCCASION_YEARS,
} from '@/server/date-rules/values';
import { invoiceValues, SAMPLE_INVOICE } from '@/server/invoices/values';

/** The sample contact sees every built-in protected field. */
const SAMPLE_FIELDS = new Set(BUILTIN_PROTECTED_FIELD_KEYS);

/**
 * The placeholder values of a sample contact with the template's salutation texts.
 *
 * @param texts The salutation texts.
 * @param kind The sample contact; the sample member Anna Beispiel by default.
 * @returns The values.
 */
function sampleValues(
	texts: SalutationTexts,
	kind: SampleContactKind = 'female',
): Map<string, string> {
	return new Map([
		...contactPlaceholderValues(SAMPLE_CONTACTS[kind], SAMPLE_FIELDS, [], texts),
		...occasionValues(SAMPLE_OCCASION_YEARS, SAMPLE_OCCASION_DAY),
		...invoiceValues(SAMPLE_INVOICE),
	]);
}

export { sampleValues };
