import { describe, expect, it } from 'vite-plus/test';

import type { Part } from './parts';
import {
	moveSeparatorsIntoSections,
	referencesMarker,
	sectionMarkers,
	slotMarker,
	splitParts,
} from './parts';

const [OPEN_2, CLOSE_2] = sectionMarkers(2);
const [OPEN_3, CLOSE_3] = sectionMarkers(3);

const text = (value: string): Part => ({ kind: 'text', value });
const slot = (index: number): Part => ({ index, kind: 'slot' });
const section = (index: number, ...parts: readonly Part[]): Part => ({
	index,
	kind: 'section',
	parts,
});
/**
 * A section as the plain text renders it: on lines of its own, with a blank line on each side.
 *
 * @param index The index of its slot.
 * @returns The section.
 */
const note = (index: number): Part => section(index, text('\n\n'), slot(index), text('\n\n'));

describe(sectionMarkers, () => {
	it('writes the bracket of the section before its index', () => {
		expect(sectionMarkers(12)).toStrictEqual(['\uE000[12\uE001', '\uE000]12\uE001']);
	});
});

describe(splitParts, () => {
	it('splits a text at its slot markers', () => {
		expect(splitParts(`Hallo ${slotMarker(0)}, ${slotMarker(1)}`)).toStrictEqual([
			text('Hallo '),
			slot(0),
			text(', '),
			slot(1),
		]);
	});

	it('makes a section of the text between its markers', () => {
		const rendered = `<p>A</p>${OPEN_2}<p>${slotMarker(2)}</p>${CLOSE_2}<p>B</p>`;

		expect(splitParts(rendered)).toStrictEqual([
			text('<p>A</p>'),
			section(2, text('<p>'), slot(2), text('</p>')),
			text('<p>B</p>'),
		]);
	});

	it('nests sections and keeps neighbouring ones apart', () => {
		const rendered = `${OPEN_2}a${OPEN_3}${slotMarker(3)}${CLOSE_3}${CLOSE_2}${OPEN_3}b${CLOSE_3}`;

		const inner = section(3, slot(3));

		expect(splitParts(rendered)).toStrictEqual([
			section(2, text('a'), inner),
			section(3, text('b')),
		]);
	});

	it('drops a close marker without its open marker and keeps an unclosed section as text', () => {
		expect(splitParts(`a${CLOSE_2}b${OPEN_3}c${CLOSE_2}d`)).toStrictEqual([
			text('a'),
			text('b'),
			text('c'),
			text('d'),
		]);
	});
});

describe(moveSeparatorsIntoSections, () => {
	it('moves the blank line before a section into it, so leaving it out leaves one', () => {
		const parts = [text('A\n\n'), section(2, text('\n\n'), slot(2), text('\n\n')), text('\n\nB')];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual([
			text('A'),
			section(2, text('\n\n'), slot(2)),
			text('\n\nB'),
		]);
	});

	it('takes the blank line after a section at the start', () => {
		const parts = [section(2, slot(2), text('\n\n')), text('\n\nB')];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual([
			section(2, slot(2), text('\n\n')),
			text('B'),
		]);
	});

	it('gives each of two neighbouring sections its own blank line', () => {
		const parts = [
			text('A\n\n'),
			section(2, text('\n\n'), slot(2), text('\n\n')),
			text('\n\n'),
			section(3, text('\n\n'), slot(3), text('\n\n')),
			text('\n\nB'),
		];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual([
			text('A'),
			section(2, text('\n\n'), slot(2)),
			section(3, text('\n\n'), slot(3)),
			text('\n\nB'),
		]);
	});

	it('gives a section right behind another its own blank line before it', () => {
		const parts = [text('A\n\n'), note(2), note(3), text('\n\nB')];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual([
			text('A'),
			section(2, text('\n\n'), slot(2)),
			section(3, text('\n\n'), slot(3)),
			text('\n\nB'),
		]);
	});

	it('gives sections at the start the blank line after each', () => {
		const parts = [note(2), note(3), text('\n\nB')];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual([
			section(2, slot(2), text('\n\n')),
			section(3, slot(3), text('\n\n')),
			text('B'),
		]);
	});

	it('keeps parts without sections as they are', () => {
		const parts = [text('A\n\n'), slot(0), text(' B')];

		expect(moveSeparatorsIntoSections(parts)).toStrictEqual(parts);
	});
});

describe(referencesMarker, () => {
	it('finds a character reference to a marker character only', () => {
		expect(referencesMarker('a &#xE000; b')).toBe(true);
		expect(referencesMarker('a &#57345 b')).toBe(true);
		expect(referencesMarker('a &#xE002; &amp; b')).toBe(false);
	});
});
