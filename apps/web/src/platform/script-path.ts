/*
 * Whether the file of a browser frame is a script file (design 7.2, 8.2): the rule of the server's
 * browser event and of the reporter in the browser. In a module of its own, without imports, so
 * the reporter can use it without pulling in server code. Chrome and Firefox name a frame of an
 * inline script after the page, and the path of a page may hold a token (`/unsubscribe/…`) or an
 * ID (`/contacts/…`): only the path of a script file may leave the browser and reach an event.
 */

const BROWSER_PATH = /^\/[\w./-]{1,200}$/u;
const SCRIPT_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx'] as const;
// Only an HTTP(S) origin falls away: `file:` would leave a local path (a home directory), and the
// app's own scripts never come from an extension, a `blob:` or a `data:` URL.
const HTTP_ORIGIN = /^https?:\/\/[^/]*/iu;
const NOT_FOUND = -1;

/**
 * Cuts a file name at its query or fragment. Linear string operations: a regular expression
 * with `.*` or `[^/]*` before `$` backtracks.
 *
 * @param filename A file name or URL.
 * @returns The part before the first `?` or `#`.
 */
function dropQueryAndFragment(filename: string): string {
	const cut = filename.search(/[?#]/u);
	return cut === NOT_FOUND ? filename : filename.slice(0, cut);
}

/**
 * Whether a path names a script file: a plain path of at most 200 characters after the slash that
 * ends in `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts` or `.tsx`.
 *
 * @param path The path of a frame, without origin, query and fragment.
 * @returns True for the path of a script file.
 */
function isBrowserScriptPath(path: string): boolean {
	return BROWSER_PATH.test(path) && SCRIPT_EXTENSIONS.some((extension) => path.endsWith(extension));
}

/**
 * The path of the script file a browser frame names: query, fragment and an HTTP(S) origin fall
 * away, and only the path of a script file stays.
 *
 * @param filename The file of a frame, without its line and column: a URL or a path.
 * @returns The path, or null for anything that names no script file.
 */
function browserScriptPath(filename: string): string | null {
	const path = dropQueryAndFragment(filename).replace(HTTP_ORIGIN, '');
	return isBrowserScriptPath(path) ? path : null;
}

export { browserScriptPath, dropQueryAndFragment, isBrowserScriptPath };
