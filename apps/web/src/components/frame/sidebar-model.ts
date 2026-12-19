import type { ActiveOptions } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import {
	Building2,
	CalendarDays,
	Download,
	FileText,
	Image,
	LayoutDashboard,
	LayoutTemplate,
	Layers,
	Mail,
	Palette,
	Send,
	ShieldCheck,
	SlidersHorizontal,
	UserCog,
	Users,
} from 'lucide-react';

import type { MessageKey } from '@/i18n/translate';
import type { FileRouteTypes } from '@/routeTree.gen';
import type { FrameInfo } from '@/server/frame';

type SidebarEntryId =
	| 'adminAreas'
	| 'adminBrand'
	| 'adminContactSettings'
	| 'adminLayouts'
	| 'adminPrivacy'
	| 'adminSending'
	| 'adminUsers'
	| 'contacts'
	| 'home'
	| 'images'
	| 'importMembers'
	| 'importPartners'
	| 'occasions'
	| 'sending'
	| 'templates';

/** One link of the sidebar. */
type SidebarEntry = Readonly<{
	/** When the link counts as current; TanStack Router's default otherwise (the path and below). */
	activeOptions?: ActiveOptions;
	/** The bounce marks at „Versand“; absent elsewhere. */
	badge?: number;
	icon: LucideIcon;
	id: SidebarEntryId;
	labelKey: MessageKey;
	to: FileRouteTypes['to'];
}>;

/** A group of links under a heading: the main navigation, then the administration. */
type SidebarGroup = Readonly<{
	entries: readonly SidebarEntry[];
	id: 'admin' | 'main';
	labelKey: MessageKey;
}>;

/** The start page is current only on itself, not below it. */
const ONLY_THIS_PAGE: ActiveOptions = { exact: true };

/** The contact list is current whatever kind it shows. */
const ONLY_THIS_PATH: ActiveOptions = { exact: true, includeSearch: false };

const ADMIN_ENTRIES: readonly SidebarEntry[] = [
	{ icon: UserCog, id: 'adminUsers', labelKey: 'nav.adminUsers', to: '/admin/users' },
	{ icon: Layers, id: 'adminAreas', labelKey: 'nav.adminAreas', to: '/admin/areas' },
	{
		icon: SlidersHorizontal,
		id: 'adminContactSettings',
		labelKey: 'nav.adminContactSettings',
		to: '/admin/contact-settings',
	},
	{ icon: LayoutTemplate, id: 'adminLayouts', labelKey: 'nav.adminLayouts', to: '/admin/layouts' },
	{ icon: Send, id: 'adminSending', labelKey: 'nav.adminSending', to: '/admin/sending' },
	{ icon: Palette, id: 'adminBrand', labelKey: 'nav.adminBrand', to: '/admin/brand' },
	{ icon: ShieldCheck, id: 'adminPrivacy', labelKey: 'nav.adminPrivacy', to: '/admin/privacy' },
];

/**
 * The links of the main group the user may follow, in the order of the work: start page, contacts
 * and their imports, occasions, sending, templates and images (which hang on the templates).
 *
 * @param nav The links the user may follow.
 * @returns The entries.
 */
function mainEntries(nav: FrameInfo['nav']): readonly SidebarEntry[] {
	const candidates: readonly (false | SidebarEntry)[] = [
		{
			activeOptions: ONLY_THIS_PAGE,
			icon: LayoutDashboard,
			id: 'home',
			labelKey: 'nav.home',
			to: '/',
		},
		nav.contacts && {
			activeOptions: ONLY_THIS_PATH,
			icon: Users,
			id: 'contacts',
			labelKey: 'nav.contacts',
			to: '/contacts',
		},
		nav.importMembers && {
			icon: Download,
			id: 'importMembers',
			labelKey: 'nav.importMembers',
			to: '/contacts/import/members',
		},
		nav.importPartners && {
			icon: Building2,
			id: 'importPartners',
			labelKey: 'nav.importPartners',
			to: '/contacts/import/partners',
		},
		nav.occasions && {
			icon: CalendarDays,
			id: 'occasions',
			labelKey: 'nav.occasions',
			to: '/occasions',
		},
		nav.sending && {
			badge: nav.bounces,
			icon: Mail,
			id: 'sending',
			labelKey: 'nav.sending',
			to: '/sending',
		},
		nav.templates && {
			icon: FileText,
			id: 'templates',
			labelKey: 'nav.templates',
			to: '/templates',
		},
		nav.templates && { icon: Image, id: 'images', labelKey: 'nav.images', to: '/images' },
	];
	return candidates.filter((entry) => entry !== false);
}

/**
 * The groups of the sidebar for a user (Design 4): the main group, and for admins the
 * administration („Verwaltung“) with its pages. The admin role gives no area access, so an admin
 * without areas sees only the start page and the administration.
 *
 * @param nav The links the user may follow (`loadFrameInfo`).
 * @returns The groups, the main group first.
 */
function sidebarGroups(nav: FrameInfo['nav']): readonly SidebarGroup[] {
	const main: SidebarGroup = { entries: mainEntries(nav), id: 'main', labelKey: 'nav.label' };
	if (!nav.admin) return [main];
	return [main, { entries: ADMIN_ENTRIES, id: 'admin', labelKey: 'admin.navLabel' }];
}

export { sidebarGroups };
export type { SidebarEntry, SidebarEntryId, SidebarGroup };
