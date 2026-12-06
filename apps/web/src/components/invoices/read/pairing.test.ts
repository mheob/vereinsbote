import { describe, expect, it } from 'vite-plus/test';

import type { DroppedFile } from './pairing';
import { pairFiles } from './pairing';

function pdf(name: string, id = name): DroppedFile {
	return { id, name, type: 'application/pdf' };
}

function xml(name: string, id = name): DroppedFile {
	return { id, name, type: 'application/xml' };
}

describe(pairFiles, () => {
	it('pairs a PDF and an XML of the same name, whatever its case, in the order they came', () => {
		const files = [pdf('a.pdf'), xml('A.XML'), pdf('b.pdf'), xml('c.xml')];

		expect(pairFiles(files)).toStrictEqual([
			{ pdf: files[0], xml: files[1] },
			{ pdf: files[2], xml: null },
			{ pdf: null, xml: files[3] },
		]);
	});

	it('pairs an XML that came first with a later PDF', () => {
		const files = [xml('RE-2027-0042.xml'), pdf('re-2027-0042.pdf')];

		expect(pairFiles(files)).toStrictEqual([{ pdf: files[1], xml: files[0] }]);
	});

	it('makes two invoices of two PDFs of the same name, and pairs an XML with the first', () => {
		const files = [pdf('a.pdf', '1'), pdf('a.pdf', '2'), xml('a.xml')];

		expect(pairFiles(files)).toStrictEqual([
			{ pdf: files[0], xml: files[2] },
			{ pdf: files[1], xml: null },
		]);
	});

	it('compares the whole name without its last extension', () => {
		const files = [pdf('rechnung.pdf'), xml('rechnung.pdf.xml'), pdf('beleg'), xml('beleg.xml')];

		expect(pairFiles(files)).toStrictEqual([
			{ pdf: files[0], xml: null },
			{ pdf: null, xml: files[1] },
			{ pdf: files[2], xml: files[3] },
		]);
	});

	it('pairs names that differ only in their Unicode normalization', () => {
		const files = [pdf('Rechnung-Mu\u0308ller.pdf'), xml('Rechnung-M\u00FCller.xml')];

		expect(pairFiles(files)).toStrictEqual([{ pdf: files[0], xml: files[1] }]);
	});

	it('makes nothing of nothing', () => {
		expect(pairFiles([])).toStrictEqual([]);
	});
});
