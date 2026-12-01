/*
 * The address cases of the date rules after a wave was made (Design 9.4, plan decision 11): an
 * entry the outbox skipped because the member has no address or one marked invalid, or one that
 * failed because the provider or the MIME check refused the recipient. Import-free, so the
 * coming mails, the warnings and the dashboard share it.
 */

/** The codes of a skipped entry whose member has no address or one marked invalid. */
const ADDRESS_SKIP_CODES: readonly string[] = ['noEmail', 'invalidEmail'];

/**
 * The codes of a failed entry whose recipient was refused. Automatic mails have no attachments,
 * so `resend.rejected` means the address there.
 */
const ADDRESS_FAILURE_CODES: readonly string[] = [
	'graph.recipient',
	'mime.address',
	'resend.rejected',
];

/**
 * Why an entry ended without its mail because of the member's address: none (`noEmail`), one
 * marked invalid (`invalidEmail`), or a recipient the provider or the MIME check refused
 * (`rejected`).
 */
type AddressReason = 'invalidEmail' | 'noEmail' | 'rejected';

/**
 * Whether a skip code names the address, narrowed to its reason.
 *
 * @param code The code of a skipped entry.
 * @returns True for `noEmail` and `invalidEmail`.
 */
function isAddressSkip(code: string): code is 'invalidEmail' | 'noEmail' {
	return ADDRESS_SKIP_CODES.includes(code);
}

/**
 * Why an entry ended without its mail because of the member's address.
 *
 * @param status The entry's status.
 * @param code The code it ended with, if any.
 * @returns The reason, or null when the entry did not end for the address.
 */
function addressReasonOf(status: string, code: string | null): AddressReason | null {
	if (code === null) return null;
	if (status === 'skipped') return isAddressSkip(code) ? code : null;
	return status === 'failed' && ADDRESS_FAILURE_CODES.includes(code) ? 'rejected' : null;
}

/**
 * Whether an entry ended without its mail because of the member's address.
 *
 * @param status The entry's status.
 * @param code The code it ended with, if any.
 * @returns True for a skip without (valid) address or a refused recipient.
 */
function endedForAddress(status: string, code: string | null): boolean {
	return addressReasonOf(status, code) !== null;
}

export { ADDRESS_FAILURE_CODES, ADDRESS_SKIP_CODES, addressReasonOf, endedForAddress };
export type { AddressReason };
