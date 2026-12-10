/*
 * Invented invoices for the unit tests and the E2E tests, never imported by the app: XRechnung in
 * UBL (invoice and credit note) and CII, and a ZUGFeRD/Factur-X PDF with an embedded XML, written as
 * text with a computed cross-reference table. No binary fixtures.
 */
import { zlibSync } from 'fflate';

import type { ReadInvoice } from './invoice-xml';

/**
 * The values of a document; a missing value gets an invented preset, null leaves the element out.
 * The last three shape the buyer's addresses beyond `ReadInvoice`.
 */
type XmlValues = Partial<Omit<ReadInvoice, 'root'>> &
	Readonly<{
		/** The `schemeID` of the buyer's electronic address (BT-49), which holds `buyerEmail`; `EM` unless given. */
		buyerEmailScheme?: string;
		/** The e-mail of the buyer's contact (BT-58); none unless given. */
		buyerContactEmail?: string | null;
		/** The buyer's global id (CII, the alternative of BT-46); none unless given. */
		buyerGlobalId?: string | null;
	}>;

/** The values of a document with every preset filled in. */
type Resolved = Readonly<
	Record<Exclude<keyof ReadInvoice, 'root'> | 'buyerContactEmail' | 'buyerGlobalId', string | null>
> &
	Readonly<{ buyerEmailScheme: string }>;

const PRESETS = {
	buyerContactEmail: null,
	buyerEmail: 'buch@firma.example',
	buyerEmailScheme: 'EM',
	buyerGlobalId: null,
	buyerId: 'K-100',
	buyerName: 'Beispiel Bau GmbH',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-03-26',
	number: 'RE-2027-0042',
	payable: '1234.56',
} as const;

/** The seller, with an id and addresses of its own that the reader must not take for the buyer's. */
const SELLER = {
	email: 'kasse@verein.example',
	id: 'V-1',
	name: 'Sportverein Beispielstadt e. V.',
} as const;

const UBL_NAMESPACES =
	'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"';
const CII_NAMESPACES =
	'xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"';
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

