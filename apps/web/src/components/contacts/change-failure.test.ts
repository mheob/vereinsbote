import { describe, expect, it } from 'vite-plus/test';

import { FAILED } from '@/components/settle';
import { CONTACT_FORBIDDEN, CONTACT_GONE } from '@/server/contacts/errors';

import { changeFailureMessage } from './change-failure';

describe(changeFailureMessage, () => {
	it('names a failed call, a missing right and a contact that is gone apart', () => {
		expect(changeFailureMessage(FAILED)).toBe('auth.requestFailed');
		expect(changeFailureMessage(CONTACT_FORBIDDEN)).toBe('contact.forbidden');
		expect(changeFailureMessage(CONTACT_GONE)).toBe('contact.gone');
	});
});
