/*
 * Compiles a template once: brand values go in, every other placeholder becomes a slot, and the
 * mail is rendered to HTML and plain text with a marker per slot. The result is split at the
 * markers; filling (`fill.ts`) only puts values into the slots. Runs in the browser (preview), on
 * Workers and on Node (sending).
 *
 * For an occasion with the unsubscribe link (`{ unsubscribe: true }`) the mail gets a required slot
 * `unsubscribe.url`: the standard layout shows the link in its footer, imported HTML where it places
 * `{{unsubscribe.url}}`, else in a line before `</body>` (and so at the end of the plain text).
 * Without the link the placeholder is refused, so no dead link goes out.
 *
 * Fixed values (`CompileOptions.fixed`, the event of a wave) go in like brand values: their markers
 * are stripped, they are written as text (escaped in HTML, on one line in the subject) and never
 * read again, and they leave no slot. Without them their placeholders are slots like any other.
 *
 * A paragraph that holds nothing but the personal note (`{{invoice.note}}`, an optional slot, with
 * or without a fallback) becomes a section: its markers stand around the rendered row of its block
 * (a text block of that paragraph alone, a placeholder line of the note without a suffix) or around
 * the paragraph in a text block of several, and filling leaves it out when the slot is empty (no
 * note and no fallback text).
 */
import { render, toPlainText } from '@react-email/render';
import { createElement } from 'react';

import type { Locale } from '@/i18n/locale';
import { DEFAULT_LOCALE } from '@/i18n/locale';
import type { Block } from '@/mail/blocks/block-schema';
import {
	blockListSchema,
	collectMediaIds,
	collectPlaceholderRefs,
} from '@/mail/blocks/block-schema';
import type { Brand } from '@/mail/brand/brand-schema';
import { brandSchema } from '@/mail/brand/brand-schema';
import { brandPlaceholderValues } from '@/mail/brand/brand-values';
import { COLUMN_STYLE } from '@/mail/components/mobile-rules';
import { Preheader } from '@/mail/components/preheader';
import { cleanHeaderText, stripMarkers } from '@/mail/escape';
import { CONTENT_KEY, OPTIONAL_SLOT_KEYS, UNSUBSCRIBE_URL_KEY } from '@/mail/placeholders/registry';
import type { PlaceholderRef } from '@/mail/placeholders/syntax';
import { parsePlaceholders } from '@/mail/placeholders/syntax';
import { compareCodePoints } from '@/server/compare-code-points';
import type { ImageType } from '@/server/media/ids';
import { mediaPath } from '@/server/media/ids';

import type { Segments } from './html-segments';
import { joinHtml, withStyleInHead } from './html-segments';
import type { ResolvePlaceholder, SectionOf } from './inline-text';
import type { Part } from './parts';
import {
	moveSeparatorsIntoSections,
	referencesMarker,
	sectionMarkers,
	slotMarker,
	splitParts,
} from './parts';
import type { BlockContext } from './render-blocks';
import { BlockContent, BlockRows } from './render-blocks';
import { StandardLayout } from './standard-layout';
import { mailTheme } from './theme';
import { UnsubscribeLine } from './unsubscribe-line';

interface MediaInfo {
	readonly type: ImageType;
	readonly width: number;
	readonly height: number;
}

type MailLayout = { readonly kind: 'standard' } | { readonly kind: 'html'; readonly html: string };

type MailBody =
	| { readonly kind: 'blocks'; readonly blocks: readonly Block[]; readonly layout: MailLayout }
	/** Cleaned HTML of an import; placeholders only in its text. */
	| { readonly kind: 'html'; readonly html: string };

interface MailSource {
	/** With placeholder syntax. */
	readonly subject: string;
	/** With placeholder syntax; `''` for none. */
	readonly preheader: string;
	readonly body: MailBody;
	/** The images the blocks use. */
	readonly media: ReadonlyMap<string, MediaInfo>;
}

interface CompiledMail {
	/** What each slot stands for; the index of a slot points here. */
	readonly slots: readonly Readonly<PlaceholderRef>[];
	readonly subject: readonly Part[];
	readonly preheader: readonly Part[];
	readonly html: readonly Part[];
	readonly text: readonly Part[];
}

