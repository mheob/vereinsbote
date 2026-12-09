import { describe, expect, it } from 'vite-plus/test';

import { BUILTIN_PLACEHOLDERS } from '@/mail/placeholders/registry';

import type { InvoiceValuesInput } from './limits';
import {
	formatInvoiceAmount,
	INVOICE_KEYS,
	invalidValueKeys,
	invoiceValues,
	SAMPLE_INVOICE,
} from './values';

/** The space that keeps a number and its currency on one line. */
const NBSP = '\u00A0';

const NONE: InvoiceValuesInput = {
	amount: null,
	currency: null,
	date: null,
	dueDate: null,
	note: '',
	number: 'RE-1',
};

describe(formatInvoiceAmount, () => {
	it('writes euros in German with the euro sign behind a no-break space', () => {
		expect(formatInvoiceAmount('1234.56', 'EUR')).toBe(`1.234,56${NBSP}€`);
		expect(formatInvoiceAmount('1234567.8', 'EUR')).toBe(`1.234.567,80${NBSP}€`);
	});

	it('writes another currency with its code and always two decimals', () => {
		expect(formatInvoiceAmount('0.5', 'USD')).toBe(`0,50${NBSP}USD`);
		expect(formatInvoiceAmount('12', 'CHF')).toBe(`12,00${NBSP}CHF`);
	});

	it('keeps the cents of the largest amount', () => {
		expect(formatInvoiceAmount('999999999999.99', 'EUR')).toBe(`999.999.999.999,99${NBSP}€`);
	});
});

describe(invoiceValues, () => {
	it('gives only the values that are set, and the note always', () => {
		const values = invoiceValues({ ...NONE, dueDate: '2027-03-26' });

		expect(values).toStrictEqual(
			new Map([
				['invoice.number', 'RE-1'],
				['invoice.dueDate', '26. März 2027'],
				['invoice.note', ''],
			]),
		);
	});

	it('formats the dates like the occasion date and the amount in its currency', () => {
		const values = invoiceValues({
			amount: '0.5',
			currency: 'USD',
			date: '2027-01-01',
			dueDate: '2027-12-31',
			note: 'Danke!',
			number: 'GS-7',
		});

		expect(Object.fromEntries(values)).toStrictEqual({
			'invoice.amount': `0,50${NBSP}USD`,
			'invoice.date': '1. Januar 2027',
			'invoice.dueDate': '31. Dezember 2027',
			'invoice.note': 'Danke!',
			'invoice.number': 'GS-7',
		});
	});

	it('takes the default currency for an amount without one', () => {
		expect(invoiceValues({ ...NONE, amount: '10' }).get('invoice.amount')).toBe(`10,00${NBSP}€`);
	});

	it('leaves out an empty number', () => {
		expect(invoiceValues({ ...NONE, number: '' }).has('invoice.number')).toBe(false);
	});

	it('gives the sample invoice of the editor every value', () => {
		expect(SAMPLE_INVOICE).toStrictEqual({
			amount: '1234.56',
			currency: 'EUR',
			date: '2027-03-12',
			dueDate: '2027-03-26',
			note: 'Vielen Dank für eure Unterstützung beim Sommerfest!',
			number: 'RE-2027-0042',
		});
		expect(Object.fromEntries(invoiceValues(SAMPLE_INVOICE))).toStrictEqual({
			'invoice.amount': `1.234,56${NBSP}€`,
			'invoice.date': '12. März 2027',
			'invoice.dueDate': '26. März 2027',
			'invoice.note': 'Vielen Dank für eure Unterstützung beim Sommerfest!',
			'invoice.number': 'RE-2027-0042',
		});
	});

	it('uses exactly the keys of the placeholder group invoice', () => {
		const registered = BUILTIN_PLACEHOLDERS.filter(({ group }) => group === 'invoice').map(
			({ key }) => key,
		);

		expect(new Set(Object.values(INVOICE_KEYS))).toStrictEqual(new Set(registered));
		expect(registered).toHaveLength(5);
	});
});

describe(invalidValueKeys, () => {
	it('accepts the sample invoice', () => {
		expect(invalidValueKeys(SAMPLE_INVOICE)).toStrictEqual([]);
	});

	it.each([
		['a NUL', '\u0000'],
		['a bell', '\u0007'],
		['a tab', '\t'],
		['a line break', '\n'],
		['a DEL', '\u007F'],
		['a C1 control', '\u0085'],
	])('refuses a number with %s', (_name, character) => {
		expect(invalidValueKeys({ ...SAMPLE_INVOICE, number: `RE-${character}1` })).toStrictEqual([
			INVOICE_KEYS.number,
		]);
	});

	it.each([
		['a NUL', '\u0000'],
		['a bell', '\u0007'],
		['a DEL', '\u007F'],
		['a C1 next line', '\u0085'],
		['a vertical tab', '\u000B'],
	])('refuses a note with %s', (_name, character) => {
		expect(invalidValueKeys({ ...SAMPLE_INVOICE, note: `Danke${character}!` })).toStrictEqual([
			INVOICE_KEYS.note,
		]);
	});

	it('keeps tabs and line breaks in the note', () => {
		expect(
			invalidValueKeys({ ...SAMPLE_INVOICE, note: 'Danke!\r\n\tBis bald\nEure Kasse' }),
		).toStrictEqual([]);
	});
});
