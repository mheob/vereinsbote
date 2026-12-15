import { and, count, eq, isNull, ne, sql } from 'drizzle-orm';

import { bounceMarkOf, bounceOfContact, canClearBounce } from '@/server/bounces/bounces';
import type { Db } from '@/server/db/client';
import type { ContactRecord } from '@/server/db/schema';
import {
	areas,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	occasions,
} from '@/server/db/schema';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';

import { assertCanList, loadContactAccess } from './access';
import { todayInClubZone } from './calendar';
import type { DisplayName } from './display-name';
import { displayName } from './display-name';
import type { ContactKind, CustomFieldType, FieldKey, Gender, ProtectedValueField } from './fields';
import { customFieldKey, PROTECTED_VALUE_FIELDS, protectedFieldOf } from './fields';
import type { ContactFilters } from './filters';
import { filterConditions, searchCondition, suppressionOfContact } from './filters';
import { CONTACTS_PAGE_SIZE } from './list-query';
import { listTags } from './partners';
import { listCustomFields } from './settings';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/** One page of a kind; `page` counts from 1. */
interface ContactListQuery {
	readonly kind: ContactKind;
	readonly page: number;
	readonly query: string;
	readonly filters: ContactFilters;
}

/** A contact in the list: base fields only. */
interface ContactListItem {
	readonly id: string;
	/** The member number of a member, the customer number of a partner. */
	readonly number: string | null;
	readonly name: DisplayName;
	readonly email: string | null;
	readonly groups: readonly string[];
	readonly tags: readonly string[];
	readonly suppressed: boolean;
	/** The address bounced hard („E-Mail ungültig“): no mail goes to it. */
	readonly invalidEmail: boolean;
}

interface ContactListPage {
	readonly items: readonly ContactListItem[];
	readonly total: number;
	readonly page: number;
	/** All groups of the kind, for the filter. */
	readonly groups: readonly string[];
	/** The tags of the partners, one per tag ignoring case, for the filter; members have none. */
	readonly tags: readonly string[];
	/** Whether the user may filter by exit, i.e. sees the members' exit date. */
	readonly canFilterExit: boolean;
}

/** A contact as one user may see it. */
interface ContactDetail {
	readonly id: string;
	readonly kind: ContactKind;
	readonly memberNumber: string | null;
	readonly customerNumber: string | null;
	readonly organization: string | null;
	readonly firstName: string | null;
	readonly lastName: string | null;
	readonly email: string | null;
	/** Partners only: where invoices go, else to `email`; null for members and without one. */
	readonly invoiceEmail: string | null;
	readonly gender: Gender;
	readonly groups: readonly string[];
	readonly tags: readonly string[];
	readonly name: DisplayName;
	/** Only the visible fields that have a value. */
	readonly protectedValues: Readonly<Partial<Record<ProtectedValueField, string>>>;
	/** Only the visible custom fields that have a value, oldest field first. */
	readonly customValues: readonly Readonly<{
		id: string;
		name: string;
		type: CustomFieldType;
		value: string;
	}>[];
	readonly suppression: Readonly<{ at: string }> | null;
	/**
	 * The mark „E-Mail ungültig“ of the current address (a hard bounce), and whether the user may
	 * clear it (`edit` in the area of the wave it came from); null without one.
	 */
	readonly bounce: Readonly<{ at: string; canClear: boolean }> | null;
	/** The same mark for the invoice e-mail; null without an invoice e-mail or a mark. */
	readonly invoiceEmailBounce: Readonly<{ at: string; canClear: boolean }> | null;
	/** The opt-outs per area, by area name. */
	readonly optOuts: readonly Readonly<{ areaId: string; areaName: string; at: string }>[];
	/** The opt-outs of single occasions, by area and occasion name; archived occasions are marked. */
	readonly occasionOptOuts: readonly Readonly<{
		occasionId: string;
		occasionName: string;
		areaName: string;
		archived: boolean;
		at: string;
	}>[];
	readonly canManage: boolean;
	/** All areas by name, for setting opt-outs; empty without `canManage`. */
	readonly areas: readonly Readonly<{ id: string; name: string }>[];
	/** The occasions that are not archived, for setting opt-outs; empty without `canManage`. */
	readonly occasionChoices: readonly Readonly<{ id: string; name: string; areaName: string }>[];
}

