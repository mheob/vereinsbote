import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { SheetData } from 'write-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';

import { MAX_COLUMNS, MAX_HEADER_LENGTH } from '@/server/contacts/import/mapping';

import { decodeCsvBytes, normalizeCell, readSheetFile, toSheet } from './read-sheet';

/** What read-excel-file was given, through the passthrough below. */
const workbookInputs = vi.hoisted((): unknown[] => []);

vi.mock(import('read-excel-file/universal'), async (importOriginal) => {
	const actual = await importOriginal();
	// A proxy keeps the type: a wrapper function cannot implement the library's overloads.
	const readXlsxFile = new Proxy(actual.default, {
		apply(target, thisArgument, argumentsList: readonly unknown[]): unknown {
			workbookInputs.push(argumentsList[0]);
			return Reflect.apply(target, thisArgument, argumentsList);
		},
	});
	return { ...actual, default: readXlsxFile };
});

/** What fflate's `unzipSync` was given, through the passthrough below (also from the helpers). */
const unzipInputs = vi.hoisted((): unknown[] => []);

vi.mock(import('fflate'), async (importOriginal) => {
	const actual = await importOriginal();
	const recordingUnzipSync: typeof actual.unzipSync = (data, options) => {
		unzipInputs.push(data);
		// oxlint-disable-next-line node/no-sync -- fflate, not fs
		return actual.unzipSync(data, options);
	};
	return { ...actual, unzipSync: recordingUnzipSync };
});

const MAY_17_1980 = new Date(Date.UTC(1980, 4, 17));

function utf8(text: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(text);
}

function latin1(text: string): Uint8Array<ArrayBuffer> {
	return Uint8Array.from(Buffer.from(text, 'latin1'));
}

