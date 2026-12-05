/* oxlint-disable typescript/prefer-readonly-parameter-types -- these forward the parameters of the real functions */
/*
 * Fixtures of the occasion tests: the occasion functions with the origin of the app filled in
 * (every caller of the real ones must pass it, so the tests say it once here), and an occasion
 * with a template and a sender of its own. For tests only.
 */
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import { emptyTemplate } from '@/mail/starters/starters';
import { userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { occasions } from '@/server/db/schema';
import type { DocumentType } from '@/server/invoices/limits';
import type { Principal } from '@/server/permissions/principal';
import { graphConnection, senderOn } from '@/server/sending/testing';
import { APP_ORIGIN, createTemplate } from '@/server/templates/testing';

import type { DateRuleInput } from './occasions';
import { createOccasion as create, updateOccasion as update } from './occasions';

/** What `insertOccasion` makes besides a manual circular. */
interface TestOccasionOptions {
	/** A date rule: the occasion is personal, without the unsubscribe link. */
	readonly dateRule?: DateRuleInput;
	/** The club day an occasion with a date rule is switched on since; off without. */
	readonly activeSince?: string;
	/** An invoice occasion of this document type: personal, without the unsubscribe link. */
	readonly documentType?: DocumentType;
}

const createOccasion = async (
	...args: Parameters<typeof create> extends [...infer Rest, string] ? Rest : never
): ReturnType<typeof create> => create(...args, APP_ORIGIN);
const updateOccasion = async (
	...args: Parameters<typeof update> extends [...infer Rest, string] ? Rest : never
): ReturnType<typeof update> => update(...args, APP_ORIGIN);

/**
 * A sender released to the area and a template of the area, both of their own.
 *
 * @param db The test database.
 * @param admin An admin, who makes the connection and the sender.
 * @param editor Who makes the template; needs `edit` in the area.
 * @param areaId The area.
 * @returns The ids of the sender and the template.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of an occasion
async function ownChoices(
	db: Db,
	admin: Principal,
	editor: Principal,
	areaId: string,
): Promise<{ senderId: string; templateId: string }> {
	const unique = randomUUID();
	const connectionId = await graphConnection(db, admin, `Anbindung ${unique}`);
	const senderId = await senderOn(db, admin, connectionId, `${unique}@example.org`, [areaId]);
	const { id: templateId } = await createTemplate(
		db,
		editor,
		areaId,
		emptyTemplate({ name: `Vorlage ${unique}`, subject: 'Betreff' }),
	);
	return { senderId, templateId };
}

/**
 * An occasion in an area with a template and a sender of its own: a circular with the
 * unsubscribe link, or a personal occasion with a date rule or a document type. For tests only.
 *
 * @param db The test database.
 * @param admin An admin, who makes the connection and the sender.
 * @param areaId The area; for a date rule it must see the members' date field.
 * @param name The name of the occasion.
 * @param options A date rule, since when it is switched on, or a document type.
 * @returns The id of the occasion.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of an occasion
async function insertOccasion(
	db: Db,
	admin: Principal,
	areaId: string,
	name = 'Einladungen',
	options: TestOccasionOptions = {},
): Promise<string> {
	const editor = await userWith(db, { [areaId]: 'edit' });
	const { senderId, templateId } = await ownChoices(db, admin, editor, areaId);
	const { dateRule = null, documentType = null } = options;
	const circular = dateRule === null && documentType === null;
	const { id } = await createOccasion(db, editor, areaId, {
		dateRule,
		documentType,
		kind: circular ? 'circular' : 'personal',
		name,
		senderId,
		templateId,
		unsubscribe: circular,
	});
	if (options.activeSince !== undefined) {
		await db
			.update(occasions)
			.set({ activeSince: options.activeSince })
			.where(eq(occasions.id, id));
	}
	return id;
}

export { createOccasion, insertOccasion, updateOccasion };
export type { TestOccasionOptions };
