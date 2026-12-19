import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from '@tanstack/react-router';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';
import type { SidebarState } from '@/preferences/preferences';
import type { FrameInfo } from '@/server/frame';

import { Sidebar } from './sidebar';

const NAV: FrameInfo['nav'] = {
	admin: true,
	bounces: 3,
	contacts: true,
	importMembers: false,
	importPartners: false,
	occasions: true,
	sending: true,
	templates: true,
};

/**
 * Renders the sidebar in a small app at a path.
 *
 * @param nav The links the user may follow.
 * @param state Expanded or collapsed.
 * @returns The HTML.
 */
async function render(nav: FrameInfo['nav'], state: SidebarState): Promise<string> {
	const rootRoute = createRootRoute({ component: () => <Sidebar nav={nav} state={state} /> });
	const router = createRouter({
		history: createMemoryHistory({ initialEntries: ['/sending'] }),
		routeTree: rootRoute,
	});
	await router.load();
	return renderToString(
		<LocaleProvider locale="de">
			<RouterProvider router={router} />
		</LocaleProvider>,
	);
}

describe(Sidebar, () => {
	it('has the main navigation and, for admins, the administration', async () => {
		const html = await render(NAV, 'expanded');

		expect(html).toContain('aria-label="Hauptnavigation"');
		expect(html).toContain('aria-label="Verwaltung"');
		expect(html).toContain('Versand-Einstellungen');
	});

	it('has no administration for others', async () => {
		await expect(render({ ...NAV, admin: false }, 'expanded')).resolves.not.toContain(
			'aria-label="Verwaltung"',
		);
	});

	it('shows the logo, and only the mark when collapsed', async () => {
		const expanded = await render(NAV, 'expanded');
		const collapsed = await render(NAV, 'collapsed');

		expect(expanded).toMatch(/class="fill-brand".*Vereins<span class="text-brand">Bote<\/span>/u);
		expect(collapsed).toMatch(/<span class="sr-only">Vereins<span class="text-brand">Bote/u);
	});

	it('keeps every name for screen readers when collapsed', async () => {
		const html = await render(NAV, 'collapsed');

		expect(html).toContain('data-state="collapsed"');
		expect(html).toMatch(/<span class="sr-only">Kontakte<\/span>/u);
		expect(html).toMatch(/Versand<\/span>.*<span class="sr-only">3 Rückläufer<\/span>/u);
	});

	it('hides the icons from screen readers', async () => {
		const html = await render(NAV, 'expanded');

		expect(html).toMatch(/<svg[^>]*aria-hidden="true"/u);
		expect(html).not.toMatch(/<svg(?![^>]*aria-hidden="true")[^>]*>/u);
	});

	it('marks the current page by more than colour: bold, with a bar at its edge', async () => {
		const html = await render(NAV, 'collapsed');

		expect(html).toMatch(/<a[^>]*class="[^"]*\bdata-current:font-semibold\b/u);
		expect(html).toMatch(/<a[^>]*class="[^"]*\bdata-current:before:bg-brand\b/u);
	});

	it('marks the current page', async () => {
		await expect(render(NAV, 'expanded')).resolves.toMatch(
			/<a[^>]*aria-current="page"[^>]*href="\/sending"|<a[^>]*href="\/sending"[^>]*aria-current="page"/u,
		);
	});
});
