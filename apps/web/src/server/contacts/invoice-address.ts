/*
 * The address invoices go to. No imports at all: browser code and later tasks use this module,
 * so it repeats the rule of `normalizeEmail` (trim and lowercase) instead of importing it.
 */

/**
 * The address of a partner's invoices: the invoice e-mail, else the normal e-mail.
 *
 * @param contact The contact's addresses.
 * @returns The address, trimmed and lowercase; null when neither is set.
 */
function invoiceAddressOf(
	contact: Readonly<{ email: string | null; invoiceEmail: string | null }>,
): string | null {
	// A blank invoice e-mail counts as none.
	const invoice = contact.invoiceEmail?.trim() ?? '';
	const chosen = (invoice === '' ? contact.email?.trim() : invoice)?.toLowerCase();
	return chosen === undefined || chosen === '' ? null : chosen;
}

export { invoiceAddressOf };
