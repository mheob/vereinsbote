/* oxlint-disable max-classes-per-file -- the typed refusals of the contact modules live together */
import { ForbiddenError } from '@/server/permissions/principal';

/** No contact has the id, e.g. it was deleted in another tab. The message names no contact data. */
class ContactNotFoundError extends Error {
	public constructor() {
		super('Unknown contact.');
		this.name = 'ContactNotFoundError';
	}
}

/** An area does not exist, e.g. it was deleted in another tab. The message names no data. */
class UnknownAreaError extends Error {
	public constructor() {
		super('Unknown area.');
		this.name = 'UnknownAreaError';
	}
}

/** An occasion does not exist or is archived, e.g. it changed in another tab. No data in the message. */
class UnknownOccasionError extends Error {
	public constructor() {
		super('Unknown occasion.');
		this.name = 'UnknownOccasionError';
	}
}

/**
 * The field is not (or no longer) a protected field of the kind, e.g. a custom field that became
 * a base field in another tab.
 */
class NotProtectedFieldError extends Error {
	public constructor() {
		super('The field is not a protected field of this kind.');
		this.name = 'NotProtectedFieldError';
	}
}

/** No custom field has the id. */
class UnknownCustomFieldError extends Error {
	public constructor() {
		super('The custom field does not exist.');
		this.name = 'UnknownCustomFieldError';
	}
}

/** The refusal of a change to a contact that is gone; the page says so. */
type ContactGone = Readonly<{ ok: false; failure: 'contactNotFound' }>;

const CONTACT_GONE: ContactGone = { failure: 'contactNotFound', ok: false };

/**
 * The refusal of a change to a contact the user may no longer make: the right was taken away
 * while the page was open. An expected refusal, so it comes back as a result, never thrown.
 */
type ContactForbidden = Readonly<{ ok: false; failure: 'forbidden' }>;

const CONTACT_FORBIDDEN: ContactForbidden = { failure: 'forbidden', ok: false };

/**
 * Maps the refusals every change to a contact can meet, a contact that is gone and a missing
 * right, to their results. A server function calls it in its `catch`, handles its own refusals
 * first and throws what is left.
 *
 * @param error What the change threw.
 * @returns The result, or null for any other error.
 */
function contactRefusal(error: unknown): ContactForbidden | ContactGone | null {
	if (error instanceof ContactNotFoundError) return CONTACT_GONE;
	if (error instanceof ForbiddenError) return CONTACT_FORBIDDEN;
	return null;
}

export {
	CONTACT_FORBIDDEN,
	CONTACT_GONE,
	ContactNotFoundError,
	NotProtectedFieldError,
	UnknownAreaError,
	UnknownCustomFieldError,
	UnknownOccasionError,
	contactRefusal,
};
export type { ContactForbidden, ContactGone };
