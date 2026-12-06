/*
 * Fixtures of the invoice tests: a club with an invoice occasion in the partners' area. For tests
 * only.
 */
import { eq } from 'drizzle-orm';

import { starterTemplate } from '@/mail/starters/starters';
import { storeAttachment } from '@/server/attachments/attachments';
import { pdfBytes } from '@/server/attachments/testing';
import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { occasions } from '@/server/db/schema';
import { insertOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';
import { createMemoryStorage } from '@/server/storage/memory';
import type { ObjectStorage } from '@/server/storage/storage';
import { getTemplate } from '@/server/templates/templates';
import { saveTemplate } from '@/server/templates/testing';

import type { DocumentType } from './limits';

interface InvoiceClub {
	readonly db: Db;
	readonly admin: Principal;
	readonly membersAreaId: string;
	readonly partnersAreaId: string;
	/** `send` in the partners' area. */
	readonly sender: Principal;
	/** `edit` in the partners' area: may not send. */
	readonly editor: Principal;
	/** An invoice occasion of the partners' area. */
	readonly occasionId: string;
}

/**
 * A club with an invoice occasion in the partners' area and users who may send or edit there.
 *
 * @param db A migrated, empty database.
 * @param documentType The document type of the occasion; an invoice by default.
 * @returns The club.
 */
async function setUpInvoiceClub(
	db: Db,
	documentType: DocumentType = 'invoice',
): Promise<InvoiceClub> {
	const { admin, membersAreaId, partnersAreaId } = await setUpClub(db);
	const editor = await userWith(db, { [partnersAreaId]: 'edit' });
	const sender = await userWith(db, { [partnersAreaId]: 'send' });
	const occasionId = await insertOccasion(db, admin, partnersAreaId, 'Rechnungen', {
		documentType,
	});
	return { admin, db, editor, membersAreaId, occasionId, partnersAreaId, sender };
}

/**
 * A partner with a customer number and an address, to send an invoice to.
 *
 * @param db The test database.
 * @param number The customer number.
 * @returns The id of the partner.
 */
async function insertInvoicePartner(db: Db, number: string): Promise<string> {
	return insertContact(db, {
		customerNumber: number,
		email: `k-${number.toLowerCase()}@example.test`,
		kind: 'partner',
		organization: `Firma ${number}`,
	});
}

/**
 * A PDF an invoice occasion holds as a free file.
 *
 * @param db The test database.
 * @param actor Who uploads.
 * @param occasionId The occasion.
 * @param options The name, the size and the storage; a fresh memory storage by default.
 * @returns The id of the attachment.
 */
// oxlint-disable-next-line max-params -- a test helper with the plain parts of an upload
async function uploadInvoicePdf(
	db: Db,
	actor: Principal,
	occasionId: string,
	options: Readonly<{ name?: string; size?: number; storage?: ObjectStorage }> = {},
): Promise<string> {
	const { name = 'rechnung.pdf', size, storage = createMemoryStorage() } = options;
	const record = await storeAttachment(db, storage, actor, occasionId, {
		bytes: pdfBytes(size),
		name,
	});
	return record.id;
}

/**
 * Gives the occasion's template the body and the subject of the starter "Rechnung".
 *
 * @param c The club.
 */
async function useInvoiceStarter(c: Readonly<InvoiceClub>): Promise<void> {
	const [occasion] = await c.db.select().from(occasions).where(eq(occasions.id, c.occasionId));
	const template = await getTemplate(c.db, c.editor, occasion?.templateId ?? '');
	const { body, defaultSubject, preheader } = starterTemplate('invoice');
	await saveTemplate(
		c.db,
		c.editor,
		template.id,
		{
			body,
			name: template.name,
			preheader,
			salutationForm: template.salutationForm,
			salutationTexts: template.salutationTexts,
			subject: defaultSubject,
		},
		template.version,
	);
}

export { insertInvoicePartner, setUpInvoiceClub, uploadInvoicePdf, useInvoiceStarter };
export type { InvoiceClub };
