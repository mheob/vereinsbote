import { readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

/** The app's sources, relative to this test. */
const SOURCE_ROOT = new URL('../', import.meta.url);

/**
 * A Tailwind class with a palette colour (`bg-white`, `text-gray-600`, `border-red-700/50` …).
 * Components name the theme's tokens instead (`theme/tokens.test.ts`), so both themes work.
 */
const PALETTE_CLASS =
	/\b(?:bg|text|border|outline|ring|divide|fill|stroke|decoration|placeholder|accent|from|to)-(?:white|black|gray|slate|zinc|neutral|stone|blue|red|green|amber|yellow|orange|emerald|sky|indigo|violet|purple|fuchsia|pink|rose|lime|teal|cyan)(?:-\d{2,3})?(?:\/\d+)?\b/gu;

/** A palette colour inside an arbitrary value (`shadow-[inset_0_0_0_3px_white]`, `bg-[black]`). */
const PALETTE_IN_ARBITRARY_VALUE = /-\[(?:[^\]\s]*_)?(?:white|black)\]/gu;

/**
 * Whether a file is checked: the app's TypeScript sources, without tests and without the mail
 * code, which renders the club's own design.
 *
 * @param path The path relative to `src`.
 * @returns Whether the guard reads it.
 */
function isChecked(path: string): boolean {
	return (
		/\.tsx?$/u.test(path) &&
		!/\.test\.tsx?$/u.test(path) &&
		!path.startsWith('mail/') &&
		path !== 'routeTree.gen.ts'
	);
}

/**
 * The palette classes in the checked sources.
 *
 * @returns Each hit as „path: class“.
 */
async function paletteClasses(): Promise<readonly string[]> {
	const paths = await readdir(SOURCE_ROOT, { recursive: true });
	const checked = paths.filter((path) => isChecked(path));
	const hits = await Promise.all(
		checked.map(async (path) => {
			const source = await readFile(new URL(path, SOURCE_ROOT), 'utf8');
			return [
				...source.matchAll(PALETTE_CLASS),
				...source.matchAll(PALETTE_IN_ARBITRARY_VALUE),
			].map(([match]) => `${path}: ${match}`);
		}),
	);
	return hits.flat();
}

/** An import of the old class lists, which the building blocks in `components/ui` replaced. */
const OLD_STYLES_IMPORT = /from '(?:@\/components\/|\.\/|\.\.\/)styles'/u;

/**
 * The checked sources that still import `@/components/styles`.
 *
 * @returns The paths.
 */
async function oldStylesImports(): Promise<readonly string[]> {
	const paths = await readdir(SOURCE_ROOT, { recursive: true });
	const checked = paths.filter((path) => /\.tsx?$/u.test(path) && path !== 'routeTree.gen.ts');
	const hits = await Promise.all(
		checked.map(async (path) => {
			const source = await readFile(new URL(path, SOURCE_ROOT), 'utf8');
			return OLD_STYLES_IMPORT.test(source) ? [path] : [];
		}),
	);
	return hits.flat();
}

describe('the palette guard', () => {
	it('finds no palette colour outside the mail code', async () => {
		await expect(paletteClasses()).resolves.toStrictEqual([]);
	});

	it('finds no import of the old class lists', async () => {
		await expect(oldStylesImports()).resolves.toStrictEqual([]);
	});
});
