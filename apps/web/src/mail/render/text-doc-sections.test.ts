import { describe, expect, it } from 'vite-plus/test';

import type { InlineNode, Paragraph, TextDoc } from '@/mail/blocks/text-doc';
import type { PlaceholderRef } from '@/mail/placeholders/syntax';

import type { SectionMarkers } from './inline-text';
import { nodeSections, nodeSpaces, textDocSection } from './text-doc-sections';

const MARKERS: SectionMarkers = ['[', ']'];
const GAP = 16;

/**
 * The markers of a section for the note without a fallback only.
 *
 * @param ref The placeholder.
 * @returns The markers, or null.
 */
const sectionOf = (ref: Readonly<PlaceholderRef>): SectionMarkers | null =>
	ref.key === 'invoice.note' && ref.fallback === null ? MARKERS : null;

const text = (value: string): InlineNode => ({ text: value, type: 'text' });
const placeholder = (key: string, fallback: string | null = null): InlineNode => ({
	attrs: { fallback, key },
	type: 'placeholder',
});
const paragraph = (...content: readonly InlineNode[]): Paragraph => ({
	content,
	type: 'paragraph',
});
const doc = (...content: readonly TextDoc['content'][number][]): TextDoc => ({
	content,
	type: 'doc',
});

const NOTE = paragraph(text(' '), placeholder('invoice.note'), text('  '));
const OTHER = paragraph(text('Eins'));
const HINT = paragraph(text('Hinweis: '), placeholder('invoice.note'));
const WITH_FALLBACK = paragraph(placeholder('invoice.note', 'Danke'));
const FIRST_NAME = paragraph(placeholder('contact.firstName'));

describe(textDocSection, () => {
	it('makes a block of the note alone a section, spaces around it allowed', () => {
		expect(textDocSection(doc(NOTE), sectionOf)).toBe(MARKERS);
	});

	it.each([
		['other text in the paragraph', doc(HINT)],
		['a fallback', doc(WITH_FALLBACK)],
		['another placeholder', doc(FIRST_NAME)],
		['a second node', doc(NOTE, OTHER)],
		['an empty paragraph', doc({ type: 'paragraph' })],
		['a list', doc({ content: [{ content: [NOTE], type: 'listItem' }], type: 'bulletList' })],
	])('makes no section of a block with %s', (_name, block) => {
		expect(textDocSection(block, sectionOf)).toBeNull();
	});
});

describe(nodeSections, () => {
	it('marks the paragraphs of the note alone in a block of several nodes', () => {
		expect(nodeSections(doc(OTHER, NOTE, OTHER), sectionOf)).toStrictEqual([null, MARKERS, null]);
	});

	it('marks no node of a block of one node', () => {
		expect(nodeSections(doc(NOTE), sectionOf)).toStrictEqual([null]);
	});
});

describe(nodeSpaces, () => {
	it('puts the gap below every node but the last without sections', () => {
		expect(nodeSpaces([false, false, false], GAP)).toStrictEqual([
			{ after: GAP, before: 0 },
			{ after: GAP, before: 0 },
			{ after: 0, before: 0 },
		]);
	});

	it('gives a section between others the gap below it', () => {
		expect(nodeSpaces([false, true, false], GAP)).toStrictEqual([
			{ after: GAP, before: 0 },
			{ after: GAP, before: 0 },
			{ after: 0, before: 0 },
		]);
	});

	it('gives a section at the end the gap above it, and the node before it none', () => {
		expect(nodeSpaces([false, true, true], GAP)).toStrictEqual([
			{ after: 0, before: 0 },
			{ after: 0, before: GAP },
			{ after: 0, before: GAP },
		]);
	});

	it('gives a section at the start the gap below it', () => {
		expect(nodeSpaces([true, false], GAP)).toStrictEqual([
			{ after: GAP, before: 0 },
			{ after: 0, before: 0 },
		]);
	});

	it('gives sections without other nodes no gap', () => {
		expect(nodeSpaces([true, true], GAP)).toStrictEqual([
			{ after: 0, before: 0 },
			{ after: 0, before: 0 },
		]);
	});
});