/**
 * Why a source cannot be compiled: a broken placeholder, blocks or a brand that fail their
 * schema, a misplaced or missing `{{content}}`, an image the source does not describe, or
 * `{{unsubscribe.url}}` in a mail without the unsubscribe link.
 */
type CompileFailure = 'syntax' | 'blocks' | 'brand' | 'content' | 'media' | 'unsubscribe';

/** How a mail is compiled. */
interface CompileOptions {
	/** Whether the mail has the unsubscribe link (the occasion's setting). */
	readonly unsubscribe: boolean;
	/**
	 * Values every mail of a wave shares (the event), by placeholder key: put in like brand values,
	 * so their placeholders become no slots.
	 */
	readonly fixed?: ReadonlyMap<string, string>;
}

type CompileResult =
	| { ok: true; mail: CompiledMail }
	| { ok: false; missingBrand: string[] }
	| { ok: false; invalid: CompileFailure };

type PreparedBody =
	| { readonly kind: 'blocks'; readonly blocks: readonly Block[]; readonly layout: Segments | null }
	| { readonly kind: 'html'; readonly segments: Segments };

interface Prepared {
	readonly brand: Brand;
	readonly subject: Segments;
	readonly preheader: Segments;
	readonly body: PreparedBody;
}

interface Failure {
	ok: false;
	invalid: CompileFailure;
}

interface SlotTable {
	readonly slots: readonly Readonly<PlaceholderRef>[];
	readonly indexes: ReadonlyMap<string, number>;
}

const BRAND_PREFIX = 'brand.';
/**
 * The slot of the unsubscribe link as the standard footer and the appended line write it. It has
 * no fallback, so a mail of an occasion with the link cannot go out without its address.
 */
const UNSUBSCRIBE_REF: Readonly<PlaceholderRef> = { fallback: null, key: UNSUBSCRIBE_URL_KEY };
/** The end tag of the body, before which the unsubscribe line goes. */
const BODY_CLOSE = /<\/body(?=[\s/>])/giu;
/** The comments React writes around a document's parts; mail clients need none of them. */
const REACT_COMMENTS = /<!--(?:\/?\$|html|head|body)-->/gu;
const DOCTYPE = /^<!DOCTYPE[^>]*>/u;
const BODY_TAG = /<body\b[^>]*>/iu;
/** Rows left out of the plain text (spacers, lines) still leave their line breaks behind. */
const BLANK_LINES = /\n{3,}/gu;
const PLAIN_TEXT_OPTIONS: Parameters<typeof toPlainText>[1] = {
	// Headings keep their case: a value filled in later could not follow an upper-case heading.
	selectors: ['h1', 'h2', 'h3'].map((selector) => ({ options: { uppercase: false }, selector })),
};

const fail = (invalid: CompileFailure): Failure => ({ invalid, ok: false });

/**
 * Removes the marker characters from every text of a value, so no template text and no brand
 * value can forge a marker.
 *
 * @param value A JSON-like value.
 * @returns The value with every string stripped.
 */
function stripDeep(value: unknown): unknown {
	if (typeof value === 'string') return stripMarkers(value);
	if (Array.isArray(value)) return value.map((item: unknown) => stripDeep(item));
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stripDeep(item)]));
	}
	return value;
}

/**
 * Parses a text with placeholder syntax that has no marker characters any more.
 *
 * @param stripped The text after `stripMarkers`.
 * @returns The segments, or null when the syntax is broken.
 */
function parseStripped(stripped: string): Segments | null {
	const parsed = parsePlaceholders(stripped);
	return parsed.ok ? parsed.segments : null;
}

/**
 * Parses a text with placeholder syntax after removing the marker characters.
 *
 * @param text The text.
 * @returns The segments, or null when the syntax is broken.
 */
function segmentsOf(text: string): Segments | null {
	return parseStripped(stripMarkers(text));
}

/**
 * The placeholders of segments.
 *
 * @param segments The segments.
 * @returns The references.
 */
function refsOf(segments: Segments): Readonly<PlaceholderRef>[] {
	return segments.flatMap((segment) => (segment.kind === 'placeholder' ? [segment.ref] : []));
}

/**
 * Whether placeholders include `{{unsubscribe.url}}`.
 *
 * @param refs The placeholders.
 * @returns True when one of them is the unsubscribe link.
 */
function hasUnsubscribe(refs: readonly Readonly<PlaceholderRef>[]): boolean {
	return refs.some((ref) => ref.key === UNSUBSCRIBE_URL_KEY);
}

