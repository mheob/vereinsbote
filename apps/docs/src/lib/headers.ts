import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { compareCodePoints } from './sort';

const SCRIPT = /<script\b(?<attributes>[^>]*)>(?<content>[\s\S]*?)<\/script>/gu;
const STYLE = /<style\b[^>]*>(?<content>[\s\S]*?)<\/style>/gu;
const SRC_ATTRIBUTE = /\ssrc\s*=/u;
/**
 * The longest line Cloudflare takes in `_headers`, counted over the whole line: indentation, name
 * and value. Its docs do not say what happens to a longer one, so the build fails instead.
 */
const MAX_LINE_LENGTH = 2000;

/**
 * One CSP hash source.
 * @param content The text of an inline script or style, exactly as in the HTML.
 * @returns `'sha256-<base64>'`.
 */
function hashSource(content: string): string {
	return `'sha256-${createHash('sha256').update(content).digest('base64')}'`;
}

/** The hashes of a page's inline scripts and styles, as CSP sources (`'sha256-…'`). */
export type InlineHashes = Readonly<{ scripts: readonly string[]; styles: readonly string[] }>;

/**
 * Finds the inline scripts and styles of a page. Starlight and Astro inline small scripts and
 * styles; the CSP allows exactly these by their hashes.
 * @param html The HTML of a built page.
 * @returns The hashes in the order of their first occurrence, each once.
 */
export function inlineHashes(html: string): InlineHashes {
	const scripts = [...html.matchAll(SCRIPT)]
		.filter((match) => !SRC_ATTRIBUTE.test(match.groups?.attributes ?? ''))
		.map((match) => hashSource(match.groups?.content ?? ''));
	const styles = [...html.matchAll(STYLE)].map((match) => hashSource(match.groups?.content ?? ''));
	return { scripts: [...new Set(scripts)], styles: [...new Set(styles)] };
}

/**
 * The Content Security Policy of the website: everything from its own origin, inline code only by
 * hash. `'wasm-unsafe-eval'` lets the search (Pagefind) compile its WebAssembly; it allows no
 * `eval`. `style-src-attr 'unsafe-inline'`: Starlight sets `style` attributes (icon sizes, hidden
 * elements), which a hash cannot cover.
 * @param hashes The hashes of all inline scripts and styles of the site.
 * @returns The policy as one header value.
 */
export function contentSecurityPolicy(hashes: InlineHashes): string {
	return [
		"default-src 'self'",
		["script-src 'self' 'wasm-unsafe-eval'", ...hashes.scripts].join(' '),
		["style-src 'self'", ...hashes.styles].join(' '),
		"style-src-attr 'unsafe-inline'",
		"img-src 'self' data:",
		"font-src 'self'",
		"connect-src 'self'",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'none'",
		"frame-ancestors 'none'",
	]
		.map((directive) => `${directive};`)
		.join(' ');
}

/**
 * The `_headers` file Cloudflare applies to the static assets of the Worker.
 * @param policy The Content Security Policy.
 * @returns The file's content: the same headers for every path.
 * @throws {Error} When a line is longer than Cloudflare allows (`MAX_LINE_LENGTH`).
 */
export function headersFile(policy: string): string {
	const headers = [
		`Content-Security-Policy: ${policy}`,
		// Two years for the domain and its subdomains; no preload, which cannot be undone quickly.
		'Strict-Transport-Security: max-age=63072000; includeSubDomains',
		'X-Content-Type-Options: nosniff',
		'Referrer-Policy: strict-origin-when-cross-origin',
		'Permissions-Policy: camera=(), microphone=(), geolocation=()',
		'X-Frame-Options: DENY',
		'Cross-Origin-Opener-Policy: same-origin',
	];
	const lines = headers.map((header) => `  ${header}`);
	for (const line of lines) {
		if (line.length > MAX_LINE_LENGTH) {
			const name = line.trim().split(':', 1)[0];
			throw new Error(
				`_headers: the line of ${name} has ${line.length} characters; Cloudflare allows ${MAX_LINE_LENGTH}.`,
			);
		}
	}
	const body = lines.map((line) => `${line}\n`).join('');
	return `# Written by \`astro build\` (src/lib/headers.ts); do not edit.\n/*\n${body}`;
}

/**
 * Writes `_headers` into the build output, with the hashes of the inline scripts and styles of all
 * its pages. Runs after the build (`astro:build:done`).
 * @param dist The build output folder.
 */
export async function writeHeaders(dist: URL): Promise<void> {
	const entries = await readdir(fileURLToPath(dist), { recursive: true });
	const pages = entries.filter((entry) => entry.endsWith('.html')).toSorted(compareCodePoints);
	const htmls = await Promise.all(
		pages.map(async (page) => readFile(new URL(page.replaceAll('\\', '/'), dist), 'utf8')),
	);
	const hashes = htmls.map((html) => inlineHashes(html));
	const policy = contentSecurityPolicy({
		scripts: [...new Set(hashes.flatMap((page) => page.scripts))].toSorted(compareCodePoints),
		styles: [...new Set(hashes.flatMap((page) => page.styles))].toSorted(compareCodePoints),
	});
	await writeFile(new URL('_headers', dist), headersFile(policy));
}
