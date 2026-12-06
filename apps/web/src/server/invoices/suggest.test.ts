import { describe, expect, it } from 'vite-plus/test';

import { insertContact, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { createTestDb } from '@/server/db/test-db';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';

import { invoiceOccasion, partnerChoice, searchInvoicePartners, suggestPartners } from './suggest';
import type { InvoiceClub } from './testing';
import { setUpInvoiceClub } from './testing';

/**
 * A club with partners to find.
 *
 * @param db The test database.
 * @returns The club and the ids of three partners.
 */
async function clubWithPartners(db: Db): Promise<{
	club: InvoiceClub;
	numberId: string;
	mailId: string;
	invoiceMailId: string;
}> {
	const club = await setUpInvoiceClub(db);
	const numberId = await insertContact(db, {
		customerNumber: 'K-100',
		email: 'nummer@example.test',
		kind: 'partner',
		organization: 'Nummer GmbH',
	});
	const mailId = await insertContact(db, {
		customerNumber: 'K-200',
		email: 'buch@firma.test',
		kind: 'partner',
		organization: 'Zeta AG',
	});
	const invoiceMailId = await insertContact(db, {
		customerNumber: 'K-300',
		email: 'info@alpha.test',
		invoiceEmail: 'buch@firma.test',
		kind: 'partner',
		organization: 'Alpha KG',
	});
	return { club, invoiceMailId, mailId, numberId };
}

describe(suggestPartners, () => {
	it('finds the partner by customer number first, and only that one', async () => {
		const db = await createTestDb();
		const { club, numberId } = await clubWithPartners(db);
		const found = await suggestPartners(db, club.sender, club.occasionId, {
			email: 'buch@firma.test',
			id: 'K-100',
		});

		expect(found).toHaveLength(1);
		expect(found[0]).toMatchObject({
			address: 'nummer@example.test',
			block: null,
			contactId: numberId,
			customerNumber: 'K-100',
			displayName: 'Nummer GmbH',
			matchedBy: 'customerNumber',
		});
	});

	it('finds partners by the buyer e-mail, normalized, in the order of their names', async () => {
		const db = await createTestDb();
		const { club, invoiceMailId, mailId } = await clubWithPartners(db);
		const found = await suggestPartners(db, club.sender, club.occasionId, {
			email: ' Buch@Firma.TEST ',
			id: 'K-999',
		});

		expect(found.map((choice) => choice.contactId)).toStrictEqual([invoiceMailId, mailId]);
		expect(found.every((choice) => choice.matchedBy === 'email')).toBe(true);
		expect(found[0]?.address).toBe('buch@firma.test');
	});

	it('finds nothing without an id or an e-mail', async () => {
		const db = await createTestDb();
		const { club } = await clubWithPartners(db);

		await expect(
			suggestPartners(db, club.sender, club.occasionId, { email: null, id: null }),
		).resolves.toStrictEqual([]);
	});

	it('refuses a user without send', async () => {
		const db = await createTestDb();
		const { club } = await clubWithPartners(db);

		await expect(
			suggestPartners(db, club.editor, club.occasionId, { email: null, id: 'K-100' }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it('does not know a manual occasion', async () => {
		const db = await createTestDb();
		const { club } = await clubWithPartners(db);
		const manual = await insertOccasion(db, club.admin, club.partnersAreaId, 'Rundbrief');

		await expect(
			suggestPartners(db, club.sender, manual, { email: null, id: 'K-100' }),
		).rejects.toBeInstanceOf(OccasionNotFoundError);
	});
});

describe(invoiceOccasion, () => {
	it('gives the occasion to a user with send', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);

		const occasion = await invoiceOccasion(db, club.sender, club.occasionId);

		expect(occasion.id).toBe(club.occasionId);
	});

	it('refuses the admin role alone and a user with send but no list access in the area', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);

		await expect(invoiceOccasion(db, club.admin, club.occasionId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);

		const stranger = await userWith(db, { [club.membersAreaId]: 'send' });

		await expect(invoiceOccasion(db, stranger, club.occasionId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it('does not know a gone occasion', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);

		await expect(
			invoiceOccasion(db, club.sender, '00000000-0000-4000-8000-000000000000'),
		).rejects.toBeInstanceOf(OccasionNotFoundError);
	});
});

describe(searchInvoicePartners, () => {
	it('finds partners by organization, name, number, e-mail and invoice e-mail', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);
		const byOrganization = await insertContact(db, {
			customerNumber: 'K-1',
			kind: 'partner',
			organization: 'Firma Beta',
		});
		const byName = await insertContact(db, {
			customerNumber: 'K-2',
			firstName: 'Frieda',
			kind: 'partner',
			lastName: 'Firmaier',
		});
		const byNumber = await insertContact(db, {
			customerNumber: 'FIRMA-3',
			kind: 'partner',
			lastName: 'Gamma',
		});
		const byEmail = await insertContact(db, {
			customerNumber: 'K-4',
			email: 'x@firma.test',
			kind: 'partner',
			lastName: 'Delta',
		});
		const byInvoiceEmail = await insertContact(db, {
			customerNumber: 'K-6',
			email: 'a@example.test',
			invoiceEmail: 'rechnung@firma.test',
			kind: 'partner',
			lastName: 'Epsilon',
		});
		await insertContact(db, { customerNumber: 'K-5', kind: 'partner', lastName: 'Unrelated' });
		await insertContact(db, { email: 'firma@example.org', kind: 'member' });
		const found = await searchInvoicePartners(db, club.sender, club.occasionId, 'firma');

		expect(found.map((choice) => choice.contactId).toSorted()).toStrictEqual(
			[byOrganization, byName, byNumber, byEmail, byInvoiceEmail].toSorted(),
		);
		expect(found.map((choice) => choice.displayName)).toStrictEqual(
			found.map((choice) => choice.displayName).toSorted(),
		);
	});

	it('finds at most 20', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);
		await Promise.all(
			Array.from({ length: 25 }, async (_, index) =>
				insertContact(db, {
					customerNumber: `K-${index}`,
					kind: 'partner',
					organization: `Firma ${String(index).padStart(2, '0')}`,
				}),
			),
		);

		await expect(
			searchInvoicePartners(db, club.sender, club.occasionId, 'firma'),
		).resolves.toHaveLength(20);
	});

	it('refuses a user without send', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);

		await expect(
			searchInvoicePartners(db, club.editor, club.occasionId, 'firma'),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe(partnerChoice, () => {
	it('gives one partner with its address and block, and null for a member or a gone id', async () => {
		const db = await createTestDb();
		const club = await setUpInvoiceClub(db);
		const partner = await insertContact(db, {
			customerNumber: 'K-1',
			kind: 'partner',
			organization: 'Firma',
		});
		const member = await insertContact(db, { email: 'm@example.org', kind: 'member' });

		await expect(partnerChoice(db, club.sender, club.occasionId, partner)).resolves.toMatchObject({
			address: null,
			block: 'noEmail',
			contactId: partner,
		});
		await expect(partnerChoice(db, club.sender, club.occasionId, member)).resolves.toBeNull();
		await expect(
			partnerChoice(db, club.sender, club.occasionId, '00000000-0000-4000-8000-000000000000'),
		).resolves.toBeNull();
	});
});
