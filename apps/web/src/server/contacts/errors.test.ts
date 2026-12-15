import { describe, expect, it } from 'vite-plus/test';

import { ForbiddenError } from '@/server/permissions/principal';

import {
	CONTACT_FORBIDDEN,
	CONTACT_GONE,
	ContactNotFoundError,
	UnknownAreaError,
	contactRefusal,
} from './errors';

describe(contactRefusal, () => {
	it('turns a contact that is gone into its result', () => {
		expect(contactRefusal(new ContactNotFoundError())).toBe(CONTACT_GONE);
	});

	it('turns a missing right into its result, so it is not thrown at the browser', () => {
		expect(contactRefusal(new ForbiddenError('Forbidden'))).toBe(CONTACT_FORBIDDEN);
		expect(CONTACT_FORBIDDEN).toStrictEqual({ failure: 'forbidden', ok: false });
	});

	it('leaves every other error to the caller', () => {
		expect(contactRefusal(new UnknownAreaError())).toBeNull();
		expect(contactRefusal(new Error('The database is gone.'))).toBeNull();
		expect(contactRefusal('no error at all')).toBeNull();
	});
});
