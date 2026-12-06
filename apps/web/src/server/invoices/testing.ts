/*
 * Fixtures of the invoice tests: a club with an invoice occasion in the partners' area. For tests
 * only.
 */
import { setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { insertOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';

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

export { setUpInvoiceClub };
export type { InvoiceClub };
