import { describe, expect, it } from 'vite-plus/test';

import type { InvoiceValuesInput } from '@/server/invoices/limits';

import { itemValues } from './invoice-draft';
import { valuesRefusal } from './invoice-test-mail';

const VALID: InvoiceValuesInput = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-03-26',
	note: 'Danke',
	number: 'RE-1',
};

/**
 * The values as the page sends them, with a number padded by blanks.
 *
 * @param length The number's length without the blanks.
 * @returns The values after `itemValues`.
 */
const padded = (length: number): InvoiceValuesInput =>
	itemValues({ ...VALID, number: `  ${'A'.repeat(length)}  ` });

describe(valuesRefusal, () => {
	it('gives nothing for valid values', () => {
		expect(valuesRefusal(VALID)).toBeNull();
	});

	it('refuses as the server does, naming the invalid keys', () => {
		expect(valuesRefusal({ ...VALID, amount: '1,5', number: '' })).toStrictEqual({
			failure: 'refused',
			keys: ['invoice.number', 'invoice.amount'],
			ok: false,
			reason: 'values',
		});
	});

	it('covers what the request bounds let through to a generic failure', () => {
		const tooLong = { ...VALID, amount: '1'.repeat(16), currency: 'EURO', date: '2027-03-123' };

		expect(valuesRefusal(tooLong)?.keys).toStrictEqual([
			'invoice.date',
			'invoice.amount',
			'invoice.currency',
		]);
		expect(valuesRefusal({ ...VALID, note: 'x'.repeat(1001) })?.keys).toStrictEqual([
			'invoice.note',
		]);
	});

	it('checks the number as sent, trimmed', () => {
		expect(valuesRefusal(padded(100))).toBeNull();
		expect(valuesRefusal(padded(101))?.keys).toStrictEqual(['invoice.number']);
	});
});
