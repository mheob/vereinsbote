import { createFileRoute, useRouteContext } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { ConnectionForm } from '@/components/admin/sending/connection-form';
import { SendingPage } from '@/components/admin/sending/sending-page';
import { useAnnouncer } from '@/components/announcements';
import type { AdminTitleContext } from '@/i18n/page-title';
import { adminPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/** „Anbindung anlegen“ for admins: the provider and its credentials. */
export const Route = createFileRoute('/admin/sending/connections/new')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function NewConnectionPage(): ReactNode {
		const t = useT();
		const { isAdmin } = useRouteContext({ from: '/admin' });
		const [announcement, announce] = useAnnouncer();
		// Without the admin role the layout shows "no access" instead of this page.
		if (!isAdmin) return null;
		return (
			<SendingPage announcement={announcement} title={t('sending.connectionNewTitle')}>
				<ConnectionForm announce={announce} connection={null} />
			</SendingPage>
		);
	},
	// Without the admin role the page is "no access", and so is its title.
	head: (context: AdminTitleContext) => adminPageHead(context, 'sending.connectionNewTitle'),
});
