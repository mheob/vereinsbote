import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom';
import { describe, expect, it } from 'vite-plus/test';

import { readDroppedFile } from './read-dropped-file';
import type { XmlParser } from './read/invoice-xml';
import { buildZugferdPdf, ciiInvoiceXml, ublInvoiceXml } from './read/testing';

/** xmldom as strict as the browser: an error stops the parse, as a `parsererror` would. */
const parser: XmlParser = new DOMParser({ onError: onErrorStopParsing });

describe(readDroppedFile, () => {
	it('reads an XML invoice through the lazily loaded reader', async () => {
		const bytes = new TextEncoder().encode(ublInvoiceXml({ number: 'RE-9' }));

		await expect(readDroppedFile(bytes, 'application/xml', parser)).resolves.toMatchObject({
			invoice: { number: 'RE-9' },
			ok: true,
			source: 'xml',
		});
	});

	it('reads the invoice embedded in a PDF', async () => {
		const bytes = buildZugferdPdf(ciiInvoiceXml({ number: 'RE-11' }));

		await expect(readDroppedFile(bytes, 'application/pdf', parser)).resolves.toMatchObject({
			invoice: { number: 'RE-11' },
			ok: true,
			source: 'embedded',
		});
	});

	it('says a PDF without an embedded invoice has none', async () => {
		await expect(
			readDroppedFile(buildZugferdPdf(null), 'application/pdf', parser),
		).resolves.toStrictEqual({ ok: false, reason: 'noXml' });
	});

	it('says a file is unreadable instead of failing when the runtime has no DOMParser', async () => {
		// The tests run without the browser's `DOMParser`: without a parser given, none can be made.
		const bytes = new TextEncoder().encode(ublInvoiceXml());

		await expect(readDroppedFile(bytes, 'application/xml')).resolves.toStrictEqual({
			ok: false,
			reason: 'unreadable',
		});
	});
});
