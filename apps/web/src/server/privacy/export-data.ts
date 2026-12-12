/*
 * The data of a contact export (design 9, plan decision 7): what the app holds about a contact, or
 * about a former contact by its number or address, as far as the person who exports may see it,
 * and the gaps. Every part follows the person's rights: protected fields by `loadContactAccess`,
 * mails and logbook rows by `read` in their area, log entries only when everything their details
 * name is visible. The gaps depend on the kind and the person only, never on the contact, so they
 * tell nothing about what this contact has. `export-html.ts` renders the result.
 */
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';

import type { CompiledMail } from '@/mail/render/compile';
import type { Part } from '@/mail/render/parts';
import type { AuditAction } from '@/server/audit/audit';
import { normalizeEmail } from '@/server/auth/email';
import { getBrand } from '@/server/brand/brand';
import type { ContactAccess } from '@/server/contacts/access';
import { assertCanManage, loadContactAccess } from '@/server/contacts/access';
import { todayInClubZone } from '@/server/contacts/calendar';
import type {
	BuiltinProtectedField,
	ContactField,
	ContactKind,
	FieldKey,
} from '@/server/contacts/fields';
import {
	BUILTIN_PROTECTED_FIELDS,
	CONTACT_FIELDS,
	customFieldKey,
	protectedFieldOf,
} from '@/server/contacts/fields';
import { getFieldAreas, listCustomFields } from '@/server/contacts/settings';
import { auditTarget, contactKey } from '@/server/contacts/suppressions';
import type { Db } from '@/server/db/client';
import type { ContactRecord } from '@/server/db/schema';
import {
	areas,
	attachments,
	auditLog,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	dateRuleMails,
	invoiceEntries,
	occasions,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';
import { canAccessArea, ForbiddenError } from '@/server/permissions/principal';
import type { EntryStatus } from '@/server/sending/outbox';

import type { RetentionMonths } from './retention-limits';
import { getRetentionMonths } from './settings';

/** Whom an export is about: a contact of the stock, or a former contact by its number or address. */
type ExportSubject =
	| { readonly by: 'contact'; readonly contactId: string }
	| {
			readonly by: 'key';
			readonly kind: ContactKind;
			/** The member number, or the customer number of a partner. */
			readonly number: string | null;
			/** A partner's address, for a partner without customer number. */
			readonly email: string | null;
	  };

/** A field of the master data: a built-in column, the groups or the tags. */
type ExportField = ContactField | 'groups' | 'tags';

/** How the file names a field: a built-in one by its key, a custom one by its name. */
type ExportFieldLabel = Readonly<{ field: ExportField } | { custom: string }>;

/** How the gaps name a protected field the person does not see. */
type ExportGapLabel = Readonly<{ field: BuiltinProtectedField } | { custom: string }>;

/** One mail to the contact, from a wave of an area the person reads. */
interface ExportMail {
	/** When it went (`sent_at`), else when it was planned for (`not_before`). */
	readonly at: string;
	readonly occasionName: string;
	readonly areaName: string;
	/** As the wave stored it, a placeholder by its name (`subjectWithNames`). */
	readonly subject: string;
	/** The address the wave recorded for the contact. */
	readonly email: string;
	readonly status: EntryStatus;
	/** The values and the own files of an invoice mail; null for any other mail. */
	readonly invoice: Readonly<{
		number: string;
		amount: string | null;
		currency: string | null;
		dueDate: string | null;
		files: readonly string[];
	}> | null;
	/** The event of the wave; null for a wave without one. */
	readonly event: Readonly<{ title: string; start: string }> | null;
}

/** What a contact export holds; dates and times as ISO strings. */
interface ContactExport {
	readonly kind: ContactKind;
	/** A contact no longer in the stock, found by its number or address. */
	readonly former: boolean;
	/** The club's name from the brand; null while the brand is not saved. */
	readonly clubName: string | null;
	/** The club's day of the export (`todayInClubZone`). */
	readonly createdOn: string;
	readonly retention: RetentionMonths;
	/** The master data the person sees, with a value each; null for a former contact. */
	readonly fields: readonly Readonly<{ label: ExportFieldLabel; value: string }>[] | null;
	readonly suppression: Readonly<{ at: string }> | null;
	/** The opt-outs of areas first, then those of single occasions, each by area name. */
	readonly optOuts: readonly Readonly<{
		at: string;
		areaName: string;
		occasionName: string | null;
	}>[];
	readonly bounces: readonly Readonly<{ at: string; email: string; source: 'graph' | 'resend' }>[];
	/** Oldest first. */
	readonly mails: readonly ExportMail[];
	readonly logbook: readonly Readonly<{
		occasionName: string;
		year: number;
		state: 'mail' | 'stopped' | 'noAddress';
	}>[];
	/** The log entries with the contact as target, oldest first; never who acted. */
	readonly audit: readonly Readonly<{ at: string; action: ShownAction }>[];
	/**
	 * What the file leaves out, the same for every contact of the kind: the protected fields the
	 * person does not see with the areas that see them, and the areas without `read`.
	 */
	readonly gaps: Readonly<{
		fields: readonly Readonly<{ name: ExportGapLabel; areaNames: readonly string[] }>[];
		areaNames: readonly string[];
	}>;
}

/**
 * The export with how the activity log names its contact, or why there is none: the contact is
 * gone, its number or address is missing or doubled (`invalid`), nothing the person may see is
 * known about a former contact (`nothing`, with the areas the person does not read, which the
 * answer does not cover), or a contact of the stock has the key (`current`, export that one
 * instead).
 */
type ExportResult =
	| {
			readonly ok: true;
			readonly data: ContactExport;
			/** `auditTarget` of the contact, `<kind>:<number>` of a former one, null by address. */
			readonly auditTarget: string | null;
	  }
	| { readonly ok: false; readonly failure: 'gone' | 'invalid' }
	| { readonly ok: false; readonly failure: 'nothing'; readonly areaNames: readonly string[] }
	| { readonly ok: false; readonly failure: 'current'; readonly contactId: string };

type ExportRefusal = Exclude<ExportResult, { ok: true }>;

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

const GONE: ExportRefusal = { failure: 'gone', ok: false };
const INVALID: ExportRefusal = { failure: 'invalid', ok: false };

/** The fields of the master data that hold lists. */
const LIST_FIELDS = ['groups', 'tags'] as const;

/**
 * The log actions about a contact that the export shows. Any other action with the contact as
 * target stays out: its details might name what the person may not see.
 */
const SHOWN_ACTIONS = [
	'contact.bounce_cleared',
	'contact.exported',
	'contact.opt_out_removed',
	'contact.opted_out',
	'contact.orphan_deleted',
	'contact.suppressed',
	'contact.unsubscribe_undone',
	'contact.unsubscribed',
	'contact.unsuppressed',
	'occasion.mail_released',
	'occasion.mail_stopped',
	'partner.created',
	'partner.deleted',
	'partner.updated',
] as const satisfies readonly AuditAction[];

/** A log action the export shows. */
type ShownAction = (typeof SHOWN_ACTIONS)[number];

/** `SHOWN_ACTIONS` as a lookup. */
const SHOWN_ACTION_SET: ReadonlySet<string> = new Set<string>(SHOWN_ACTIONS);

/** `LIST_FIELDS` as a lookup. */
const LIST_FIELD_SET: ReadonlySet<string> = new Set<string>(LIST_FIELDS);

/**
 * Details of those actions that name no area, occasion or field. `areaId`, `occasionId` and
 * `fields` are checked against the person's rights; an entry with any other detail stays out.
 */
const PLAIN_DETAILS: ReadonlySet<string> = new Set([
	'entry',
	'former',
	'reason',
	'scope',
	'source',
	'year',
]);

/** Whose data the export collects. */
interface Owner {
	readonly kind: ContactKind;
	readonly key: string;
	/** The contact of the stock; null for a former contact, found by its key only. */
	readonly contactId: string | null;
	/** How a new log entry names it; null for a former partner known by address. */
	readonly auditTarget: string | null;
	/** How the activity log names it; none for a former partner known by address. */
	readonly auditTargets: readonly string[];
}

/** The columns of a contact the export reads. */
type StoredContact = Readonly<Pick<ContactRecord, ContactField | 'contactKey' | 'id' | 'kind'>> &
	Readonly<{
		groups: readonly string[];
		tags: readonly string[];
		customValues: Readonly<Record<string, string>>;
	}>;

/** The owner found, and its row when it is in the stock. */
type Located = Readonly<{ ok: true; owner: Owner; row: StoredContact | null }> | ExportRefusal;

/** What the person sees: the visible fields of the kind and the areas with `read`. */
interface Sight {
	readonly kind: ContactKind;
	readonly visible: ReadonlySet<FieldKey>;
	/** Every area by name. */
	readonly areas: readonly Readonly<{ id: string; name: string }>[];
	readonly readable: ReadonlySet<string>;
}

/** The parts of the export that depend on the owner. */
type OwnedParts = Pick<
	ContactExport,
	'audit' | 'bounces' | 'logbook' | 'mails' | 'optOuts' | 'suppression'
>;

/**
 * Writes parts as text: a text as it is, a slot as `{{<key>}}`, a section with its parts.
 *
 * @param parts The parts.
 * @param slots What each slot stands for.
 * @returns The text.
 */
function partsWithNames(parts: readonly Part[], slots: CompiledMail['slots']): string {
	return parts
		.map((part) => {
			if (part.kind === 'text') return part.value;
			if (part.kind === 'section') return partsWithNames(part.parts, slots);
			const ref = slots[part.index];
			return ref === undefined ? '' : `{{${ref.key}}}`;
		})
		.join('');
}

/**
 * The subject of a wave as it was stored, each placeholder by its name, e.g. „Alles Gute zum
 * {{occasion.years}}. Geburtstag“. The app keeps no values per mail, and today's might be wrong.
 *
 * @param compiled The compiled mail of the wave.
 * @returns The subject.
 */
function subjectWithNames(compiled: Readonly<CompiledMail>): string {
	return partsWithNames(compiled.subject, compiled.slots);
}

/**
 * Finds a contact of the stock.
 *
 * @param db The database.
 * @param access The person's access.
 * @param contactId The contact.
 * @returns The contact as owner, or `gone`.
 * @throws {ForbiddenError} Without `edit` in the area of the contact's kind (of any kind for an
 *   unknown contact).
 */
async function locateContact(db: Db, access: ContactAccess, contactId: string): Promise<Located> {
	if (!access.canManage.member && !access.canManage.partner) throw new ForbiddenError('Forbidden');
	if (!UUID.test(contactId)) return GONE;
	const [row] = await db.select().from(contacts).where(eq(contacts.id, contactId));
	if (row === undefined) return GONE;
	assertCanManage(access, row.kind);
	const target = auditTarget(row);
	const targets = new Set([target, `contact:${row.id}`]);
	return {
		ok: true,
		owner: {
			auditTarget: target,
			auditTargets: [...targets],
			contactId: row.id,
			key: row.contactKey,
			kind: row.kind,
		},
		row,
	};
}

/**
 * The owner of a former contact's number or address: a member by number, a partner by customer
 * number or, without one, by address.
 *
 * @param subject The kind, the number and the address.
 * @returns The owner; null without a number or an address, with both, or with an address for a
 *   member.
 */
function formerOwner(subject: Extract<ExportSubject, { by: 'key' }>): Owner | null {
	const number = subject.number?.trim() ?? '';
	const email = subject.email === null ? '' : normalizeEmail(subject.email);
	if ((number === '') === (email === '')) return null;
	if (subject.kind === 'member' && number === '') return null;
	const key = contactKey({
		customerNumber: subject.kind === 'partner' && number !== '' ? number : null,
		email: email === '' ? null : email,
		kind: subject.kind,
		memberNumber: subject.kind === 'member' ? number : null,
	});
	if (key === null) return null;
	const target = number === '' ? null : `${subject.kind}:${number}`;
	return {
		auditTarget: target,
		auditTargets: target === null ? [] : [target],
		contactId: null,
		key,
		kind: subject.kind,
	};
}

/**
 * Finds a former contact by its number or address.
 *
 * @param db The database.
 * @param access The person's access.
 * @param subject The kind, the number and the address.
 * @returns The owner, `invalid`, or `current` when a contact of the stock has the key.
 * @throws {ForbiddenError} Without `edit` in the area of the kind.
 */
async function locateFormer(
	db: Db,
	access: ContactAccess,
	subject: Extract<ExportSubject, { by: 'key' }>,
): Promise<Located> {
	assertCanManage(access, subject.kind);
	const owner = formerOwner(subject);
	if (owner === null) return INVALID;
	const [current] = await db
		.select({ id: contacts.id })
		.from(contacts)
		.where(and(eq(contacts.kind, owner.kind), eq(contacts.contactKey, owner.key)))
		.orderBy(asc(contacts.id))
		.limit(1);
	if (current !== undefined) return { contactId: current.id, failure: 'current', ok: false };
	return { ok: true, owner, row: null };
}

/**
 * The master data a person sees: the built-in fields of the kind with a value, protected ones only
 * when visible, then the groups and tags, then the visible custom fields, oldest first.
 *
 * @param db The database.
 * @param row The contact.
 * @param visible The fields of the kind the person sees.
 * @returns The fields with their values.
 */
async function fieldsOf(
	db: Db,
	row: StoredContact,
	visible: ReadonlySet<FieldKey>,
): Promise<NonNullable<ContactExport['fields']>> {
	const builtIn = CONTACT_FIELDS[row.kind].flatMap((field) => {
		const key = protectedFieldOf(field);
		const value = row[field];
		if ((key !== null && !visible.has(key)) || value === null || value === '') return [];
		return [{ label: { field }, value }];
	});
	const lists = LIST_FIELDS.flatMap((field) =>
		row[field].length === 0 ? [] : [{ label: { field }, value: row[field].join(', ') }],
	);
	const customFields = await listCustomFields(db, row.kind);
	const custom = customFields.flatMap((field) => {
		const value: unknown = row.customValues[field.id];
		if (!visible.has(customFieldKey(field.id)) || typeof value !== 'string' || value === '') {
			return [];
		}
		return [{ label: { custom: field.name }, value }];
	});
	return [...builtIn, ...lists, ...custom];
}

/**
 * The areas the person does not read, by name: their mails and logbook rows stay out.
 *
 * @param sight What the person sees.
 * @returns The names, in the order of the areas.
 */
function unreadAreaNames(sight: Sight): string[] {
	return sight.areas.filter(({ id }) => !sight.readable.has(id)).map(({ name }) => name);
}

/**
 * The gaps of a kind for a person: every protected field the person does not see, with the areas
 * that see it, and every area without `read`. Nothing of a contact goes into them.
 *
 * @param db The database.
 * @param sight What the person sees.
 * @returns The gaps.
 */
async function gapsOf(db: Db, sight: Sight): Promise<ContactExport['gaps']> {
	const [fieldAreas, custom] = await Promise.all([
		getFieldAreas(db, sight.kind),
		listCustomFields(db, sight.kind),
	]);
	const areaNames = new Map(sight.areas.map(({ id, name }) => [id, name]));
	const namesOf = (key: FieldKey): string[] =>
		(fieldAreas.get(key) ?? []).flatMap((areaId) => areaNames.get(areaId) ?? []);
	const builtIn = BUILTIN_PROTECTED_FIELDS[sight.kind]
		.filter((key) => !sight.visible.has(key))
		.map((key) => ({ areaNames: namesOf(key), name: { field: key } }));
	const protectedCustom = custom
		.filter((field) => field.protection === 'protected')
		.filter((field) => !sight.visible.has(customFieldKey(field.id)))
		.map((field) => ({
			areaNames: namesOf(customFieldKey(field.id)),
			name: { custom: field.name },
		}));
	return { areaNames: unreadAreaNames(sight), fields: [...builtIn, ...protectedCustom] };
}

/**
 * The suppression of the owner's key.
 *
 * @param db The database.
 * @param owner The owner.
 * @returns Since when it holds; null without one.
 */
async function suppressionOf(db: Db, owner: Owner): Promise<ContactExport['suppression']> {
	const [row] = await db
		.select({ createdAt: contactSuppressions.createdAt })
		.from(contactSuppressions)
		.where(
			and(eq(contactSuppressions.kind, owner.kind), eq(contactSuppressions.contactKey, owner.key)),
		);
	return row === undefined ? null : { at: row.createdAt.toISOString() };
}

/**
 * The opt-outs of the owner's key: of areas by area name, then of single occasions by area and
 * occasion name. The person sees them all, as on the contact page.
 *
 * @param db The database.
 * @param owner The owner.
 * @returns The opt-outs.
 */
async function optOutsOf(db: Db, owner: Owner): Promise<ContactExport['optOuts']> {
	const owned = and(eq(contactOptOuts.kind, owner.kind), eq(contactOptOuts.contactKey, owner.key));
	const ofAreas = await db
		.select({ areaName: areas.name, createdAt: contactOptOuts.createdAt })
		.from(contactOptOuts)
		.innerJoin(areas, eq(areas.id, contactOptOuts.areaId))
		.where(and(owned, eq(contactOptOuts.scope, 'area')))
		.orderBy(sql`lower(${areas.name})`, areas.name);
	const ofOccasions = await db
		.select({
			areaName: areas.name,
			createdAt: contactOptOuts.createdAt,
			occasionName: occasions.name,
		})
		.from(contactOptOuts)
		.innerJoin(occasions, eq(occasions.id, contactOptOuts.occasionId))
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(and(owned, eq(contactOptOuts.scope, 'occasion')))
		.orderBy(sql`lower(${areas.name})`, areas.name, sql`lower(${occasions.name})`, occasions.name);
	return [
		...ofAreas.map(({ areaName, createdAt }) => ({
			areaName,
			at: createdAt.toISOString(),
			occasionName: null,
		})),
		...ofOccasions.map(({ areaName, createdAt, occasionName }) => ({
			areaName,
			at: createdAt.toISOString(),
			occasionName,
		})),
	];
}

/**
 * The bounce marks of the owner's key, on whatever address, oldest first.
 *
 * @param db The database.
 * @param owner The owner.
 * @returns The marks.
 */
async function bouncesOf(db: Db, owner: Owner): Promise<ContactExport['bounces']> {
	const rows = await db
		.select({
			createdAt: contactBounces.createdAt,
			email: contactBounces.email,
			source: contactBounces.source,
		})
		.from(contactBounces)
		.where(and(eq(contactBounces.kind, owner.kind), eq(contactBounces.contactKey, owner.key)))
		.orderBy(asc(contactBounces.createdAt), asc(contactBounces.email));
	return rows.map(({ createdAt, email, source }) => ({
		at: createdAt.toISOString(),
		email,
		source,
	}));
}

/**
 * The names of the own files of some invoice mails, by name.
 *
 * @param db The database.
 * @param entryIds The outbox entries.
 * @returns The names per entry.
 */
async function invoiceFilesOf(
	db: Db,
	entryIds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
	if (entryIds.length === 0) return new Map();
	const rows = await db
		.select({ entryId: attachments.entryId, name: attachments.name })
		.from(attachments)
		.where(inArray(attachments.entryId, [...entryIds]))
		.orderBy(asc(attachments.name), asc(attachments.id));
	const files = new Map<string, string[]>();
	for (const { entryId, name } of rows) {
		if (entryId !== null) files.set(entryId, [...(files.get(entryId) ?? []), name]);
	}
	return files;
}

/**
 * The mails to the owner from waves of areas the person reads, oldest first: every outbox entry
 * whose recorded contacts have the owner's kind and key (a mail before a new import belongs to
 * them) or, for a contact of the stock, its id (a mail before its key changed).
 *
 * @param db The database.
 * @param owner The owner.
 * @param readable The areas with `read`.
 * @returns The mails.
 */
async function mailsOf(db: Db, owner: Owner, readable: ReadonlySet<string>): Promise<ExportMail[]> {
	if (readable.size === 0) return [];
	const byKey = and(eq(waveContacts.kind, owner.kind), eq(waveContacts.contactKey, owner.key));
	const ofOwner =
		owner.contactId === null ? byKey : or(byKey, eq(waveContacts.contactId, owner.contactId));
	const at = sql<Date>`coalesce(${outboxEntries.sentAt}, ${outboxEntries.notBefore})`;
	const rows = await db
		.select({
			amount: invoiceEntries.amount,
			areaName: areas.name,
			currency: invoiceEntries.currency,
			dueDate: invoiceEntries.dueDate,
			email: waveContacts.email,
			entryId: outboxEntries.id,
			eventStart: sql<string | null>`${waves.event}->>'start'`,
			eventTitle: sql<string | null>`${waves.event}->>'title'`,
			invoiceNumber: invoiceEntries.number,
			notBefore: outboxEntries.notBefore,
			occasionName: occasions.name,
			sentAt: outboxEntries.sentAt,
			slots: sql<CompiledMail['slots']>`${waves.compiled}->'slots'`,
			status: outboxEntries.status,
			subject: sql<CompiledMail['subject']>`${waves.compiled}->'subject'`,
		})
		.from(waveContacts)
		.innerJoin(outboxEntries, eq(outboxEntries.id, waveContacts.entryId))
		.innerJoin(waves, eq(waves.id, outboxEntries.waveId))
		.innerJoin(occasions, eq(occasions.id, waves.occasionId))
		.innerJoin(areas, eq(areas.id, waves.areaId))
		.leftJoin(invoiceEntries, eq(invoiceEntries.entryId, outboxEntries.id))
		.where(and(ofOwner, inArray(waves.areaId, [...readable])))
		.orderBy(at, asc(outboxEntries.id), asc(waveContacts.position));
	// One row per recorded contact of the owner (a circular may record several at one address):
	// each mail once, with the address of its first such contact.
	const seen = new Set<string>();
	const mails = rows.filter(({ entryId }) => {
		if (seen.has(entryId)) return false;
		seen.add(entryId);
		return true;
	});
	const files = await invoiceFilesOf(
		db,
		mails.flatMap(({ entryId, invoiceNumber }) => (invoiceNumber === null ? [] : [entryId])),
	);
	return mails.map((mail) => ({
		areaName: mail.areaName,
		at: (mail.sentAt ?? mail.notBefore).toISOString(),
		email: mail.email,
		event:
			mail.eventTitle === null || mail.eventStart === null
				? null
				: { start: mail.eventStart, title: mail.eventTitle },
		invoice:
			mail.invoiceNumber === null
				? null
				: {
						amount: mail.amount,
						currency: mail.currency,
						dueDate: mail.dueDate,
						files: files.get(mail.entryId) ?? [],
						number: mail.invoiceNumber,
					},
		occasionName: mail.occasionName,
		status: mail.status,
		subject: partsWithNames(mail.subject, mail.slots),
	}));
}

/**
 * The logbook rows of the date rules of a member from occasions of areas the person reads: by the
 * member's key or, for a contact of the stock, its id. Date rules mail members only.
 *
 * @param db The database.
 * @param owner The owner.
 * @param readable The areas with `read`.
 * @returns The rows by year and occasion name.
 */
async function logbookOf(
	db: Db,
	owner: Owner,
	readable: ReadonlySet<string>,
): Promise<ContactExport['logbook']> {
	if (owner.kind !== 'member' || readable.size === 0) return [];
	const byKey = eq(dateRuleMails.contactKey, owner.key);
	const ofOwner =
		owner.contactId === null ? byKey : or(byKey, eq(dateRuleMails.contactId, owner.contactId));
	return db
		.select({
			occasionName: occasions.name,
			state: dateRuleMails.state,
			year: dateRuleMails.year,
		})
		.from(dateRuleMails)
		.innerJoin(occasions, eq(occasions.id, dateRuleMails.occasionId))
		.where(and(ofOwner, inArray(occasions.areaId, [...readable])))
		.orderBy(asc(dateRuleMails.year), sql`lower(${occasions.name})`, occasions.name);
}

/**
 * Tells whether the export shows a log action at all.
 *
 * @param action The stored action.
 * @returns True for an action of `SHOWN_ACTIONS`.
 */
function isShownAction(action: string): action is ShownAction {
	const shown: ReadonlySet<string> = SHOWN_ACTION_SET;
	return shown.has(action);
}

/**
 * The occasion a log entry's details name.
 *
 * @param details The details.
 * @returns The occasion id; null without one or for a value that is no id.
 */
function occasionIdOf(details: unknown): string | null {
	if (typeof details !== 'object' || details === null || !('occasionId' in details)) return null;
	const { occasionId } = details;
	return typeof occasionId === 'string' && UUID.test(occasionId) ? occasionId : null;
}

/** What a log entry may name for the person: areas with `read`, the occasions' areas, fields. */
interface AuditSight {
	readonly sight: Sight;
	/** The area of each occasion the entries name. */
	readonly occasionAreas: ReadonlyMap<string, string>;
}

/**
 * Tells whether a changed field a log entry names is visible: a built-in field unless it is
 * protected and not seen, the groups and tags, a custom field when seen.
 *
 * @param name The field as the log names it (`street`, `tags`, `custom:<id>`).
 * @param sight What the person sees.
 * @returns True when the person sees it.
 */
function isShownField(name: string, sight: Sight): boolean {
	if (LIST_FIELD_SET.has(name)) return true;
	const field = CONTACT_FIELDS[sight.kind].find((candidate) => candidate === name);
	if (field !== undefined) {
		const key = protectedFieldOf(field);
		return key === null || sight.visible.has(key);
	}
	const visible: ReadonlySet<string> = sight.visible;
	return visible.has(name);
}

/**
 * Tells whether one detail of a log entry names only what the person sees.
 *
 * @param name The detail.
 * @param value Its value.
 * @param audit What the person sees and the areas of the occasions.
 * @returns True when it names nothing hidden; false for an unknown detail.
 */
function isShownDetail(name: string, value: unknown, audit: AuditSight): boolean {
	const { readable } = audit.sight;
	if (name === 'areaId') return typeof value === 'string' && readable.has(value);
	if (name === 'occasionId') {
		const areaId = typeof value === 'string' ? audit.occasionAreas.get(value) : undefined;
		return areaId !== undefined && readable.has(areaId);
	}
	if (name === 'fields') {
		return (
			Array.isArray(value) &&
			value.every((field) => typeof field === 'string' && isShownField(field, audit.sight))
		);
	}
	return PLAIN_DETAILS.has(name);
}

/**
 * The log entries with the owner as target that name nothing the person may not see: an area
 * without `read`, an occasion of such an area (or one that is gone), a field the person does not
 * see. Without the person who acted.
 *
 * @param db The database.
 * @param owner The owner.
 * @param sight What the person sees.
 * @returns The entries, oldest first.
 */
async function auditOf(db: Db, owner: Owner, sight: Sight): Promise<ContactExport['audit']> {
	if (owner.auditTargets.length === 0) return [];
	const rows = await db
		.select({ action: auditLog.action, at: auditLog.at, details: auditLog.details })
		.from(auditLog)
		.where(inArray(auditLog.target, [...owner.auditTargets]))
		.orderBy(asc(auditLog.at), asc(auditLog.id));
	const occasionIds = [...new Set(rows.flatMap(({ details }) => occasionIdOf(details) ?? []))];
	const named =
		occasionIds.length === 0
			? []
			: await db
					.select({ areaId: occasions.areaId, id: occasions.id })
					.from(occasions)
					.where(inArray(occasions.id, occasionIds));
	const audit: AuditSight = {
		occasionAreas: new Map(named.map(({ areaId, id }) => [id, areaId])),
		sight,
	};
	return rows.flatMap(({ action, at, details }) => {
		if (!isShownAction(action)) return [];
		if (details !== null && (typeof details !== 'object' || Array.isArray(details))) return [];
		const shown =
			details === null ||
			Object.entries(details).every(([name, value]) => isShownDetail(name, value, audit));
		return shown ? [{ action, at: at.toISOString() }] : [];
	});
}

/**
 * What the person sees of a kind: the visible fields and the areas with `read`.
 *
 * @param db The database.
 * @param principal Who exports.
 * @param input The access and the kind.
 * @returns The sight.
 */
async function sightOf(
	db: Db,
	principal: Principal,
	input: Readonly<{ access: ContactAccess; kind: ContactKind }>,
): Promise<Sight> {
	const all = await db
		.select({ id: areas.id, name: areas.name })
		.from(areas)
		.orderBy(sql`lower(${areas.name})`, areas.name);
	return {
		areas: all,
		kind: input.kind,
		readable: new Set(
			all.filter(({ id }) => canAccessArea(principal, id, 'read')).map(({ id }) => id),
		),
		visible: input.access.visible[input.kind],
	};
}

/**
 * Collects the parts that hang on the owner.
 *
 * @param db The database.
 * @param owner The owner.
 * @param sight What the person sees.
 * @returns The parts.
 */
async function ownedParts(db: Db, owner: Owner, sight: Sight): Promise<OwnedParts> {
	const [suppression, optOuts, bounces, mails, logbook, audit] = await Promise.all([
		suppressionOf(db, owner),
		optOutsOf(db, owner),
		bouncesOf(db, owner),
		mailsOf(db, owner, sight.readable),
		logbookOf(db, owner, sight.readable),
		auditOf(db, owner, sight),
	]);
	return { audit, bounces, logbook, mails, optOuts, suppression };
}

/**
 * Tells whether the parts hold nothing.
 *
 * @param parts The parts.
 * @returns True when there is nothing to export.
 */
function isEmpty(parts: OwnedParts): boolean {
	return (
		parts.suppression === null &&
		[parts.optOuts, parts.bounces, parts.mails, parts.logbook, parts.audit].every(
			(list) => list.length === 0,
		)
	);
}

/**
 * Collects the data of a contact export (design 9.2, 9.4) as the person may see it. The access is
 * loaded first, outside any transaction; the reads need none. A former contact with nothing the
 * person may see gives `nothing`, so the answer never tells whether there is data the person may
 * not see; it names the areas the person does not read (they depend on the person only), so the
 * answer can say what it does not cover.
 *
 * @param db The database.
 * @param principal Who exports; needs `edit` in the area of the kind.
 * @param subject The contact, or a former contact by its number or address.
 * @param now The instant of the export.
 * @returns The data, or why there is none.
 * @throws {ForbiddenError} Without `edit` in the area of the kind; the admin role alone gives none.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function collectContactExport(
	db: Db,
	principal: Principal,
	subject: Readonly<ExportSubject>,
	now: Date,
): Promise<ExportResult> {
	const access = await loadContactAccess(db, principal);
	const located =
		subject.by === 'contact'
			? await locateContact(db, access, subject.contactId)
			: await locateFormer(db, access, subject);
	if (!located.ok) return located;
	const { owner, row } = located;
	const sight = await sightOf(db, principal, { access, kind: owner.kind });
	const parts = await ownedParts(db, owner, sight);
	if (row === null && isEmpty(parts)) {
		return { areaNames: unreadAreaNames(sight), failure: 'nothing', ok: false };
	}
	const { brand, configured } = await getBrand(db);
	return {
		auditTarget: owner.auditTarget,
		data: {
			...parts,
			clubName: configured ? brand.name : null,
			createdOn: todayInClubZone(now),
			fields: row === null ? null : await fieldsOf(db, row, sight.visible),
			former: row === null,
			gaps: await gapsOf(db, sight),
			kind: owner.kind,
			retention: await getRetentionMonths(db),
		},
		ok: true,
	};
}

export { collectContactExport, subjectWithNames };
export type {
	ContactExport,
	ExportField,
	ExportFieldLabel,
	ExportGapLabel,
	ExportMail,
	ExportResult,
	ExportSubject,
	ShownAction,
};
