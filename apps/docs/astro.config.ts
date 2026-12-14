import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';

import { writeHeaders } from './src/lib/headers';

// The docs website vereinsbote.de: static pages, German at `/`, English at `/en/`, served by the
// Cloudflare Worker `vereinsbote-docs` (see `wrangler.jsonc` and `docs/agents/docs-website.md`).
export default defineConfig({
	integrations: [
		starlight({
			customCss: ['./src/styles/custom.css'],
			defaultLocale: 'root',
			editLink: { baseUrl: 'https://github.com/mheob/vereinsbote/edit/main/apps/docs/' },
			locales: {
				en: { label: 'English', lang: 'en' },
				root: { label: 'Deutsch', lang: 'de' },
			},
			// Fails the build on a broken internal link, in either language.
			plugins: [starlightLinksValidator()],
			// The sidebar grows with the pages: a section appears with its first page. A `slug` item
			// takes its label from the page's title in each language.
			sidebar: [
				{
					items: [{ slug: 'legal/imprint' }, { slug: 'legal/privacy-policy' }],
					label: 'Rechtliches',
					translations: { en: 'Legal' },
				},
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
	],
	site: 'https://vereinsbote.de',
});
