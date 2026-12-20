import { createFileRoute, Link, useLoaderData, useSearch } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { OrphanList } from '@/components/privacy/orphan-table';
import { buttonClass } from '@/components/ui/button';
import { Page, PageHeader } from '@/components/ui/page';
import { loadOrphans } from '@/functions/privacy';
import type { ContactsTitleContext } from '@/i18n/page-title';
import { contactsPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';
import type { ContactKind } from '@/server/contacts/fields';
import { CONTACT_KINDS } from '@/server/contacts/fields';

/** The kind of `/contacts/orphans` without `kind`, as on the contact list. */
const DEFAULT_KIND: ContactKind = 'member';

/** Only the kind goes into the URL, as on the contact list; the page goes by POST. */
const orphansSearch = z.object({
	// oxlint-disable-next-line promise/prefer-await-to-then -- zod's fallback, not a promise
	kind: z.enum(CONTACT_KINDS).catch(DEFAULT_KIND).optional(),
});

/** The `head` context of the page, whose search names the kind. */
type OrphansTitleContext = ContactsTitleContext & {
	readonly match: Readonly<{ search: Readonly<{ kind?: ContactKind }> }>;
};

/**
 * The orphaned suppressions, opt-outs and bounce marks of a kind (design 8.3): for users with
 * `edit` in the area of the kind, who keep its suppressions and opt-outs. Without that right the
 * page is "no access" with status 403. A deletion is announced, and the focus moves to the
 * heading, since the row or the button it came from may be gone.
 */
export const Route = createFileRoute('/contacts/orphans')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function OrphansPage(): ReactNode {
		const t = useT();
		const kind = useSearch({
			from: '/contacts/orphans',
			select: (search) => search.kind ?? DEFAULT_KIND,
		});
		const data = useLoaderData({ from: '/contacts/orphans' });
		const headingRef = useRef<HTMLHeadingElement>(null);
		const [announcement, announce] = useAnnouncer();
		const [focusRequest, setFocusRequest] = useState(0);
		useEffect(() => {
			if (focusRequest > 0) headingRef.current?.focus();
		}, [focusRequest]);
		const onDeleted = useCallback(() => {
			setFocusRequest((count) => count + 1);
		}, []);
		const backSearch = useMemo(() => ({ kind: kind === DEFAULT_KIND ? undefined : kind }), [kind]);
		// Without access the layout or the "no access" text below shows instead.
		if (data === null) {
			return (
				<Page>
					<PageHeader description={t('orphans.forbiddenText')} title={t('admin.forbidden')} />
				</Page>
			);
		}
		return (
			<Page width="wide">
				<PageHeader
					actions={
						// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
						<Link className={buttonClass('secondary')} search={backSearch} to="/contacts">
							<ArrowLeft aria-hidden="true" className="size-4" />
							{t('contact.backToList')}
						</Link>
					}
					description={t('orphans.intro')}
					headingRef={headingRef}
					title={t(`orphans.title.${kind}`)}
				/>
				<Announcements announcement={announcement} />
				{/* A new kind starts with its own first page. */}
				<OrphanList
					announce={announce}
					initial={data}
					key={kind}
					kind={kind}
					onDeleted={onDeleted}
				/>
			</Page>
		);
	},
	// The list keeps its page as its own state; every visit loads it anew, like the contact list.
	gcTime: 0,
	head: (context: OrphansTitleContext) => {
		const kind = context.match.search.kind ?? DEFAULT_KIND;
		return contactsPageHead(context, `orphans.title.${kind}`, kind);
	},
	validateSearch: orphansSearch,

	// The loader depends on the kind; see the contact list for why the two stand apart.
	loaderDeps: ({ search }) => ({ kind: search.kind ?? DEFAULT_KIND }),

	// The layout has decided already; for anybody without the list there is nothing to load.
	loader: async ({ context, deps }) =>
		context.access.canList ? loadOrphans({ data: { kind: deps.kind, page: 1 } }) : null,
});
