import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

import { contrastRatio } from '@/mail/brand/contrast';

/** WCAG 2.2 AA: text against its background. */
const TEXT = 4.5;
/** WCAG 2.2 AA: borders of controls and focus rings against their background (1.4.11). */
const NON_TEXT = 3;

type Tokens = Readonly<Record<string, string>>;

/** Token in front, token behind, the least ratio. */
type Pair = readonly [string, string, number];

const PAIRS: readonly Pair[] = [
	['fg', 'surface', TEXT],
	['fg', 'canvas', TEXT],
	['fg-muted', 'surface', TEXT],
	['fg-muted', 'canvas', TEXT],
	['fg-muted', 'surface-muted', TEXT],
	['brand', 'surface', TEXT],
	['on-brand', 'brand', TEXT],
	['on-brand', 'brand-strong', TEXT],
	['danger', 'surface', TEXT],
	['on-danger', 'danger', TEXT],
	['danger', 'danger-soft', TEXT],
	['success', 'success-soft', TEXT],
	['warning', 'warning-soft', TEXT],
	['brand', 'brand-soft', TEXT],
	['paper-fg', 'paper', TEXT],
	['paper-link', 'paper', TEXT],
	['fg', 'highlight', TEXT],
	['line-strong', 'surface', NON_TEXT],
	['line-strong', 'canvas', NON_TEXT],
	['focus', 'surface', NON_TEXT],
	['focus', 'canvas', NON_TEXT],
];

/**
 * The colour tokens (`--vb-<name>: #rrggbb`) of the first block after a marker. The blocks of
 * tokens hold no nested braces, so the block ends at the first `}`.
 *
 * @param css The style sheet.
 * @param marker The text that opens the block, e.g. a selector or an at-rule.
 * @returns The tokens by name, without the prefix.
 */
function tokensAfter(css: string, marker: string): Tokens {
	const start = css.indexOf(marker);
	if (start === -1) return {};
	const block = css.slice(start, css.indexOf('}', start));
	const tokens: Record<string, string> = {};
	for (const { groups } of block.matchAll(
		/--vb-(?<name>[a-z-]+):\s*(?<value>#[0-9a-f]{6})\s*;/giu,
	)) {
		if (groups?.name !== undefined && groups.value !== undefined) {
			tokens[groups.name] = groups.value.toLowerCase();
		}
	}
	return tokens;
}

/**
 * The four blocks of tokens of `styles.css`.
 *
 * @returns The light, dark, system-dark and print tokens.
 */
async function themes(): Promise<Readonly<Record<'dark' | 'light' | 'print' | 'system', Tokens>>> {
	const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
	return {
		dark: tokensAfter(css, ":root[data-theme='dark'] {"),
		light: tokensAfter(css, ':root {'),
		print: tokensAfter(css, '@media print'),
		system: tokensAfter(css, '@media (prefers-color-scheme: dark)'),
	};
}

/**
 * The pairs of a theme below their least ratio; a missing token counts as no contrast.
 *
 * @param tokens The theme.
 * @returns Each failing pair as „front on back: ratio“.
 */
function failingPairs(tokens: Tokens): readonly string[] {
	return PAIRS.flatMap(([fore, back, least]) => {
		const first = tokens[fore];
		const second = tokens[back];
		const ratio = first === undefined || second === undefined ? 1 : contrastRatio(first, second);
		return ratio >= least ? [] : [`${fore} on ${back}: ${ratio.toFixed(2)}`];
	});
}

describe('the theme tokens', () => {
	it('meet WCAG 2.2 AA in the light theme', async () => {
		const { light } = await themes();

		expect(failingPairs(light)).toStrictEqual([]);
	});

	it('meet WCAG 2.2 AA in the dark theme', async () => {
		const { dark } = await themes();

		expect(failingPairs(dark)).toStrictEqual([]);
	});

	it('follow the system with the same dark values as the dark theme', async () => {
		const { dark, system } = await themes();

		expect(Object.keys(dark).length).toBeGreaterThan(0);
		expect(system).toStrictEqual(dark);
	});

	it('print with the light values', async () => {
		const { light, print } = await themes();

		expect(Object.keys(light).length).toBeGreaterThan(0);
		expect(print).toStrictEqual(light);
	});

	it('keep the paper of the mail the same in both themes', async () => {
		const { dark, light } = await themes();

		expect([light.paper, light['paper-fg']]).toStrictEqual(['#ffffff', '#101828']);
		expect([dark.paper, dark['paper-fg'], dark['paper-link']]).toStrictEqual([
			light.paper,
			light['paper-fg'],
			light['paper-link'],
		]);
	});
});
