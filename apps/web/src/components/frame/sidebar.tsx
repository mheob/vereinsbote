import { createLink } from '@tanstack/react-router';
import { Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link as AriaLink } from 'react-aria-components';

import { Tooltip } from '@/components/ui/tooltip';
import { useT } from '@/i18n/use-t';
import type { SidebarState } from '@/preferences/preferences';
import type { FrameInfo } from '@/server/frame';

import type { SidebarEntry, SidebarGroup } from './sidebar-model';
import { sidebarGroups } from './sidebar-model';

/**
 * A router link on React Aria's `Link`: TanStack Router marks the current page with
 * `aria-current="page"`, React Aria makes it the trigger of a tooltip.
 */
const NavLink = createLink(AriaLink);

const ENTRY =
	'relative flex h-10 items-center gap-3 rounded-control px-3 text-sm font-medium text-fg-muted outline-none data-hovered:bg-surface-muted data-hovered:text-fg data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-current:bg-brand-soft data-current:font-semibold data-current:text-brand data-current:before:absolute data-current:before:inset-y-2 data-current:before:left-0 data-current:before:w-1 data-current:before:rounded-full data-current:before:bg-brand';

/**
 * The bounce marks of „Versand“: for the eye a number (expanded) or a dot on the icon
 * (collapsed), for screen readers the number with its noun, so the link reads „Versand 3
 * Rückläufer“. Nothing without marks.
 *
 * @param props The props.
 * @param props.count The number of marks the user sees.
 * @param props.collapsed Whether the sidebar shows icons only.
 * @returns The badge, or nothing.
 */
function BounceBadge({
	collapsed,
	count,
}: Readonly<{ collapsed: boolean; count: number }>): ReactNode {
	const t = useT();
	if (count === 0) return null;
	return (
		<>
			{collapsed ? (
				<span aria-hidden="true" className="absolute top-2 left-7 size-2 rounded-full bg-danger" />
			) : (
				<span
					aria-hidden="true"
					className="ml-auto rounded-full bg-danger px-2 text-xs/5 font-semibold text-on-danger"
				>
					{count}
				</span>
			)}
			<span className="sr-only">
				{count === 1 ? t('nav.bouncesOne') : t('nav.bounces', { count })}
			</span>
		</>
	);
}

/**
 * One link of the sidebar: icon and name; collapsed, the name stays for screen readers and shows
 * as a tooltip.
 *
 * @param props The props.
 * @param props.entry The link.
 * @param props.collapsed Whether the sidebar shows icons only.
 * @param props.onNavigate Called when the link is followed (the drawer closes).
 * @returns The list item.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the entry holds Lucide's icon component, a library type that cannot be made deeply readonly
function Entry({
	collapsed,
	entry,
	onNavigate,
}: Readonly<{ collapsed: boolean; entry: SidebarEntry; onNavigate?: () => void }>): ReactNode {
	const t = useT();
	const label = t(entry.labelKey);
	const Icon = entry.icon;
	return (
		<li>
			<Tooltip isDisabled={!collapsed} label={label}>
				<NavLink
					activeOptions={entry.activeOptions}
					className={ENTRY}
					onPress={onNavigate}
					to={entry.to}
				>
					<Icon aria-hidden="true" className="size-5 shrink-0" />
					<span className={collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
					{entry.badge === undefined ? null : (
						<BounceBadge collapsed={collapsed} count={entry.badge} />
					)}
				</NavLink>
			</Tooltip>
		</li>
	);
}

/**
 * A group of the sidebar as a navigation landmark named after the group; the administration also
 * shows its name as a heading (a line while collapsed).
 *
 * @param props The props.
 * @param props.group The group.
 * @param props.collapsed Whether the sidebar shows icons only.
 * @param props.onNavigate Called when a link is followed.
 * @returns The navigation.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the entry holds Lucide's icon component, a library type that cannot be made deeply readonly
function Group({
	collapsed,
	group,
	onNavigate,
}: Readonly<{ collapsed: boolean; group: SidebarGroup; onNavigate?: () => void }>): ReactNode {
	const t = useT();
	const name = t(group.labelKey);
	return (
		<nav aria-label={name} className="flex flex-col gap-1">
			{group.id === 'main' ? null : (
				<div aria-hidden="true" className="mt-5 mb-1 px-3">
					{collapsed ? (
						<span className="block h-px bg-line" />
					) : (
						<span className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
							{name}
						</span>
					)}
				</div>
			)}
			<ul className="flex flex-col gap-1">
				{group.entries.map((entry) => (
					<Entry collapsed={collapsed} entry={entry} key={entry.id} onNavigate={onNavigate} />
				))}
			</ul>
		</nav>
	);
}

/**
 * The sidebar of a signed-in user (Design 4): the app's name, the main navigation and, for admins,
 * the administration. Expanded 250 px with names; collapsed 68 px with icons, a tooltip per entry
 * and the names for screen readers. The server renders the state from the `sidebar` cookie, so it
 * never jumps on load. Below `lg` the frame shows it in a drawer instead.
 *
 * @param props The props.
 * @param props.nav The links the user may follow (`loadFrameInfo`).
 * @param props.state Expanded or collapsed.
 * @param props.onNavigate Called when a link is followed (the drawer closes).
 * @returns The sidebar.
 */
export function Sidebar({
	nav,
	onNavigate,
	state,
}: Readonly<{
	nav: FrameInfo['nav'];
	onNavigate?: () => void;
	state: SidebarState;
}>): ReactNode {
	const t = useT();
	const collapsed = state === 'collapsed';
	return (
		<aside
			className={`${collapsed ? 'w-[68px]' : 'w-[250px]'} flex min-h-full shrink-0 flex-col gap-4 border-r border-line bg-surface px-3 py-4 transition-[width] motion-reduce:transition-none print:hidden`}
			data-state={state}
		>
			<div className="flex h-10 items-center gap-3 px-1.5">
				<span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-brand text-on-brand">
					<Send aria-hidden="true" className="size-4" />
				</span>
				<span className={collapsed ? 'sr-only' : 'text-lg font-bold tracking-tight'}>
					{t('app.name')}
				</span>
			</div>
			{sidebarGroups(nav).map((group) => (
				<Group collapsed={collapsed} group={group} key={group.id} onNavigate={onNavigate} />
			))}
		</aside>
	);
}
