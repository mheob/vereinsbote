/*
 * A compiled text: fixed text, slots for placeholder values and sections. The compiler writes a
 * marker `U+E000 <index> U+E001` for each placeholder before rendering and splits the result at the
 * markers afterwards. A section is the rendered paragraph of a value that is left out when the
 * value is empty (the personal note); its markers `U+E000 [<index> U+E001` and
 * `U+E000 ]<index> U+E001` stand around it, the index being that of its slot. Every template text
 * and every value loses these two characters before rendering, so the only markers in the result
 * are the compiler's own.
 */

type Part =
	| { readonly kind: 'text'; readonly value: string }
	| { readonly kind: 'slot'; readonly index: number }
	/** Shown only when the value of the slot `index` is not empty. */
	| { readonly kind: 'section'; readonly index: number; readonly parts: readonly Part[] };

type SectionPart = Extract<Part, { kind: 'section' }>;

/** A part, or a marker that opens or closes a section. */
type Token =
	| Part
	| { readonly kind: 'open'; readonly index: number }
	| { readonly kind: 'close'; readonly index: number };

/** A section being read (the text itself: `index` null) and its parts so far. */
interface Frame {
	readonly index: number | null;
	readonly parts: readonly Part[];
}

const MARKER_START = '\uE000';
const MARKER_END = '\uE001';
const SECTION_OPEN = '[';
const SECTION_CLOSE = ']';
/** A slot marker, or a section marker with its bracket before the index. */
const MARKER = /\uE000(?<edge>[[\]]?)(?<index>\d+)\uE001/gu;
/** The code points of the two marker characters. */
const MARKER_CODE_POINTS: ReadonlySet<number> = new Set(
	[MARKER_START, MARKER_END].flatMap((marker) => marker.codePointAt(0) ?? []),
);
/** A numeric character reference, with or without `;`. HTML has no named one for a marker. */
const NUMERIC_REFERENCE = /&#(?:x(?<hex>[\da-f]+)|(?<decimal>\d+))/giu;
const HEX_RADIX = 16;
const DECIMAL_RADIX = 10;
/** The character the plain text separates its blocks with. */
const LINE_FEED = '\n';
/** The index of the last element (`Array.prototype.at`, `slice`). */
const LAST = -1;
/** The text itself, before any section is opened. */
const ROOT: readonly Frame[] = [{ index: null, parts: [] }];

/**
 * The marker of a slot.
 *
 * @param index The index of the slot in the slot table.
 * @returns The marker text.
 */
function slotMarker(index: number): string {
	return `${MARKER_START}${String(index)}${MARKER_END}`;
}

/**
 * The markers around a section.
 *
 * @param index The index of the slot whose value decides about the section.
 * @returns The marker before the section and the one after it.
 */
function sectionMarkers(index: number): readonly [open: string, close: string] {
	const marker = (edge: string): string => `${MARKER_START}${edge}${String(index)}${MARKER_END}`;
	return [marker(SECTION_OPEN), marker(SECTION_CLOSE)];
}

/**
 * A text part, or nothing for an empty text.
 *
 * @param value The text.
 * @returns The part in a list of at most one.
 */
function textPart(value: string): Part[] {
	return value === '' ? [] : [{ kind: 'text', value }];
}

/**
 * The token of a marker.
 *
 * @param edge The bracket of a section marker; empty for a slot.
 * @param index The index in the marker.
 * @returns The slot, or the opening or closing of a section.
 */
function markerToken(edge: string | undefined, index: number): Token {
	if (edge === SECTION_OPEN) return { index, kind: 'open' };
	if (edge === SECTION_CLOSE) return { index, kind: 'close' };
	return { index, kind: 'slot' };
}

/**
 * Splits a rendered text into texts and markers.
 *
 * @param text The text with markers.
 * @returns The tokens in order; no empty texts.
 */
function tokensOf(text: string): Token[] {
	const tokens: Token[] = [];
	let start = 0;
	for (const match of text.matchAll(MARKER)) {
		const marker = markerToken(match.groups?.edge, Number(match.groups?.index));
		tokens.push(...textPart(text.slice(start, match.index)), marker);
		start = match.index + match[0].length;
	}
	tokens.push(...textPart(text.slice(start)));
	return tokens;
}

/**
 * Adds parts to the innermost section being read.
 *
 * @param frames The sections being read, the text itself first.
 * @param parts The parts to add.
 * @returns The frames with the parts added.
 */
function append(frames: readonly Frame[], parts: readonly Part[]): readonly Frame[] {
	const top = frames.at(LAST);
	if (top === undefined) return frames;
	return [...frames.slice(0, LAST), { index: top.index, parts: [...top.parts, ...parts] }];
}

/**
 * Reads one token. A close marker ends the innermost section if it is the one it names, and is
 * dropped otherwise.
 *
 * @param frames The sections being read, the text itself first.
 * @param token The token.
 * @returns The frames after the token.
 */
function read(frames: readonly Frame[], token: Token): readonly Frame[] {
	if (token.kind === 'open') return [...frames, { index: token.index, parts: [] }];
	if (token.kind !== 'close') return append(frames, [token]);
	const top = frames.at(LAST);
	if (top?.index !== token.index) return frames;
	return append(frames.slice(0, LAST), [{ index: token.index, kind: 'section', parts: top.parts }]);
}

/**
 * The parts of the text, the sections still open at its end kept as their parts.
 *
 * @param frames The sections being read, the text itself first.
 * @returns The parts of the text.
 */
function closeAll(frames: readonly Frame[]): readonly Part[] {
	const [root, ...open] = frames;
	const top = open.at(LAST);
	if (top === undefined) return root?.parts ?? [];
	return closeAll(append(frames.slice(0, LAST), top.parts));
}