/**
 * All groups of a kind, one per group ignoring case (the filter ignores case too), spelled as the
 * oldest contact carrying it spells it (a tie by byte order), by name.
 *
 * @param db The database.
 * @param kind The kind.
 * @returns The groups.
 */
async function listGroups(db: Db, kind: ContactKind): Promise<string[]> {
	const all = db
		.select({
			createdAt: contacts.createdAt,
			value: sql<string>`unnest(${contacts.groups})`.as('value'),
		})
		.from(contacts)
		.where(eq(contacts.kind, kind))
		.as('all_groups');
	const spelled = db
		.selectDistinctOn([sql`lower(${all.value})`], { value: all.value })
		.from(all)
		.orderBy(sql`lower(${all.value})`, all.createdAt, sql`${all.value} collate "C"`)
		.as('spelled_groups');
	const rows = await db
		.select({ value: spelled.value })
		.from(spelled)
		.orderBy(sql`lower(${spelled.value})`, spelled.value);
	return rows.map((row) => row.value);
}

/** A row of the contact list as the database gives it. */
interface PageRow {
	readonly customerNumber: string | null;
	readonly email: string | null;
	readonly firstName: string | null;
	readonly groups: readonly string[];
	readonly id: string;
	readonly invalidEmail: boolean;
	readonly lastName: string | null;
	readonly memberNumber: string | null;
	readonly organization: string | null;
	readonly suppressed: boolean;
	readonly tags: readonly string[];
}

/**
 * Selects one page of the contact list and the number of all contacts that match.
 *
 * @param db The database.
 * @param query The kind, page, search and filters.
 * @param today Today in the club's time zone, for the exit filter.
 * @returns The rows, in the order of the list, and the total.
 */
async function selectPage(
	db: Db,
	query: Readonly<ContactListQuery>,
	today: string,
): Promise<{ rows: PageRow[]; total: number }> {
	const where = and(
		eq(contacts.kind, query.kind),
		searchCondition(query.query),
		...filterConditions(query.filters, today),
	);
	const countQuery = db.select({ total: count() }).from(contacts).where(where);
	const rowsQuery = db
		.select({
			customerNumber: contacts.customerNumber,
			email: contacts.email,
			firstName: contacts.firstName,
			groups: contacts.groups,
			id: contacts.id,
			invalidEmail: sql<boolean>`${contactBounces.email} is not null`,
			lastName: contacts.lastName,
			memberNumber: contacts.memberNumber,
			organization: contacts.organization,
			suppressed: sql<boolean>`${contactSuppressions.contactKey} is not null`,
			tags: contacts.tags,
		})
		.from(contacts)
		// At most one row: kind and `contact_key` are the key of the suppressions.
		.leftJoin(contactSuppressions, suppressionOfContact)
		// At most one row: kind, `contact_key` and address are the key of the marks.
		.leftJoin(contactBounces, bounceOfContact)
		.where(where)
		.orderBy(
			sql`lower(coalesce(${contacts.organization}, ${contacts.lastName}, ${contacts.firstName}, ${contacts.email}, ${contacts.memberNumber}, ${contacts.customerNumber}))`,
			sql`lower(${contacts.firstName})`,
			contacts.id,
		)
		.limit(CONTACTS_PAGE_SIZE)
		.offset((query.page - 1) * CONTACTS_PAGE_SIZE);
	const [[counted], rows] = await Promise.all([countQuery, rowsQuery]);
	return { rows, total: counted?.total ?? 0 };
}

