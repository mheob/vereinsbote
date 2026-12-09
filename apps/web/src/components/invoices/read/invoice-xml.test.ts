import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom';
import { describe, expect, it, vi } from 'vite-plus/test';

import { MAX_INVOICE_XML_READ_BYTES } from '@/server/invoices/limits';

import type { ReadInvoice, XmlParser } from './invoice-xml';
import { readInvoiceXml } from './invoice-xml';
import { ciiInvoiceXml, ublCreditNoteXml, ublInvoiceXml } from './testing';

/** xmldom as strict as the browser: an error stops the parse, as a `parsererror` would. */
const parser: XmlParser = new DOMParser({ onError: onErrorStopParsing });

/** Every value of a document, none of them the builders' presets. */
const VALUES = {
	buyerEmail: 'buch@firma.test',
	buyerId: 'K-100',
	buyerName: 'Muster Metallbau GmbH',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-04-11',
	number: 'RE-1',
	payable: '1234.56',
} as const;

/** What a document reads as when it has none of the values. */
const NOTHING: Omit<ReadInvoice, 'root'> = {
	buyerEmail: null,
	buyerId: null,
	buyerName: null,
	currency: null,
	date: null,
	dueDate: null,
	number: null,
	payable: null,
	typeCode: null,
};

const UBL_INVOICE_NAMESPACE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';

function invoiceOf(text: string): ReadInvoice {
	const read = readInvoiceXml(text, parser);
	if (!read.ok) throw new Error(`Not read: ${read.reason}`);
	return read.invoice;
}

/** An element around a filler, so that the text is XML of a chosen length. */
const WRAPPER = ['<a>', '</a>'] as const;
/** The bytes left for the filler in 1 MiB. */
const ROOM = MAX_INVOICE_XML_READ_BYTES - WRAPPER.join('').length;

/**
 * XML of a chosen length.
 *
 * @param character The filler.
 * @param count How often it comes.
 * @returns The text.
 */
function filled(character: string, count: number): string {
	return `${WRAPPER[0]}${character.repeat(count)}${WRAPPER[1]}`;
}

/**
 * Checked by the compiler: the browser's parser and its documents fit `XmlParser`.
 *
 * @param browser The browser's parser.
 * @returns The same parser.
 */
function fitsBrowserParser(browser: InstanceType<typeof globalThis.DOMParser>): XmlParser {
	return browser;
}

/**
 * A parser that records whether it was called.
 *
 * @returns The parser and its spy.
 */
function spiedParser(): { spy: ReturnType<typeof vi.fn>; spied: XmlParser } {
	const spy = vi.fn((text: string) => parser.parseFromString(text, 'application/xml'));
	return { spied: { parseFromString: spy }, spy };
}

