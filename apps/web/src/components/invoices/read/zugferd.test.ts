import { describe, expect, it } from 'vite-plus/test';

import { buildZugferdPdf, ciiInvoiceXml } from './testing';
import { chooseXmlAttachment, EMBEDDED_XML_NAMES, embeddedInvoiceXml } from './zugferd';

function attachment(name: string): { id: string; name: string } {
	return { id: `key-${name}`, name };
}

describe(embeddedInvoiceXml, () => {
	it('gives the XML embedded in a PDF', async () => {
		const xml = ciiInvoiceXml({ buyerName: 'Müller & Söhne KG' });

		await expect(embeddedInvoiceXml(buildZugferdPdf(xml))).resolves.toStrictEqual({
			ok: true,
			xml,
		});
	});

	it('gives the XML of a compressed stream', async () => {
		const xml = ciiInvoiceXml();
		const pdf = buildZugferdPdf(xml, { compress: true });

		expect(new TextDecoder('latin1').decode(pdf)).toContain('/FlateDecode');
		await expect(embeddedInvoiceXml(pdf)).resolves.toStrictEqual({ ok: true, xml });
	});

	it.each(['ZUGFeRD-invoice.xml', 'XRechnung.xml', 'beleg-2027.XML'])(
		'finds the embedded file %s',
		async (name) => {
			const xml = ciiInvoiceXml();
			const pdf = buildZugferdPdf(xml, { name });

			await expect(embeddedInvoiceXml(pdf)).resolves.toStrictEqual({ ok: true, xml });
		},
	);

	it('finds no XML in a PDF without an embedded file or with another one', async () => {
		const textFile = buildZugferdPdf(ciiInvoiceXml(), { name: 'notes.txt' });

		await expect(embeddedInvoiceXml(buildZugferdPdf(null))).resolves.toStrictEqual({
			ok: false,
			reason: 'noXml',
		});
		await expect(embeddedInvoiceXml(textFile)).resolves.toStrictEqual({
			ok: false,
			reason: 'noXml',
		});
	});

	it('cannot read a broken PDF or other bytes', async () => {
		const pdf = buildZugferdPdf(ciiInvoiceXml());
		const xml = new TextEncoder().encode(ciiInvoiceXml());

		await expect(embeddedInvoiceXml(pdf.slice(0, 200))).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
		await expect(embeddedInvoiceXml(xml)).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('cannot read an embedded file the server would refuse as XML', async () => {
		const withControl = buildZugferdPdf(ciiInvoiceXml({ buyerName: 'Muster\u0000GmbH' }));

		await expect(embeddedInvoiceXml(withControl)).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('leaves the bytes it was given usable', async () => {
		const pdf = buildZugferdPdf(ciiInvoiceXml());
		const copy = new Uint8Array(pdf);
		await embeddedInvoiceXml(pdf);

		expect(pdf).toStrictEqual(copy);
	});
});

describe(chooseXmlAttachment, () => {
	it('takes a known name first, in the order of the list and whatever its case', () => {
		const attachments = [
			attachment('readme.txt'),
			attachment('other.xml'),
			attachment('XRechnung.xml'),
			attachment('Factur-X.xml'),
		];

		expect(EMBEDDED_XML_NAMES).toStrictEqual([
			'factur-x.xml',
			'zugferd-invoice.xml',
			'xrechnung.xml',
		]);
		expect(chooseXmlAttachment(attachments)).toStrictEqual(attachment('Factur-X.xml'));
	});

	it('takes the first XML file when none has a known name', () => {
		const attachments = [attachment('a.txt'), attachment('b.XML'), attachment('c.xml')];

		expect(chooseXmlAttachment(attachments)).toStrictEqual(attachment('b.XML'));
	});

	it('takes nothing without an XML file', () => {
		expect(chooseXmlAttachment([attachment('a.txt')])).toBeNull();
		expect(chooseXmlAttachment([])).toBeNull();
	});
});
