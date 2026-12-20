import { createFileRoute, Link, useLoaderData } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { SenderForm } from '@/components/admin/sending/sender-form';
import { Announcements, useAnnouncer } from '@/components/announcements';
import { linkClass } from '@/components/styles';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { loadSenderPage } from '@/functions/sending';
import type { AdminTitleContext } from '@/i18n/page-title';
import { adminPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * A new sender is tested and shown on its own page, which it navigates to.
 *
 * @returns Nothing.
 */
function ignoreSelfTest(): void {
	// nothing to do here
}

/** „Absender anlegen“ for admins: address, connection, limits and released areas. */
export const Route = createFileRoute('/admin/sending/senders/new')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function NewSenderPage(): ReactNode {
		const t = useT();
		const data = useLoaderData({ from: '/admin/sending/senders/new' });
		const [announcement, announce] = useAnnouncer();
		// Without the admin role the layout shows "no access" instead of this page.
		if (data === null) return null;
		return (
			<Page>
				<Link className={`self-start ${linkClass}`} to="/admin/sending">
					{t('sending.back')}
				</Link>
				<PageHeader title={t('sending.senderNewTitle')} />
				<Announcements announcement={announcement} />
				{data.connections.length === 0 ? (
					<Notice tone="info">{t('sending.addSenderNeedsConnection')}</Notice>
				) : (
					<SenderForm announce={announce} onSelfTest={ignoreSelfTest} page={data} />
				)}
			</Page>
		);
	},
	// A fresh form on every visit.
	gcTime: 0,
	// Without the admin role the page is "no access", and so is its title.
	head: (context: AdminTitleContext) => adminPageHead(context, 'sending.senderNewTitle'),
	// The admin layout has decided already; for anybody else there is nothing to load.
	loader: async ({ context }) => (context.isAdmin ? loadSenderPage({ data: { id: null } }) : null),
});
