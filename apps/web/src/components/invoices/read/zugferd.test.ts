import { describe, expect, it } from 'vite-plus/test';

import { MAX_INVOICE_XML_READ_BYTES } from '@/server/invoices/limits';

import { buildZugferdPdf, ciiInvoiceXml } from './testing';
import type { LoadingTaskLike } from './zugferd';
import { chooseXmlAttachment, EMBEDDED_XML_NAMES, embeddedInvoiceXml, xmlOfTask } from './zugferd';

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

	it.each([
		['a control character', ciiInvoiceXml({ buyerName: 'Muster\u0000GmbH' })],
		['a declared UTF-7', ciiInvoiceXml().replace('encoding="UTF-8"', 'encoding="UTF-7"')],
	])('cannot read an embedded file the server would refuse as XML: %s', async (_, xml) => {
		await expect(embeddedInvoiceXml(buildZugferdPdf(xml))).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});

	it('refuses an embedded XML above 1 MiB before decoding it', async () => {
		const xml = ciiInvoiceXml({ buyerName: 'x'.repeat(MAX_INVOICE_XML_READ_BYTES) });
		const pdf = buildZugferdPdf(xml, { compress: true });

		expect(pdf.byteLength).toBeLessThan(MAX_INVOICE_XML_READ_BYTES / 100);
		await expect(embeddedInvoiceXml(pdf)).resolves.toStrictEqual({ ok: false, reason: 'tooLarge' });
	});

	it('reads an embedded XML of exactly 1 MiB', async () => {
		const xml = ciiInvoiceXml();
		const padded = xml
			.replace('</rsm:CrossIndustryInvoice>', '')
			.padEnd(MAX_INVOICE_XML_READ_BYTES - '</rsm:CrossIndustryInvoice>'.length, ' ');
		const exact = `${padded}</rsm:CrossIndustryInvoice>`;
		const pdf = buildZugferdPdf(exact, { compress: true });

		expect(new TextEncoder().encode(exact).byteLength).toBe(MAX_INVOICE_XML_READ_BYTES);
		await expect(embeddedInvoiceXml(pdf)).resolves.toStrictEqual({ ok: true, xml: exact });
	});

	it('leaves the bytes it was given usable', async () => {
		const pdf = buildZugferdPdf(ciiInvoiceXml());
		const copy = new Uint8Array(pdf);
		await embeddedInvoiceXml(pdf);

		expect(pdf).toStrictEqual(copy);
	});
});

/**
 * A loading task of pdf.js whose document holds one embedded file.
 *
 * @param content The content of the file `factur-x.xml`.
 * @param destroy What destroying the task does.
 * @returns The task.
 */
function taskOf(content: Uint8Array, destroy: () => Promise<void>): LoadingTaskLike {
	const file = { description: '', filename: 'factur-x.xml', rawFilename: 'factur-x.xml' };
	return {
		destroy,
		promise: Promise.resolve({
			// oxlint-disable-next-line typescript/require-await -- the fake resolves immediately
			getAttachmentContent: async () => content,
			// oxlint-disable-next-line typescript/require-await -- the fake resolves immediately
			getAttachments: async () => new Map([['f', file]]),
		}),
	};
}

/**
 * A destruction that fails.
 *
 * @returns Never; it rejects.
 */
async function failingDestroy(): Promise<void> {
	await Promise.reject(new Error('destroy failed'));
}

describe(xmlOfTask, () => {
	const xml = ciiInvoiceXml();

	it('gives the XML although destroying the task fails', async () => {
		const task = taskOf(new TextEncoder().encode(xml), failingDestroy);

		await expect(xmlOfTask(task)).resolves.toStrictEqual({ ok: true, xml });
	});

	it('destroys the task also when the PDF cannot be read', async () => {
		let destroyed = 0;
		const task: LoadingTaskLike = {
			destroy: async () => {
				destroyed += 1;
				return failingDestroy();
			},
			promise: Promise.reject(new Error('broken')),
		};

		await expect(xmlOfTask(task)).resolves.toStrictEqual({ ok: false, reason: 'unreadable' });
		expect(destroyed).toBe(1);
	});

	it('refuses more than 1 MiB without decoding it', async () => {
		const task = taskOf(new Uint8Array(MAX_INVOICE_XML_READ_BYTES + 1), async () => {
			// Nothing to end.
		});

		await expect(xmlOfTask(task)).resolves.toStrictEqual({ ok: false, reason: 'tooLarge' });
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
