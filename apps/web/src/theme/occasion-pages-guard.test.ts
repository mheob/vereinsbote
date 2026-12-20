import { readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

/** The app's sources, relative to this test. */
const SOURCE_ROOT = new URL('../', import.meta.url);

/** The folders of the occasion pages (interface stage 5) and the files of the send flow. */
const FOLDERS = ['components/invoices/', 'components/occasions/', 'routes/occasions/'];
const SEND_FLOW_FILES = new Set([
	'components/sending/attachment-step.tsx',
	'components/sending/confirm-dialog.tsx',
	'components/sending/preview-step.tsx',
	'components/sending/recipient-step.tsx',
	'components/sending/send-flow.tsx',
	'components/sending/test-mail-button.tsx',
]);

/** The old class lists of the buttons, which `buttonClass` replaces. */
const OLD_BUTTON_CLASS = /\b(?:danger|primary|secondary)ButtonClass\b/u;

/** The old box of a dialog; the new one is a card (`rounded-card border border-line`). */
const OLD_DIALOG_BOX = /rounded-md bg-surface/u;

/**
 * Whether the occasion pages own a file.
 *
 * @param path The path relative to `src`.
 * @returns Whether the guard reads it.
 */
function isChecked(path: string): boolean {
	return (
		path.endsWith('.tsx') &&
		!path.endsWith('.test.tsx') &&
		(SEND_FLOW_FILES.has(path) || FOLDERS.some((folder) => path.startsWith(folder)))
	);
}

/**
 * Whether a source still holds an old class list.
 *
 * @param text The source.
 * @returns Whether it does.
 */
function hasOldClasses(text: string): boolean {
	return OLD_BUTTON_CLASS.test(text) || OLD_DIALOG_BOX.test(text);
}

/**
 * Whether a path is a page of the area (not the layout).
 *
 * @param path The path relative to `src`.
 * @returns Whether it is.
 */
function isPage(path: string): boolean {
	return path.startsWith('routes/occasions/') && !path.endsWith('route.tsx');
}

/**
 * The checked sources.
 *
 * @returns The path and the text of each.
 */
async function checkedSources(): Promise<readonly (readonly [string, string])[]> {
	const paths = await readdir(SOURCE_ROOT, { recursive: true });
	return Promise.all(
		paths
			.filter((path) => isChecked(path))
			.map(async (path) => [path, await readFile(new URL(path, SOURCE_ROOT), 'utf8')] as const),
	);
}

describe('the occasion pages', () => {
	it('use the building blocks for buttons and dialogs', async () => {
		const sources = await checkedSources();
		const hits = sources.filter(([, text]) => hasOldClasses(text)).map(([path]) => path);

		expect(sources.length).toBeGreaterThan(10);
		expect(hits).toStrictEqual([]);
	});

	it('put every page of the area into `Page`', async () => {
		const sources = await checkedSources();
		const pages = sources.filter(([path]) => isPage(path));
		const without = pages.filter(([, text]) => !text.includes('<Page')).map(([path]) => path);

		expect(pages).toHaveLength(5);
		expect(without).toStrictEqual([]);
	});

	it('use the `Switch` building block for the active setting', async () => {
		const sources = await checkedSources();
		const own = sources.filter(([, text]) => /\bSwitchField\b/u.test(text)).map(([path]) => path);

		expect(own).toStrictEqual([]);
	});
});
