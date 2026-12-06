/*
 * Placeholders while rendering: the compiler hands the renderer a function that gives the text a
 * placeholder stands for, a brand value or a slot marker, and one that gives the markers of a
 * section for a placeholder whose paragraph is left out when its value is empty.
 */
import type { ReactNode } from 'react';

import type { InlineNode } from '@/mail/blocks/text-doc';
import type { PlaceholderRef } from '@/mail/placeholders/syntax';

/** The text a placeholder stands for while rendering: a brand value or a slot marker. */
type ResolvePlaceholder = (ref: Readonly<PlaceholderRef>) => string;

/** The markers before and after a section. */
type SectionMarkers = readonly [open: string, close: string];

/**
 * The markers of the section around the paragraph of a placeholder that stands alone in it and
 * is left out when its value is empty (the personal note); null for any other placeholder.
 */
type SectionOf = (ref: Readonly<PlaceholderRef>) => SectionMarkers | null;

/** A rendered element and the markers of its section, or null when it is no section. */
type SectionedElement = readonly [element: ReactNode, markers: SectionMarkers | null];

/**
 * The text of a heading or a button label: its text nodes and resolved placeholders.
 *
 * @param nodes The inline nodes; a line break becomes a space.
 * @param resolve The placeholder values.
 * @returns The text.
 */
function inlineText(nodes: readonly InlineNode[], resolve: ResolvePlaceholder): string {
	return nodes
		.map((node) => {
			if (node.type === 'text') return node.text;
			if (node.type === 'placeholder') return resolve(node.attrs);
			return ' ';
		})
		.join('');
}

/**
 * Elements with the markers of their sections around them. Neighbouring markers are joined into
 * one text, so the renderer puts no comment between them.
 *
 * @param elements The elements in order, each with its markers or null.
 * @returns The children: elements and marker texts.
 */
function withSectionMarkers(elements: readonly SectionedElement[]): ReactNode[] {
	const children: ReactNode[] = [];
	const pushMarker = (marker: string): void => {
		const last = children.length - 1;
		const previous = children[last];
		if (typeof previous === 'string') children[last] = previous + marker;
		else children.push(marker);
	};
	for (const [element, markers] of elements) {
		if (markers === null) {
			children.push(element);
		} else {
			pushMarker(markers[0]);
			children.push(element);
			pushMarker(markers[1]);
		}
	}
	return children;
}

export { inlineText, withSectionMarkers };
export type { ResolvePlaceholder, SectionedElement, SectionMarkers, SectionOf };
