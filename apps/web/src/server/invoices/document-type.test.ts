import { describe, expect, it } from 'vite-plus/test';

import { documentKindOf, fitsDocumentType, unsignedAmount } from './document-type';

describe(documentKindOf, () => {
	it('takes a UBL credit note as a credit note', () => {
		expect(documentKindOf({ payable: '50.00', root: 'ublCreditNote', typeCode: '381' })).toBe(
			'creditNote',
		);
		expect(documentKindOf({ payable: null, root: 'ublCreditNote', typeCode: null })).toBe(
			'creditNote',
		);
	});

	it('takes a CII document with the type code 381 as a credit note', () => {
		expect(documentKindOf({ payable: '50.00', root: 'cii', typeCode: '381' })).toBe('creditNote');
	});

	it('takes a document with a payable amount below zero as a credit note', () => {
		expect(documentKindOf({ payable: '-50.00', root: 'cii', typeCode: '380' })).toBe('creditNote');
		expect(documentKindOf({ payable: '-0.01', root: 'ublInvoice', typeCode: '380' })).toBe(
			'creditNote',
		);
	});

	it('takes every other document as an invoice', () => {
		expect(documentKindOf({ payable: '50.00', root: 'cii', typeCode: '380' })).toBe('invoice');
		expect(documentKindOf({ payable: '50.00', root: 'ublInvoice', typeCode: '380' })).toBe(
			'invoice',
		);
		expect(documentKindOf({ payable: null, root: 'cii', typeCode: null })).toBe('invoice');
		expect(documentKindOf({ payable: '-0.00', root: 'cii', typeCode: '380' })).toBe('invoice');
		expect(documentKindOf({ payable: '0', root: 'ublInvoice', typeCode: '380' })).toBe('invoice');
	});
});

describe(fitsDocumentType, () => {
	it('lets only a document of the occasion’s type through', () => {
		expect(fitsDocumentType('invoice', 'invoice')).toBe(true);
		expect(fitsDocumentType('creditNote', 'creditNote')).toBe(true);
		expect(fitsDocumentType('invoice', 'creditNote')).toBe(false);
		expect(fitsDocumentType('creditNote', 'invoice')).toBe(false);
	});
});

describe(unsignedAmount, () => {
	it('drops the sign of an amount', () => {
		expect(unsignedAmount('-50.00')).toBe('50.00');
		expect(unsignedAmount('-12.5')).toBe('12.5');
		expect(unsignedAmount('1234.56')).toBe('1234.56');
	});
});