/**
 * How often `{{content}}` appears.
 *
 * @param refs The placeholders.
 * @returns The count.
 */
function countContent(refs: readonly Readonly<PlaceholderRef>[]): number {
	return refs.filter((ref) => ref.key === CONTENT_KEY).length;
}

/**
 * Parses the HTML of a template or a layout. A character reference to a marker character counts
 * as broken syntax: stripping cannot reach it, and decoding the HTML would make it a marker. The
 * check runs on the stripped HTML, because stripping can join the pieces of such a reference
 * (`&#x` U+E000 `E000;` becomes `&#xE000;`), and exactly the checked text is parsed.
 *
 * @param html The HTML.
 * @returns The segments, or null when the HTML is refused.
 */
function htmlSegmentsOf(html: string): Segments | null {
	const stripped = stripMarkers(html);
	return referencesMarker(stripped) ? null : parseStripped(stripped);
}

/**
 * Strips, parses and validates a body.
 *
 * @param body The body of the source.
 * @returns The prepared body, or why it cannot be compiled.
 */
function prepareBody(body: MailBody): PreparedBody | Failure {
	if (body.kind === 'html') {
		const segments = htmlSegmentsOf(body.html);
		return segments === null ? fail('syntax') : { kind: 'html', segments };
	}
	const layout = body.layout.kind === 'html' ? htmlSegmentsOf(body.layout.html) : null;
	if (body.layout.kind === 'html' && layout === null) return fail('syntax');
	const blocks = blockListSchema.safeParse(stripDeep(body.blocks));
	return blocks.success ? { blocks: blocks.data, kind: 'blocks', layout } : fail('blocks');
}

/**
 * Whether `{{content}}` stands where it belongs: exactly once in an HTML layout, nowhere else.
 *
 * @param prepared The prepared source.
 * @returns Whether the source places it right.
 */
function contentInPlace(prepared: Prepared): boolean {
	const { body } = prepared;
	const outside = [
		...refsOf(prepared.subject),
		...refsOf(prepared.preheader),
		...(body.kind === 'html' ? refsOf(body.segments) : collectPlaceholderRefs(body.blocks)),
	];
	if (countContent(outside) > 0) return false;
	return body.kind === 'html' || body.layout === null || countContent(refsOf(body.layout)) === 1;
}

/**
 * Whether the source describes every image its blocks show.
 *
 * @param prepared The prepared source.
 * @param media The images of the source.
 * @returns Whether no image is unknown.
 */
function mediaKnown(prepared: Prepared, media: ReadonlyMap<string, MediaInfo>): boolean {
	const { body } = prepared;
	return body.kind === 'html' || collectMediaIds(body.blocks).every((id) => media.has(id));
}

/**
 * Strips the marker characters from the source and the brand, parses the placeholder syntax and
 * validates blocks, brand, images and the place of `{{content}}`.
 *
 * @param source The source.
 * @param brand The brand.
 * @returns The prepared source, or why it cannot be compiled.
 */
function prepare(source: Readonly<MailSource>, brand: Brand): ({ ok: true } & Prepared) | Failure {
	const subject = segmentsOf(source.subject);
	const preheader = segmentsOf(source.preheader);
	if (subject === null || preheader === null) return fail('syntax');
	const body = prepareBody(source.body);
	if ('invalid' in body) return body;
	const parsedBrand = brandSchema.safeParse(stripDeep(brand));
	if (!parsedBrand.success) return fail('brand');
	const prepared: Prepared = { body, brand: parsedBrand.data, preheader, subject };
	if (!contentInPlace(prepared)) return fail('content');
	return mediaKnown(prepared, source.media) ? { ok: true, ...prepared } : fail('media');
}

/**
 * Every placeholder of a prepared source except `{{content}}`, in the order of the mail.
 *
 * @param prepared The prepared source.
 * @returns The references.
 */
function allRefs(prepared: Prepared): Readonly<PlaceholderRef>[] {
	const { body } = prepared;
	const bodyRefs =
		body.kind === 'html'
			? refsOf(body.segments)
			: [...collectPlaceholderRefs(body.blocks), ...refsOf(body.layout ?? [])];
	return [...refsOf(prepared.subject), ...refsOf(prepared.preheader), ...bodyRefs].filter(
		(ref) => ref.key !== CONTENT_KEY,
	);
}

