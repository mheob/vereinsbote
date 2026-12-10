/*
 * The recipients of a wave (Design 10.1): the contacts a user selects with the filters of the
 * contact list (plan decision 15) or one by one, split into those who may get the mail and those
 * who may not, counted by reason. The full contact rows stay on the server: the outbox needs them,
 * the user sees only counts. Before each mail the outbox checks a wave's contacts again by the same
 * marks and reasons (`contactsWithMarks`, `exclusionOf`; Design 11.3).
 */

import type { SQL } from 'drizzle-orm';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { bounceOfContact } from '@/server/bounces/bounces';
import { assertCanList, loadContactAccess } from '@/server/contacts/access';
import { todayInClubZone } from '@/server/contacts/calendar';
import type { ContactKind } from '@/server/contacts/fields';
import type { ContactFilters } from '@/server/contacts/filters';
import { filterConditions, searchCondition, suppressionOfContact } from '@/server/contacts/filters';
import { hasExited, isMailable } from '@/server/contacts/mailable';
import type { Db } from '@/server/db/client';
import type { ContactRecord } from '@/server/db/schema';
import {
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	waveContacts,
} from '@/server/db/schema';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { assertArea } from '@/server/permissions/principal';

import type { ExitDateSight } from './shown-reasons';
import { exitDateSight, shownExclusions } from './shown-reasons';

/**
 * Who a wave goes to: a kind (or both), the search and the filters of the contact list, and, for
 * a selection one by one, the contacts' ids. The ids narrow the filters, they never widen them.
 */
interface RecipientSelection {
	readonly kind: ContactKind | 'both';
	readonly query: string;
	readonly filters: Pick<ContactFilters, 'group' | 'tag'>;
	/** The single selection; null selects every contact the filters find. */
	readonly contactIds: readonly string[] | null;
}

/**
 * Why a selected contact gets no mail (Design 10.1), in the order `exclusionOf` checks them: a
 * suppression, no address, a reached exit date, an address marked invalid, or an opt-out of the
 * occasion or of its area.
 */
type ExclusionReason =
	| 'exited'
	| 'invalidEmail'
	| 'noEmail'
	| 'optedOutArea'
	| 'optedOutOccasion'
	| 'suppressed';

/** A contact row, deeply readonly; a `ContactRecord` is one. */
type ContactRow = Readonly<Omit<ContactRecord, 'customValues' | 'groups' | 'tags'>> & {
	readonly customValues: Readonly<Record<string, string>>;
	readonly groups: readonly string[];
	readonly tags: readonly string[];
};

interface ResolvedRecipients {
	mailable: ContactRow[];
	/** Every excluded contact counts once, under the first of its reasons. */
	excluded: Record<ExclusionReason, number>;
	/** The contacts counted as `exited`, per kind: the browser may get them as `unavailable`. */
	exitedByKind: Record<ContactKind, number>;
	/** Whether the user sees the exit date, per kind. */
	exitDateSight: ExitDateSight;
	/**
	 * The counts as the browser gets them (ruling R10): the exits of kinds whose exit date the user
	 * does not see count as `unavailable`. The wave works with `excluded`.
	 */
	shownExcluded: Record<ShownExclusion, number>;
}

/** A reason as the browser gets it: `unavailable` stands for an exit the user may not see. */
type ShownExclusion = ExclusionReason | 'unavailable';

/** The marks that may exclude a selected contact. */
interface ExclusionMarks {
	readonly suppressed: boolean;
	readonly invalidEmail: boolean;
	readonly optedOutArea: boolean;
	readonly optedOutOccasion: boolean;
}

/** A selected contact with its marks. */
type SelectedRow = ExclusionMarks & { readonly contact: ContactRow };

/** The opt-outs of the occasion's area and of the occasion itself, joined apart. */
const areaOptOuts = alias(contactOptOuts, 'area_opt_outs');
const occasionOptOuts = alias(contactOptOuts, 'occasion_opt_outs');