function escapeXml(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

/**
 * An element with text, or nothing for null.
 *
 * @param tag The qualified name, maybe with attributes after a space.
 * @param value The text.
 * @returns The element.
 */
function element(tag: string, value: string | null): string {
	if (value === null) return '';
	const [name] = tag.split(' ');
	return `<${tag}>${escapeXml(value)}</${name}>`;
}

function resolve(values: Readonly<XmlValues>, typeCode: string): Resolved {
	return { ...PRESETS, typeCode, ...values };
}

/**
 * A UBL invoice or credit note. A credit note has no `cbc:DueDate`: its due date is in the payment
 * means.
 *
 * @param root `Invoice` or `CreditNote`.
 * @param values The values.
 * @returns The XML.
 */
function ublXml(root: 'CreditNote' | 'Invoice', values: Resolved): string {
	const party = 'cac:AccountingCustomerParty';
	const currencyId = `currencyID="${escapeXml(values.currency ?? 'EUR')}"`;
	const dueDate = values.dueDate;
	return [
		XML_DECLARATION,
		`<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" ${UBL_NAMESPACES}>`,
		'<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>',
		element('cbc:ID', values.number),
		element('cbc:IssueDate', values.date),
		root === 'Invoice' ? element('cbc:DueDate', dueDate) : '',
		element(`cbc:${root}TypeCode`, values.typeCode),
		element('cbc:DocumentCurrencyCode', values.currency),
		'<cac:OrderReference><cbc:ID>B-77</cbc:ID></cac:OrderReference>',
		'<cac:AccountingSupplierParty><cac:Party>',
		element('cbc:EndpointID schemeID="EM"', SELLER.email),
		`<cac:PartyIdentification>${element('cbc:ID', SELLER.id)}</cac:PartyIdentification>`,
		`<cac:PartyLegalEntity>${element('cbc:RegistrationName', SELLER.name)}</cac:PartyLegalEntity>`,
		`<cac:Contact>${element('cbc:ElectronicMail', SELLER.email)}</cac:Contact>`,
		'</cac:Party></cac:AccountingSupplierParty>',
		`<${party}><cac:Party>`,
		element(`cbc:EndpointID schemeID="${escapeXml(values.buyerEmailScheme)}"`, values.buyerEmail),
		`<cac:PartyIdentification>${element('cbc:ID', values.buyerId)}</cac:PartyIdentification>`,
		`<cac:PartyLegalEntity>${element('cbc:RegistrationName', values.buyerName)}</cac:PartyLegalEntity>`,
		`<cac:Contact>${element('cbc:ElectronicMail', values.buyerContactEmail)}</cac:Contact>`,
		`</cac:Party></${party}>`,
		'<cac:PaymentMeans>',
		'<cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>',
		root === 'CreditNote' ? element('cbc:PaymentDueDate', dueDate) : '',
		'</cac:PaymentMeans>',
		'<cac:LegalMonetaryTotal>',
		element(`cbc:TaxExclusiveAmount ${currencyId}`, '999.99'),
		element(`cbc:PayableAmount ${currencyId}`, values.payable),
		'</cac:LegalMonetaryTotal>',
		`</${root}>`,
	].join('\n');
}

/**
 * A UBL invoice (XRechnung), type code `380` unless given.
 *
 * @param values The values; invented presets for those not given.
 * @returns The XML.
 */
function ublInvoiceXml(values: Readonly<XmlValues> = {}): string {
	return ublXml('Invoice', resolve(values, '380'));
}

/**
 * A UBL credit note (XRechnung), type code `381` unless given.
 *
 * @param values The values; invented presets for those not given.
 * @returns The XML.
 */
function ublCreditNoteXml(values: Readonly<XmlValues> = {}): string {
	return ublXml('CreditNote', resolve(values, '381'));
}

/**
 * A date of the format 102.
 *
 * @param tag The element around it.
 * @param day `YYYY-MM-DD` (written as given, also when it does not exist), or null.
 * @returns The elements.
 */
function ciiDate(tag: string, day: string | null): string {
	if (day === null) return '';
	const string = element('udt:DateTimeString format="102"', day.replaceAll('-', ''));
	return `<${tag}>${string}</${tag}>`;
}

/**
 * A CII invoice (XRechnung, or the XML of ZUGFeRD 2.x / Factur-X), type code `380` unless given.
 *
 * @param values The values; invented presets for those not given.
 * @returns The XML.
 */
function ciiInvoiceXml(values: Readonly<XmlValues> = {}): string {
	const resolved = resolve(values, '380');
	const buyerUriTag = `ram:URIID schemeID="${escapeXml(resolved.buyerEmailScheme)}"`;
	return [
		XML_DECLARATION,
		`<rsm:CrossIndustryInvoice ${CII_NAMESPACES}>`,
		'<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>',
		'<rsm:ExchangedDocument>',
		element('ram:ID', resolved.number),
		element('ram:TypeCode', resolved.typeCode),
		ciiDate('ram:IssueDateTime', resolved.date),
		'</rsm:ExchangedDocument>',
		'<rsm:SupplyChainTradeTransaction>',
		'<ram:ApplicableHeaderTradeAgreement>',
		'<ram:SellerTradeParty>',
		element('ram:ID', SELLER.id),
		element('ram:Name', SELLER.name),
		`<ram:DefinedTradeContact><ram:EmailURIUniversalCommunication>${element('ram:URIID', SELLER.email)}</ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>`,
		`<ram:URIUniversalCommunication>${element('ram:URIID schemeID="EM"', SELLER.email)}</ram:URIUniversalCommunication>`,
		'</ram:SellerTradeParty>',
		'<ram:BuyerTradeParty>',
		element('ram:ID', resolved.buyerId),
		element('ram:GlobalID schemeID="0088"', resolved.buyerGlobalId),
		element('ram:Name', resolved.buyerName),
		`<ram:DefinedTradeContact><ram:EmailURIUniversalCommunication>${element('ram:URIID', resolved.buyerContactEmail)}</ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>`,
		`<ram:URIUniversalCommunication>${element(buyerUriTag, resolved.buyerEmail)}</ram:URIUniversalCommunication>`,
		'</ram:BuyerTradeParty>',
		'</ram:ApplicableHeaderTradeAgreement>',
		'<ram:ApplicableHeaderTradeDelivery/>',
		'<ram:ApplicableHeaderTradeSettlement>',
		element('ram:InvoiceCurrencyCode', resolved.currency),
		'<ram:SpecifiedTradePaymentTerms>',
		element('ram:Description', 'Zahlbar ohne Abzug'),
		ciiDate('ram:DueDateDateTime', resolved.dueDate),
		'</ram:SpecifiedTradePaymentTerms>',
		'<ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
		element('ram:GrandTotalAmount', '999.99'),
		element('ram:DuePayableAmount', resolved.payable),
		'</ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
		'</ram:ApplicableHeaderTradeSettlement>',
		'</rsm:SupplyChainTradeTransaction>',
		'</rsm:CrossIndustryInvoice>',
	].join('\n');
}

/** A part of a PDF object: PDF syntax as text (ASCII but the header), or the bytes of a stream. */
type PdfPart = string | Uint8Array;

/** A comment of characters above 127 after the version marks the file as binary. */
const PDF_HEADER = '%PDF-1.7\n%\u00E2\u00E3\u00CF\u00D3\n';
/** The width of a byte offset in the cross-reference table. */
const OFFSET_DIGITS = 10;

/**
 * Encodes PDF syntax: one byte per character.
 *
 * @param text Characters up to U+00FF.
 * @returns The bytes.
 */
function latin1(text: string): Uint8Array {
	return Uint8Array.from(text, (character) => character.codePointAt(0) ?? 0);
}

/**
 * Joins byte arrays.
 *
 * @param chunks The arrays.
 * @returns One array.
 */
function concat(chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
	const joined = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
	let at = 0;
	for (const chunk of chunks) {
		joined.set(chunk, at);
		at += chunk.length;
	}
	return joined;
}

/**
 * A PDF literal string.
 *
 * @param text ASCII text.
 * @returns The string with its delimiters; a backslash goes before `\`, `(` and `)` (`$&` is the match).
 */
function pdfString(text: string): string {
	const escaped = text.replaceAll(/[\\()]/gu, String.raw`\$&`);
	return `(${escaped})`;
}

/**
 * An entry of the cross-reference table: exactly 20 bytes.
 *
 * @param offset The byte offset of the object.
 * @param generation The generation, five digits.
 * @param kind `n` for an object in use, `f` for the free head of the list.
 * @returns The entry.
 */
function xrefEntry(offset: number, generation: string, kind: 'f' | 'n'): string {
	return `${String(offset).padStart(OFFSET_DIGITS, '0')} ${generation} ${kind} \n`;
}

/**
 * Writes a PDF: the header, the objects numbered from 1 (the catalog), the cross-reference table
 * with their byte offsets and the trailer.
 *
 * @param objects The parts of each object.
 * @returns The PDF.
 */
function writePdf(objects: readonly (readonly PdfPart[])[]): Uint8Array<ArrayBuffer> {
	const header = latin1(PDF_HEADER);
	const bodies = objects.map((parts, index) =>
		concat([
			latin1(`${index + 1} 0 obj\n`),
			...parts.map((part) => (typeof part === 'string' ? latin1(part) : part)),
			latin1('\nendobj\n'),
		]),
	);
	const offsets: number[] = [];
	let offset = header.length;
	for (const body of bodies) {
		offsets.push(offset);
		offset += body.length;
	}
	const size = objects.length + 1;
	const table = [
		`xref\n0 ${size}\n`,
		xrefEntry(0, '65535', 'f'),
		...offsets.map((at) => xrefEntry(at, '00000', 'n')),
		`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`,
	];
	return concat([header, ...bodies, latin1(table.join(''))]);
}

/**
 * The objects of the PDF: catalog, page tree and page; with an XML also its file specification
 * and its stream.
 *
 * @param xml The embedded XML, or null.
 * @param compress Whether the stream is compressed.
 * @param name The name of the embedded file.
 * @returns The parts of each object.
 */
function pdfObjects(xml: string | null, compress: boolean, name: string): PdfPart[][] {
	const pages = [
		['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
		['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>'],
	];
	if (xml === null) return [['<< /Type /Catalog /Pages 2 0 R >>'], ...pages];
	const embedded = new TextEncoder().encode(xml);
	// oxlint-disable-next-line node/no-sync -- fflate, not fs
	const stream = compress ? zlibSync(embedded) : embedded;
	const filter = compress ? ' /Filter /FlateDecode' : '';
	return [
		[
			`<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [${pdfString(name)} 4 0 R] >> >> /AF [4 0 R] >>`,
		],
		...pages,
		[
			`<< /Type /Filespec /F ${pdfString(name)} /UF ${pdfString(name)} /Desc (Factur-X Invoice) /AFRelationship /Alternative /EF << /F 5 0 R /UF 5 0 R >> >>`,
		],
		[
			`<< /Type /EmbeddedFile /Subtype /text#2Fxml /Params << /Size ${embedded.length} >> /Length ${stream.length}${filter} >>\nstream\n`,
			stream,
			'\nendstream',
		],
	];
}

/**
 * A minimal PDF 1.7 with one empty page and, like ZUGFeRD/Factur-X, an embedded XML: named in the
 * catalog's `/Names /EmbeddedFiles` and in its `/AF`. The cross-reference table carries the byte
 * offsets of the objects.
 *
 * @param xml The embedded XML (UTF-8), or null for a PDF without an embedded file.
 * @param options How to embed it.
 * @param options.compress Whether the stream is compressed (`/FlateDecode`).
 * @param options.name The name of the embedded file, ASCII; `factur-x.xml` unless given.
 * @returns The PDF.
 */
function buildZugferdPdf(
	xml: string | null,
	options: Readonly<{ compress?: boolean; name?: string }> = {},
): Uint8Array<ArrayBuffer> {
	const { compress = false, name = 'factur-x.xml' } = options;
	return writePdf(pdfObjects(xml, compress, name));
}

export { buildZugferdPdf, ciiInvoiceXml, ublCreditNoteXml, ublInvoiceXml };
export type { XmlValues };