/**
 * The key of a slot: placeholders with the same key and fallback share one.
 *
 * @param ref The placeholder.
 * @returns The key.
 */
function slotKey(ref: Readonly<PlaceholderRef>): string {
	return JSON.stringify([ref.key, ref.fallback]);
}

/**
 * The slots of every placeholder that is neither a brand value nor a fixed value, in the order
 * they appear.
 *
 * @param refs The placeholders.
 * @param fixed The fixed values.
 * @returns The slot table.
 */
function slotTable(
	refs: readonly Readonly<PlaceholderRef>[],
	fixed: ReadonlyMap<string, string>,
): SlotTable {
	const slots: PlaceholderRef[] = [];
	const indexes = new Map<string, number>();
	for (const ref of refs) {
		const filledIn = ref.key.startsWith(BRAND_PREFIX) || fixed.has(ref.key);
		if (!filledIn && !indexes.has(slotKey(ref))) {
			indexes.set(slotKey(ref), slots.length);
			slots.push({ fallback: ref.fallback, key: ref.key });
		}
	}
	return { indexes, slots };
}

/**
 * The required brand placeholders the brand has no value for.
 *
 * @param refs The placeholders.
 * @param brandValues The values of the brand.
 * @returns The keys, each once, sorted.
 */
function missingBrandKeys(
	refs: readonly Readonly<PlaceholderRef>[],
	brandValues: ReadonlyMap<string, string>,
): string[] {
	const missing = refs
		.filter((ref) => ref.key.startsWith(BRAND_PREFIX) && ref.fallback === null)
		.map((ref) => ref.key)
		.filter((key) => !brandValues.has(key));
	return [...new Set(missing)].toSorted(compareCodePoints);
}

/**
 * The text of a placeholder while rendering: a fixed value or a brand value (or its fallback)
 * directly, any other placeholder as the marker of its slot.
 *
 * @param table The slot table.
 * @param values The values put in directly.
 * @param values.fixed The fixed values, without markers.
 * @param values.brand The values of the brand.
 * @returns The resolver.
 */
function resolverFor(
	table: SlotTable,
	values: Readonly<{ fixed: ReadonlyMap<string, string>; brand: ReadonlyMap<string, string> }>,
): ResolvePlaceholder {
	return (ref) => {
		const fixed = values.fixed.get(ref.key);
		if (fixed !== undefined) return fixed;
		return ref.key.startsWith(BRAND_PREFIX)
			? (values.brand.get(ref.key) ?? ref.fallback ?? '')
			: slotMarker(table.indexes.get(slotKey(ref)) ?? 0);
	};
}

/**
 * The fixed values without the marker characters, so no value can forge a marker.
 *
 * @param fixed The fixed values, or none.
 * @returns The stripped values.
 */
function strippedValues(fixed: ReadonlyMap<string, string> | undefined): Map<string, string> {
	return new Map([...(fixed ?? [])].map(([key, value]) => [key, stripMarkers(value)]));
}

/**
 * The markers of the section of a placeholder while rendering: an optional slot (the personal
 * note) makes its paragraph a section, which filling leaves out when the slot is empty, whatever
 * its fallback (none or `''`; a fallback text fills the slot); any other placeholder has none.
 *
 * @param table The slot table.
 * @returns The function that gives the markers.
 */
function sectionsFor(table: SlotTable): SectionOf {
	return (ref) =>
		OPTIONAL_SLOT_KEYS.has(ref.key) ? sectionMarkers(table.indexes.get(slotKey(ref)) ?? 0) : null;
}

/**
 * Joins the segments of a plain text (the subject, the preview text), with a placeholder's value
 * from the resolver.
 *
 * @param segments The segments.
 * @param resolve The placeholder values.
 * @returns The text.
 */
function joinSegments(segments: Segments, resolve: ResolvePlaceholder): string {
	return segments
		.map((segment) => (segment.kind === 'text' ? segment.value : resolve(segment.ref)))
		.join('');
}

/**
 * Renders an element to HTML without React's comments.
 *
 * @param element The element.
 * @returns The HTML, a document with its doctype.
 */
async function renderDocument(element: Parameters<typeof render>[0]): Promise<string> {
	const html = await render(element);
	return html.replaceAll(REACT_COMMENTS, '');
}

