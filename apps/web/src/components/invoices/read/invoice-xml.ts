/*
 * Reads the values of an electronic invoice (EN 16931) in the browser: a UBL `Invoice` or
 * `CreditNote` or a CII `CrossIndustryInvoice` (XRechnung, and the XML of ZUGFeRD 2.x / Factur-X).
 * The parser comes in through a narrow interface: the browser's own `DOMParser` in the app, xmldom
 * in the unit tests. A text with a document type declaration never reaches the parser, so no
 * entity is ever expanded, nor does a text above 1 MiB of UTF-8. The values are suggestions the
 * user checks; the server trusts them no more than a value typed by hand.
 */
import { parseCalendarDate } from '@/server/contacts/calendar';
import { MAX_INVOICE_XML_READ_BYTES } from '@/server/invoices/limits';

/** Elements found by name: the browser's `HTMLCollection` and xmldom's `NodeList` both fit. */
type XmlElements = Iterable<XmlElementLike> & Readonly<{ length: number }>;

/** An element as the reader uses it; the browser's and xmldom's elements both fit. */
interface XmlElementLike {
	/** Compared by identity only, to tell a child from a deeper descendant. */
	readonly parentNode: unknown;
	readonly textContent: string | null;
	readonly getAttribute: (name: string) => string | null;
	readonly getElementsByTagNameNS: (namespace: string, localName: string) => XmlElements;
}

/** The root element, whose name tells the syntax of the document. */
interface XmlRootLike extends XmlElementLike {
	readonly namespaceURI: string | null;
	readonly localName: string | null;
}

/** A parsed document as the reader uses it. */
interface XmlDocumentLike {
	readonly documentElement: XmlRootLike | null;
	readonly getElementsByTagNameNS: (namespace: string, localName: string) => XmlElements;
}

/** Parses XML text: the browser's `DOMParser`, or xmldom's in the unit tests. */
interface XmlParser {
	readonly parseFromString: (text: string, type: 'application/xml') => XmlDocumentLike;
}

/** The values read from an invoice or a credit note; null for a value it does not have. */
interface ReadInvoice {
	/** The syntax: UBL `Invoice`, UBL `CreditNote` or CII `CrossIndustryInvoice`. */
	readonly root: 'ublInvoice' | 'ublCreditNote' | 'cii';
	/** BT-1. */
	readonly number: string | null;
	/** BT-2, `YYYY-MM-DD`. */
	readonly date: string | null;
	/** BT-9, `YYYY-MM-DD`. */
	readonly dueDate: string | null;
	/** BT-3, e.g. `380` or `381`. */
	readonly typeCode: string | null;
	/** BT-5, as written in the file. */
	readonly currency: string | null;
	/** BT-115 as a decimal with a point, e.g. `1234.56`; may be negative. */
	readonly payable: string | null;
	/** BT-44. */
	readonly buyerName: string | null;
	/** BT-46. */
	readonly buyerId: string | null;
	/** BT-49 of the scheme `EM`, else BT-58, as written in the file. */
	readonly buyerEmail: string | null;
}

/** Why a text was not read. */
type XmlReadFailure = 'doctype' | 'tooLarge' | 'unreadable' | 'notInvoice';

type XmlReading = { ok: true; invoice: ReadInvoice } | { ok: false; reason: XmlReadFailure };

/** The values that are text (all but the root). */
type Field = Exclude<keyof ReadInvoice, 'root'>;

/**
 * A path from the root element, e.g. `cac:LegalMonetaryTotal/cbc:PayableAmount`; with a `scheme`
 * only an end element of that `schemeID` counts.
 */
type Source = string | Readonly<{ path: string; scheme: string }>;

/** Where a syntax keeps the values, and how it writes its dates. */
interface Layout {
	readonly root: ReadInvoice['root'];
	readonly namespace: string;
	readonly localName: string;
	readonly dates: 'iso' | 'cii';
	/** The alternatives of each value: the first that leads to text gives it. */
	readonly sources: Readonly<Record<Field, readonly Source[]>>;
}

/** One step of a path: a child element by its namespace and local name. */
interface Step {
	readonly namespace: string;
	readonly localName: string;
}

