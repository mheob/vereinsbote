import { describe, expect, it } from 'vite-plus/test';

import { de } from '@/i18n/de';
import { en } from '@/i18n/en';
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import { MAX_INVOICE_NUMBER_LENGTH } from '@/server/invoices/limits';

import { valueFieldErrors } from './value-field-errors';

const VALUES: InvoiceValuesInput = {
	amount: '50.00',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-03-26',
	note: '',
	number: 'RE-2027-0001',
};

const NONE = { date: false, dueDate: false, number: false };

describe(valueFieldErrors, () => {
	it('shows no error for valid values', () => {
		expect(valueFieldErrors(VALUES)).toStrictEqual(NONE);
	});

	it('shows no error for an empty field: the invoice says what is missing', () => {
		expect(valueFieldErrors({ ...VALUES, date: null, dueDate: null, number: '' })).toStrictEqual(
			NONE,
		);
	});

	it.each(['   ', 'R'.repeat(MAX_INVOICE_NUMBER_LENGTH + 1), 'RE-\u00001'])(
		'shows the error of the number %j at its field',
		(number) => {
			expect(valueFieldErrors({ ...VALUES, number })).toStrictEqual({ ...NONE, number: true });
		},
	);

	it('shows the error of a date the file gave that is no day at its field', () => {
		expect(valueFieldErrors({ ...VALUES, date: '2027-02-30' })).toStrictEqual({
			...NONE,
			date: true,
		});
		expect(valueFieldErrors({ ...VALUES, dueDate: '26.03.2027' })).toStrictEqual({
			...NONE,
			dueDate: true,
		});
	});

	it('has a text for each error in both languages', () => {
		expect(de['invoices.numberInvalid']).toBe(
			'Trage eine Belegnummer mit höchstens 100 Zeichen und ohne Steuerzeichen ein.',
		);
		expect(en['invoices.numberInvalid']).toBe(
			'Enter a document number of at most 100 characters and no control characters.',
		);
		expect(de['invoices.dateInvalid']).toBe(
			'Diesen Tag aus der Datei gibt es nicht. Trage das Datum von Hand ein.',
		);
		expect(en['invoices.dateInvalid']).toBe(
			'This day from the file does not exist. Enter the date by hand.',
		);
	});
});
