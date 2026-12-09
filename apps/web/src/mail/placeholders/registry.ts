/*
 * The placeholders a template can use besides the custom fields of a contact. The editor offers
 * them, the server checks every saved text against them. `unsubscribe.url` is the one value that
 * is neither contact data nor a brand value: the outbox sets it per mail, and only for an occasion
 * with the unsubscribe link (`compileMail` with `{ unsubscribe: true }`). `occasion.years` and
 * `occasion.date` are the values of an automatic occasion (a date rule); a manual occasion has
 * none. `invoice.*` are the values of an invoice or a credit note, filled from the flow's row of
 * each mail; only an invoice occasion has them. `event.*` are the values of the event of a manual
 * wave, put into the wave's compiled mail like brand values; a wave without an event, and every
 * occasion with a date rule or of invoices, refuses them. Which group a compiled mail uses tells
 * `usesGroupValues` in `@/mail/render/group-slots`. The personal note (`invoice.note`) is the one
 * slot that is never required and keeps its line breaks; a paragraph of the note alone is left out
 * when it is empty.
 */
import type { MessageKey } from '@/i18n/translate';
import type { FieldKey } from '@/server/contacts/fields';

type PlaceholderGroup =
	| 'contact'
	| 'brand'
	| 'salutation'
	| 'layout'
	| 'occasion'
	| 'invoice'
	| 'event';

interface PlaceholderDefinition {
	key: string;
	group: PlaceholderGroup;
	labelKey: MessageKey;
	/** The protected field the value belongs to; null for a field everybody sees. */
	field: FieldKey | null;
	/** Whether the value is a base field (always delivered). */
	base: boolean;
	/**
	 * `attribute`: usable outside text as well; contact data is never. The HTML import says where:
	 * a brand value in the attributes and `<style>` that fit it, `unsubscribe.url` only as a whole
	 * `href`.
	 */
	context: 'text' | 'attribute';
}

/** The part of a label key behind `mail.placeholder.`. */
type LabelSuffix<Key> = Key extends `mail.placeholder.${infer Suffix}` ? Suffix : never;

const CONTENT_KEY = 'content';
const SALUTATION_KEY = 'salutation';
/** The address of the unsubscribe link; its value comes from the outbox, never from a contact. */
const UNSUBSCRIBE_URL_KEY = 'unsubscribe.url';
/** The years of an automatic occasion (the age, the years of membership); text only. */
const OCCASION_YEARS_KEY = 'occasion.years';
/** The date of an automatic occasion, as a long German date; text only. */
const OCCASION_DATE_KEY = 'occasion.date';
/** The personal note of an invoice; text only. */
const INVOICE_NOTE_KEY = 'invoice.note';

/** The slots that are never required: an empty value is no missing value. */
const OPTIONAL_SLOT_KEYS: ReadonlySet<string> = new Set([INVOICE_NOTE_KEY]);
/** The slots whose line breaks the HTML keeps (`<br>`); the plain text keeps them anyway. */
const MULTILINE_SLOT_KEYS: ReadonlySet<string> = new Set([INVOICE_NOTE_KEY]);

/**
 * Defines a placeholder whose label key is `mail.placeholder.<key>`.
 *
 * @param key The placeholder key.
 * @param group The group.
 * @param options The protected field and the context.
 * @returns The definition.
 */
function define(
	key: LabelSuffix<MessageKey>,
	group: PlaceholderGroup,
	options: Readonly<{ field?: FieldKey; context?: 'text' | 'attribute' }> = {},
): PlaceholderDefinition {
	return {
		base: options.field === undefined,
		context: options.context ?? 'text',
		field: options.field ?? null,
		group,
		key,
		labelKey: `mail.placeholder.${key}` as MessageKey,
	};
}

const BUILTIN_PLACEHOLDERS: readonly PlaceholderDefinition[] = [
	define('contact.firstName', 'contact'),
	define('contact.lastName', 'contact'),
	define('contact.organization', 'contact'),
	define('contact.displayName', 'contact'),
	define('contact.email', 'contact'),
	define('contact.memberNumber', 'contact'),
	define('contact.customerNumber', 'contact'),
	define('contact.groups', 'contact'),
	define('contact.tags', 'contact'),
	define('contact.birthDate', 'contact', { field: 'birthDate' }),
	define('contact.entryDate', 'contact', { field: 'entryDate' }),
	define('contact.exitDate', 'contact', { field: 'exitDate' }),
	define('contact.street', 'contact', { field: 'address' }),
	define('contact.postalCode', 'contact', { field: 'address' }),
	define('contact.city', 'contact', { field: 'address' }),
	define('salutation', 'salutation'),
	define('brand.name', 'brand', { context: 'attribute' }),
	define('brand.website', 'brand', { context: 'attribute' }),
	define('brand.imprintUrl', 'brand', { context: 'attribute' }),
	define('brand.privacyUrl', 'brand', { context: 'attribute' }),
	define('brand.address', 'brand', { context: 'attribute' }),
	define('brand.register', 'brand', { context: 'attribute' }),
	define('brand.primaryColor', 'brand', { context: 'attribute' }),
	define('brand.secondaryColor', 'brand', { context: 'attribute' }),
	define('brand.textColor', 'brand', { context: 'attribute' }),
	define('brand.backgroundColor', 'brand', { context: 'attribute' }),
	define('brand.linkColor', 'brand', { context: 'attribute' }),
	define('brand.fontFamily', 'brand', { context: 'attribute' }),
	define('brand.headingFontFamily', 'brand', { context: 'attribute' }),
	define('brand.logoUrl', 'brand', { context: 'attribute' }),
	define('brand.footerLogoUrl', 'brand', { context: 'attribute' }),
	define('occasion.years', 'occasion'),
	define('occasion.date', 'occasion'),
	define('invoice.number', 'invoice'),
	define('invoice.date', 'invoice'),
	define('invoice.dueDate', 'invoice'),
	define('invoice.amount', 'invoice'),
	define('invoice.note', 'invoice'),
	define('event.title', 'event'),
	define('event.location', 'event'),
	define('event.start', 'event'),
	define('event.end', 'event'),
	define('content', 'layout'),
	define('unsubscribe.url', 'layout', { context: 'attribute' }),
];

/**
 * The placeholder key of a custom field.
 *
 * @param placeholderKey The stable key of the field.
 * @returns `contact.custom.<key>`.
 */
function customPlaceholderKey(placeholderKey: string): string {
	return `contact.custom.${placeholderKey}`;
}

export {
	BUILTIN_PLACEHOLDERS,
	CONTENT_KEY,
	customPlaceholderKey,
	INVOICE_NOTE_KEY,
	MULTILINE_SLOT_KEYS,
	OCCASION_DATE_KEY,
	OCCASION_YEARS_KEY,
	OPTIONAL_SLOT_KEYS,
	SALUTATION_KEY,
	UNSUBSCRIBE_URL_KEY,
};
export type { PlaceholderDefinition, PlaceholderGroup };
