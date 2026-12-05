import { describe, expect, it } from 'vite-plus/test';

import {
	DEFAULT_CURRENCY,
	DOCUMENT_TYPES,
	INVOICE_MAX_FREE_BYTES,
	INVOICE_MAX_FREE_FILES,
	isAmount,
	isCurrency,
	MAX_INVOICE_NOTE_LENGTH,
	MAX_INVOICE_NUMBER_LENGTH,
	MAX_INVOICE_XML_READ_BYTES,
	MAX_INVOICES_PER_RUN,
} from './limits';

describe('the invoice limits', () => {
	it('has the document types and the numbers of the design', () => {
		expect(DOCUMENT_TYPES).toStrictEqual(['invoice', 'creditNote']);
		expect([
			MAX_INVOICES_PER_RUN,
			MAX_INVOICE_NUMBER_LENGTH,
			MAX_INVOICE_NOTE_LENGTH,
			MAX_INVOICE_XML_READ_BYTES,
			INVOICE_MAX_FREE_FILES,
			INVOICE_MAX_FREE_BYTES,
		]).toStrictEqual([10, 100, 1000, 1_048_576, 20, 40 * 1024 * 1024]);
		expect(DEFAULT_CURRENCY).toBe('EUR');
	});
});

describe(isAmount, () => {
	it.each(['0.01', '1', '1.5', '1234.56', '999999999999.99'])('takes %s', (text) => {
		expect(isAmount(text)).toBe(true);
	});

	it.each(['0', '0.00', '-1', '1,5', '1.234', '1e3', '', ' 1', '1.', '.5', '1000000000000'])(
		'refuses %j',
		(text) => {
			expect(isAmount(text)).toBe(false);
		},
	);
});

describe(isCurrency, () => {
	it.each(['EUR', 'USD', 'CHF'])('takes %s', (text) => {
		expect(isCurrency(text)).toBe(true);
	});

	it.each(['eur', 'EU', 'EURO', '€', '', 'E1R'])('refuses %j', (text) => {
		expect(isCurrency(text)).toBe(false);
	});
});
