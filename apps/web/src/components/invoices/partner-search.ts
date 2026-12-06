/*
 * The search of the partner picker, apart from the component so that its answers are tested. It
 * waits for the call with `settle`: a call that failed gives `FAILED` (the picker announces it),
 * a redirect (the session ended) gives undefined, which the picker leaves alone, a failure of the
 * flow goes to the page, and the partners found are remembered by id for the confirmation.
 */
import type { ContactSearchAnswer } from '@/components/sending/recipient-picker';
import { FAILED, settle } from '@/components/settle';
import type { SearchPartnersResult } from '@/functions/invoices';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { PartnerChoice } from '@/server/invoices/suggest';
import type { RecipientChoice } from '@/server/waves/recipient-search';

/**
 * A partner as the search box lists it.
 *
 * @param partner The partner.
 * @returns The choice of the box.
 */
function toRecipientChoice(partner: PartnerChoice): RecipientChoice {
	return {
		email: partner.address,
		id: partner.contactId,
		kind: 'partner',
		name: partner.displayName,
	};
}

/**
 * Waits for a search of partners and turns its result into the answer of the search box.
 *
 * @param call The call of `searchInvoicePartners`; undefined after a redirect, although its type
 *   does not say so.
 * @param remember Keeps a partner found, to confirm it with its address once picked.
 * @param onFailure Called with a failure of the flow.
 * @returns The partners as choices, `{ ok: false }` after a failure of the flow, `FAILED` when the
 *   call failed, undefined after a redirect.
 */
async function searchPartners(
	call: Promise<SearchPartnersResult | undefined>,
	remember: (choice: PartnerChoice) => void,
	onFailure: (failure: InvoiceFlowFailure['failure']) => void,
): Promise<ContactSearchAnswer> {
	const result = await settle(call);
	if (result === undefined || result === FAILED) return result;
	if (!result.ok) {
		onFailure(result.failure);
		return { ok: false };
	}
	for (const choice of result.partners) remember(choice);
	return { contacts: result.partners.map(toRecipientChoice), ok: true };
}

export { searchPartners, toRecipientChoice };
