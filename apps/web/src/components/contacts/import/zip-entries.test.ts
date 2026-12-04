import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vite-plus/test';

import { checkZipEntryCount } from './zip-entries';

/** The most entries a ZIP64 record can claim in the 32 bits fflate reads. */
const MAX_UINT32 = 4_294_967_295;
/** The most entries the classic end record can claim. */
const MAX_UINT16 = 65_535;

/**
 * An archive of 98 bytes without a file: a ZIP64 end record, its locator and the classic end
 * record, which defers to ZIP64 with 0xFFFF entries.
 *
 * @param entries The number of entries the ZIP64 record claims.
 * @returns The bytes.
 */
function zip64Archive(entries: number): Uint8Array {
	const bytes = new Uint8Array(98);
	const view = new DataView(bytes.buffer);
	// ZIP64 end of central directory record at 0, 56 bytes.
	bytes.set(strToU8('PK\u0006\u0006'), 0);
	view.setUint32(24, entries, true);
	view.setUint32(32, entries, true);
	// Its locator at 56, 20 bytes, pointing to offset 0.
	bytes.set(strToU8('PK\u0006\u0007'), 56);
	view.setUint32(72, 1, true);
	// The classic end record at 76, 22 bytes.
	bytes.set(strToU8('PK\u0005\u0006'), 76);
	view.setUint16(84, MAX_UINT16, true);
	view.setUint16(86, MAX_UINT16, true);
	return bytes;
}

describe(checkZipEntryCount, () => {
	it('accepts an archive whose entries fit into its bytes', () => {
		// oxlint-disable-next-line node/no-sync -- fflate, not fs
		const archive = zipSync({
			'[Content_Types].xml': strToU8('<Types/>'),
			'xl/workbook.xml': strToU8('<workbook/>'),
		});

		expect(() => {
			checkZipEntryCount(archive);
		}).not.toThrow();
	});

	it('accepts an archive without entries and leaves bytes without an end record to fflate', () => {
		// oxlint-disable-next-line node/no-sync -- fflate, not fs
		const empty = zipSync({});

		expect(() => {
			checkZipEntryCount(empty);
		}).not.toThrow();
		expect(() => {
			checkZipEntryCount(strToU8('Name;Vorname'));
		}).not.toThrow();
		expect(() => {
			checkZipEntryCount(new Uint8Array(0));
		}).not.toThrow();
	});

	it('refuses a ZIP64 record that claims more entries than the archive can hold', () => {
		expect(() => {
			checkZipEntryCount(zip64Archive(MAX_UINT32));
		}).toThrow(Error);
		expect(() => {
			checkZipEntryCount(zip64Archive(3));
		}).toThrow(Error);
	});

	it('accepts a ZIP64 record whose entries could fit', () => {
		expect(() => {
			checkZipEntryCount(zip64Archive(2));
		}).not.toThrow();
	});

	it('refuses a classic end record that claims more entries than the archive can hold', () => {
		const end = new Uint8Array(22);
		end.set(strToU8('PK\u0005\u0006'), 0);
		new DataView(end.buffer).setUint16(8, MAX_UINT16, true);

		expect(() => {
			checkZipEntryCount(end);
		}).toThrow(Error);
	});

	it('finds the end record behind a comment, as fflate does', () => {
		// oxlint-disable-next-line node/no-sync -- fflate, not fs
		const archive = zipSync({ 'a.xml': strToU8('<a/>') });
		const comment = strToU8('Kommentar');
		const end = archive.length - 22;
		const commented = new Uint8Array(archive.length + comment.length);
		commented.set(archive);
		commented.set(comment, archive.length);
		new DataView(commented.buffer).setUint16(end + 20, comment.length, true);
		const forged = Uint8Array.from(commented);
		new DataView(forged.buffer).setUint16(end + 8, MAX_UINT16, true);

		expect(() => {
			checkZipEntryCount(commented);
		}).not.toThrow();
		expect(() => {
			checkZipEntryCount(forged);
		}).toThrow(Error);
	});
});