/**
 * No contact excluded yet.
 *
 * @returns A zero per reason.
 */
function noExclusions(): Record<ExclusionReason, number> {
	return {
		exited: 0,
		invalidEmail: 0,
		noEmail: 0,
		optedOutArea: 0,
		optedOutOccasion: 0,
		suppressed: 0,
	};
}

/**
 * The first reason a contact gets no mail, in the order of `ExclusionReason`'s description.
 *
 * @param contact The contact's address and exit date.
 * @param marks Its suppression, the mark of its address and its opt-outs.
 * @param today Today in the club's time zone.
 * @returns The reason, or null when the contact may get the mail.
 */
function exclusionOf(
	contact: Readonly<Pick<ContactRecord, 'email' | 'exitDate'>>,
	marks: ExclusionMarks,
	today: string,
): ExclusionReason | null {
	if (!isMailable(contact, marks, today)) {
		if (marks.suppressed) return 'suppressed';
		if (contact.email === null || contact.email === '') return 'noEmail';
		return hasExited(contact.exitDate, today) ? 'exited' : 'invalidEmail';
	}
	if (marks.optedOutOccasion) return 'optedOutOccasion';
	return marks.optedOutArea ? 'optedOutArea' : null;
}

/**
 * Splits the selected contacts into the mailable ones and counts the others by reason.
 *
 * @param rows The selected contacts with their marks.
 * @param today Today in the club's time zone.
 * @returns The recipients.
 */
function split(
	rows: readonly SelectedRow[],
	today: string,
): Omit<ResolvedRecipients, 'exitDateSight' | 'shownExcluded'> {
	const excluded = noExclusions();
	const exitedByKind = { member: 0, partner: 0 };
	const mailable: ContactRow[] = [];
	for (const { contact, ...marks } of rows) {
		const reason = exclusionOf(contact, marks, today);
		if (reason === null) mailable.push(contact);
		else excluded[reason] += 1;
		if (reason === 'exited') exitedByKind[contact.kind] += 1;
	}
	return { excluded, exitedByKind, mailable };
}

/**
 * The conditions of a selection: the kind, the search and the filters of the contact list, the
 * single selection.
 *
 * @param selection The selection.
 * @param today Today in the club's time zone.
 * @returns The condition.
 */
function selectionCondition(
	selection: Readonly<RecipientSelection>,
	today: string,
): SQL | undefined {
	const { contactIds, filters, kind, query } = selection;
	return and(
		kind === 'both' ? undefined : eq(contacts.kind, kind),
		searchCondition(query),
		// Only the two filters of a selection, whatever else the object carries.
		...filterConditions({ group: filters.group, tag: filters.tag }, today),
		contactIds === null ? undefined : inArray(contacts.id, [...contactIds]),
	);
}

/**
 * Contacts with their suppression, the mark of their address and their opt-outs of the occasion and
 * its area. Each join finds at most one row: the keys of those tables. The waves select by a
 * selection or by ids, the date rules by the members of a day (`membersOn`).
 *
 * @param db The database.
 * @param occasion The occasion: its id and its area.
 * @param condition Which contacts, a condition on `contacts`; undefined for every contact.
 * @returns The contacts with their marks.
 */