/**
 * Splits a rendered text at its markers. Sections nest; a close marker without its open marker
 * is dropped, and a section without its close marker stays as its parts.
 *
 * @param text The text with markers.
 * @returns The parts in order; no empty text parts.
 */
function splitParts(text: string): Part[] {
	let frames = ROOT;
	for (const token of tokensOf(text)) frames = read(frames, token);
	return [...closeAll(frames)];
}

/**
 * The line feeds at the start of a text.
 *
 * @param text The text.
 * @returns The line feeds that start it.
 */
function leadingFeeds(text: string): string {
	let end = 0;
	while (end < text.length && text.charAt(end) === LINE_FEED) end += 1;
	return text.slice(0, end);
}

/**
 * The line feeds at the end of a text.
 *
 * @param text The text.
 * @returns The line feeds that end it.
 */
function trailingFeeds(text: string): string {
	let start = text.length;
	while (start > 0 && text.charAt(start - 1) === LINE_FEED) start -= 1;
	return text.slice(start);
}

/**
 * A text without the line feeds at its start, its end or both.
 *
 * @param text The text.
 * @param edges Which ends lose their line feeds.
 * @param edges.start The start.
 * @param edges.end The end.
 * @returns The rest of the text.
 */
function withoutFeeds(text: string, edges: Readonly<{ start: boolean; end: boolean }>): string {
	const from = edges.start ? leadingFeeds(text).length : 0;
	const to = edges.end ? text.length - trailingFeeds(text).length : text.length;
	return text.slice(from, Math.max(from, to));
}

/**
 * Whether a part is shown in any case: a slot or a text with more than line feeds. A section may
 * be left out.
 *
 * @param part The part.
 * @returns True when it is shown in any case.
 */
function showsContent(part: Part): boolean {
	return part.kind === 'slot' || (part.kind === 'text' && leadingFeeds(part.value) !== part.value);
}

/**
 * For each part, whether something that is shown in any case stands before it.
 *
 * @param parts The parts.
 * @returns One flag per part.
 */
function contentBefore(parts: readonly Part[]): boolean[] {
	let seen = false;
	return parts.map((part) => {
		const before = seen;
		seen ||= showsContent(part);
		return before;
	});
}

/**
 * The line feeds at one end of parts, if they end in a text.
 *
 * @param part The part at that end.
 * @param end Which end: the start or the end of the parts.
 * @returns The line feeds; empty when the part is no text.
 */
function feedsAt(part: Part | undefined, end: 'start' | 'end'): string {
	if (part?.kind !== 'text') return '';
	return end === 'start' ? leadingFeeds(part.value) : trailingFeeds(part.value);
}

/**
 * A section with one separator: its parts without the line feeds at their edges, and the line
 * feeds it takes before or after them.
 *
 * @param section The section as the plain text rendered it.
 * @param taken The line feeds it takes from its neighbour; empty to keep its own.
 * @param side Where they go: before the parts or after them.
 * @returns The section.
 */
function withSeparator(section: SectionPart, taken: string, side: 'start' | 'end'): Part {
	const { index, parts } = section;
	const core = parts.flatMap((part, position) => {
		if (part.kind !== 'text') return [part];
		const edges = { end: position === parts.length - 1, start: position === 0 };
		return textPart(withoutFeeds(part.value, edges));
	});
	const own = feedsAt(side === 'start' ? parts[0] : parts.at(LAST), side);
	const separator = textPart(taken === '' ? own : taken);
	const inner = side === 'start' ? [...separator, ...core] : [...core, ...separator];
	return { index, kind: 'section', parts: inner };
}

/**
 * Gives each section of a plain text exactly one of the blank lines around it. The plain text puts
 * a section on lines of its own, with a blank line before and after it; left out as it is, it
 * would leave both behind. A section behind something that is shown in any case takes the line
 * feeds before it (the end of the text before it, or its own when another section stands right
 * before it); a section with nothing but sections before it takes those after it. So leaving out
 * any of the sections leaves the text as if they had never been there.
 *
 * @param parts The parts of a plain text.
 * @returns The parts with the line feeds moved into the sections.
 */
function moveSeparatorsIntoSections(parts: readonly Part[]): Part[] {
	const behind = contentBefore(parts);
	const takes = (position: number, side: 'start' | 'end'): boolean =>
		parts[position]?.kind === 'section' && behind[position] === (side === 'start');
	return parts.flatMap((part, position) => {
		if (part.kind === 'slot') return [part];
		if (part.kind === 'text') {
			const edges = { end: takes(position + 1, 'start'), start: takes(position - 1, 'end') };
			return textPart(withoutFeeds(part.value, edges));
		}
		const side = behind[position] === true ? 'start' : 'end';
		const neighbour = parts[side === 'start' ? position - 1 : position + 1];
		return [withSeparator(part, feedsAt(neighbour, side === 'start' ? 'end' : 'start'), side)];
	});
}

/**
 * Whether HTML has a character reference to a marker character. Decoding HTML (the plain text
 * is made from it) would turn such a reference into a marker, so the compiler refuses it.
 *
 * @param html The HTML of a template or a layout.
 * @returns True when a reference such as `&#xE000;` or `&#57345` stands for `U+E000` or `U+E001`.
 */
function referencesMarker(html: string): boolean {
	for (const match of html.matchAll(NUMERIC_REFERENCE)) {
		const { decimal, hex } = match.groups ?? {};
		const codePoint =
			hex === undefined
				? Number.parseInt(decimal ?? '', DECIMAL_RADIX)
				: Number.parseInt(hex, HEX_RADIX);
		if (MARKER_CODE_POINTS.has(codePoint)) return true;
	}
	return false;
}

export { moveSeparatorsIntoSections, referencesMarker, sectionMarkers, slotMarker, splitParts };
export type { Part };
