import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';

// The docs website vereinsbote.de: static pages, German at `/`, English at `/en/`, served by the
// Cloudflare Worker `vereinsbote-docs` (see `wrangler.jsonc` and `docs/agents/docs-website.md`).
export default defineConfig({
	integrations: [
		starlight({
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
			sidebar: [],
			social: [{ href: 'https://github.com/mheob/vereinsbote', icon: 'github', label: 'GitHub' }],
			title: 'Vereinsbote',
		}),
	],
	site: 'https://vereinsbote.de',
});
