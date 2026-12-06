import { describe, expect, it } from 'vite-plus/test';

import { FAILED } from '@/components/settle';
import type { SearchPartnersResult } from '@/functions/invoices';
import type { PartnerChoice } from '@/server/invoices/suggest';

import { searchPartners, toRecipientChoice } from './partner-search';

const PARTNER: PartnerChoice = {
	address: 'rechnung@getraenke.example.org',
	block: null,
	contactId: 'c-1',
	customerNumber: 'K-1',
	displayName: 'Getränke Muster GmbH',
	email: 'info@getraenke.example.org',
	invoiceEmail: 'rechnung@getraenke.example.org',
};

/**
 * What a search did besides its answer.
 *
 * @returns The partners it remembered, the failures it reported and the callbacks.
 */
function recorder(): {
	failures: string[];
	remembered: PartnerChoice[];
	onFailure: (failure: 'changed' | 'gone') => void;
	remember: (choice: PartnerChoice) => void;
} {
	const failures: string[] = [];
	const remembered: PartnerChoice[] = [];
	return {
		failures,
		onFailure: (failure) => {
			failures.push(failure);
		},
		remember: (choice) => {
			remembered.push(choice);
		},
		remembered,
	};
}

/**
 * A call the server answered with a redirect: its promise gives undefined.
 *
 * @returns Undefined.
 */
async function redirected(): Promise<undefined> {
	await Promise.resolve();
}

describe(searchPartners, () => {
	it('lists the partners found and remembers each for the confirmation', async () => {
		const seen = recorder();
		const call = Promise.resolve<SearchPartnersResult>({ ok: true, partners: [PARTNER] });

		await expect(searchPartners(call, seen.remember, seen.onFailure)).resolves.toStrictEqual({
			contacts: [toRecipientChoice(PARTNER)],
			ok: true,
		});
		expect(seen.remembered).toStrictEqual([PARTNER]);
		expect(seen.failures).toStrictEqual([]);
	});

	it('leaves everything alone after a redirect: the session ended', async () => {
		const seen = recorder();

		await expect(
			searchPartners(redirected(), seen.remember, seen.onFailure),
		).resolves.toBeUndefined();
		expect(seen.remembered).toStrictEqual([]);
		expect(seen.failures).toStrictEqual([]);
	});

	it('gives FAILED for a call that failed, for the picker to announce', async () => {
		const seen = recorder();
		const call = Promise.reject(new Error('Network down.'));

		await expect(searchPartners(call, seen.remember, seen.onFailure)).resolves.toBe(FAILED);
		expect(seen.failures).toStrictEqual([]);
	});

	it('hands a failure of the flow to the page and lists nobody', async () => {
		const seen = recorder();
		const call = Promise.resolve<SearchPartnersResult>({ failure: 'gone', ok: false });

		await expect(searchPartners(call, seen.remember, seen.onFailure)).resolves.toStrictEqual({
			ok: false,
		});
		expect(seen.failures).toStrictEqual(['gone']);
	});
});

describe(toRecipientChoice, () => {
	it('names the partner by its display name and the address its mail goes to', () => {
		expect(toRecipientChoice(PARTNER)).toStrictEqual({
			email: 'rechnung@getraenke.example.org',
			id: 'c-1',
			kind: 'partner',
			name: 'Getränke Muster GmbH',
		});
	});
});
