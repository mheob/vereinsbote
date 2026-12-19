import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';

import { writeHeaders } from './src/lib/headers';
import { writeSecurityTxt } from './src/lib/security-txt';

/**
 * A section of the sidebar: its pages in one folder, each labelled by its title in each language.
 *
 * @param folder The folder of the pages, the first part of their slugs.
 * @param label The section's label in German and English.
 * @param label.de The German label.
 * @param label.en The English label.
 * @param pages The pages in the order of the sidebar.
 * @returns The sidebar group.
 */
function group(
	folder: string,
	label: Readonly<{ de: string; en: string }>,
	pages: readonly string[],
): { items: { slug: string }[]; label: string; translations: { en: string } } {
	return {
		items: pages.map((page) => ({ slug: `${folder}/${page}` })),
		label: label.de,
		translations: { en: label.en },
	};
}

// The docs website vereinsbote.de: static pages, German at `/`, English at `/en/`, served by the
// Cloudflare Worker `vereinsbote-docs` (see `wrangler.jsonc` and `docs/agents/docs-website.md`).
export default defineConfig({
	integrations: [
		starlight({
			customCss: ['./src/styles/custom.css'],
			defaultLocale: 'root',
			editLink: { baseUrl: 'https://github.com/mheob/vereinsbote/edit/main/apps/docs/' },
			// Long lines in code blocks wrap: a block that scrolls sideways is a region the keyboard
			// cannot reach (axe `scrollable-region-focusable`), and commands stay readable on a phone.
			expressiveCode: { defaultProps: { wrap: true } },
			locales: {
				en: { label: 'English', lang: 'en' },
				root: { label: 'Deutsch', lang: 'de' },
			},
			// The app's mark (`apps/web/src/components/ui/app-icon.ts`) next to the title, in the colours of
			// the light or dark theme; `public/favicon.svg` is the same mark as the tab icon.
			logo: { dark: './src/assets/logo-dark.svg', light: './src/assets/logo-light.svg' },
			// Fails the build on a broken internal link, in either language.
			plugins: [starlightLinksValidator()],
			// The sidebar grows with the pages: a section appears with its first page. A `slug` item
			// takes its label from the page's title in each language.
			// The start page has no sidebar: a new group also gets its card in `index.mdx`, in both
			// languages.
			sidebar: [
				group('install', { de: 'Installation', en: 'Installation' }, [
					'overview',
					'fork',
					'vercel',
					'cloudflare',
					'docker',
					'environment-variables',
					'media-storage',
					'smoke-test',
					'first-start',
					'updates',
				]),
				group('providers', { de: 'Anbieter', en: 'Providers' }, [
					'entra',
					'resend',
					'database',
					'sentry',
					'better-stack',
				]),
				group('operations', { de: 'Betrieb', en: 'Operations' }, ['running', 'security']),
				group('privacy', { de: 'Datenschutz', en: 'Privacy' }, ['templates']),
				group('handbook', { de: 'Handbuch', en: 'Handbook' }, [
					'sign-in',
					'start-page',
					'contacts',
					'imports',
					'design',
					'templates',
					'occasions',
					'date-rules',
					'invoices',
					'sending',
					'administration',
				]),
				group('developers', { de: 'Entwickler', en: 'Developers' }, [
					'architecture',
					'contributing',
					'releases',
				]),
				group('legal', { de: 'Rechtliches', en: 'Legal' }, ['imprint', 'privacy-policy']),
			],
			social: [{ href: 'https://github.com/mheob/vereinsbote', icon: 'github', label: 'GitHub' }],
			title: 'Vereinsbote',
		}),
		// After the build: `_headers` with the security headers and the hashes of the inline scripts
		// and styles that Starlight and Astro put into the pages.
		{
			hooks: { 'astro:build:done': async ({ dir }) => writeHeaders(dir) },
			name: 'vereinsbote:headers',
		},
		// After the build: `/.well-known/security.txt`, written now because its `Expires` must not go
		// stale in a file in `public/`.
		{
			hooks: { 'astro:build:done': async ({ dir }) => writeSecurityTxt(dir) },
			name: 'vereinsbote:security-txt',
		},
	],
	site: 'https://vereinsbote.de',
});
