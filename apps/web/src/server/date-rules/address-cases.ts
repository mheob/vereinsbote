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
 * Whether an entry ended without its mail because of the member's address.
 *
 * @param status The entry's status.
 * @param code The code it ended with, if any.
 * @returns True for a skip without (valid) address or a refused recipient.
 */
function endedForAddress(status: string, code: string | null): boolean {
	if (code === null) return false;
	if (status === 'skipped') return ADDRESS_SKIP_CODES.includes(code);
	return status === 'failed' && ADDRESS_FAILURE_CODES.includes(code);
}

export { ADDRESS_FAILURE_CODES, ADDRESS_SKIP_CODES, endedForAddress };
