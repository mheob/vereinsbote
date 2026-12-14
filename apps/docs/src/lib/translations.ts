import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/** The folder of the English pages; German pages sit at the root of `src/content/docs`. */
const ENGLISH_PREFIX = 'en/';

/** Matches the extensions of content pages. */
const PAGE_EXTENSION = /\.mdx?$/u;

/**
 * Orders strings by code points, independent of the locale.
 * @param a One string.
 * @param b The other string.
 * @returns A negative number, zero or a positive number, as `Array#toSorted` expects.
 */
function compareCodePoints(a: string, b: string): number {
	return Number(a > b) - Number(a < b);
}

/**
 * Finds the pages that exist in only one language. The German page `install/vercel` and the English
 * page `en/install/vercel` belong together.
 * @param slugs Paths of the pages, relative to `src/content/docs`, without extension.
 * @returns The missing counterparts, sorted by code points.
 */
export function missingTranslations(slugs: readonly string[]): readonly string[] {
	const existing = new Set(slugs);
	const missing = slugs
		.map((slug) =>
			slug.startsWith(ENGLISH_PREFIX) ? slug.slice(ENGLISH_PREFIX.length) : ENGLISH_PREFIX + slug,
		)
		.filter((counterpart) => !existing.has(counterpart));
	return missing.toSorted(compareCodePoints);
}

/**
 * Lists the content pages (`.md` and `.mdx`) below a folder. Build and test code only, never in the
 * browser.
 * @param root The folder `src/content/docs`.
 * @returns Paths relative to `root` with `/` as separator, without extension.
 */
export async function contentSlugs(root: URL): Promise<readonly string[]> {
	const entries = await readdir(fileURLToPath(root), { recursive: true });
	return entries
		.map((entry) => entry.replaceAll('\\', '/'))
		.filter((entry) => PAGE_EXTENSION.test(entry))
		.map((entry) => entry.replace(PAGE_EXTENSION, ''));
}