/**
 * Lists one page of contacts of a kind with search and filters. Only base fields are listed;
 * the exit filter needs the right to see the exit date.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param query The kind, page, search and filters.
 * @param now The instant; the exit filter compares with today in the club's time zone.
 * @returns The page.
 * @throws {ForbiddenError} Without `read` in any area, or with `exit` without seeing the exit date.
 * @throws {Error} When the page is not a whole number from 1.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function listContacts(
	db: Db,
	principal: Principal,
	query: Readonly<ContactListQuery>,
	now: Date,
): Promise<ContactListPage> {
	// Checked before anything is read: a page that cannot exist costs no query.
	if (!Number.isInteger(query.page) || query.page < 1) {
		throw new Error('The page is a whole number from 1.');
	}
	const access = await loadContactAccess(db, principal);
	assertCanList(access);
	const canFilterExit = query.kind === 'member' && access.visible.member.has('exitDate');
	if (query.filters.exit !== undefined && !canFilterExit) throw new ForbiddenError('Forbidden');
	// Not inside a transaction: the statements run in one round.
	const [{ rows, total }, groups, tags] = await Promise.all([
		selectPage(db, query, todayInClubZone(now)),
		listGroups(db, query.kind),
		query.kind === 'partner' ? listTags(db) : [],
	]);
	return {
		canFilterExit,
		groups,
		items: rows.map((row) => ({
			email: row.email,
			groups: row.groups,
			id: row.id,
			invalidEmail: row.invalidEmail,
			name: displayName(row),
			number: query.kind === 'member' ? row.memberNumber : row.customerNumber,
			suppressed: row.suppressed,
			tags: row.tags,
		})),
		page: query.page,
		tags,
		total,
	};
}

/**
 * The protected built-in values a user sees: only visible fields, only set values.
 *
 * @param row The contact.
 * @param visible The fields of the contact's kind the user sees.
 * @returns The values.
 */
function visibleProtectedValues(
	row: Readonly<Pick<ContactRecord, ProtectedValueField>>,
	visible: ReadonlySet<FieldKey>,
): Partial<Record<ProtectedValueField, string>> {
	const values: Partial<Record<ProtectedValueField, string>> = {};
	for (const field of PROTECTED_VALUE_FIELDS) {
		const key = protectedFieldOf(field);
		const value = row[field];
		if (key !== null && visible.has(key) && value !== null && value !== '') values[field] = value;
	}
	return values;
}

/**
 * The custom values a user sees: only fields of the contact's kind, only visible ones, only set
 * values.
 *
 * @param db The database.
 * @param row The contact.
 * @param visible The fields of the contact's kind the user sees.
 * @returns The values, oldest field first.
 */
async function visibleCustomValues(
	db: Db,
	row: Readonly<{ kind: ContactKind; customValues: Readonly<Record<string, string>> }>,
	visible: ReadonlySet<FieldKey>,
): Promise<ContactDetail['customValues']> {
	const fields = await listCustomFields(db, row.kind);
	return fields.flatMap((field) => {
		const value: unknown = row.customValues[field.id];
		if (!visible.has(customFieldKey(field.id)) || typeof value !== 'string' || value === '') {
			return [];
		}
		return [{ id: field.id, name: field.name, type: field.type, value }];
	});
}

/**
 * The suppression and the area opt-outs of a contact.
 *
 * @param db The database.
 * @param row The contact.
 * @returns The suppression and the opt-outs by area name.
 */
async function suppressionAndOptOuts(
	db: Db,
	row: Readonly<Pick<ContactRecord, 'contactKey' | 'kind'>>,
): Promise<Pick<ContactDetail, 'optOuts' | 'suppression'>> {
	const [suppression] = await db
		.select({ createdAt: contactSuppressions.createdAt })
		.from(contactSuppressions)
		.where(
			and(
				eq(contactSuppressions.kind, row.kind),
				eq(contactSuppressions.contactKey, row.contactKey),
			),
		);
	const optOuts = await db
		.select({ areaId: areas.id, areaName: areas.name, createdAt: contactOptOuts.createdAt })
		.from(contactOptOuts)
		.innerJoin(areas, eq(areas.id, contactOptOuts.areaId))
		.where(
			and(
				eq(contactOptOuts.kind, row.kind),
				eq(contactOptOuts.contactKey, row.contactKey),
				eq(contactOptOuts.scope, 'area'),
			),
		)
		.orderBy(sql`lower(${areas.name})`, areas.name);
	return {
		optOuts: optOuts.map((optOut) => ({
			areaId: optOut.areaId,
			areaName: optOut.areaName,
			at: optOut.createdAt.toISOString(),
		})),
		suppression: suppression === undefined ? null : { at: suppression.createdAt.toISOString() },
	};
}

/**
 * The opt-outs of single occasions of a contact, the archived ones included.
 *
 * @param db The database.
 * @param row The contact.
 * @returns The opt-outs by area name, then occasion name.
 */
