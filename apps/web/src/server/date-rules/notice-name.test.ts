import { describe, expect, it } from 'vite-plus/test';

import { noticeNameOf, noticeNameText } from './notice-name';

/** A member with no name, no organization and an address, which a notice never shows. */
const NAMELESS = {
	email: 'mitglied-7@example.org',
	firstName: null,
	lastName: null,
	memberNumber: '7',
	organization: null,
} as const;

describe(noticeNameOf, () => {
	it('names a member by the person, else the organization, else the member number', () => {
		const person = { ...NAMELESS, firstName: 'Erika', lastName: 'Muster', organization: 'Chor' };

		expect(noticeNameOf(person)).toStrictEqual({ name: 'Erika Muster' });
		expect(noticeNameOf({ ...NAMELESS, lastName: 'Muster' })).toStrictEqual({ name: 'Muster' });
		expect(noticeNameOf({ ...NAMELESS, organization: 'Chor' })).toStrictEqual({ name: 'Chor' });
		expect(noticeNameOf({ ...NAMELESS, firstName: '', organization: '' })).toStrictEqual({
			memberNumber: '7',
		});
		expect(noticeNameOf(NAMELESS)).toStrictEqual({ memberNumber: '7' });
	});
});

describe(noticeNameText, () => {
	it('writes the member number with a label in the language of the mail, never the address', () => {
		expect(noticeNameText('de', noticeNameOf(NAMELESS))).toBe('Mitglied 7');
		expect(noticeNameText('en', noticeNameOf(NAMELESS))).toBe('Member 7');
		expect(noticeNameText('en', { name: 'Erika Muster' })).toBe('Erika Muster');
	});
});
