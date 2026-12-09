/*
 * The partner of an invoice (Design 6.2): the suggestion from the buyer's customer number or
 * e-mail, the search over base fields and one partner by id. All need `send` in the occasion's
 * area and the contact list (`invoiceOccasion`). Contact data leaves only as base fields.
 */

import type { SQL } from 'drizzle-orm';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';

import { normalizeEmail } from '@/server/auth/email';
import { compareCodePoints } from '@/server/compare-code-points';
import type { ContactAccess } from '@/server/contacts/access';
import { assertCanList, loadContactAccess } from '@/server/contacts/access';
import { displayName } from '@/server/contacts/display-name';
import { containsPattern, searchCondition } from '@/server/contacts/filters';
import { MAX_SEARCH_LENGTH } from '@/server/contacts/list-query';
import type { Db } from '@/server/db/client';
import { contacts } from '@/server/db/schema';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { getOccasion } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { assertArea } from '@/server/permissions/principal';

import type { InvoiceBlock, InvoiceRecipient } from './recipient';
import { invoiceRecipients } from './recipient';

/** The most partners a search gives. */
const MAX_PARTNER_CHOICES = 20;

interface PartnerChoice {
	readonly contactId: string;
	readonly displayName: string;
	readonly customerNumber: string | null;
	readonly email: string | null;
	readonly invoiceEmail: string | null;
	readonly address: string | null;
	readonly block: InvoiceBlock | null;
}

interface PartnerSuggestion extends PartnerChoice {
	readonly matchedBy: 'customerNumber' | 'email';
}

/**
 * Loads an invoice occasion the user may send for. Loads the user's access first: never inside a
 * transaction.
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the area and the contact list.
 * @param occasionId The occasion.
 * @param loaded The user's access when the caller has it already (loaded outside a transaction);
 *   else it is loaded here.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When it is gone, unreadable, no invoice occasion or archived.
 * @throws {ForbiddenError} Without `send` in the area or without the contact list.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the access
async function invoiceOccasion(
	db: Db,
	actor: Principal,
	occasionId: string,
	loaded?: ContactAccess,
): Promise<OccasionRecord> {
	const occasion = await getOccasion(db, actor, occasionId);
	if (occasion.trigger !== 'invoice' || occasion.archivedAt !== null) {
		throw new OccasionNotFoundError();
	}
	assertArea(actor, occasion.areaId, 'send');
	assertCanList(loaded ?? (await loadContactAccess(db, actor)));
	return occasion;
}

/**
 * The choice shown for a recipient.
 *
 * @param recipient The partner with its address and block.
 * @param recipient.address The invoice address.
 * @param recipient.block Why the invoice cannot go there.
 * @param recipient.contact The partner.
 * @returns The base fields, the address and the block.
 */
function toChoice({ address, block, contact }: Readonly<InvoiceRecipient>): PartnerChoice {
	return {
		address,
		block,
		contactId: contact.id,
		customerNumber: contact.customerNumber,
		displayName: displayName(contact).primary,
		email: contact.email,
		invoiceEmail: contact.invoiceEmail,
	};
}

/**
 * Choices for some partner ids, sorted by display name.
 *
 * @param db The database.
 * @param ids The partners.
 * @returns The choices.
 */
async function choicesOf(db: Db, ids: readonly string[]): Promise<PartnerChoice[]> {
	const recipients = await invoiceRecipients(db, ids);
	return [...recipients.values()]
		.map((recipient) => toChoice(recipient))
		.toSorted(
			(a, b) =>
				compareCodePoints(a.displayName, b.displayName) ||
				compareCodePoints(a.contactId, b.contactId),
		);
}

/**
 * The partners that match, as suggestions.
 *
 * @param db The database.
 * @param condition Which partners match, a condition on `contacts`.
 * @param matchedBy How they matched.
 * @returns The suggestions, by display name.
 */