/**
 * Renders an element as a part of a document, without the doctype `render` adds.
 *
 * @param element The element.
 * @returns The HTML.
 */
async function renderFragment(element: Parameters<typeof render>[0]): Promise<string> {
	const html = await renderDocument(element);
	return html.replace(DOCTYPE, '');
}

/**
 * Puts the preview text at the start of an HTML document's body.
 *
 * @param html The document.
 * @param preheader The preview text with markers.
 * @returns The document with the hidden preview text.
 */
async function withPreheader(html: string, preheader: string): Promise<string> {
	if (preheader === '') return html;
	const element = await renderFragment(createElement(Preheader, { text: preheader }));
	const body = BODY_TAG.exec(html);
	if (body === null) return `${element}${html}`;
	const end = body.index + body[0].length;
	return `${html.slice(0, end)}${element}${html.slice(end)}`;
}

interface RenderInput {
	readonly prepared: Prepared;
	readonly resolve: ResolvePlaceholder;
	readonly sectionOf: SectionOf;
	readonly media: ReadonlyMap<string, MediaInfo>;
	readonly origin: string;
	readonly locale: Locale;
	readonly subject: string;
	readonly preheader: string;
	/** The address of the unsubscribe link (the marker of its slot); null for a mail without one. */
	readonly unsubscribe: string | null;
}

/**
 * What the block renderer needs: theme, placeholder values and image addresses.
 *
 * @param input The render input.
 * @returns The block context.
 */
function blockContext(input: RenderInput): BlockContext {
	const { media, origin } = input;
	return {
		image: (mediaId) => {
			const info = media.get(mediaId);
			if (info === undefined) return null;
			const src = `${origin}${mediaPath(mediaId, info.type)}`;
			return { height: info.height, src, width: info.width };
		},
		resolve: input.resolve,
		sectionOf: input.sectionOf,
		theme: mailTheme(input.prepared.brand),
	};
}

/**
 * Adds the unsubscribe line to imported HTML that does not place `{{unsubscribe.url}}` itself:
 * before the last `</body>`, or at the end when there is none.
 *
 * @param html The rendered HTML.
 * @param segments The segments of the imported HTML (a template or a layout).
 * @param input The render input.
 * @returns The HTML with the line, or as it was for a mail without the link or with the placeholder.
 */
async function withUnsubscribeLine(
	html: string,
	segments: Segments,
	input: RenderInput,
): Promise<string> {
	const { locale, prepared, unsubscribe } = input;
	if (unsubscribe === null || hasUnsubscribe(refsOf(segments))) return html;
	const theme = mailTheme(prepared.brand);
	const line = await renderFragment(
		createElement(UnsubscribeLine, { href: unsubscribe, locale, theme }),
	);
	const end = [...html.matchAll(BODY_CLOSE)].pop()?.index;
	return end === undefined ? `${html}${line}` : `${html.slice(0, end)}${line}${html.slice(end)}`;
}

/**
 * Renders blocks in the standard layout, or into `{{content}}` of an HTML layout.
 *
 * @param input The render input.
 * @param blocks The blocks.
 * @param layout The segments of an HTML layout, or null for the standard layout.
 * @returns The HTML.
 */
async function renderBlocks(
	input: RenderInput,
	blocks: readonly Block[],
	layout: Segments | null,
): Promise<string> {
	const context = blockContext(input);
	if (layout === null) {
		const { locale, origin, prepared, preheader, subject, unsubscribe } = input;
		const layoutContext = {
			brand: prepared.brand,
			locale,
			origin,
			theme: context.theme,
			unsubscribe,
		};
		const rows = createElement(BlockRows, { blocks, context });
		return renderDocument(
			createElement(StandardLayout, { context: layoutContext, preheader, subject }, rows),
		);
	}
	const content = await renderFragment(createElement(BlockContent, { blocks, context }));
	const { origin, resolve } = input;
	const html = joinHtml(withStyleInHead(layout, COLUMN_STYLE), { content, origin, resolve });
	return withUnsubscribeLine(await withPreheader(html, input.preheader), layout, input);
}

/**
 * Renders the HTML of the mail with markers.
 *
 * @param input The prepared source, the resolver and the render settings.
 * @returns The HTML.
 */
