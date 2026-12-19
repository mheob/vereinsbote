import { useRouterState } from '@tanstack/react-router';
import { Menu as MenuIcon, PanelLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';

import { LanguageSwitcher } from '@/components/language-switcher';
import { buttonClass } from '@/components/ui/button';
import { useT } from '@/i18n/use-t';
import type { SidebarState, ThemePreference } from '@/preferences/preferences';

import { orientation } from './orientation';
import type { SidebarGroup } from './sidebar-model';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

/**
 * Where the user is: „Verwaltung / Kontakt-Einstellungen“ or the entry alone, derived from the
 * sidebar. Nothing for a page outside it.
 *
 * @param props The props.
 * @param props.groups The sidebar's groups for the user.
 * @returns The line, or nothing.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the groups hold Lucide's icon components, a library type that cannot be made deeply readonly
function OrientationLine({ groups }: Readonly<{ groups: readonly SidebarGroup[] }>): ReactNode {
	const t = useT();
	const pathname = useRouterState({ select: (state) => state.location.pathname });
	const where = orientation(groups, pathname);
	if (where === null) return null;
	return (
		<p className="min-w-0 truncate text-sm text-fg-muted">
			{where.groupKey === null ? null : `${t(where.groupKey)} / `}
			<span className="font-semibold text-fg">{t(where.entryKey)}</span>
		</p>
	);
}

/**
 * The top bar of a signed-in user (Design 4): the drawer button (below `lg`) or the sidebar
 * switch, the orientation line, then language, theme and the user menu.
 *
 * @param props The props.
 * @param props.groups The sidebar's groups for the user.
 * @param props.onOpenDrawer Opens the navigation drawer (below `lg`).
 * @param props.onToggleSidebar Expands or collapses the sidebar.
 * @param props.sidebar The state of the sidebar.
 * @param props.theme The theme the page was rendered with.
 * @param props.userName The signed-in user's name.
 * @returns The top bar.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the groups hold Lucide's icon components, a library type that cannot be made deeply readonly
export function TopBar({
	groups,
	onOpenDrawer,
	onToggleSidebar,
	sidebar,
	theme,
	userName,
}: Readonly<{
	groups: readonly SidebarGroup[];
	onOpenDrawer: () => void;
	onToggleSidebar: () => void;
	sidebar: SidebarState;
	theme: ThemePreference;
	userName: string;
}>): ReactNode {
	const t = useT();
	return (
		<header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-surface px-4 lg:px-6 print:hidden">
			<Button
				aria-label={t('frame.openMenu')}
				className={`${buttonClass('icon')} lg:hidden`}
				onPress={onOpenDrawer}
			>
				<MenuIcon aria-hidden="true" className="size-5" />
			</Button>
			<Button
				aria-expanded={sidebar === 'expanded'}
				aria-label={t('frame.toggleSidebar')}
				className={`${buttonClass('icon')} max-lg:hidden`}
				onPress={onToggleSidebar}
			>
				<PanelLeft aria-hidden="true" className="size-5" />
			</Button>
			<OrientationLine groups={groups} />
			<div className="ml-auto flex items-center gap-2">
				<LanguageSwitcher />
				<ThemeMenu current={theme} />
				<UserMenu userName={userName} />
			</div>
		</header>
	);
}
