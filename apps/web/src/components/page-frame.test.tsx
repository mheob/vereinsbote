import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';
import type { FrameInfo } from '@/server/frame';

import { ErrorPage } from './error-pages';
import { PageFrame } from './page-frame';

const CONTENT = 'Inhalt';

const FRAME: FrameInfo = {
	nav: {
		admin: true,
		bounces: 0,
		contacts: true,
		importMembers: true,
		importPartners: true,
		occasions: true,
		sending: true,
		templates: true,
	},
	notice: null,
};

/**
 * Renders a component in a small app, as the frame's links need a router.
 *
 * @param component The component of the root route.
 * @returns The HTML.
 */
async function render(component: () => ReactNode): Promise<string> {
	const rootRoute = createRootRoute({ component });
	const router = createRouter({
		history: createMemoryHistory({ initialEntries: ['/'] }),
		routeTree: rootRoute,
	});
	await router.load();
	return renderToString(
		<LocaleProvider locale="de">
			<RouterProvider router={router} />
		</LocaleProvider>,
	);
}

/**
 * The classes of the element a pattern finds.
 *
 * @param pattern A pattern with the group `classes` for the class attribute.
 * @param html The HTML.
 * @returns The classes, none when the pattern finds nothing.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a RegExp keeps its lastIndex, mutable by design
function classesOf(pattern: RegExp, html: string): string[] {
	return (pattern.exec(html)?.groups?.classes ?? '').split(' ');
}

describe(PageFrame, () => {
	it('prints the content of a signed-in page as blocks, not in flex containers', async () => {
		const html = await render(() => (
			<PageFrame frame={FRAME} sidebar="expanded" signedIn theme="dark" userName="Kim Muster">
				{CONTENT}
			</PageFrame>
		));

		const frameClasses = classesOf(/^<div class="(?<classes>[^"]+)"/u, html);
		const columnClasses = classesOf(/<div class="(?<classes>[^"]+)"><header/u, html);

		expect(frameClasses).toStrictEqual(expect.arrayContaining(['flex', 'print:block']));
		expect(columnClasses).toStrictEqual(expect.arrayContaining(['flex-col', 'print:block']));
	});

	it('shows the error page on the public card when the root loader gave nothing', async () => {
		// The shell passes these values when the root loader failed (`routes/__root.tsx`).
		const html = await render(() => (
			<PageFrame frame={null} sidebar="expanded" signedIn={false} theme="system" userName={null}>
				<ErrorPage />
			</PageFrame>
		));

		expect(html).not.toContain('<nav');
		expect(html).not.toContain('Benutzermenü');
		expect(html).toMatch(/<button[^>]*aria-label="Darstellung"/u);
		expect(html).toMatch(/rounded-card[^>]*>.*<h1/u);
	});
});