function csv(text: string | Uint8Array<ArrayBuffer>, name = 'export.csv'): File {
	return new File([text], name);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- write-excel-file takes its own mutable sheet data
async function xlsx(data: SheetData, name = 'export.xlsx'): Promise<File> {
	return new File([Uint8Array.from(await writeXlsxFile(data).toBuffer())], name);
}

/**
 * A CSV file with only a header row `S1;S2;…`.
 *
 * @param count The number of columns.
 * @returns The file.
 */
function headerOnlyCsv(count: number): File {
	return csv(`${Array.from({ length: count }, (_, index) => `S${index + 1}`).join(';')}\r\n`);
}

/**
 * Runs code with the process in another time zone and restores the zone afterwards.
 *
 * @param timeZone An IANA time zone.
 * @param run The code.
 * @returns What the code returns.
 */
function inTimeZone<T>(timeZone: string, run: () => T): T {
	// oxlint-disable-next-line node/no-process-env -- the test moves the process to another time zone
	const original = process.env.TZ;
	try {
		// oxlint-disable-next-line node/no-process-env -- see above
		process.env.TZ = timeZone;
		return run();
	} finally {
		// oxlint-disable-next-line node/no-process-env -- see above
		if (original === undefined) delete process.env.TZ;
		// oxlint-disable-next-line node/no-process-env -- see above
		else process.env.TZ = original;
	}
}

/**
 * The compression methods of the entries of a ZIP archive (0 stored, 8 deflated).
 *
 * @param zip The archive.
 * @returns One method per entry.
 */
function compressionMethods(zip: unknown): number[] {
	if (!(zip instanceof Uint8Array)) throw new TypeError('Not the bytes of an archive.');
	const methods: number[] = [];
	// oxlint-disable-next-line node/no-sync -- fflate, not fs; reads only the entry headers
	unzipSync(zip, {
		filter: (entry) => {
			methods.push(entry.compression);
			return false;
		},
	});
	return methods;
}

/**
 * An archive of 98 bytes without a file whose ZIP64 end record claims some entries (Snyk
 * SNYK-JS-FFLATE-23401432: fflate's `unzipSync` loops over every claimed entry).
 *
 * @param entries The number of entries it claims.
 * @returns The archive as an `.xlsx` file.
 */
function zip64Workbook(entries: number): File {
	const bytes = new Uint8Array(98);
	const view = new DataView(bytes.buffer);
	bytes.set(strToU8('PK\u0006\u0006'), 0);
	view.setUint32(32, entries, true);
	bytes.set(strToU8('PK\u0006\u0007'), 56);
	bytes.set(strToU8('PK\u0005\u0006'), 76);
	view.setUint16(84, 65_535, true);
	return new File([bytes], 'export.xlsx');
}

/**
 * Puts a chart sheet in front of the sheets of a workbook, as Excel saves a chart moved to a sheet
 * of its own: listed in the workbook, without cells.
 *
 * @param workbook The workbook.
 * @returns The workbook with the chart sheet „Diagramm“ first.
 */
function withChartSheetFirst(workbook: Uint8Array): File {
	// oxlint-disable-next-line node/no-sync -- fflate, not fs
	const entries = unzipSync(workbook);
	const text = (path: string): string => {
		const entry = entries[path];
		if (entry === undefined) throw new Error(`The workbook has no ${path}.`);
		return strFromU8(entry);
	};
	const chart = '<sheet name="Diagramm" sheetId="99" r:id="rIdChart"/>';
	entries['xl/workbook.xml'] = strToU8(
		text('xl/workbook.xml').replace('<sheet ', `${chart}<sheet `),
	);
	const relation =
		'<Relationship Id="rIdChart" Target="chartsheets/sheet1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet"/>';
	entries['xl/_rels/workbook.xml.rels'] = strToU8(
		text('xl/_rels/workbook.xml.rels').replace('</Relationships>', `${relation}</Relationships>`),
	);
	entries['xl/chartsheets/sheet1.xml'] = strToU8(
		'<chartsheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
	);
	// oxlint-disable-next-line node/no-sync -- fflate, not fs
	return new File([Uint8Array.from(zipSync(entries))], 'export.xlsx');
}

/**
 * The first cell of the first row of a read file.
 *
 * @param read The read file.
 * @returns The cell; null when it is empty or the file was refused.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the result of `readSheetFile`
function firstCell(read: Awaited<ReturnType<typeof readSheetFile>>): string | null {
	return read.ok ? (read.sheet.rows[0]?.cells[0] ?? null) : null;
}

/**
 * The entries of a workbook as text, to change a part of it and zip it again.
 *
 * @param workbook The workbook.
 * @returns The entries.
 */
function unzipped(workbook: Readonly<Uint8Array>): Record<string, Uint8Array> {
	// oxlint-disable-next-line node/no-sync -- fflate, not fs
	return unzipSync(workbook);
}

/**
 * Replaces text in a part of a workbook.
 *
 * @param entries The entries; the part is replaced in place.
 * @param path The part.
 * @param change What to find and what to put in its place; the text must occur.
 */
function replaceIn(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the part is replaced in place
	entries: Record<string, Uint8Array>,
	path: string,
	change: Readonly<{ from: string; to: string }>,
): void {
	const entry = entries[path];
	if (entry === undefined) throw new Error(`The workbook has no ${path}.`);
	const text = strFromU8(entry);
	if (!text.includes(change.from)) throw new Error(`${path} has no ${change.from}.`);
	entries[path] = strToU8(text.replace(change.from, change.to));
}

/**
 * Zips entries as a workbook file.
 *
 * @param entries The entries.
 * @returns The file.
 */
function workbookFile(entries: Readonly<Record<string, Uint8Array>>): File {
	// oxlint-disable-next-line node/no-sync -- fflate, not fs
	return new File([Uint8Array.from(zipSync(entries))], 'export.xlsx');
}

/**
 * A workbook of one date cell (A2, under the header „Datum“) as Excel stores it: a serial number
 * with a date format, or the cell as XML.
 *
 * @param cell The cell: its value and the attributes the test sets.
 * @param workbookProperties What to put on `<workbookPr>`, such as `date1904="true"`.
 * @returns The file.
 */
async function dateWorkbook(
	cell: Readonly<{ value: string; attributes?: string }>,
	workbookProperties = '',
): Promise<File> {
	const workbook = await writeXlsxFile([
		['Datum'],
		[{ format: 'dd.mm.yyyy', type: Date, value: MAY_17_1980 }],
	]).toBuffer();
	const entries = unzipped(Uint8Array.from(workbook));
	replaceIn(entries, 'xl/worksheets/sheet1.xml', {
		from: '<c r="A2" s="1"><v>29358</v>',
		to: `<c r="A2" ${cell.attributes ?? ''} s="1"><v>${cell.value}</v>`,
	});
	if (workbookProperties !== '') {
		replaceIn(entries, 'xl/workbook.xml', {
			from: '<workbookPr/>',
			to: `<workbookPr ${workbookProperties}/>`,
		});
	}
	return workbookFile(entries);
}

describe(decodeCsvBytes, () => {
	it('decodes UTF-8 with and without BOM and falls back to Windows-1252', () => {
		const withBom = utf8('\uFEFFMüller');

		expect(decodeCsvBytes(withBom)).toBe('Müller');
		expect(decodeCsvBytes(utf8('Müller'))).toBe('Müller');
		expect(decodeCsvBytes(latin1('Müller;Straße'))).toBe('Müller;Straße');
	});

	it('reads the characters Windows-1252 adds to Latin-1', () => {
		// „€“ in Windows-1252
		expect(decodeCsvBytes(Uint8Array.of(132, 128, 147))).toBe('„€“');
	});

	it('keeps a file with a BOM in UTF-8 even when a byte is broken', () => {
		const broken = Uint8Array.of(...utf8('\uFEFFA'), 255);

		expect(decodeCsvBytes(broken)).toBe('A\uFFFD');
	});
});

describe(normalizeCell, () => {
	it('writes numbers without decimals they do not have, with a decimal comma', () => {
		expect(normalizeCell(100_001)).toBe('100001');
		expect(normalizeCell(1.5)).toBe('1,5');
		expect(normalizeCell(-0.25)).toBe('-0,25');
	});

	it('has no text for a number that is not finite', () => {
		expect(normalizeCell(Number.POSITIVE_INFINITY)).toBeNull();
		expect(normalizeCell(Number.NaN)).toBeNull();
	});

	it('writes a date as its calendar day', () => {
		const earlyDate = new Date(Date.UTC(812, 0, 3));

		expect(normalizeCell(MAY_17_1980)).toBe('1980-05-17');
		expect(normalizeCell(earlyDate)).toBe('0812-01-03');
	});

	it('keeps the day of a date in any time zone', () => {
		for (const timeZone of ['Pacific/Honolulu', 'Pacific/Kiritimati']) {
			expect(inTimeZone(timeZone, () => normalizeCell(MAY_17_1980))).toBe('1980-05-17');
		}
	});

	it('keeps text and reads empty cells as missing', () => {
		expect(normalizeCell('Anna')).toBe('Anna');
		expect(normalizeCell('')).toBeNull();
		expect(normalizeCell(null)).toBeNull();
		expect(normalizeCell({})).toBeNull();
		expect(normalizeCell(new Date(Number.NaN))).toBeNull();
	});

	it('writes a boolean as German Excel shows it', () => {
		expect(normalizeCell(true)).toBe('WAHR');
		expect(normalizeCell(false)).toBe('FALSCH');
	});

	it('reads a date Excel cannot show as a day as missing', () => {
		// Serial 0 is „00.01.1900“, serial 60 the „29.02.1900“ that never existed, and a time without
		// a date is a fraction below 1: read-excel-file turns them into 1899-12-30 to 1900-02-28.
		const days = [
			'1899-12-29T00:00:00Z',
			'1899-12-30T00:00:00Z',
			'1899-12-31T10:30:00Z',
			'1900-02-28T00:00:00Z',
			'1900-03-01T00:00:00Z',
		].map((day) => normalizeCell(new Date(day)));

		expect(days).toStrictEqual(['1899-12-29', null, null, null, '1900-03-01']);
	});
});

describe(toSheet, () => {
	it('names empty and duplicate headers uniquely', () => {
		expect(toSheet([[], ['Nr.', '', 'E-Mail', 'E-Mail', 'E-Mail']])?.headers).toStrictEqual([
			'Nr.',
			'#2',
			'E-Mail',
			'E-Mail (2)',
			'E-Mail (3)',
		]);
	});

	it('never gives a generated name to a second column', () => {
		expect(toSheet([['A', 'A', 'A (2)']])?.headers).toStrictEqual(['A', 'A (3)', 'A (2)']);
		expect(
			toSheet([
				['#2', ''],
				['1', '2'],
			])?.headers,
		).toStrictEqual(['#2', '#2 (2)']);
	});

	it('cleans the headers like cells', () => {
		expect(toSheet([[' Nr. ', 'E-Mail\t', '  ', 'x']])?.headers).toStrictEqual([
			'Nr.',
			'E-Mail',
			'#3',
			'x',
		]);
	});

	it('skips empty rows and keeps file line numbers', () => {
		expect(toSheet([['Nr.'], [], ['7']])?.rows).toStrictEqual([{ cells: ['7'], line: 3 }]);
	});

	it('pads short rows, names columns beyond the header and drops empty columns', () => {
		expect(
			toSheet([
				[null, null, null],
				['Nr.', 'Name', null, null],
				[1, null, 'Notiz', null],
				[2, ' ', null],
				[null, '  ', null, null],
			]),
		).toStrictEqual({
			headers: ['Nr.', 'Name', '#3'],
			rows: [
				{ cells: ['1', null, 'Notiz'], line: 3 },
				{ cells: ['2', ' ', null], line: 4 },
			],
		});
	});

	it('has no sheet without a header', () => {
		expect(toSheet([])).toBeNull();
		expect(toSheet([[null, ''], [' ']])).toBeNull();
	});

	it('keeps a header without rows', () => {
		expect(toSheet([['Nr.', 'Name']])).toStrictEqual({ headers: ['Nr.', 'Name'], rows: [] });
	});
});

describe(readSheetFile, () => {
	it.each([';', ',', '\t'])('detects the delimiter %j', async (delimiter) => {
		const file = csv(`Nr.${delimiter}Name\r\n1${delimiter}Anna\r\n`);

		await expect(readSheetFile(file)).resolves.toMatchObject({
			ok: true,
			sheet: { headers: ['Nr.', 'Name'], rows: [{ cells: ['1', 'Anna'], line: 2 }] },
		});
	});

	it('honours RFC 4180 quotes', async () => {
		const file = csv('Name;Zitat;Notiz\r\n"Abel; Anna";"Er sagte ""Hallo""";"zwei\r\nZeilen"\r\n');

		await expect(readSheetFile(file)).resolves.toMatchObject({
			ok: true,
			sheet: {
				headers: ['Name', 'Zitat', 'Notiz'],
				rows: [{ cells: ['Abel; Anna', 'Er sagte "Hallo"', 'zwei\r\nZeilen'], line: 2 }],
			},
		});
	});

	it('reads a Windows-1252 file and counts blank lines', async () => {
		const file = csv(latin1('Name;Ort\r\n\r\nMüller;Köln\r\n'), 'partner.csv');

		await expect(readSheetFile(file)).resolves.toStrictEqual({
			ok: true,
			sheet: { headers: ['Name', 'Ort'], rows: [{ cells: ['Müller', 'Köln'], line: 3 }] },
			sheetName: null,
			sheetNames: [],
		});
	});

	it('reads a file of one column', async () => {
		const file = csv('E-Mail\r\nanna@example.org\r\n');

		await expect(readSheetFile(file)).resolves.toMatchObject({
			ok: true,
			sheet: { headers: ['E-Mail'], rows: [{ cells: ['anna@example.org'], line: 2 }] },
		});
	});

	it('takes the extension in any case', async () => {
		await expect(readSheetFile(csv('Nr.\r\n1\r\n', 'EXPORT.CSV'))).resolves.toMatchObject({
			ok: true,
		});
	});

	it('reads Excel numbers and dates', async () => {
		const file = await xlsx([
			['Nr.', 'Geburtstag'],
			[
				{ type: Number, value: 100_001 },
				{ format: 'dd.mm.yyyy', type: Date, value: MAY_17_1980 },
			],
		]);

		await expect(readSheetFile(file)).resolves.toMatchObject({
			ok: true,
			sheet: {
				headers: ['Nr.', 'Geburtstag'],
				rows: [{ cells: ['100001', '1980-05-17'], line: 2 }],
			},
			sheetName: 'Sheet1',
			sheetNames: ['Sheet1'],
		});
	});

	it('keeps the decimal commas of a CSV file that separates with semicolons', async () => {
		// A comma is also a delimiter the reader tries: the decimals must not split the cells.
		const file = csv('Nr.;Betrag;Rabatt\r\n1;12,5;0,25\r\n2;7,75;1\r\n3;1.234,5;3,5\r\n');

		await expect(readSheetFile(file)).resolves.toMatchObject({
			ok: true,
			sheet: {
				headers: ['Nr.', 'Betrag', 'Rabatt'],
				rows: [
					{ cells: ['1', '12,5', '0,25'], line: 2 },
					{ cells: ['2', '7,75', '1'], line: 3 },
					{ cells: ['3', '1.234,5', '3,5'], line: 4 },
				],
			},
		});
	});

	it('writes the decimals and booleans of a workbook as a CSV of German Excel would', async () => {
		const file = await xlsx([
			['Betrag', 'Aktiv', 'Passiv'],
			[
				{ type: Number, value: 12.5 },
				{ type: Boolean, value: true },
				{ type: Boolean, value: false },
			],
		]);

		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['12,5', 'WAHR', 'FALSCH'], line: 2 }] },
		});
	});

	it('reads the dates of a workbook in the 1904 date system', async () => {
		// 1980-05-17 is 29 358 days after 1899-12-31 and 27 896 after 1904-01-01 (the 1 462 days between
		// the systems): the same cell means another day without the flag.
		const in1904 = await dateWorkbook({ value: '27896' }, 'date1904="true"');
		const in1900 = await dateWorkbook({ value: '27896' });

		await expect(readSheetFile(in1904)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['1980-05-17'] }] },
		});
		await expect(readSheetFile(in1900)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['1976-05-16'] }] },
		});
		await expect(
			readSheetFile(await dateWorkbook({ value: '27896' }, 'date1904="1"')),
		).resolves.toMatchObject({ sheet: { rows: [{ cells: ['1980-05-17'] }] } });
	});

	it('reads dates stored as ISO text (t="d") as the day written', async () => {
		const days = await Promise.all(
			['1980-05-17', '1980-05-17T10:00:00', '1980-05-17T23:30:00Z'].map(async (value) =>
				readSheetFile(await dateWorkbook({ attributes: 't="d"', value })),
			),
		);

		expect(days.map((read) => firstCell(read))).toStrictEqual([
			'1980-05-17',
			'1980-05-17',
			'1980-05-17',
		]);
	});

	it('has no day for the serial dates before 1900-03-01', async () => {
		// 0 is „00.01.1900“ (a formula that points at an empty cell), 60 the „29.02.1900“ Excel invented,
		// 0.5 a time of day: none is a day a contact has. 61 is 1900-03-01.
		const rows = await Promise.all(
			['0', '0.5', '60', '61'].map(async (value) => readSheetFile(await dateWorkbook({ value }))),
		);

		expect(rows.map((read) => firstCell(read))).toStrictEqual([null, null, null, '1900-03-01']);
	});

	it('keeps the leading zeros Excel shows for zero-only formats', async () => {
		const file = await xlsx([
			['PLZ', 'Nr.', 'Kundennummer'],
			[
				{ format: '00000', type: Number, value: 1067 },
				{ format: '000000', type: Number, value: 123 },
				{ type: Number, value: 100_001 },
			],
		]);

		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['01067', '000123', '100001'], line: 2 }] },
		});
	});

	it('pads only whole numbers that are not negative', async () => {
		// A zero-only format rounds 12.5 for display; the value itself stays, the server checks it.
		const file = await xlsx([
			['A', 'B', 'C', 'D'],
			[
				{ format: '00000', type: Number, value: 12.5 },
				{ format: '00000', type: Number, value: 1_234_567 },
				{ format: '00000', type: Number, value: -42 },
				{ format: '0.00', type: Number, value: 7 },
			],
		]);

		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['12,5', '1234567', '-42', '7'], line: 2 }] },
		});
	});

	it('keeps the leading zeros on the chosen sheet', async () => {
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 7 }]], sheet: 'Mitglieder' },
			{ data: [['PLZ'], [], [{ format: '00000', type: Number, value: 1067 }]], sheet: 'Partner' },
		]).toBuffer();
		const file = new File([Uint8Array.from(workbook)], 'export.xlsx');

		await expect(readSheetFile(file, 'Partner')).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['01067'], line: 3 }] },
		});
		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['7'], line: 2 }] },
		});
	});

	it('lists the sheets of a workbook and reads the chosen one', async () => {
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 1001 }]], sheet: 'Mitglieder' },
			{ data: [['Kundennummer'], [], [{ type: Number, value: 100_001 }]], sheet: 'Partner' },
		]).toBuffer();
		const file = new File([Uint8Array.from(workbook)], 'export.xlsx');

		await expect(readSheetFile(file, 'Partner')).resolves.toStrictEqual({
			ok: true,
			sheet: { headers: ['Kundennummer'], rows: [{ cells: ['100001'], line: 3 }] },
			sheetName: 'Partner',
			sheetNames: ['Mitglieder', 'Partner'],
		});
		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { headers: ['Nr.'] },
			sheetName: 'Mitglieder',
		});
		await expect(readSheetFile(file, 'Gelöscht')).resolves.toMatchObject({
			sheet: { headers: ['Nr.'] },
			sheetName: 'Mitglieder',
		});
	});

	it('starts with the first sheet that has text', async () => {
		const workbook = await writeXlsxFile([
			{ data: [[null]], sheet: 'Deckblatt' },
			{ data: [['Nr.'], [{ type: Number, value: 1001 }]], sheet: 'Mitglieder' },
		]).toBuffer();
		const file = new File([Uint8Array.from(workbook)], 'export.xlsx');

		await expect(readSheetFile(file)).resolves.toMatchObject({
			sheet: { headers: ['Nr.'] },
			sheetName: 'Mitglieder',
			sheetNames: ['Deckblatt', 'Mitglieder'],
		});
		await expect(readSheetFile(file, 'Deckblatt')).resolves.toStrictEqual({
			failure: 'empty',
			ok: false,
		});
	});

	it('skips a chart sheet and refuses it as empty when it is chosen', async () => {
		// read-excel-file lists a chart sheet without cells (`data` undefined).
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 1001 }]], sheet: 'Mitglieder' },
		]).toBuffer();
		const file = withChartSheetFirst(Uint8Array.from(workbook));

		await expect(readSheetFile(file)).resolves.toStrictEqual({
			ok: true,
			sheet: { headers: ['Nr.'], rows: [{ cells: ['1001'], line: 2 }] },
			sheetName: 'Mitglieder',
			sheetNames: ['Diagramm', 'Mitglieder'],
		});
		await expect(readSheetFile(file, 'Diagramm')).resolves.toStrictEqual({
			failure: 'empty',
			ok: false,
		});
	});

	it('reads a sheet although a cell of another sheet is broken', async () => {
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 1 }]], sheet: 'Mitglieder' },
			{ data: [['Nr.'], [{ type: Number, value: 2 }]], sheet: 'Partner' },
		]).toBuffer();
		const entries = unzipped(Uint8Array.from(workbook));
		// A text cell that points beyond the shared strings: read-excel-file refuses the whole file.
		replaceIn(entries, 'xl/worksheets/sheet2.xml', {
			from: '<c r="A2"><v>2</v>',
			to: '<c r="A2" t="s"><v>999</v>',
		});
		const file = workbookFile(entries);

		await expect(readSheetFile(file)).resolves.toStrictEqual({
			ok: true,
			sheet: { headers: ['Nr.'], rows: [{ cells: ['1'], line: 2 }] },
			sheetName: 'Mitglieder',
			sheetNames: ['Mitglieder', 'Partner'],
		});
		await expect(readSheetFile(file, 'Mitglieder')).resolves.toMatchObject({ ok: true });
		// The broken sheet is listed, and refused when it is chosen.
		await expect(readSheetFile(file, 'Partner')).resolves.toStrictEqual({
			failure: 'unreadable',
			ok: false,
		});
	});

	it('starts with the first sheet that can be read and has text', async () => {
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 1 }]], sheet: 'Kaputt' },
			{ data: [['Nr.'], [{ type: Number, value: 2 }]], sheet: 'Mitglieder' },
		]).toBuffer();
		const entries = unzipped(Uint8Array.from(workbook));
		replaceIn(entries, 'xl/worksheets/sheet1.xml', {
			from: '<c r="A2"><v>1</v>',
			to: '<c r="A2" t="s"><v>999</v>',
		});

		await expect(readSheetFile(workbookFile(entries))).resolves.toMatchObject({
			sheet: { rows: [{ cells: ['2'] }] },
			sheetName: 'Mitglieder',
			sheetNames: ['Kaputt', 'Mitglieder'],
		});
	});

	it('refuses a workbook in which every sheet is broken', async () => {
		const workbook = await writeXlsxFile([
			{ data: [['Nr.'], [{ type: Number, value: 1 }]], sheet: 'Mitglieder' },
		]).toBuffer();
		const entries = unzipped(Uint8Array.from(workbook));
		replaceIn(entries, 'xl/worksheets/sheet1.xml', {
			from: '<c r="A2"><v>1</v>',
			to: '<c r="A2" t="s"><v>999</v>',
		});

		await expect(readSheetFile(workbookFile(entries))).resolves.toStrictEqual({
			failure: 'unreadable',
			ok: false,
		});
	});

	it('gives read-excel-file only stored entries, so fflate never inflates in a Worker', async () => {
		// fflate's async unzip, which read-excel-file uses, inflates an entry of 512 KB or more in a
		// Worker from a `blob:` URL, which a CSP without `worker-src blob:` blocks.
		const file = await xlsx([['Nr.'], [{ type: Number, value: 1 }]]);
		const original = new Uint8Array(await file.arrayBuffer());

		expect(compressionMethods(original)).toContain(8);

		workbookInputs.length = 0;

		await readSheetFile(file);

		expect(workbookInputs).toHaveLength(1);

		const methods = compressionMethods(workbookInputs[0]);

		expect(methods.length).toBeGreaterThan(0);
		expect(methods.every((method) => method === 0)).toBe(true);
	});

	it('refuses an archive that claims more entries than it holds before fflate reads it', async () => {
		unzipInputs.length = 0;

		await expect(readSheetFile(zip64Workbook(3))).resolves.toStrictEqual({
			failure: 'unreadable',
			ok: false,
		});

		expect(unzipInputs).toStrictEqual([]);
	});

	it('refuses a ZIP64 archive that claims four billion entries at once', async () => {
		await expect(readSheetFile(zip64Workbook(4_294_967_295))).resolves.toStrictEqual({
			failure: 'unreadable',
			ok: false,
		});
	});

	it.each([
		['another type', csv('Nr.\r\n1\r\n', 'x.xls'), 'unsupportedType'],
		['no extension', csv('Nr.\r\n1\r\n', 'csv'), 'unsupportedType'],
		['a broken workbook', csv(utf8('PK no zip'), 'x.xlsx'), 'unreadable'],
		['broken quotes', csv('Nr.;Name\r\n"1;Anna\r\n2;Bob\r\n'), 'unreadable'],
		['an empty file', csv(''), 'empty'],
		['blank lines only', csv('\r\n;;\r\n'), 'empty'],
	])('refuses %s', async (_case, file, failure) => {
		await expect(readSheetFile(file)).resolves.toStrictEqual({ failure, ok: false });
	});

	it('refuses an empty workbook', async () => {
		await expect(readSheetFile(await xlsx([]))).resolves.toStrictEqual({
			failure: 'empty',
			ok: false,
		});
	});

	it('refuses more columns than a mapping takes', async () => {
		await expect(readSheetFile(headerOnlyCsv(MAX_COLUMNS))).resolves.toMatchObject({ ok: true });
		await expect(readSheetFile(headerOnlyCsv(MAX_COLUMNS + 1))).resolves.toStrictEqual({
			failure: 'tooManyColumns',
			ok: false,
		});
	});

	it('refuses a header longer than a mapping takes', async () => {
		const longest = 'x'.repeat(MAX_HEADER_LENGTH);

		await expect(readSheetFile(csv(`Nr.;${longest}\r\n`))).resolves.toMatchObject({ ok: true });
		await expect(readSheetFile(csv(`Nr.;${longest}x\r\n`))).resolves.toStrictEqual({
			failure: 'headerTooLong',
			ok: false,
		});
		// The suffix of a repeated header counts as well.
		await expect(readSheetFile(csv(`${longest};${longest}\r\n`))).resolves.toStrictEqual({
			failure: 'headerTooLong',
			ok: false,
		});
	});
});