/** The namespace of the CII root and its children. */
const CII_NAMESPACE = 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100';

/** The namespaces of the prefixes in the paths below (EN 16931: UBL 2.1 and CII D16B). */
const NAMESPACES: Readonly<Record<string, string>> = {
	cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
	cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
	ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
	rsm: CII_NAMESPACE,
	udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
};

/** The scheme of an e-mail address among the electronic addresses (BT-49, EAS code list). */
const EMAIL_SCHEME = 'EM';

const UBL_BUYER = 'cac:AccountingCustomerParty/cac:Party';
const CII_DOCUMENT = 'rsm:ExchangedDocument';
const CII_SETTLEMENT = 'rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeSettlement';
const CII_BUYER =
	'rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeAgreement/ram:BuyerTradeParty';

/**
 * The paths of a UBL document (Invoice and CreditNote differ in the name of the type code only).
 *
 * @param typeCode The element of BT-3.
 * @returns The sources of each value.
 */
function ublSources(typeCode: string): Readonly<Record<Field, readonly Source[]>> {
	return {
		buyerEmail: [
			{ path: `${UBL_BUYER}/cbc:EndpointID`, scheme: EMAIL_SCHEME },
			`${UBL_BUYER}/cac:Contact/cbc:ElectronicMail`,
		],
		buyerId: [`${UBL_BUYER}/cac:PartyIdentification/cbc:ID`],
		buyerName: [`${UBL_BUYER}/cac:PartyLegalEntity/cbc:RegistrationName`],
		currency: ['cbc:DocumentCurrencyCode'],
		date: ['cbc:IssueDate'],
		dueDate: ['cbc:DueDate', 'cac:PaymentMeans/cbc:PaymentDueDate'],
		number: ['cbc:ID'],
		payable: ['cac:LegalMonetaryTotal/cbc:PayableAmount'],
		typeCode: [typeCode],
	};
}

/** The syntaxes, told apart by the namespace and name of the root element. */
const LAYOUTS: readonly Layout[] = [
	{
		dates: 'iso',
		localName: 'Invoice',
		namespace: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
		root: 'ublInvoice',
		sources: ublSources('cbc:InvoiceTypeCode'),
	},
	{
		dates: 'iso',
		localName: 'CreditNote',
		namespace: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
		root: 'ublCreditNote',
		sources: ublSources('cbc:CreditNoteTypeCode'),
	},
	{
		dates: 'cii',
		localName: 'CrossIndustryInvoice',
		namespace: CII_NAMESPACE,
		root: 'cii',
		sources: {
			buyerEmail: [
				{ path: `${CII_BUYER}/ram:URIUniversalCommunication/ram:URIID`, scheme: EMAIL_SCHEME },
				`${CII_BUYER}/ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID`,
			],
			buyerId: [`${CII_BUYER}/ram:ID`, `${CII_BUYER}/ram:GlobalID`],
			buyerName: [`${CII_BUYER}/ram:Name`],
			currency: [`${CII_SETTLEMENT}/ram:InvoiceCurrencyCode`],
			date: [`${CII_DOCUMENT}/ram:IssueDateTime/udt:DateTimeString`],
			dueDate: [
				`${CII_SETTLEMENT}/ram:SpecifiedTradePaymentTerms/ram:DueDateDateTime/udt:DateTimeString`,
			],
			number: [`${CII_DOCUMENT}/ram:ID`],
			payable: [
				`${CII_SETTLEMENT}/ram:SpecifiedTradeSettlementHeaderMonetarySummation/ram:DuePayableAmount`,
			],
			typeCode: [`${CII_DOCUMENT}/ram:TypeCode`],
		},
	},
];

const DOCUMENT_TYPE = /<!doctype/iu;
/** A C0 control character but tab, CR and LF, as the server refuses them (`isXml`). */
// oxlint-disable-next-line no-control-regex -- the control characters are what is refused
const CONTROL = /[\u0000-\u0008\v\f\u000E-\u001F]/u;
/** An `xsd:date`, maybe with a time zone. */
const ISO_DATE = /^(?<day>\d{4}-\d{2}-\d{2})(?:Z|[+-]\d{2}:\d{2})?$/u;
/** A date of the format 102 of UNTDID 2379. */
const CII_DATE = /^(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})$/u;
const CII_DATE_FORMAT = '102';
/** A decimal with a point, maybe with a sign. */
const DECIMAL = /^[+-]?\d+(?:\.\d+)?$/u;

