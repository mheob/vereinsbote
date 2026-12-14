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
			// Long lines in code blocks wrap: a block that scrolls sideways is a region the keyboard
			// cannot reach (axe `scrollable-region-focusable`), and commands stay readable on a phone.
			expressiveCode: { defaultProps: { wrap: true } },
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
					items: [
						{ slug: 'install/overview' },
						{ slug: 'install/fork' },
						{ slug: 'install/vercel' },
						{ slug: 'install/cloudflare' },
						{ slug: 'install/docker' },
						{ slug: 'install/environment-variables' },
						{ slug: 'install/media-storage' },
						{ slug: 'install/smoke-test' },
						{ slug: 'install/first-start' },
						{ slug: 'install/updates' },
					],
					label: 'Installation',
					translations: { en: 'Installation' },
				},
				{
					items: [
						{ slug: 'providers/entra' },
						{ slug: 'providers/resend' },
						{ slug: 'providers/database' },
						{ slug: 'providers/sentry' },
						{ slug: 'providers/better-stack' },
					],
					label: 'Anbieter',
					translations: { en: 'Providers' },
				},
				{
					items: [{ slug: 'operations/running' }, { slug: 'operations/security' }],
					label: 'Betrieb',
					translations: { en: 'Operations' },
				},
				{
					items: [{ slug: 'privacy/templates' }],
					label: 'Datenschutz',
					translations: { en: 'Privacy' },
				},
				{
					items: [
						{ slug: 'handbook/sign-in' },
						{ slug: 'handbook/start-page' },
						{ slug: 'handbook/contacts' },
						{ slug: 'handbook/imports' },
						{ slug: 'handbook/design' },
						{ slug: 'handbook/templates' },
						{ slug: 'handbook/occasions' },
						{ slug: 'handbook/date-rules' },
						{ slug: 'handbook/invoices' },
						{ slug: 'handbook/sending' },
						{ slug: 'handbook/administration' },
					],
					label: 'Handbuch',
					translations: { en: 'Handbook' },
				},
				{
					items: [
						{ slug: 'developers/architecture' },
						{ slug: 'developers/contributing' },
						{ slug: 'developers/releases' },
					],
					label: 'Entwickler',
					translations: { en: 'Developers' },
				},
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
