/*
 * The pages of the docs website (`apps/docs`) that `site.docs.ts` checks: one per kind of page, in
 * both languages between them. A later kind of page (a guide with code and a table, a handbook
 * page with a screenshot, the privacy templates) adds its paths here.
 */

/** The docs website under `wrangler dev` (`vp run --filter docs preview`). */
const DOCS_URL = 'http://localhost:4321';

/** A page to check and what kind of page it stands for. */
type DocsPage = Readonly<{ kind: string; path: string }>;

const DOCS_PAGES: readonly DocsPage[] = [
	{ kind: 'start page', path: '/' },
	{ kind: 'start page', path: '/en/' },
	{ kind: 'guide with code and a table', path: '/install/environment-variables/' },
	{ kind: 'guide with code and a table', path: '/en/install/cloudflare/' },
	{ kind: 'provider guide with PowerShell', path: '/providers/entra/' },
	{ kind: 'provider guide with steps', path: '/en/providers/resend/' },
	{ kind: 'operations page', path: '/en/operations/security/' },
	{ kind: 'handbook page with screenshots', path: '/handbook/templates/' },
	{ kind: 'handbook page with screenshots', path: '/en/handbook/sending/' },
	{ kind: 'privacy templates with gaps', path: '/privacy/templates/' },
	{ kind: 'legal page with gaps', path: '/legal/imprint/' },
	{ kind: 'legal page with gaps', path: '/en/legal/privacy-policy/' },
	{ kind: 'page not found', path: '/does-not-exist/' },
];

export { DOCS_PAGES, DOCS_URL };
export type { DocsPage };
