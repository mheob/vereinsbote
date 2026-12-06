import { describe, expect, it } from 'vite-plus/test';

import { safeFileName, sniffAttachmentType } from './signature';
import { bytesOf } from './testing';

describe(sniffAttachmentType, () => {
	it.each([
		['%PDF-1.7 rest', 'application/pdf'],
		['\u00FF\u00D8\u00FF\u00E0 rest', 'image/jpeg'],
		['\u0089PNG\r\n\u001A\n rest', 'image/png'],
		['<html>', null],
		['%PDF', null],
		['', null],
		['GIF89a', null],
	])('sniffs %j as %s', (content, expected) => {
		expect(sniffAttachmentType(bytesOf(content))).toBe(expected);
	});
});

describe('sniffing XML', () => {
	const xml = { xml: true };
	const encoder = new TextEncoder();

	it.each([
		['<?xml version="1.0"?><Invoice/>'],
		['\uFEFF<?xml version="1.0"?><Invoice/>'],
		['\n  <?xml version="1.0"?><Invoice/>'],
		['<Invoice/>'],
	])('knows %j as XML', (content) => {
		expect(sniffAttachmentType(encoder.encode(content), xml)).toBe('application/xml');
	});

	it.each([['<!DOCTYPE x><x/>'], ['<?xml version="1.0"?><!doctype x [<!ENTITY a "b">]><x/>']])(
		'refuses %j for its document type',
		(content) => {
			expect(sniffAttachmentType(encoder.encode(content), xml)).toBeNull();
		},
	);

	it('refuses invalid UTF-8 and text that is no markup', () => {
		expect(sniffAttachmentType(Uint8Array.of(60, 97, 195, 40, 47, 62), xml)).toBeNull();
		expect(sniffAttachmentType(encoder.encode('hello'), xml)).toBeNull();
	});

	it.each([['<!DOCTYPE x><x/>'], ['<x/>']])(
		'refuses %j as UTF-16 without a byte order mark',
		(content) => {
			const units = [...bytesOf(content)];
			const little = Uint8Array.from(units.flatMap((unit) => [unit, 0]));
			const big = Uint8Array.from(units.flatMap((unit) => [0, unit]));

			expect(sniffAttachmentType(little, xml)).toBeNull();
			expect(sniffAttachmentType(big, xml)).toBeNull();
		},
	);

	it('knows no XML without the option, and PDF stays PDF', () => {
		expect(sniffAttachmentType(encoder.encode('<?xml version="1.0"?><Invoice/>'))).toBeNull();
		expect(sniffAttachmentType(bytesOf('%PDF-1.7 rest'), xml)).toBe('application/pdf');
	});

	it('names an XML file with .xml', () => {
		expect(safeFileName('rechnung.pdf', 'application/xml')).toBe('rechnung.xml');
		expect(safeFileName('rechnung', 'application/xml')).toBe('rechnung.xml');
	});
});

describe(safeFileName, () => {
	it('cleans file names', () => {
		expect(safeFileName('../Anmeldung "Süd".pdf', 'application/pdf')).toBe('Anmeldung Süd.pdf');
	});

	it('drops path parts of both kinds and control characters', () => {
		expect(safeFileName('C:\\Users\\x\\Plan\u0007 A.pdf', 'application/pdf')).toBe('Plan A.pdf');
		expect(safeFileName('a/b/c.pdf', 'application/pdf')).toBe('c.pdf');
	});

	it('makes the extension match the sniffed type', () => {
		expect(safeFileName('foto.pdf', 'image/png')).toBe('foto.png');
		expect(safeFileName('foto.JPEG', 'image/jpeg')).toBe('foto.jpg');
		expect(safeFileName('foto', 'image/jpeg')).toBe('foto.jpg');
		expect(safeFileName('Bericht.v2', 'application/pdf')).toBe('Bericht.v2.pdf');
	});

	it('falls back to a plain name and cuts long names', () => {
		expect(safeFileName('...', 'application/pdf')).toBe('Anhang.pdf');
		expect(safeFileName('', 'image/png')).toBe('Anhang.png');

		const long = safeFileName(`${'a'.repeat(300)}.pdf`, 'application/pdf');

		expect(long).toHaveLength(200);
		expect(long.endsWith('.pdf')).toBe(true);
	});
});
