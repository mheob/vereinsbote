import { describe, expect, it } from 'vite-plus/test';

import { ContactNotFoundError } from '@/server/contacts/errors';
import { setFieldAreas } from '@/server/contacts/settings';
import { insertContact, userWith } from '@/server/contacts/testing';
import { OccasionInvalidError } from '@/server/occasions/errors';
import { getOccasion } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import { ForbiddenError } from '@/server/permissions/principal';
import { APP_ORIGIN } from '@/server/templates/testing';

import {
	automaticPreviewSource,
	automaticPreviewValues,
	memberOccasionValues,
	searchPreviewMembers,
} from './preview';
import { greetingWith, insertMember, saveOccasionTemplate, setUpDateRuleClub } from './testing';

/** The day after the member's 40th birthday: the next one is the 41st. */
const TODAY = '2026-03-13';
/** The member's birth date. */
const BORN = '1986-03-12';

describe(automaticPreviewValues, () => {
	it('gives the values of the member and of its next anniversary', async () => {
		const c = await setUpDateRuleClub();
		const erika = await insertMember(c.db, '1', { birthDate: BORN, firstName: 'Erika' });
		const values = await automaticPreviewValues(c.db, c.reader, c.occasion.id, erika, TODAY);

		expect(values).toMatchObject({
			'contact.firstName': 'Erika',
			'occasion.date': '12. März 2027',
			'occasion.years': '41',
		});
	});

	it('counts today as the next anniversary', async () => {
		const c = await setUpDateRuleClub();
		const erika = await insertMember(c.db, '1', { birthDate: BORN });
		const values = await automaticPreviewValues(c.db, c.reader, c.occasion.id, erika, '2026-03-12');

		expect(values).toMatchObject({ 'occasion.date': '12. März 2026', 'occasion.years': '40' });
	});

	it('takes members only', async () => {
		const c = await setUpDateRuleClub();
		const partner = await insertContact(c.db, { birthDate: BORN, kind: 'partner' });

		await expect(
			automaticPreviewValues(c.db, c.reader, c.occasion.id, partner, TODAY),
		).rejects.toThrow(ContactNotFoundError);
		await expect(
			automaticPreviewValues(c.db, c.reader, c.occasion.id, crypto.randomUUID(), TODAY),
		).rejects.toThrow(ContactNotFoundError);
	});

	it('needs read in the area of the occasion', async () => {
		const c = await setUpDateRuleClub();
		const erika = await insertMember(c.db, '1', { birthDate: BORN });
		const stranger = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		const admin = await userWith(c.db, {}, { isAdmin: true });
		for (const actor of [stranger, admin]) {
			// oxlint-disable-next-line no-await-in-loop -- one user after the other
			await expect(
				automaticPreviewValues(c.db, actor, c.occasion.id, erika, TODAY),
			).rejects.toThrow(ForbiddenError);
		}
	});

	it('gives no occasion values without the date or once the area no longer sees the field', async () => {
		const c = await setUpDateRuleClub();
		const undated = await insertMember(c.db, '1', { firstName: 'Max' });
		const values = await automaticPreviewValues(c.db, c.reader, c.occasion.id, undated, TODAY);

		expect(values).not.toHaveProperty('occasion.years');

		const erika = await insertMember(c.db, '2', { birthDate: BORN });
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});
		const hidden = await automaticPreviewValues(c.db, c.reader, c.occasion.id, erika, TODAY);

		expect(hidden).not.toHaveProperty('occasion.years');
		expect(hidden).not.toHaveProperty('occasion.date');
	});

	it('refuses a manual occasion', async () => {
		const c = await setUpDateRuleClub();
		const manual = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Einladungen');
		const erika = await insertMember(c.db, '1', { birthDate: BORN });

		await expect(
			automaticPreviewValues(c.db, c.reader, manual, erika, TODAY),
		).rejects.toMatchObject({ problem: 'trigger' });
	});
});

describe(memberOccasionValues, () => {
	it('gives nothing for a manual occasion, whatever the contact', async () => {
		const c = await setUpDateRuleClub();
		const manualId = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Einladungen');
		const manual = await getOccasion(c.db, c.reader, manualId);
		const partner = await insertContact(c.db, { kind: 'partner' });

		await expect(memberOccasionValues(c.db, manual, partner, TODAY)).resolves.toStrictEqual(
			new Map(),
		);
	});

	it('follows the field of the rule', async () => {
		const c = await setUpDateRuleClub({ rule: { field: 'entryDate' } });
		const erika = await insertMember(c.db, '1', { birthDate: BORN, entryDate: '2001-04-01' });

		await expect(memberOccasionValues(c.db, c.occasion, erika, TODAY)).resolves.toStrictEqual(
			new Map([
				['occasion.years', '25'],
				['occasion.date', '1. April 2026'],
			]),
		);
	});
});

describe(searchPreviewMembers, () => {
	it('finds members by base fields only', async () => {
		const c = await setUpDateRuleClub();
		const erika = await insertMember(c.db, '1', { firstName: 'Erika', lastName: 'Muster' });
		await insertMember(c.db, '2', { firstName: 'Max', lastName: 'Beispiel' });
		await insertContact(c.db, { kind: 'partner', organization: 'Muster GmbH' });

		await expect(
			searchPreviewMembers(c.db, c.reader, c.occasion.id, 'muster'),
		).resolves.toStrictEqual([
			{ email: 'mitglied-1@example.org', id: erika, kind: 'member', name: 'Erika Muster' },
		]);
		await expect(searchPreviewMembers(c.db, c.reader, c.occasion.id, '')).resolves.toHaveLength(2);
	});

	it('needs read in the area and an occasion with a date rule', async () => {
		const c = await setUpDateRuleClub();
		const stranger = await userWith(c.db, { [c.partnersAreaId]: 'send' });

		await expect(searchPreviewMembers(c.db, stranger, c.occasion.id, '')).rejects.toThrow(
			ForbiddenError,
		);

		const manual = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Einladungen');

		await expect(searchPreviewMembers(c.db, c.reader, manual, '')).rejects.toThrow(
			OccasionInvalidError,
		);
	});
});

describe(automaticPreviewSource, () => {
	it('gives the template as the preview compiles it, with the brand and the placeholders', async () => {
		const c = await setUpDateRuleClub();
		await saveOccasionTemplate(c, greetingWith('occasion.years'));
		const source = await automaticPreviewSource(c.db, c.reader, c.occasion, APP_ORIGIN);

		expect(source.template.input).toMatchObject({ subject: 'Herzlichen Glückwunsch' });
		expect(source.template.layouts).toStrictEqual([]);
		expect(source.placeholders.map(({ key }) => key)).toContain('occasion.years');
		expect(source.brand).toBeTypeOf('object');
	});

	it('needs read in the area of the template', async () => {
		const c = await setUpDateRuleClub();
		const stranger = await userWith(c.db, { [c.partnersAreaId]: 'send' });

		await expect(automaticPreviewSource(c.db, stranger, c.occasion, APP_ORIGIN)).rejects.toThrow(
			ForbiddenError,
		);
	});
});
