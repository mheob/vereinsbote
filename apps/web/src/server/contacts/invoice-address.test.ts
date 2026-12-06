import { describe, expect, it } from 'vite-plus/test';

import { invoiceAddressOf } from './invoice-address';

describe(invoiceAddressOf, () => {
	it('falls back to the e-mail without an invoice e-mail', () => {
		expect(invoiceAddressOf({ email: 'a@x.test', invoiceEmail: null })).toBe('a@x.test');
	});

	it('prefers the invoice e-mail, trimmed and lowercase', () => {
		expect(invoiceAddressOf({ email: 'a@x.test', invoiceEmail: ' Rechnung@X.test ' })).toBe(
			'rechnung@x.test',
		);
	});

	it('falls back to the e-mail for a blank invoice e-mail', () => {
		expect(invoiceAddressOf({ email: 'A@x.test', invoiceEmail: ' ' })).toBe('a@x.test');
	});

	it('is null without any address', () => {
		expect(invoiceAddressOf({ email: null, invoiceEmail: null })).toBeNull();
		expect(invoiceAddressOf({ email: '  ', invoiceEmail: null })).toBeNull();
	});
});