/**
 * Decodes bytes as UTF-8, never throwing.
 *
 * @param bytes The bytes.
 * @returns The text without a byte order mark, or null when the bytes are not valid UTF-8.
 */
function decodeUtf8(bytes: Uint8Array): string | null {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return null;
	}
}

/**
 * Decodes the bytes of an XML file the way the server accepts it on upload: valid UTF-8 (a byte
 * order mark is dropped) without a C0 control character but tab, CR and LF. So the browser never
 * reads values from a file the server refuses, e.g. UTF-16.
 *
 * @param bytes The file, or the file embedded in a PDF.
 * @returns The text, or null when the server would refuse the bytes.
 */
function decodeXmlBytes(bytes: Uint8Array): string | null {
	const text = decodeUtf8(bytes);
	return text === null || CONTROL.test(text) ? null : text;
}

/**
 * Turns a path into its steps.
 *
 * @param path Steps `prefix:localName`, separated by `/`.
 * @returns The steps.
 */
function stepsOf(path: string): Step[] {
	return path.split('/').map((step) => {
		const [prefix = '', localName = ''] = step.split(':');
		const namespace = NAMESPACES[prefix];
		if (namespace === undefined) throw new Error(`Unknown prefix in ${path}`);
		return { localName, namespace };
	});
}

/**
 * The text of an element with its white space cleaned.
 *
 * @param element The element.
 * @returns The text, or null when it is empty.
 */
function textOf(element: Readonly<XmlElementLike>): string | null {
	const text = (element.textContent ?? '').replaceAll(/\s+/gu, ' ').trim();
	return text === '' ? null : text;
}

/**
 * The child elements of an element with a name.
 *
 * @param element The parent.
 * @param step The name.
 * @returns The children in document order.
 */
function childrenOf(element: Readonly<XmlElementLike>, step: Step): XmlElementLike[] {
	return [...element.getElementsByTagNameNS(step.namespace, step.localName)].filter(
		(child) => child.parentNode === element,
	);
}

/**
 * Follows a path to the first end element with text (and the scheme, when one is asked for).
 *
 * @param element Where the rest of the path starts.
 * @param steps The rest of the path.
 * @param scheme The `schemeID` the end element needs, or null.
 * @returns The element, or null when the path leads to none.
 */
function follow(
	element: Readonly<XmlElementLike>,
	steps: readonly Step[],
	scheme: string | null,
): XmlElementLike | null {
	const [step, ...rest] = steps;
	if (step === undefined) {
		const fits = scheme === null || element.getAttribute('schemeID')?.trim() === scheme;
		return fits && textOf(element) !== null ? element : null;
	}
	for (const child of childrenOf(element, step)) {
		const found = follow(child, rest, scheme);
		if (found !== null) return found;
	}
	return null;
}

/**
 * The element of a value: the first of its alternatives that leads to text.
 *
 * @param root The root element.
 * @param sources The alternatives.
 * @returns The element, or null.
 */
function elementOf(
	root: Readonly<XmlElementLike>,
	sources: readonly Source[],
): XmlElementLike | null {
	for (const source of sources) {
		const { path, scheme } = typeof source === 'string' ? { path: source, scheme: null } : source;
		const found = follow(root, stepsOf(path), scheme);
		if (found !== null) return found;
	}
	return null;
}

/**
 * Reads a day of the format 102 (`YYYYMMDD`), the only one EN 16931 allows; an element without a
 * format counts as one.
 *
 * @param element The `udt:DateTimeString`.
 * @param text Its text.
 * @returns The day as `YYYY-MM-DD` (not checked), or null when it is written otherwise.
 */
