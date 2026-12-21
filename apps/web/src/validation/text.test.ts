import { describe, expect, it } from 'vite-plus/test';

import {
	CONTROL_CHARACTER_MESSAGE,
	hasControlCharacter,
	hasControlCharacterBesidesLineBreaks,
	hasControlCharacterDeep,
	lineText,
	multilineText,
	searchText,
	withoutControlCharacters,
} from './text';

describe(hasControlCharacter, () => {
	it.each([
		['a NUL', 'Name\u0000Zebra'],
		['a tab', 'a\tb'],
		['a line feed', 'a\nb'],
		['a carriage return', 'a\rb'],
		['an escape', '\u001Bx'],
		['a DEL', 'x\u007F'],
		['a C1 control', 'x\u0085y'],
	])('finds %s', (_label, value) => {
		expect(hasControlCharacter(value)).toBe(true);
	});

	it.each([
		['plain text', 'Sommerfest 2027'],
		['umlauts and an emoji', 'Grüße aus Köln 🎉'],
		['a no-break space', 'a\u00A0b'],
		['an empty text', ''],
	])('accepts %s', (_label, value) => {
		expect(hasControlCharacter(value)).toBe(false);
	});
});

describe(hasControlCharacterBesidesLineBreaks, () => {
	it('allows tab, line feed and carriage return', () => {
		expect(hasControlCharacterBesidesLineBreaks('a\tb\nc\r\nd')).toBe(false);
	});

	it.each(['a\u0000b', 'a\u001Bb', 'a\u007Fb', 'a\u0085b'])('refuses %j', (value) => {
		expect(hasControlCharacterBesidesLineBreaks(value)).toBe(true);
	});
});

describe(withoutControlCharacters, () => {
	it('drops every control character and keeps the rest', () => {
		expect(withoutControlCharacters('Mül\u0000ler\n 1\t')).toBe('Müller 1');
	});
});

describe(searchText, () => {
	const schema = searchText(10);

	it('drops control characters, so a search with a NUL runs as the search without it', () => {
		expect(schema.parse('Mül\u0000ler')).toBe('Müller');
	});

	it('keeps the limit', () => {
		expect(schema.safeParse('x'.repeat(10)).success).toBe(true);
		expect(schema.safeParse('x'.repeat(11)).success).toBe(false);
	});
});

describe('lineText and multilineText', () => {
	it('refuse a control character at the field, with the shared message', () => {
		const result = lineText(10).safeParse('a\u0000b');

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]?.message).toBe(CONTROL_CHARACTER_MESSAGE);
		expect(lineText(10).safeParse('a\nb').success).toBe(false);
		expect(multilineText(10).safeParse('a\u0000b').success).toBe(false);
	});

	it('let a line break through a text of several lines only', () => {
		expect(multilineText(10).safeParse('a\r\nb\tc').success).toBe(true);
		expect(lineText(10).safeParse('a\tb').success).toBe(false);
	});

	it('keep the limit and chain with trim', () => {
		expect(lineText(3).safeParse('abcd').success).toBe(false);
		expect(lineText(3).safeParse('abc').success).toBe(true);
	});
});

describe(hasControlCharacterDeep, () => {
	it('looks into objects and lists, and lets line breaks through', () => {
		expect(hasControlCharacterDeep({ a: [{ b: 'x\u0000' }] })).toBe(true);
		expect(hasControlCharacterDeep({ a: ['Zeile\nzwei', 1, null, true] })).toBe(false);
		expect(hasControlCharacterDeep('plain')).toBe(false);
	});
});
