import {
	createFileRoute,
	Link,
	useLoaderData,
	useLocation,
	useRouteContext,
	useRouter,
	useSearch,
} from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components';
import { z } from 'zod';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { ContactList } from '@/components/contacts/contact-list';
import { clearHistoryNotice } from '@/components/contacts/history-notice';
import { FormerExportDialog } from '@/components/privacy/former-export-dialog';
import { buttonClass } from '@/components/ui/button';
import { linkClass } from '@/components/ui/link';
import { Page, PageHeader } from '@/components/ui/page';
import { searchContacts } from '@/functions/contacts';
import { loadOrphanCount } from '@/functions/privacy';
import type { ContactsTitleContext } from '@/i18n/page-title';
import { contactsPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';
import type { ContactKind } from '@/server/contacts/fields';
import { CONTACT_KINDS } from '@/server/contacts/fields';

/** The kind of `/contacts` without `kind`. */
const DEFAULT_KIND: ContactKind = 'member';

/**
 * Only the kind goes into the URL, and only for partners: `/contacts` lists the members. Search
 * and filters never go into the URL (design 13). An unknown kind shows the members.
 */
const contactsSearch = z.object({
	// oxlint-disable-next-line promise/prefer-await-to-then -- zod's fallback, not a promise
	kind: z.enum(CONTACT_KINDS).catch(DEFAULT_KIND).optional(),
});

const tabClass =
	'-mb-px cursor-default border-b-2 border-transparent px-3 py-2.5 font-semibold text-fg-muted outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus data-hovered:bg-surface-muted data-selected:border-brand data-selected:text-fg';

export const Route = createFileRoute('/contacts/')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function ContactsPage(): ReactNode {
		const t = useT();
		const router = useRouter();
		const kind = useSearch({ from: '/contacts/', select: (search) => search.kind ?? DEFAULT_KIND });
		const data = useLoaderData({ from: '/contacts/' });
		const { access } = useRouteContext({ from: '/contacts' });
		const deleted = useLocation({ select: (location) => location.state.deletedContact });
		const headingRef = useRef<HTMLHeadingElement>(null);
		const [announcement, announce] = useAnnouncer();
		const [announcedKind, setAnnouncedKind] = useState(kind);
		if (announcedKind !== kind) {
			// The last message was about the list of the other kind; it is out of date now.
			setAnnouncedKind(kind);
			announce('', 'status');
		}
		useEffect(() => {
			// A partner was deleted on its page, which is gone: the focus starts here again.
			if (deleted === undefined) return;
			headingRef.current?.focus();
			announce(t('partner.deleted', { name: deleted }), 'status');
			clearHistoryNotice(globalThis.history, 'deletedContact');
		}, [announce, deleted, t]);
		// The link to the orphaned entries carries the kind, as the tabs do.
		const orphansSearch = useMemo(
			() => ({ kind: kind === DEFAULT_KIND ? undefined : kind }),
			[kind],
		);
		// The kinds whose former contacts the user may export; the dialog starts with the list's.
		const exportKinds = useMemo(
			() => CONTACT_KINDS.filter((choice) => access.canManage[choice]),
			[access.canManage],
		);
		// Without access the layout shows "no access" instead of this page.
		if (data === null) return null;
		const newPartner = kind === 'partner' && access.canManage.partner;
		// Null for users who do not keep the kind's suppressions: no link.
		const orphans = data.orphans ?? 0;
		const formerExport = access.canManage[kind];
		const actions =
			newPartner || formerExport ? (
				<>
					{formerExport ? <FormerExportDialog initialKind={kind} kinds={exportKinds} /> : null}
					{newPartner ? (
						<Link className={buttonClass('primary')} to="/contacts/new">
							<Plus aria-hidden="true" className="size-4" />
							{t('partner.newTitle')}
						</Link>
					) : null}
				</>
			) : undefined;
		return (
			<Page width="wide">
				<PageHeader actions={actions} headingRef={headingRef} title={t('contacts.title')} />
				<Announcements announcement={announcement} />
				{/* The tabs are links: the kind is the page's address, the router keeps the frame. */}
				<Tabs selectedKey={kind}>
					<TabList aria-label={t('contacts.kindLabel')} className="flex gap-2 border-b border-line">
						{CONTACT_KINDS.map((tab) => (
							<Tab
								className={tabClass}
								href={
									router.buildLocation({
										search: { kind: tab === DEFAULT_KIND ? undefined : tab },
										to: '/contacts',
									}).href
								}
								id={tab}
								key={tab}
							>
								{t(`contacts.kind.${tab}`)}
							</Tab>
						))}
					</TabList>
					{/* One panel per tab; only the selected one renders, with a list that starts empty. */}
					{CONTACT_KINDS.map((panel) => (
						<TabPanel className="flex flex-col gap-4 pt-5 outline-none" id={panel} key={panel}>
							{panel === kind ? (
								<>
									{orphans > 0 ? (
										<Link
											className={`self-start ${linkClass}`}
											search={orphansSearch}
											to="/contacts/orphans"
										>
											{t('orphans.link', { count: orphans })}
										</Link>
									) : null}
									{/* The list keeps its page as state (search and page change replace it); each load of the
									loader builds it anew, so a cached page never outlives a change elsewhere. */}
									<ContactList
										announce={announce}
										initial={data.list}
										key={data.loadedAt}
										kind={kind}
									/>
								</>
							) : null}
						</TabPanel>
					))}
				</Tabs>
			</Page>
		);
	},
	head: (context: ContactsTitleContext) => contactsPageHead(context, 'contacts.title'),
	validateSearch: contactsSearch,

	// The loader depends on the kind. TypeScript infers the deps only from a property written
	// before the loader, so the two stand apart from the sorted keys above.
	loaderDeps: ({ search }) => ({ kind: search.kind ?? DEFAULT_KIND }),

	// The layout has decided already; for anybody without access there is nothing to load. The
	// number of orphaned entries only for those who may see them.
	loader: async ({ context, deps }) => {
		if (!context.access.canList) return null;
		const { kind } = deps;
		const [list, orphans] = await Promise.all([
			searchContacts({ data: { filters: {}, kind, page: 1, query: '' } }),
			context.access.canManage[kind] ? loadOrphanCount({ data: { kind } }) : null,
		]);
		return { list, loadedAt: Date.now(), orphans };
	},
});
