/*
 * The fields of a contact and which of them are protected. No server imports: the browser uses
 * this module too.
 */

const CONTACT_KINDS = ['member', 'partner'] as const;
type ContactKind = (typeof CONTACT_KINDS)[number];

const GENDERS = ['female', 'male', 'diverse', 'unspecified'] as const;
type Gender = (typeof GENDERS)[number];

type ContactField =
	| 'birthDate'
	| 'city'
	| 'customerNumber'
	| 'email'
	| 'entryDate'
	| 'exitDate'
	| 'firstName'
	| 'gender'
	| 'invoiceEmail'
	| 'lastName'
	| 'memberNumber'
	| 'organization'
	| 'postalCode'
	| 'street';

const MEMBER_FIELDS = [
	'memberNumber',
	'organization',
	'firstName',
	'lastName',
	'email',
	'gender',
	'birthDate',
	'entryDate',
	'exitDate',
	'street',
	'postalCode',
	'city',
] as const satisfies readonly ContactField[];

const PARTNER_FIELDS = [
	'customerNumber',
	'organization',
	'firstName',
	'lastName',
	'email',
	'invoiceEmail',
	'gender',
	'birthDate',
	'street',
	'postalCode',
	'city',
] as const satisfies readonly ContactField[];

/** The fields each kind has: members have no customer number, partners no member number or dates of membership. */
const CONTACT_FIELDS: Readonly<Record<ContactKind, readonly ContactField[]>> = {
	member: MEMBER_FIELDS,
	partner: PARTNER_FIELDS,
};

/** The built-in fields that only users with a matching area see; the address counts as one. */
const BUILTIN_PROTECTED_FIELD_KEYS = ['address', 'birthDate', 'entryDate', 'exitDate'] as const;
type BuiltinProtectedField = (typeof BUILTIN_PROTECTED_FIELD_KEYS)[number];

const BUILTIN_PROTECTED_FIELDS: Readonly<Record<ContactKind, readonly BuiltinProtectedField[]>> = {
	member: ['birthDate', 'entryDate', 'exitDate', 'address'],
	partner: ['birthDate', 'address'],
};

/** A protected field: a built-in one or a custom field (`custom:<id>`). */
type FieldKey = BuiltinProtectedField | `custom:${string}`;

/**
 * The key of a custom field in the field protection.
 *
 * @param customFieldId The id of the custom field.
 * @returns The field key.
 */
function customFieldKey(customFieldId: string): FieldKey {
	return `custom:${customFieldId}`;
}

/** The columns of the protected built-in fields, in the order of the details. */
const PROTECTED_VALUE_FIELDS = [
	'birthDate',
	'entryDate',
	'exitDate',
	'street',
	'postalCode',
	'city',
] as const satisfies readonly ContactField[];
type ProtectedValueField = (typeof PROTECTED_VALUE_FIELDS)[number];

/** The protected field each of those columns belongs to; the record must name every column. */
const PROTECTED_FIELD_OF: Readonly<Record<ProtectedValueField, BuiltinProtectedField>> = {
	birthDate: 'birthDate',
	city: 'address',
	entryDate: 'entryDate',
	exitDate: 'exitDate',
	postalCode: 'address',
	street: 'address',
};

/**
 * Tells whether a contact field is a column of a protected built-in field.
 *
 * @param field A contact field.
 * @returns True for a protected column.
 */
function isProtectedValueField<F extends ContactField>(field: F): field is F & ProtectedValueField {
	return (PROTECTED_VALUE_FIELDS as readonly ContactField[]).includes(field);
}

/**
 * The protected built-in field a contact field belongs to.
 *
 * @param field A contact field.
 * @returns The protected field, or null when the field is a base field.
 */
function protectedFieldOf(field: ContactField): BuiltinProtectedField | null {
	return isProtectedValueField(field) ? PROTECTED_FIELD_OF[field] : null;
}

/** The protected columns of the partner form, in form order. */
const PARTNER_PROTECTED_FIELDS = PARTNER_FIELDS.filter((field) => isProtectedValueField(field));

/**
 * Tells whether the import can identify its contacts: members by member number, partners by
 * customer number or address (the server's rule).
 *
 * @param kind The contact kind.
 * @param fields The mapped fields.
 * @returns True when the key is mapped.
 */
function isKeyMapped(kind: ContactKind, fields: readonly ContactField[]): boolean {
	return kind === 'member'
		? fields.includes('memberNumber')
		: fields.includes('customerNumber') || fields.includes('email');
}

/** At most this many tags per partner. */
const MAX_TAGS = 20;
/** At most this many characters per tag. */
const MAX_TAG_LENGTH = 40;

const CUSTOM_FIELD_TYPES = ['text', 'date'] as const;
type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** `base` fields show to everybody who sees contacts, `protected` ones follow the field protection. */
const PROTECTIONS = ['base', 'protected'] as const;
type Protection = (typeof PROTECTIONS)[number];

export {
	BUILTIN_PROTECTED_FIELD_KEYS,
	BUILTIN_PROTECTED_FIELDS,
	CONTACT_FIELDS,
	CONTACT_KINDS,
	CUSTOM_FIELD_TYPES,
	customFieldKey,
	GENDERS,
	isKeyMapped,
	MAX_TAG_LENGTH,
	MAX_TAGS,
	PARTNER_PROTECTED_FIELDS,
	PROTECTED_VALUE_FIELDS,
	PROTECTIONS,
	protectedFieldOf,
};
export type {
	BuiltinProtectedField,
	ContactField,
	ContactKind,
	CustomFieldType,
	FieldKey,
	Gender,
	ProtectedValueField,
	Protection,
};
