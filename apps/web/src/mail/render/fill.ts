/*
 * Fills a compiled mail for one recipient. Values go in once, in their context: escaped in HTML
 * (text and quoted attributes alike), as they are in plain text, on one line in the subject and
 * the preview text. A value is never read for placeholders or markers again.
 *
 * The slot `unsubscribe.url` stands in an `href`; its value comes from the outbox. It takes only
 * an absolute `http:` or `https:` address, anything else counts as missing, so no other scheme can
 * reach the link.
 *
 * The personal note (`invoice.note`) is never missing (`OPTIONAL_SLOT_KEYS`), keeps its line breaks
 * (`MULTILINE_SLOT_KEYS`: escaped first, then each a `<br>` in HTML, a line feed in plain text), and
 * a section of it, its paragraph alone, is left out when the value is empty. A compiled mail of an
 * older version has no sections and fills as before.
 */

import { cleanHeaderText, escapeHtml, stripMarkers } from '@/mail/escape';
import {
	MULTILINE_SLOT_KEYS,
	OPTIONAL_SLOT_KEYS,
	UNSUBSCRIBE_URL_KEY,
} from '@/mail/placeholders/registry';
import { compareCodePoints } from '@/server/compare-code-points';

import type { CompiledMail } from './compile';
import type { Part } from './parts';

interface FilledMail {
	subject: string;
	preheader: string;
	html: string;
	text: string;
}

type FillResult = { ok: true; mail: FilledMail } | { ok: false; missing: string[] };

/** The schemes the unsubscribe link takes. */
const WEB_SCHEMES: ReadonlySet<string> = new Set(['http:', 'https:']);
/** A line break of a value as a person typed it: `\r\n`, `\r` or `\n`. */
const LINE_BREAK = /\r\n?|\n/gu;

/**
 * The value a slot takes: the unsubscribe link only an absolute web address, every other slot
 * any text.
 *
 * @param key The placeholder key of the slot.
 * @param value The value without markers.
 * @returns The value, or `''` when the slot cannot take it.
 */
function usableValue(key: string, value: string): string {
	if (key !== UNSUBSCRIBE_URL_KEY) return value;
	return URL.canParse(value) && WEB_SCHEMES.has(new URL(value).protocol) ? value : '';
}

/**
 * The value of each slot: the recipient's value, else the fallback (`''` included). A value that
 * is empty once the markers are stripped (`U+E000`, `U+E001` and spaces only) counts as missing,
 * and so does an unsubscribe address that is no web address; an optional slot is never missing.
 *
 * @param compiled The compiled mail.
 * @param values The values per placeholder key.
 * @returns The value per slot, or the missing keys.
 */
function slotValues(
	compiled: Readonly<CompiledMail>,
	values: ReadonlyMap<string, string>,
): { ok: true; values: string[] } | { ok: false; missing: string[] } {
	const missing = new Set<string>();
	const resolved = compiled.slots.map((slot) => {
		const raw = values.get(slot.key);
		const value = raw === undefined ? '' : usableValue(slot.key, stripMarkers(raw));
		if (value.trim() !== '') return value;
		if (slot.fallback === null && !OPTIONAL_SLOT_KEYS.has(slot.key)) missing.add(slot.key);
		return slot.fallback ?? '';
	});
	if (missing.size > 0) return { missing: [...missing].toSorted(compareCodePoints), ok: false };
	return { ok: true, values: resolved };
}

/**
 * Joins parts with the slot values. A section is written only when the value of its slot is not
 * empty.
 *
 * @param parts The parts.
 * @param values The value per slot.
 * @param written The value per slot as it is written into this context.
 * @returns The text.
 */
function join(
	parts: readonly Part[],
	values: readonly string[],
	written: readonly string[],
): string {
	return parts
		.map((part) => {
			if (part.kind === 'text') return part.value;
			if (part.kind === 'slot') return written[part.index] ?? '';
			return (values[part.index] ?? '').trim() === '' ? '' : join(part.parts, values, written);
		})
		.join('');
}

/**
 * The values of the slots as the HTML writes them: escaped, and the line breaks of a multi-line
 * slot as `<br>` after escaping.
 *
 * @param compiled The compiled mail.
 * @param values The value per slot.
 * @returns The value per slot for HTML.
 */
function htmlValues(compiled: Readonly<CompiledMail>, values: readonly string[]): string[] {
	return values.map((value, index) => {
		const escaped = escapeHtml(value);
		const key = compiled.slots[index]?.key ?? '';
		return MULTILINE_SLOT_KEYS.has(key) ? escaped.replaceAll(LINE_BREAK, '<br>') : escaped;
	});
}

/**
 * The values of the slots as the plain text writes them: as they are, a multi-line slot with each
 * line break a line feed.
 *
 * @param compiled The compiled mail.
 * @param values The value per slot.
 * @returns The value per slot for plain text.
 */
function textValues(compiled: Readonly<CompiledMail>, values: readonly string[]): string[] {
	return values.map((value, index) => {
		const key = compiled.slots[index]?.key ?? '';
		return MULTILINE_SLOT_KEYS.has(key) ? value.replaceAll(LINE_BREAK, '\n') : value;
	});
}

/**
 * Fills a compiled mail with the values of one recipient.
 *
 * @param compiled The compiled mail.
 * @param values The values per placeholder key, e.g. from `contactPlaceholderValues`.
 * @returns The mail, or every missing required key once, sorted.
 */
function fillMail(
	compiled: Readonly<CompiledMail>,
	values: ReadonlyMap<string, string>,
): FillResult {
	const slots = slotValues(compiled, values);
	if (!slots.ok) return slots;
	const resolved = slots.values;
	return {
		mail: {
			html: join(compiled.html, resolved, htmlValues(compiled, resolved)),
			preheader: cleanHeaderText(join(compiled.preheader, resolved, resolved)),
			subject: cleanHeaderText(join(compiled.subject, resolved, resolved)),
			text: join(compiled.text, resolved, textValues(compiled, resolved)),
		},
		ok: true,
	};
}

export { fillMail };
export type { FilledMail, FillResult };
