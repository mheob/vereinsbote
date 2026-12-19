import type { MessageKey } from '@/i18n/translate';

import type { SidebarGroup } from './sidebar-model';

/** Where the user is, for the top bar: the group (the administration only) and the entry. */
type Orientation = Readonly<{ entryKey: MessageKey; groupKey: MessageKey | null }>;

/**
 * Whether a path belongs to an entry: the entry's path itself or a page below it; the start page
 * only on itself.
 *
 * @param to The entry's path.
 * @param pathname The path of the page.
 * @returns Whether it matches.
 */
function belongsTo(to: string, pathname: string): boolean {
	if (to === '/') return pathname === '/';
	return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The orientation line of the top bar (Design 4), derived from the sidebar: the entry with the
 * longest path the page belongs to, and its group's name for the administration. A deeper page
 * (an occasion, a wave, a contact) shows the entry of its part; its own name is in its page head.
 *
 * @param groups The sidebar's groups for the user.
 * @param pathname The path of the page.
 * @returns The orientation, or null for a page outside the sidebar.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the groups hold Lucide's icon components, a library type that cannot be made deeply readonly
function orientation(groups: readonly SidebarGroup[], pathname: string): Orientation | null {
	const matches = groups.flatMap((group) =>
		group.entries
			.filter((entry) => belongsTo(entry.to, pathname))
			.map((entry) => ({
				entryKey: entry.labelKey,
				groupKey: group.id === 'admin' ? group.labelKey : null,
				length: entry.to.length,
			})),
	);
	const best = matches.toSorted((a, b) => b.length - a.length).at(0);
	return best === undefined ? null : { entryKey: best.entryKey, groupKey: best.groupKey };
}

export { orientation };
export type { Orientation };
