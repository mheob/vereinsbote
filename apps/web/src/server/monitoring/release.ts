/**
 * The release of every error event: the app's name and the version of `apps/web/package.json`.
 * A function, not a constant: the Playwright global setup loads this module through the database
 * code without Vite, where `import.meta.env` does not exist until a build replaces it.
 *
 * @returns The release.
 */
export function release(): string {
	return `vereinsbote@${import.meta.env.VITE_VB_VERSION}`;
}
