import { createFileRoute, Link, useLoaderData, useLocation } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';

import { ConnectionsTable, SendersTable } from '@/components/admin/sending/sending-tables';
import { Announcements, useAnnouncer } from '@/components/announcements';
import { clearHistoryNotice } from '@/components/contacts/history-notice';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { loadSendingOverview } from '@/functions/sending';
import type { AdminTitleContext } from '@/i18n/page-title';
import { adminPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * The sending for admins: the connections to the mail providers with their state, the senders
 * with their connection and areas, and the links to create and change them. What a page just
 * created or deleted is announced here once, from the history state.
 */
export const Route = createFileRoute('/admin/sending/')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function SendingPage(): ReactNode {
		const t = useT();
		const data = useLoaderData({ from: '/admin/sending/' });
		const notice = useLocation({ select: (location) => location.state.sendingNotice });
		const headingRef = useRef<HTMLHeadingElement>(null);
		const connectionsId = useId();
		const sendersId = useId();
		const [announcement, announce] = useAnnouncer();
		useEffect(() => {
			if (notice === undefined) return;
			headingRef.current?.focus();
			announce(t(`sending.${notice.kind}`, { name: notice.name }), 'status');
			clearHistoryNotice(globalThis.history, 'sendingNotice');
		}, [announce, notice, t]);
		// Without the admin role the layout shows "no access" instead of this page.
		if (data === null) return null;
		return (
			<Page>
				<PageHeader
					description={t('sending.intro')}
					headingRef={headingRef}
					title={t('sending.title')}
				/>
				<Announcements announcement={announcement} />
				<Card labelledBy={connectionsId}>
					<CardHeader headingId={connectionsId} title={t('sending.connectionsHeading')} />
					<ConnectionsTable connections={data.connections} />
					<CardFooter>
						<Link className={buttonClass('secondary', 'sm')} to="/admin/sending/connections/new">
							<Plus aria-hidden="true" className="size-4" />
							{t('sending.addConnection')}
						</Link>
					</CardFooter>
				</Card>
				<Card labelledBy={sendersId}>
					<CardHeader headingId={sendersId} title={t('sending.sendersHeading')} />
					{data.hasSystemSender && data.connections.length > 0 ? null : (
						<CardBody>
							{data.hasSystemSender ? null : (
								<Notice tone="warning">{t('sending.noSystemSender')}</Notice>
							)}
							{data.connections.length === 0 ? (
								<Notice tone="info">{t('sending.addSenderNeedsConnection')}</Notice>
							) : null}
						</CardBody>
					)}
					<SendersTable senders={data.senders} />
					{data.connections.length === 0 ? null : (
						<CardFooter>
							<Link className={buttonClass('secondary', 'sm')} to="/admin/sending/senders/new">
								<Plus aria-hidden="true" className="size-4" />
								{t('sending.addSender')}
							</Link>
						</CardFooter>
					)}
				</Card>
			</Page>
		);
	},
	// A fresh overview on every visit.
	gcTime: 0,
	// Without the admin role the page is "no access", and so is its title.
	head: (context: AdminTitleContext) => adminPageHead(context, 'sending.title'),
	// The admin layout has decided already; for anybody else there is nothing to load.
	loader: async ({ context }) => (context.isAdmin ? loadSendingOverview() : null),
});