describe(readInvoiceXml, () => {
	it('reads every value of a UBL invoice', () => {
		expect(readInvoiceXml(ublInvoiceXml({ ...VALUES, typeCode: '380' }), parser)).toStrictEqual({
			invoice: { ...VALUES, root: 'ublInvoice', typeCode: '380' },
			ok: true,
		});
	});

	it('reads a UBL credit note, its due date from the payment means', () => {
		expect(invoiceOf(ublCreditNoteXml({ ...VALUES, typeCode: '381' }))).toStrictEqual({
			...VALUES,
			root: 'ublCreditNote',
			typeCode: '381',
		});
	});

	it('takes the due date of a UBL invoice from the payment means when it has no own', () => {
		const xml = ublInvoiceXml({ dueDate: null }).replace(
			'<cac:PaymentMeans>',
			'<cac:PaymentMeans><cbc:PaymentDueDate>2027-05-02</cbc:PaymentDueDate>',
		);

		expect(invoiceOf(xml).dueDate).toBe('2027-05-02');
	});

	it('reads every value of a CII invoice', () => {
		expect(invoiceOf(ciiInvoiceXml({ ...VALUES, typeCode: '381' }))).toStrictEqual({
			...VALUES,
			root: 'cii',
			typeCode: '381',
		});
	});

	it('reads the issue date of a CII invoice, also after a byte order mark and white space', () => {
		const xml = ciiInvoiceXml({ date: '2027-03-12' });

		expect(xml).toContain('>20270312<');
		expect(invoiceOf(xml).date).toBe('2027-03-12');
		expect(invoiceOf(`\uFEFF \n\t${xml}`).date).toBe('2027-03-12');
	});

	it('reads the buyer and the seller apart', () => {
		const invoice = invoiceOf(ublInvoiceXml());

		expect([invoice.buyerId, invoice.buyerEmail]).toStrictEqual(['K-100', 'buch@firma.example']);

		const cii = invoiceOf(ciiInvoiceXml());

		expect([cii.buyerId, cii.buyerEmail]).toStrictEqual(['K-100', 'buch@firma.example']);
	});

	describe('the buyer’s e-mail', () => {
		it('takes the electronic address of the scheme EM before the contact’s e-mail', () => {
			const values = { buyerContactEmail: 'kontakt@firma.test', buyerEmail: 'buch@firma.test' };

			expect(invoiceOf(ublInvoiceXml(values)).buyerEmail).toBe('buch@firma.test');
			expect(invoiceOf(ciiInvoiceXml(values)).buyerEmail).toBe('buch@firma.test');
		});

		it('ignores an electronic address of another scheme and takes the contact’s e-mail', () => {
			const values = {
				buyerContactEmail: 'kontakt@firma.test',
				buyerEmail: '4000001000005',
				buyerEmailScheme: '0088',
			};

			expect(invoiceOf(ublInvoiceXml(values)).buyerEmail).toBe('kontakt@firma.test');
			expect(invoiceOf(ciiInvoiceXml(values)).buyerEmail).toBe('kontakt@firma.test');
		});

		it('is null when there is neither', () => {
			const values = { buyerEmail: '4000001000005', buyerEmailScheme: '0088' };

			expect(invoiceOf(ublInvoiceXml(values)).buyerEmail).toBeNull();
			expect(invoiceOf(ciiInvoiceXml(values)).buyerEmail).toBeNull();
		});
	});

	it('takes the global id of a CII buyer without an own id', () => {
		expect(
			invoiceOf(ciiInvoiceXml({ buyerGlobalId: '4000001000005', buyerId: null })).buyerId,
		).toBe('4000001000005');
		expect(invoiceOf(ciiInvoiceXml({ buyerGlobalId: '4000001000005' })).buyerId).toBe('K-100');
	});

	it('gives null for every missing value', () => {
		expect(invoiceOf(ublInvoiceXml(NOTHING))).toStrictEqual({ ...NOTHING, root: 'ublInvoice' });
		expect(invoiceOf(ublCreditNoteXml(NOTHING))).toStrictEqual({
			...NOTHING,
			root: 'ublCreditNote',
		});
		expect(invoiceOf(ciiInvoiceXml(NOTHING))).toStrictEqual({ ...NOTHING, root: 'cii' });
	});

	it('gives null for a date that does not exist', () => {
		expect(invoiceOf(ciiInvoiceXml({ date: '2027-13-99' })).date).toBeNull();
		expect(invoiceOf(ciiInvoiceXml({ dueDate: '2027-02-29' })).dueDate).toBeNull();
		expect(invoiceOf(ublInvoiceXml({ date: '2027-02-30' })).date).toBeNull();
		expect(invoiceOf(ublInvoiceXml({ date: '2028-02-29' })).date).toBe('2028-02-29');
	});

	it('reads a CII date without a format attribute as the format 102', () => {
		const withoutFormat = ciiInvoiceXml({ date: '2027-03-12' }).replaceAll(
			'udt:DateTimeString format="102"',
			'udt:DateTimeString',
		);

		expect(withoutFormat).not.toContain('format=');
		expect(invoiceOf(withoutFormat).date).toBe('2027-03-12');
	});

	it('gives null for a date written otherwise', () => {
		const otherFormat = ciiInvoiceXml({ date: '2027-03-12' }).replace(
			'format="102">20270312',
			'format="610">202703',
		);

		expect(invoiceOf(otherFormat).date).toBeNull();
		expect(invoiceOf(ublInvoiceXml({ date: '12.03.2027' })).date).toBeNull();
		expect(invoiceOf(ublInvoiceXml({ date: '2027-03-12+01:00' })).date).toBe('2027-03-12');
	});

	it('cleans the white space of a value', () => {
		const invoice = invoiceOf(
			ublInvoiceXml({ buyerName: '  Muster \n Metallbau\tGmbH ', number: '\n RE-7 \n' }),
		);

		expect([invoice.buyerName, invoice.number]).toStrictEqual(['Muster Metallbau GmbH', 'RE-7']);
	});

	it('reads the payable amount as a decimal with a point, also below zero', () => {
		expect(invoiceOf(ciiInvoiceXml({ payable: ' -50.00 ' })).payable).toBe('-50.00');
		expect(invoiceOf(ciiInvoiceXml({ payable: '+12.5' })).payable).toBe('12.5');
		expect(invoiceOf(ciiInvoiceXml({ payable: '100' })).payable).toBe('100');
		expect(invoiceOf(ciiInvoiceXml({ payable: '1.234,56' })).payable).toBeNull();
		expect(invoiceOf(ciiInvoiceXml({ payable: '1e3' })).payable).toBeNull();
	});

	it('refuses a document type declaration without parsing it', () => {
		const { spied, spy } = spiedParser();
		const entity = ublInvoiceXml({ number: 'NUMBER' })
			.replace('?>', '?>\n<!DOCTYPE Invoice [<!ENTITY x "RE-0815">]>')
			.replace('NUMBER', '&x;');

		expect(entity).toContain('<cbc:ID>&x;</cbc:ID>');
		expect(readInvoiceXml(entity, spied)).toStrictEqual({ ok: false, reason: 'doctype' });
		expect(readInvoiceXml(`<!doctype a>${ciiInvoiceXml()}`, spied)).toStrictEqual({
			ok: false,
			reason: 'doctype',
		});
		expect(spy).not.toHaveBeenCalled();
	});

	it('refuses more than 1 MiB of UTF-8 without parsing it', () => {
		const { spied, spy } = spiedParser();
		const oneByteMore = filled('x', ROOM + 1);
		// Fewer characters than bytes: „ä“ takes two bytes in UTF-8.
		const twoByteCharacters = filled('ä', Math.floor(ROOM / 2) + 1);

		expect(oneByteMore).toHaveLength(MAX_INVOICE_XML_READ_BYTES + 1);
		expect(readInvoiceXml(oneByteMore, spied)).toStrictEqual({ ok: false, reason: 'tooLarge' });
		expect(readInvoiceXml(twoByteCharacters, spied)).toStrictEqual({
			ok: false,
			reason: 'tooLarge',
		});
		expect(spy).not.toHaveBeenCalled();
	});

	it('parses exactly 1 MiB', () => {
		expect(readInvoiceXml(filled('x', ROOM), parser)).toStrictEqual({
			ok: false,
			reason: 'notInvoice',
		});
	});

	it('refuses a document that is no invoice', () => {
		expect(readInvoiceXml('<html/>', parser)).toStrictEqual({ ok: false, reason: 'notInvoice' });
		expect(readInvoiceXml('<Invoice xmlns="urn:example:other"/>', parser)).toStrictEqual({
			ok: false,
			reason: 'notInvoice',
		});
		expect(readInvoiceXml('<CrossIndustryInvoice/>', parser)).toStrictEqual({
			ok: false,
			reason: 'notInvoice',
		});
	});

	it('refuses a document that is not well-formed', () => {
		expect(readInvoiceXml('<Invoice', parser)).toStrictEqual({ ok: false, reason: 'unreadable' });
		expect(readInvoiceXml(ublInvoiceXml().slice(0, -20), parser)).toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
		expect(readInvoiceXml('%PDF-1.7', parser)).toStrictEqual({ ok: false, reason: 'unreadable' });
		expect(readInvoiceXml('', parser)).toStrictEqual({ ok: false, reason: 'unreadable' });
	});

	it('refuses a document with the parser error the browser puts in', () => {
		const withError = `<Invoice xmlns="${UBL_INVOICE_NAMESPACE}"><parsererror xmlns="http://www.w3.org/1999/xhtml">error on line 1</parsererror></Invoice>`;

		expect(readInvoiceXml(withError, parser)).toStrictEqual({ ok: false, reason: 'unreadable' });
	});

	it('takes the browser’s DOMParser through the narrow interface', () => {
		expect(fitsBrowserParser).toBeTypeOf('function');
	});
});
