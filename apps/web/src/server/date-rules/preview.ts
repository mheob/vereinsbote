/*
 * The preview of an occasion with a date rule on its page (Design 6.5, 7): the mail with the values
 * of a real member, found by a search over the members' base fields, and the occasion values of
 * its next anniversary from today on (`nextAnniversary`). It needs `read` in the occasion's area.
 * The contact values are those the user may see (`previewValues`); the occasion values come only
 * while the area sees the rule's field (Design 6.3), as in the list of coming mails. The test mail
 * of such an occasion carries the same occasion values (`memberOccasionValues`).
 */
import { and, eq } from 'drizzle-orm';

import type { Brand } from '@/mail/brand/brand-schema';
import { assertCanList, loadContactAccess } from '@/server/contacts/access';
import { ContactNotFoundError } from '@/server/contacts/errors';
import { searchCondition } from '@/server/contacts/filters';
import type { Db } from '@/server/db/client';
import { contacts } from '@/server/db/schema';
import { OccasionInvalidError } from '@/server/occasions/errors';
import { areaSeesField, getOccasion } from '@/server/occasions/occasions';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { loadTemplateEditorData, previewTemplateOf } from '@/server/templates/editor-data';
import type { PreviewTemplate } from '@/server/templates/editor-data';
import type { EditorPlaceholder } from '@/server/templates/editor-placeholders';
import { previewValues } from '@/server/templates/preview-values';
import { getTemplate } from '@/server/templates/templates';
import { contactChoices } from '@/server/waves/recipient-search';
import type { RecipientChoice } from '@/server/waves/recipient-search';

import { nextAnniversary } from './rule';
import { occasionValues } from './values';

/** What the browser compiles the preview from. */
interface AutomaticPreviewSource {
	readonly template: PreviewTemplate;
	readonly brand: Brand;
	/** The placeholders of the area, to name a missing value. */
	readonly placeholders: readonly EditorPlaceholder[];
}

/**
 * An occasion with a date rule the user may read.
 *
 * @param db The database.
 * @param actor Who asks; needs `read` in the occasion's area.
 * @param occasionId The occasion.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `read` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion has no date rule (`trigger`).
 */
async function ruledOccasion(
	db: Db,
	actor: Principal,
	occasionId: string,
): Promise<OccasionRecord> {
	const occasion = await getOccasion(db, actor, occasionId);
	if (occasion.dateRule === null) throw new OccasionInvalidError('trigger');
	return occasion;
}

/**
 * The occasion values a member gives a mail of an occasion with a date rule for the preview and
 * the test mail: the years and the day of its next anniversary from today on. Without a date
 * rule there are none, whatever the contact. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param occasion The occasion: its area and its date rule.
 * @param contactId The contact.
 * @param today Today in the club's time zone, `YYYY-MM-DD`.
 * @returns The values by placeholder key; none for a member without the date, or when the area no
 *   longer sees the rule's field.
 * @throws {ContactNotFoundError} For a date rule, when the contact is gone or no member.
 */
// oxlint-disable-next-line max-params -- the database, the occasion, the contact and the day
async function memberOccasionValues(
	db: Db,
	occasion: Readonly<Pick<OccasionRecord, 'areaId' | 'dateRule'>>,
	contactId: string,
	today: string,
): Promise<Map<string, string>> {
	const rule = occasion.dateRule;
	if (rule === null) return new Map();
	const [row] = await db
		.select({ birthDate: contacts.birthDate, entryDate: contacts.entryDate })
		.from(contacts)
		.where(and(eq(contacts.id, contactId), eq(contacts.kind, 'member')));
	if (row === undefined) throw new ContactNotFoundError();
	const fieldDate = row[rule.field];
	if (fieldDate === null || !(await areaSeesField(db, occasion.areaId, rule.field))) {
		return new Map();
	}
	const next = nextAnniversary(fieldDate, today);
	return next === null ? new Map() : occasionValues(next.years, next.day);
}

/**
 * The values the preview of an occasion with a date rule shows for a member: its placeholder
 * values in the user's view and the occasion values of its next anniversary. Loads the user's
 * access before it reads: never inside a transaction.
 *
 * @param db The database.
 * @param actor Who previews; needs `read` in the occasion's area.
 * @param occasionId The occasion.
 * @param contactId The member; the caller validates that it is a UUID.
 * @param today Today in the club's time zone, `YYYY-MM-DD`.
 * @returns The value per key.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `read` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion has no date rule (`trigger`).
 * @throws {ContactNotFoundError} When the contact is gone or no member.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function automaticPreviewValues(
	db: Db,
	actor: Principal,
	occasionId: string,
	contactId: string,
	today: string,
): Promise<Record<string, string>> {
	const occasion = await ruledOccasion(db, actor, occasionId);
	const ofOccasion = await memberOccasionValues(db, occasion, contactId, today);
	const template = await getTemplate(db, actor, occasion.templateId);
	const values = await previewValues(db, actor, template.id, contactId, template.salutationTexts);
	if (values === null) throw new ContactNotFoundError();
	return { ...values, ...Object.fromEntries(ofOccasion) };
}

/**
 * Searches the members for the preview of an occasion with a date rule, by the contact list's
 * search, which covers base fields only.
 *
 * @param db The database.
 * @param actor Who previews; needs `read` in the occasion's area.
 * @param occasionId The occasion.
 * @param term The term as typed; empty for the first members.
 * @returns At most ten members, by name.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `read` in the occasion's area.
 * @throws {OccasionInvalidError} When the occasion has no date rule (`trigger`).
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the term
async function searchPreviewMembers(
	db: Db,
	actor: Principal,
	occasionId: string,
	term: string,
): Promise<RecipientChoice[]> {
	await ruledOccasion(db, actor, occasionId);
	assertCanList(await loadContactAccess(db, actor));
	return contactChoices(db, and(eq(contacts.kind, 'member'), searchCondition(term)));
}

/**
 * What the browser compiles the preview of an occasion from: its template with the global layout
 * and the images it shows, the brand and the placeholders of the area.
 *
 * @param db The database.
 * @param actor Who previews; needs `read` in the area of the occasion's template.
 * @param occasion The occasion.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @returns The source of the preview.
 * @throws {TemplateNotFoundError} When the template is gone.
 * @throws {ForbiddenError} Without `read` in the template's area.
 */
// oxlint-disable-next-line max-params -- the database, the user, the occasion and the origin
async function automaticPreviewSource(
	db: Db,
	actor: Principal,
	occasion: Readonly<Pick<OccasionRecord, 'templateId'>>,
	appOrigin: string,
): Promise<AutomaticPreviewSource> {
	const editor = await loadTemplateEditorData(db, actor, occasion.templateId, appOrigin);
	return {
		brand: editor.brand,
		placeholders: editor.placeholders,
		template: previewTemplateOf(editor),
	};
}

export {
	automaticPreviewSource,
	automaticPreviewValues,
	memberOccasionValues,
	searchPreviewMembers,
};
export type { AutomaticPreviewSource };
