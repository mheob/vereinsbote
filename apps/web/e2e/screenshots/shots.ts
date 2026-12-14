/*
 * The screenshots of the handbook on the docs website (`apps/docs/src/assets/screenshots/<de|en>/`):
 * one per section of the handbook, taken by `handbook.shots.ts` after the whole end-to-end flow, on
 * its data. Every selector holds in both languages: a role without a name, or the name of data the
 * flow created (which stays German in the English images, as a club's data would).
 */

/**
 * One screenshot.
 *
 * - `name`: the file name without `.png`.
 * - `path`: the page of the app to open first.
 * - `area`: the area to choose in the page's area selection, so that the image shows the entries of
 *   that area.
 * - `open`: a link on that page to follow, for a page whose address holds an id of the flow's data.
 * - `append`: a path to append to the address after following `open`, e.g. `/send`.
 * - `ready`: what must be visible before the image is taken; without it the test fails and writes
 *   no image.
 * - `editor`: taken with the session of the editor Eva instead of the admin's: the admin role gives
 *   no access to an area, so the pages of the areas are seen as a volunteer sees them.
 * - `signedOut`: taken without any session.
 * - `upload`: a file to put into the page's file input before `ready`, e.g. for an import's step.
 */
type Shot = Readonly<{
	name: string;
	path: string;
	area?: string;
	open?: string;
	append?: string;
	ready: string;
	editor?: true;
	signedOut?: true;
	upload?: 'members';
}>;

/** A list of the app (React Aria's tables are grids) or a plain table. */
const TABLE = 'main table';

/** A section heading of the page's main content. */
const SECTION = 'role=main >> role=heading[level=2]';

const EVENTS = 'Veranstaltungen';

/**
 * A link of the page's main content with exactly this name.
 *
 * @param name The link's accessible name.
 * @returns The selector.
 */
function mainLink(name: string): string {
	return `role=main >> role=link[name="${name}" s]`;
}

/**
 * The link to a wave of the flow's data in the sending overview: its name is the occasion and
 * the start, which changes with every run.
 *
 * @param occasion The wave's occasion, which has only this one wave in the flow's data.
 * @returns The selector.
 */
function waveLink(occasion: string): string {
	return `role=main >> role=link[name=/^${occasion}, /]`;
}

const SHOTS: readonly Shot[] = [
	{ name: 'sign-in', path: '/login', ready: 'role=textbox', signedOut: true },
	{ name: 'start-page', path: '/', ready: SECTION },
	{ editor: true, name: 'start-page-areas', path: '/', ready: SECTION },
	{ name: 'contacts', path: '/contacts', ready: TABLE },
	{
		name: 'contact',
		open: mainLink('Anton Achterberg'),
		path: '/contacts',
		ready: SECTION,
	},
	{
		name: 'import-mapping',
		path: '/contacts/import/members',
		ready: TABLE,
		upload: 'members',
	},
	{ name: 'brand', path: '/admin/brand', ready: 'iframe' },
	{ name: 'layouts', path: '/admin/layouts', ready: TABLE },
	{ area: EVENTS, editor: true, name: 'templates', path: '/templates', ready: TABLE },
	{
		area: EVENTS,
		editor: true,
		name: 'template-editor',
		open: mainLink('Sommerfest'),
		path: '/templates',
		ready: 'iframe',
	},
	{ area: EVENTS, editor: true, name: 'images', path: '/images', ready: 'main img' },
	{ area: EVENTS, editor: true, name: 'occasions', path: '/occasions', ready: TABLE },
	{
		area: EVENTS,
		editor: true,
		name: 'occasion',
		open: mainLink('Sommerfest-Einladung'),
		path: '/occasions',
		ready: 'role=main >> role=radiogroup',
	},
	{
		area: 'Mitglieder',
		editor: true,
		name: 'date-rule',
		open: mainLink('Geburtstagsgruß'),
		path: '/occasions',
		ready: SECTION,
	},
	{
		append: '/send',
		area: EVENTS,
		editor: true,
		name: 'send-recipients',
		open: mainLink('Sommerfest-Einladung'),
		path: '/occasions',
		ready: SECTION,
	},
	{
		append: '/invoices',
		area: 'Finanzen',
		name: 'invoices',
		open: mainLink('Rechnungen'),
		path: '/occasions',
		ready: SECTION,
	},
	{ area: EVENTS, editor: true, name: 'sending-overview', path: '/sending', ready: SECTION },
	{
		area: EVENTS,
		editor: true,
		name: 'wave',
		open: waveLink('Herbsteinladung'),
		path: '/sending',
		ready: SECTION,
	},
	{ name: 'users', path: '/admin/users', ready: TABLE },
	{ name: 'areas', path: '/admin/areas', ready: TABLE },
	{
		name: 'contact-settings',
		path: '/admin/contact-settings',
		ready: 'role=main >> role=checkbox',
	},
	{ name: 'senders', path: '/admin/sending', ready: TABLE },
	{ name: 'privacy', path: '/admin/privacy', ready: 'role=article' },
];

export { SHOTS };
export type { Shot };
