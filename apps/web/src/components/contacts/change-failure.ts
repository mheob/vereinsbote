import { FAILED } from '@/components/settle';
import type { MessageKey } from '@/i18n/translate';
import type { ContactForbidden, ContactGone } from '@/server/contacts/errors';

/**
 * The message of a change to a contact that did not go through: the call failed, the right was
 * taken away, or the contact is gone.
 *
 * @param result What the change came to: `FAILED` or a refusal of the server.
 * @returns The key of the message.
 */
function changeFailureMessage(result: ContactForbidden | ContactGone | typeof FAILED): MessageKey {
	if (result === FAILED) return 'auth.requestFailed';
	return result.failure === 'forbidden' ? 'contact.forbidden' : 'contact.gone';
}

export { changeFailureMessage };