async function suggestionsWhere(
	db: Db,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's SQL is a query builder; it is only read
	condition: SQL | undefined,
	matchedBy: PartnerSuggestion['matchedBy'],
): Promise<PartnerSuggestion[]> {
	const rows = await db
		.select({ id: contacts.id })
		.from(contacts)
		.where(and(eq(contacts.kind, 'partner'), condition));
	const choices = await choicesOf(
		db,
		rows.map(({ id }) => id),
	);
	const suggestions: PartnerSuggestion[] = [];
	for (const choice of choices) suggestions.push({ ...choice, matchedBy });
	return suggestions;
}

/**
 * Suggests the partner of an invoice: the one with the buyer's customer number, else every one
 * whose e-mail or invoice e-mail is the buyer's.
 *
 * @param db The database.
 * @param actor Who sends.
 * @param occasionId The invoice occasion.
 * @param buyer The buyer's customer number and e-mail as the file says.
 * @returns The suggestions, by display name; none without a match.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function suggestPartners(
	db: Db,
	actor: Principal,
	occasionId: string,
	buyer: Readonly<{ id: string | null; email: string | null }>,
): Promise<PartnerSuggestion[]> {
	await invoiceOccasion(db, actor, occasionId);
	const number = buyer.id?.trim() ?? '';
	const byNumber =
		number === ''
			? []
			: await suggestionsWhere(db, eq(contacts.customerNumber, number), 'customerNumber');
	const email = normalizeEmail(buyer.email ?? '');
	if (byNumber.length > 0 || email === '') return byNumber;
	return suggestionsWhere(
		db,
		or(eq(contacts.email, email), eq(contacts.invoiceEmail, email)),
		'email',
	);
}

/**
 * Searches partners over base fields (the contact list's search, plus the invoice e-mail).
 *
 * @param db The database.
 * @param actor Who sends.
 * @param occasionId The invoice occasion.
 * @param search The search as typed.
 * @returns At most `MAX_PARTNER_CHOICES` partners by display name; none for an empty search.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function searchInvoicePartners(
	db: Db,
	actor: Principal,
	occasionId: string,
	search: string,
): Promise<PartnerChoice[]> {
	await invoiceOccasion(db, actor, occasionId);
	const base = searchCondition(search);
	if (base === undefined) return [];
	// The contact list's search plus the invoice e-mail, a base field of partners.
	const text = search.trim().slice(0, MAX_SEARCH_LENGTH);
	const condition = or(base, ilike(contacts.invoiceEmail, containsPattern(text)));
	// The sort is by display name, which depends on the fallbacks, so it is done in JS: take the
	// first 20 by a stable SQL order, then sort. The set is the same whatever the order.
	const rows = await db
		.select({ id: contacts.id })
		.from(contacts)
		.where(and(eq(contacts.kind, 'partner'), condition))
		.orderBy(
			asc(
				sql`lower(coalesce(${contacts.organization}, concat_ws(' ', ${contacts.firstName}, ${contacts.lastName}), ${contacts.email}, ''))`,
			),
			asc(contacts.id),
		)
		.limit(MAX_PARTNER_CHOICES);
	return choicesOf(
		db,
		rows.map(({ id }) => id),
	);
}

/**
 * One partner as a choice, for showing the one picked.
 *
 * @param db The database.
 * @param actor Who sends.
 * @param occasionId The invoice occasion.
 * @param contactId The partner.
 * @returns The choice; null for a member or a contact that is gone.
 * @throws {OccasionNotFoundError} See `invoiceOccasion`.
 * @throws {ForbiddenError} See `invoiceOccasion`.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function partnerChoice(
	db: Db,
	actor: Principal,
	occasionId: string,
	contactId: string,
): Promise<PartnerChoice | null> {
	await invoiceOccasion(db, actor, occasionId);
	const [choice] = await choicesOf(db, [contactId]);
	return choice ?? null;
}

export { choicesOf, invoiceOccasion, partnerChoice, searchInvoicePartners, suggestPartners };
export type { PartnerChoice, PartnerSuggestion };
