/*
 * What the contact export takes from the browser (design 9.1, 9.4): the contact of a download, or
 * the kind of a former contact with its number or, for a partner without customer number, its
 * address. A number and an address are cleaned the way the import and the partner form store them
 * (`cleanText`), so a typed key meets the stored one. No server imports: the dialog checks its
 * fields with this module before it sends them, the server function again.
 */
import { z } from 'zod';

import { normalizeEmail } from '@/server/auth/email';
import type { ContactKind } from '@/server/contacts/fields';
import { CONTACT_KINDS } from '@/server/contacts/fields';
import { cleanText, isValidContactEmail, MAX_LENGTH } from '@/server/contacts/import/values';

/** The longest raw input the server cleans; far beyond any number or address. */
const MAX_RAW_LENGTH = 1000;

const rawText = z.string().max(MAX_RAW_LENGTH);

/** A member or customer number: 1 to 50 characters once cleaned. */
const numberSchema = rawText
	.transform((raw) => cleanText(raw))
	.pipe(z.string().min(1).max(MAX_LENGTH.number));

/** An address: cleaned, checked as the import checks it, then normalized as it is stored. */
const emailSchema = rawText
	.transform((raw) => cleanText(raw))
	.pipe(
		z
			.string()
			.max(MAX_LENGTH.email)
			.refine((email) => isValidContactEmail(email)),
	)
	.transform((email) => normalizeEmail(email));

/** The download of a contact of the stock, from its page. */
const contactExportRequest = z.object({ contactId: z.uuid() });

/** A former contact: exactly one of the number and the address, a member by number only. */
const formerExportRequest = z.union([
	z.object({ email: z.null(), kind: z.enum(CONTACT_KINDS), number: numberSchema }),
	z.object({ email: emailSchema, kind: z.literal('partner'), number: z.null() }),
]);

/** What the dialog sends for a former contact. */
type FormerExportRequest = z.input<typeof formerExportRequest>;

/** The fields of the dialog as typed; the address counts for partners only. */
type FormerExportFields = Readonly<{ kind: ContactKind; number: string; email: string }>;

/**
 * Why the dialog refuses its fields, at the field: no number (or address) at all, a number too
 * long, an address next to a number, an address that is none.
 */
type FormerExportErrors = Readonly<{ number?: 'missing' | 'tooLong'; email?: 'both' | 'invalid' }>;

type FormerExportCheck =
	| Readonly<{ ok: true; request: FormerExportRequest }>
	| Readonly<{ ok: false; errors: FormerExportErrors }>;

/**
 * Checks the fields of the dialog by the rules of `formerExportRequest` and builds the request.
 *
 * @param fields The kind, the number and the address as typed.
 * @returns The request, or the refusal at its field.
 */
function checkFormerExport(fields: FormerExportFields): FormerExportCheck {
	const { email, kind, number } = fields;
	const hasNumber = cleanText(number) !== '';
	const hasEmail = kind === 'partner' && cleanText(email) !== '';
	if (hasNumber && hasEmail) return { errors: { email: 'both' }, ok: false };
	if (hasEmail) {
		return emailSchema.safeParse(email).success
			? { ok: true, request: { email, kind: 'partner', number: null } }
			: { errors: { email: 'invalid' }, ok: false };
	}
	if (!hasNumber) return { errors: { number: 'missing' }, ok: false };
	return numberSchema.safeParse(number).success
		? { ok: true, request: { email: null, kind, number } }
		: { errors: { number: 'tooLong' }, ok: false };
}

export { checkFormerExport, contactExportRequest, formerExportRequest };
export type { FormerExportErrors, FormerExportFields, FormerExportRequest };
