/*
 * Sections in a text block: a paragraph that holds nothing but the personal note is left out when
 * the note is empty. A block of that paragraph alone is a section as a whole, its row included; in
 * a block of several nodes the paragraph itself is one, and it carries its gap towards the rest, so
 * that leaving it out leaves the block as if it had never been there.
 */
import type { InlineNode, Paragraph, TextDoc } from '@/mail/blocks/text-doc';

import type { SectionMarkers, SectionOf } from './inline-text';

const NO_NODES: readonly InlineNode[] = [];

/** The space around a node of a text block, in pixels. */
interface NodeSpace {
	readonly before: number;
	readonly after: number;
}

/**
 * The markers of a paragraph that is left out when its value is empty: after trimming it holds
 * nothing but one placeholder that has a section (the personal note without a fallback).
 *
 * @param paragraph The paragraph.
 * @param sectionOf The markers of a placeholder's section.
 * @returns The markers, or null for any other paragraph.
 */
function paragraphSection(paragraph: Paragraph, sectionOf: SectionOf): SectionMarkers | null {
	const nodes = (paragraph.content ?? NO_NODES).filter(
		(node) => node.type !== 'text' || node.text.trim() !== '',
	);
	const [only] = nodes;
	return nodes.length === 1 && only?.type === 'placeholder' ? sectionOf(only.attrs) : null;
}

/**
 * The markers of a text block that is a single paragraph left out when its value is empty: the
 * whole block is the section then, its row included.
 *
 * @param doc The document of the block.
 * @param sectionOf The markers of a placeholder's section.
 * @returns The markers, or null for any other block.
 */
function textDocSection(doc: TextDoc, sectionOf: SectionOf): SectionMarkers | null {
	const [only] = doc.content;
	return doc.content.length === 1 && only?.type === 'paragraph'
		? paragraphSection(only, sectionOf)
		: null;
}

/**
 * The markers of each node of a text block of several nodes. A block of one node has none: it is
 * a section as a whole or not at all (`textDocSection`).
 *
 * @param doc The document of the block.
 * @param sectionOf The markers of a placeholder's section.
 * @returns Per node, its markers or null.
 */
function nodeSections(doc: TextDoc, sectionOf: SectionOf): (SectionMarkers | null)[] {
	const several = doc.content.length > 1;
	return doc.content.map((node) =>
		several && node.type === 'paragraph' ? paragraphSection(node, sectionOf) : null,
	);
}

/**
 * The space around each node of a text block. A section carries the gap towards the other nodes
 * itself, below when another node follows, else above; the other nodes are spaced as if it were
 * not there. So a section left out leaves the gaps of the rest as they would be without it.
 *
 * @param sections Per node, whether it is a section.
 * @param gap The space between two nodes, in pixels.
 * @returns The space per node.
 */
function nodeSpaces(sections: readonly boolean[], gap: number): NodeSpace[] {
	const lastOther = sections.lastIndexOf(false);
	return sections.map((section, index) => {
		const otherFollows = index < lastOther;
		if (!section || otherFollows) return { after: otherFollows ? gap : 0, before: 0 };
		const otherPrecedes = sections.slice(0, index).includes(false);
		return { after: 0, before: otherPrecedes ? gap : 0 };
	});
}

export { nodeSections, nodeSpaces, textDocSection };
export type { NodeSpace };