async function occasionOptOutsOf(
	db: Db,
	row: Readonly<Pick<ContactRecord, 'contactKey' | 'kind'>>,
): Promise<ContactDetail['occasionOptOuts']> {
	const found = await db
		.select({
			archivedAt: occasions.archivedAt,
			areaName: areas.name,
			createdAt: contactOptOuts.createdAt,
			occasionId: occasions.id,
			occasionName: occasions.name,
		})
		.from(contactOptOuts)
		.innerJoin(occasions, eq(occasions.id, contactOptOuts.occasionId))
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(
			and(
				eq(contactOptOuts.kind, row.kind),
				eq(contactOptOuts.contactKey, row.contactKey),
				eq(contactOptOuts.scope, 'occasion'),
			),
		)
		.orderBy(sql`lower(${areas.name})`, areas.name, sql`lower(${occasions.name})`, occasions.name);
	return found.map((optOut) => ({
		archived: optOut.archivedAt !== null,
		areaName: optOut.areaName,
		at: optOut.createdAt.toISOString(),
		occasionId: optOut.occasionId,
		occasionName: optOut.occasionName,
	}));
}

/**
 * The occasions that are not archived, by area and occasion name. An invoice occasion is left
 * out: it sends no mail one could object to (sub-plan 6).
 *
 * @param db The database.
 * @returns The occasions with their area's name.
 */
async function openOccasions(db: Db): Promise<ContactDetail['occasionChoices']> {
	return db
		.select({ areaName: areas.name, id: occasions.id, name: occasions.name })
		.from(occasions)
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(and(isNull(occasions.archivedAt), ne(occasions.trigger, 'invoice')))
		.orderBy(sql`lower(${areas.name})`, areas.name, sql`lower(${occasions.name})`, occasions.name);
}

/**
 * The mark „E-Mail ungültig“ of a contact's current address, as one user sees it.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param row The contact.
 * @returns Since when it holds and whether the user may clear it; null without a mark.
 */
async function bounceOf(
	db: Db,
	principal: Principal,
	row: Readonly<Pick<ContactRecord, 'contactKey' | 'email' | 'kind'>>,
): Promise<ContactDetail['bounce']> {
	const mark = await bounceMarkOf(db, row);
	if (mark === null) return null;
	return { at: mark.at.toISOString(), canClear: canClearBounce(principal, mark) };
}

/**
 * Shows one contact. Protected values the user may not see are never put into the result.
 *
 * @param db The database.
 * @param principal Who asks.
 * @param contactId The contact.
 * @returns The contact, or null when no contact has the id.
 * @throws {ForbiddenError} Without `read` in any area.
 */
async function getContact(
	db: Db,
	principal: Principal,
	contactId: string,
): Promise<ContactDetail | null> {
	const access = await loadContactAccess(db, principal);
	assertCanList(access);
	if (!UUID.test(contactId)) return null;
	const [row] = await db.select().from(contacts).where(eq(contacts.id, contactId));
	if (row === undefined) return null;
	const visible = access.visible[row.kind];
	const canManage = access.canManage[row.kind];
	const customValues = await visibleCustomValues(db, row, visible);
	const { optOuts, suppression } = await suppressionAndOptOuts(db, row);
	// Built field by field: the row also holds the protected values the user may not see.
	return {
		areas: canManage
			? await db
					.select({ id: areas.id, name: areas.name })
					.from(areas)
					.orderBy(sql`lower(${areas.name})`, areas.name)
			: [],
		bounce: await bounceOf(db, principal, row),
		canManage,
		customValues,
		customerNumber: row.customerNumber,
		email: row.email,
		firstName: row.firstName,
		gender: row.gender,
		groups: row.groups,
		id: row.id,
		invoiceEmail: row.invoiceEmail,
		invoiceEmailBounce: await bounceOf(db, principal, { ...row, email: row.invoiceEmail }),
		kind: row.kind,
		lastName: row.lastName,
		memberNumber: row.memberNumber,
		name: displayName(row),
		occasionChoices: canManage ? await openOccasions(db) : [],
		occasionOptOuts: await occasionOptOutsOf(db, row),
		optOuts,
		organization: row.organization,
		protectedValues: visibleProtectedValues(row, visible),
		suppression,
		tags: row.tags,
	};
}

export { getContact, listContacts, listGroups };
export type { ContactFilters } from './filters';
export type { ContactDetail, ContactListItem, ContactListPage, ContactListQuery };
