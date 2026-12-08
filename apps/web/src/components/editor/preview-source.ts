/*
 * The values the editor's preview fills in by default: those of a sample contact (the invented
 * member Anna Beispiel, who has every built-in value), a sample anniversary for the occasion
 * values, a sample invoice for the invoice values and a sample event for the event values (which a
 * wave fills at its confirmation). A real contact has no such values: its preview takes the same
 * samples beside the contact's own values. The preview compiles the template with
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
import { eventValues, SAMPLE_EVENT } from '@/server/events/event';
import { invoiceValues, SAMPLE_INVOICE } from '@/server/invoices/values';

/** The sample contact sees every built-in protected field. */
const SAMPLE_FIELDS = new Set(BUILTIN_PROTECTED_FIELD_KEYS);

/**
 * The sample values of the groups no contact has: occasion, invoice and event.
 *
 * @returns The values.
 */
function sampleGroupValues(): Map<string, string> {
	return new Map([
		...occasionValues(SAMPLE_OCCASION_YEARS, SAMPLE_OCCASION_DAY),
		...invoiceValues(SAMPLE_INVOICE),
		...eventValues(SAMPLE_EVENT),
	]);
}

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
		...sampleGroupValues(),
	]);
}

/**
 * The values of a real contact with the sample values of the groups no contact has.
 *
 * @param values The contact's values, as the server gave them.
 * @returns The values; a value of the contact wins over a sample.
 */
function withSampleGroupValues(values: ReadonlyMap<string, string>): Map<string, string> {
	return new Map([...sampleGroupValues(), ...values]);
}

export { sampleValues, withSampleGroupValues };
