/*
 * Guards fflate's `unzipSync` against an archive that claims more entries than it holds. fflate
 * trusts the count of the end record: a ZIP64 record of about 100 bytes can claim 2^32 entries,
 * and `unzipSync` then loops over them and blocks the tab for minutes (Snyk
 * SNYK-JS-FFLATE-23401432, without a fixed version). This module reads the count as fflate 0.8
 * does and refuses it when the archive is too short for that many central directory headers.
 * Bytes before the start or after the end read as 0, as in fflate.
 */

/** The signature of the end of central directory record. */
const END_SIGNATURE = new TextEncoder().encode('PK\u0005\u0006');
/** The signature of the ZIP64 end of central directory locator. */
const ZIP64_LOCATOR_SIGNATURE = new TextEncoder().encode('PK\u0006\u0007');
/** The signature of the ZIP64 end of central directory record. */
const ZIP64_END_SIGNATURE = new TextEncoder().encode('PK\u0006\u0006');
/** The size of the end record without its comment. */
const END_SIZE = 22;
/** The longest comment of the end record. */
const MAX_COMMENT = 65_535;
/** How far before the end fflate looks for the end record: the record, the longest comment and two. */
const END_SEARCH = END_SIZE + MAX_COMMENT + 2;
/** The offset of the entry count in the end record. */
const END_ENTRIES = 8;
/** The offset of the locator before the end record. */
const LOCATOR_BEFORE_END = 20;
/** The offset of the ZIP64 record's position in the locator. */
const LOCATOR_RECORD_OFFSET = 8;
/** The offset of the entry count in the ZIP64 record (fflate reads its lower 32 bits). */
const ZIP64_ENTRIES = 32;
/** The smallest central directory header: one without a name, extra field or comment. */
const MIN_CENTRAL_HEADER = 46;
/** The value of a byte place. */
const BYTE = 256;
/** What the search returns when there is no end record. */
const NOT_FOUND = -1;

/**
 * Reads an unsigned little-endian number; bytes outside the array count as 0.
 *
 * @param bytes The archive.
 * @param at The offset.
 * @param length The number of bytes.
 * @returns The number.
 */
function readNumber(bytes: Uint8Array, at: number, length: number): number {
	let value = 0;
	for (let index = length - 1; index >= 0; index -= 1) {
		value = value * BYTE + (bytes[at + index] ?? 0);
	}
	return value;
}

/**
 * Tells whether a signature starts at an offset; bytes outside the array match nothing.
 *
 * @param bytes The archive.
 * @param at The offset.
 * @param signature The signature.
 * @returns Whether it is there.
 */
function hasSignature(bytes: Uint8Array, at: number, signature: Uint8Array): boolean {
	return signature.every((byte, index) => bytes[at + index] === byte);
}

/**
 * Finds the end record as fflate does: the last signature from 22 bytes before the end backwards.
 *
 * @param bytes The archive.
 * @returns Its offset, or `NOT_FOUND`.
 */
function findEnd(bytes: Uint8Array): number {
	const last = Math.max(0, bytes.length - END_SEARCH);
	for (let at = bytes.length - END_SIZE; at >= last; at -= 1) {
		if (hasSignature(bytes, at, END_SIGNATURE)) return at;
	}
	return NOT_FOUND;
}

/**
 * Refuses an archive whose end record claims more entries than its bytes can hold. An archive
 * without an end record passes: fflate refuses it itself.
 *
 * @param bytes The archive.
 * @throws {Error} When the count cannot be true.
 */
function checkZipEntryCount(bytes: Uint8Array): void {
	const end = findEnd(bytes);
	if (end === NOT_FOUND) return;
	let entries = readNumber(bytes, end + END_ENTRIES, 2);
	const locator = end - LOCATOR_BEFORE_END;
	if (entries > 0 && hasSignature(bytes, locator, ZIP64_LOCATOR_SIGNATURE)) {
		const record = readNumber(bytes, locator + LOCATOR_RECORD_OFFSET, 4);
		if (hasSignature(bytes, record, ZIP64_END_SIGNATURE)) {
			entries = readNumber(bytes, record + ZIP64_ENTRIES, 4);
		}
	}
	if (entries * MIN_CENTRAL_HEADER > bytes.length) {
		throw new Error('The archive claims more entries than it holds.');
	}
}

export { checkZipEntryCount };
