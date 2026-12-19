import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';

import { useT } from '@/i18n/use-t';
import type { SidebarState, ThemePreference } from '@/preferences/preferences';
import type { FrameInfo } from '@/server/frame';

import { StaleImportBanner } from './contacts/stale-import-banner';
import { isSecurePage, storeSidebar } from './frame/apply-preferences';
import { MobileDrawer } from './frame/mobile-drawer';
import { Sidebar } from './frame/sidebar';
import { sidebarGroups } from './frame/sidebar-model';
import { ThemeMenu } from './frame/theme-menu';
import { TopBar } from './frame/top-bar';
import { UserMenu } from './frame/user-menu';
import { LanguageSwitcher } from './language-switcher';

/** What the root loader resolved for the frame. */
type FrameProps = Readonly<{
	children: ReactNode;
	frame: FrameInfo | null;
	signedIn: boolean;
	sidebar: SidebarState;
	theme: ThemePreference;
	userName: string | null;
}>;

/**
 * The link that skips the navigation to the main content, shown on keyboard focus.
 *
 * @returns The link.
 */
function SkipLink(): ReactNode {
	const t = useT();
	return (
		<a
			className="sr-only z-30 rounded-control focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-surface focus:p-2"
			href="#main-content"
		>
			{t('a11y.skipLink')}
		</a>
	);
}

/**
 * The frame of a signed-in user (Design 4): the sidebar (from `lg`, a drawer below), the top bar
 * and the main content. When the member data is old, the notice leads the main content, so the
 * skip link reaches it too.
 *
 * @param props The props.
 * @param props.children The page.
 * @param props.frame The navigation and the notice.
 * @param props.sidebar The state of the sidebar the server rendered.
 * @param props.theme The theme the server rendered.
 * @param props.userName The user's name, for the user menu.
 * @returns The frame.
 */
function SignedInFrame({
	children,
	frame,
	sidebar: renderedSidebar,
	theme,
	userName,
}: Readonly<{
	children: ReactNode;
	frame: FrameInfo;
	sidebar: SidebarState;
	theme: ThemePreference;
	userName: string;
}>): ReactNode {
	const [sidebar, setSidebar] = useState(renderedSidebar);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const groups = useMemo(() => sidebarGroups(frame.nav), [frame.nav]);
	const toggleSidebar = useCallback(() => {
		const next = sidebar === 'expanded' ? 'collapsed' : 'expanded';
		storeSidebar(next, document, isSecurePage());
		setSidebar(next);
	}, [sidebar]);
	const openDrawer = useCallback(() => {
		setDrawerOpen(true);
	}, []);
	const { notice } = frame;
	return (
		<div className="flex min-h-dvh bg-canvas text-fg">
			<SkipLink />
			<div className="sticky top-0 h-dvh shrink-0 overflow-y-auto max-lg:hidden print:hidden">
				<Sidebar nav={frame.nav} state={sidebar} />
			</div>
			<MobileDrawer isOpen={drawerOpen} nav={frame.nav} onOpenChange={setDrawerOpen} />
			<div className="flex min-w-0 flex-1 flex-col">
				<TopBar
					groups={groups}
					onOpenDrawer={openDrawer}
					onToggleSidebar={toggleSidebar}
					sidebar={sidebar}
					theme={theme}
					userName={userName}
				/>
				<main className="flex-1" id="main-content">
					{notice?.kind === 'stale' ? <StaleImportBanner notice={notice} /> : null}
					{children}
				</main>
			</div>
		</div>
	);
}

/**
 * The frame of a page without the navigation: the public pages (sign-in, setup, unsubscribe, error
 * pages) and a signed-in user the server found no access for. Language and theme at the top right,
 * the user menu for a signed-in user.
 *
 * @param props The props.
 * @param props.children The page.
 * @param props.theme The theme the server rendered.
 * @param props.userName The user's name when signed in, else null.
 * @returns The frame.
 */
function PlainFrame({
	children,
	theme,
	userName,
}: Readonly<{ children: ReactNode; theme: ThemePreference; userName: string | null }>): ReactNode {
	return (
		<div className="min-h-dvh bg-canvas text-fg">
			<SkipLink />
			<header className="flex items-center justify-end gap-2 p-4 print:hidden">
				<LanguageSwitcher />
				<ThemeMenu current={theme} />
				{userName === null ? null : <UserMenu userName={userName} />}
			</header>
			<main id="main-content">{children}</main>
		</div>
	);
}

/**
 * The frame of every page: for a signed-in user with access the sidebar, the top bar and the
 * content; otherwise a plain frame with language and theme. A print holds the main content only.
 *
 * @param props The frame's props.
 * @param props.children The page.
 * @param props.frame The navigation and the notice of a signed-in user, else null.
 * @param props.signedIn Whether the request has a valid session.
 * @param props.sidebar The state of the sidebar from the `sidebar` cookie.
 * @param props.theme The theme from the `theme` cookie.
 * @param props.userName The signed-in user's name, else null.
 * @returns The frame.
 */
export function PageFrame({
	children,
	frame,
	signedIn,
	sidebar,
	theme,
	userName,
}: FrameProps): ReactNode {
	if (signedIn && frame !== null && userName !== null) {
		return (
			<SignedInFrame frame={frame} sidebar={sidebar} theme={theme} userName={userName}>
				{children}
			</SignedInFrame>
		);
	}
	return (
		<PlainFrame theme={theme} userName={signedIn ? userName : null}>
			{children}
		</PlainFrame>
	);
}