async function rowsWithMarks(
	db: Db,
	occasion: Readonly<Pick<OccasionRecord, 'areaId' | 'id'>>,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's SQL is a query builder; it is only read
	condition: SQL | undefined,
): Promise<SelectedRow[]> {
	return (
		db
			.select({
				contact: contacts,
				invalidEmail: sql<boolean>`${contactBounces.email} is not null`,
				optedOutArea: sql<boolean>`${areaOptOuts.id} is not null`,
				optedOutOccasion: sql<boolean>`${occasionOptOuts.id} is not null`,
				suppressed: sql<boolean>`${contactSuppressions.contactKey} is not null`,
			})
			.from(contacts)
			.leftJoin(contactSuppressions, suppressionOfContact)
			// The rule of `isEmailInvalid`: the mark of the contact's current address.
			.leftJoin(contactBounces, bounceOfContact)
			.leftJoin(
				areaOptOuts,
				and(
					eq(areaOptOuts.kind, contacts.kind),
					eq(areaOptOuts.contactKey, contacts.contactKey),
					eq(areaOptOuts.scope, 'area'),
					eq(areaOptOuts.areaId, occasion.areaId),
				),
			)
			.leftJoin(
				occasionOptOuts,
				and(
					eq(occasionOptOuts.kind, contacts.kind),
					eq(occasionOptOuts.contactKey, contacts.contactKey),
					eq(occasionOptOuts.scope, 'occasion'),
					eq(occasionOptOuts.occasionId, occasion.id),
				),
			)
			.where(condition)
	);
}

/**
 * Contacts by id with their marks, as they are now: the outbox checks them again before each
 * mail (Design 11.3). A deleted contact is not among them.
 *
 * @param db The database.
 * @param occasion The occasion: its id and its area.
 * @param ids The contacts.
 * @returns The contacts that still exist, with their marks.
 */
async function contactsWithMarks(
	db: Db,
	occasion: Readonly<Pick<OccasionRecord, 'areaId' | 'id'>>,
	ids: readonly string[],
): Promise<SelectedRow[]> {
	if (ids.length === 0) return [];
	return rowsWithMarks(db, occasion, inArray(contacts.id, [...ids]));
}

/**
 * Resolves the recipients of a wave as the user selected them. The selection uses the user's view
 * of the contacts (sub-plan 2): its search and filters cover base fields only. Runs queries one
 * after another, but loads the user's access first: never inside a transaction.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area.
 * @param occasion The occasion.
 * @param selection The selection.
 * @param now The instant; the exit date compares with today in the club's time zone.
 * @returns The mailable contacts, the excluded ones by reason (the exits also per kind), whether
 *   the user sees the exit date per kind, and the counts as the browser gets them.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function resolveRecipients(
	db: Db,
	actor: Principal,
	occasion: Readonly<OccasionRecord>,
	selection: Readonly<RecipientSelection>,
	now: Date,
): Promise<ResolvedRecipients> {
	assertArea(actor, occasion.areaId, 'send');
	const access = await loadContactAccess(db, actor);
	assertCanList(access);
	const sight = exitDateSight(access);
	const today = todayInClubZone(now);
	const counted =
		selection.contactIds?.length === 0
			? { excluded: noExclusions(), exitedByKind: { member: 0, partner: 0 }, mailable: [] }
			: split(await rowsWithMarks(db, occasion, selectionCondition(selection, today)), today);
	const shownExcluded = shownExclusions(counted.excluded, counted.exitedByKind, sight);
	return { ...counted, exitDateSight: sight, shownExcluded };
}

/** A contact of an entry as the confirmation recorded it. */
interface EntryContact {
	readonly contactId: string | null;
	/** The address at the confirmation, normalized. */
	readonly email: string;
}

/**
 * The contacts of an entry as the confirmation recorded them (`wave_contacts`), in their order.
 *
 * @param db The database.
 * @param entryId The entry.
 * @returns The contacts.
 */
async function recordedContactsOf(db: Db, entryId: string): Promise<EntryContact[]> {
	return db
		.select({ contactId: waveContacts.contactId, email: waveContacts.email })
		.from(waveContacts)
		.where(eq(waveContacts.entryId, entryId))
		.orderBy(asc(waveContacts.position));
}

export {
	contactsWithMarks,
	exclusionOf,
	recordedContactsOf,
	resolveRecipients,
	rowsWithMarks,
	selectionCondition,
};
export type {
	ContactRow,
	EntryContact,
	ExclusionReason,
	RecipientSelection,
	ResolvedRecipients,
	SelectedRow,
	ShownExclusion,
};
