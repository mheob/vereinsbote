import { describe, expect, it } from 'vite-plus/test';

import type { ContactField } from './fields';
import {
	CONTACT_FIELDS,
	isKeyMapped,
	PARTNER_PROTECTED_FIELDS,
	PROTECTED_VALUE_FIELDS,
	protectedFieldOf,
} from './fields';

describe(protectedFieldOf, () => {
	it('names the protected field of every protected value column', () => {
		const names = PROTECTED_VALUE_FIELDS.map((field) => [field, protectedFieldOf(field)]);

		expect(names).toStrictEqual([
			['birthDate', 'birthDate'],
			['entryDate', 'entryDate'],
			['exitDate', 'exitDate'],
			['street', 'address'],
			['postalCode', 'address'],
			['city', 'address'],
		]);
	});

	it('gives null for a base field', () => {
		const baseFields: ContactField[] = [
			'customerNumber',
			'email',
			'firstName',
			'gender',
			'memberNumber',
		];
		for (const field of baseFields) {
			expect(protectedFieldOf(field)).toBeNull();
		}
	});

	it('is defined exactly for the protected value columns', () => {
		const all = new Set([...CONTACT_FIELDS.member, ...CONTACT_FIELDS.partner]);
		const protectedOnes = [...all].filter((field) => protectedFieldOf(field) !== null);

		expect(protectedOnes.toSorted()).toStrictEqual([...PROTECTED_VALUE_FIELDS].toSorted());
	});
});

describe('the protected columns of the partner form', () => {
	it('holds the protected value columns of the partner form, in form order', () => {
		expect(PARTNER_PROTECTED_FIELDS).toStrictEqual(['birthDate', 'street', 'postalCode', 'city']);
	});
});

describe(isKeyMapped, () => {
	it('needs the member number for members', () => {
		expect(isKeyMapped('member', ['memberNumber', 'email'])).toBe(true);
		expect(isKeyMapped('member', ['email', 'customerNumber'])).toBe(false);
	});

	it('needs the customer number or the address for partners', () => {
		expect(isKeyMapped('partner', ['customerNumber'])).toBe(true);
		expect(isKeyMapped('partner', ['email'])).toBe(true);
		expect(isKeyMapped('partner', ['memberNumber', 'firstName'])).toBe(false);
	});
});
