import { describe, expect, it } from 'vite-plus/test';

import { encodeAsEntities, mailtoLinkHtml } from './email';

const ADDRESS = 'contact@example.org';

/**
 * Reads numeric character references back, like a browser does.
 * @param html The HTML with references.
 * @returns The text the references stand for.
 */
function decodeEntities(html: string): string {
	return html.replaceAll(/&#\d+;/gu, (reference) =>
		String.fromCodePoint(Number(reference.slice(2, -1))),
	);
}

describe(encodeAsEntities, () => {
	it('writes every character as a numeric character reference', () => {
		expect(encodeAsEntities('a@b')).toBe('&#97;&#64;&#98;');
	});

	it('leaves nothing of the text in the clear', () => {
		const encoded = encodeAsEntities(ADDRESS);

		expect(encoded).not.toContain('@');
		expect(encoded).not.toContain('example');
	});

	it('gives the text back when it is decoded', () => {
		expect(decodeEntities(encodeAsEntities(ADDRESS))).toBe(ADDRESS);
	});
});

describe(mailtoLinkHtml, () => {
	const html = mailtoLinkHtml(ADDRESS);

	it('does not carry the address in the clear', () => {
		expect(html).not.toContain('@');
		expect(html).not.toContain('example.org');
		expect(html).not.toContain(ADDRESS);
	});

	it('is a mailto link whose text is the address', () => {
		expect(decodeEntities(html)).toBe(`<a href="mailto:${ADDRESS}">${ADDRESS}</a>`);
	});

	it('keeps the markup of the link readable, not encoded', () => {
		expect(html).toMatch(/^<a href="mailto:[^"]+">[^<]+<\/a>$/u);
	});
});