function ciiDay(element: Readonly<XmlElementLike>, text: string): string | null {
	const format = element.getAttribute('format')?.trim() ?? CII_DATE_FORMAT;
	const parts = format === CII_DATE_FORMAT ? CII_DATE.exec(text)?.groups : undefined;
	return parts === undefined ? null : `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Reads a date: `YYYY-MM-DD` in UBL, `YYYYMMDD` of the format 102 in CII.
 *
 * @param element The element of the date.
 * @param dates How the syntax writes dates.
 * @returns The day as `YYYY-MM-DD`, or null when it is written otherwise or does not exist.
 */
function dateOf(element: Readonly<XmlElementLike> | null, dates: Layout['dates']): string | null {
	const text = element === null ? null : textOf(element);
	if (element === null || text === null) return null;
	const day = dates === 'iso' ? (ISO_DATE.exec(text)?.groups?.day ?? null) : ciiDay(element, text);
	if (day === null) return null;
	const parsed = parseCalendarDate(day);
	return parsed.ok ? parsed.value : null;
}

/**
 * Reads the payable amount.
 *
 * @param text The text of the element.
 * @returns The decimal with a point and without a `+`, or null when it is no such decimal.
 */
function decimalOf(text: string | null): string | null {
	if (text === null || !DECIMAL.test(text)) return null;
	return text.startsWith('+') ? text.slice(1) : text;
}

/**
 * Reads the values of a document.
 *
 * @param root The root element.
 * @param layout Its syntax.
 * @returns The values.
 */
function invoiceOf(root: Readonly<XmlElementLike>, layout: Readonly<Layout>): ReadInvoice {
	const element = (field: Field): XmlElementLike | null => elementOf(root, layout.sources[field]);
	const text = (field: Field): string | null => {
		const found = element(field);
		return found === null ? null : textOf(found);
	};
	return {
		buyerEmail: text('buyerEmail'),
		buyerId: text('buyerId'),
		buyerName: text('buyerName'),
		currency: text('currency'),
		date: dateOf(element('date'), layout.dates),
		dueDate: dateOf(element('dueDate'), layout.dates),
		number: text('number'),
		payable: decimalOf(text('payable')),
		root: layout.root,
		typeCode: text('typeCode'),
	};
}

/**
 * Parses a text, never throwing.
 *
 * @param text The text, without a document type declaration.
 * @param parser The parser.
 * @returns The document, or null when the parser threw (xmldom does on an error).
 */
function parse(text: string, parser: Readonly<XmlParser>): XmlDocumentLike | null {
	try {
		return parser.parseFromString(text, 'application/xml');
	} catch {
		return null;
	}
}

/**
 * The UTF-8 length of a text.
 *
 * @param text The text.
 * @returns Its bytes.
 */
function utf8Length(text: string): number {
	return new TextEncoder().encode(text).byteLength;
}

/**
 * Reads the values of an invoice or a credit note. Size and document type declaration are checked
 * on the text, before the parser sees it.
 *
 * @param text The XML text; a byte order mark and white space before it are allowed.
 * @param parser The parser: the browser's `DOMParser`.
 * @returns The values, or why the text was not read.
 */
function readInvoiceXml(text: string, parser: Readonly<XmlParser>): XmlReading {
	// A character takes at least one byte, so a longer text is too large without encoding it.
	if (text.length > MAX_INVOICE_XML_READ_BYTES || utf8Length(text) > MAX_INVOICE_XML_READ_BYTES) {
		return { ok: false, reason: 'tooLarge' };
	}
	if (DOCUMENT_TYPE.test(text)) return { ok: false, reason: 'doctype' };
	// `trimStart` drops a byte order mark too; the XML declaration must come first.
	const document = parse(text.trimStart(), parser);
	// The browser does not throw: it puts a `parsererror` element into the document.
	const failed =
		document === null || document.getElementsByTagNameNS('*', 'parsererror').length > 0;
	const root = failed ? null : document.documentElement;
	if (root === null) return { ok: false, reason: 'unreadable' };
	const layout = LAYOUTS.find(
		({ localName, namespace }) => root.namespaceURI === namespace && root.localName === localName,
	);
	if (layout === undefined) return { ok: false, reason: 'notInvoice' };
	return { invoice: invoiceOf(root, layout), ok: true };
}

export { decodeXmlBytes, readInvoiceXml };
export type {
	ReadInvoice,
	XmlDocumentLike,
	XmlElementLike,
	XmlElements,
	XmlParser,
	XmlReadFailure,
	XmlReading,
	XmlRootLike,
};