async function renderHtml(input: RenderInput): Promise<string> {
	const { body } = input.prepared;
	if (body.kind === 'blocks') return renderBlocks(input, body.blocks, body.layout);
	const { origin, resolve } = input;
	const html = joinHtml(body.segments, { origin, resolve });
	return withUnsubscribeLine(await withPreheader(html, input.preheader), body.segments, input);
}

/**
 * Removes the trailing slashes of an origin.
 *
 * @param origin The origin.
 * @returns The origin without them.
 */
function trimOrigin(origin: string): string {
	const clean = stripMarkers(origin);
	let end = clean.length;
	while (end > 0 && clean.charAt(end - 1) === '/') end -= 1;
	return clean.slice(0, end);
}

interface MailInput {
	readonly prepared: Prepared;
	readonly refs: readonly Readonly<PlaceholderRef>[];
	readonly brandValues: ReadonlyMap<string, string>;
	/** The fixed values, without markers. */
	readonly fixed: ReadonlyMap<string, string>;
	readonly media: ReadonlyMap<string, MediaInfo>;
	readonly origin: string;
	readonly locale: Locale;
	/** Whether the mail has the unsubscribe link. */
	readonly unsubscribe: boolean;
}

/**
 * Renders a prepared source with a marker per slot and splits it into parts.
 *
 * @param input The prepared source, its placeholders, the brand values and the render settings.
 * @returns The compiled mail.
 */
async function renderMail(input: MailInput): Promise<CompiledMail> {
	const { locale, media, origin, prepared } = input;
	const { fixed } = input;
	const table = slotTable(input.unsubscribe ? [...input.refs, UNSUBSCRIBE_REF] : input.refs, fixed);
	const resolve = resolverFor(table, { brand: input.brandValues, fixed });
	const subject = cleanHeaderText(joinSegments(prepared.subject, resolve));
	const preheader = cleanHeaderText(joinSegments(prepared.preheader, resolve));
	const unsubscribe = input.unsubscribe ? resolve(UNSUBSCRIBE_REF) : null;
	const html = await renderHtml({
		locale,
		media,
		origin,
		preheader,
		prepared,
		resolve,
		sectionOf: sectionsFor(table),
		subject,
		unsubscribe,
	});
	const text = toPlainText(html, PLAIN_TEXT_OPTIONS).replaceAll(BLANK_LINES, '\n\n').trim();
	return {
		html: splitParts(html),
		preheader: splitParts(preheader),
		slots: table.slots,
		subject: splitParts(subject),
		text: moveSeparatorsIntoSections(splitParts(text)),
	};
}

/** A mail without the unsubscribe link: the default of a preview, a system mail and a sample. */
const WITHOUT_UNSUBSCRIBE: CompileOptions = { unsubscribe: false };

/**
 * Compiles a template for sending or a preview.
 *
 * @param source The subject, preview text, body and images.
 * @param brand The brand.
 * @param appOrigin The origin of the app (`APP_URL`), for absolute image URLs.
 * @param locale The language of the layout's fixed texts.
 * @param options Whether the mail has the unsubscribe link (without by default) and the fixed
 *   values.
 * @returns The compiled mail, the missing required brand values, or why the source is invalid.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function compileMail(
	source: Readonly<MailSource>,
	brand: Brand,
	appOrigin: string,
	locale: Locale = DEFAULT_LOCALE,
	options: CompileOptions = WITHOUT_UNSUBSCRIBE,
): Promise<CompileResult> {
	const prepared = prepare(source, brand);
	if (!prepared.ok) return prepared;
	const refs = allRefs(prepared);
	if (!options.unsubscribe && hasUnsubscribe(refs)) return fail('unsubscribe');
	const origin = trimOrigin(appOrigin);
	const brandValues = brandPlaceholderValues(prepared.brand, origin);
	const missingBrand = missingBrandKeys(refs, brandValues);
	if (missingBrand.length > 0) return { missingBrand, ok: false };
	const mail = await renderMail({
		brandValues,
		fixed: strippedValues(options.fixed),
		locale,
		media: source.media,
		origin,
		prepared,
		refs,
		unsubscribe: options.unsubscribe,
	});
	return { mail, ok: true };
}

export { compileMail };
export type {
	CompiledMail,
	CompileFailure,
	CompileOptions,
	CompileResult,
	MailBody,
	MailLayout,
	MailSource,
	MediaInfo,
};
