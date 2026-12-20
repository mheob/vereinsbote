import { createFileRoute, useLoaderData } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { PrivacyTemplates } from '@/components/privacy/privacy-document';
import { RetentionForm } from '@/components/privacy/retention-form';
import { Page, PageHeader } from '@/components/ui/page';
import { loadPrivacyPage } from '@/functions/privacy';
import type { AdminTitleContext } from '@/i18n/page-title';
import { adminPageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

export const Route = createFileRoute('/admin/privacy')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function PrivacyPage(): ReactNode {
		const t = useT();
		const data = useLoaderData({ from: '/admin/privacy' });
		const [announcement, announce] = useAnnouncer();
		// Without the admin role the layout shows "no access" instead of this page.
		if (data === null) return null;
		// The print holds the templates only: the heading and the form stay on the screen.
		return (
			<Page>
				<div className="flex flex-col gap-6 print:hidden">
					<PageHeader title={t('privacy.title')} />
					<Announcements announcement={announcement} />
					<RetentionForm announce={announce} retention={data.retention} />
				</div>
				<PrivacyTemplates locale={data.locale} profile={data.profile} />
			</Page>
		);
	},
	// Without the admin role the page is "no access", and so is its title.
	head: (context: AdminTitleContext) => adminPageHead(context, 'privacy.title'),
	// The admin layout has decided already; for anybody else there is nothing to load.
	loader: async ({ context }) => (context.isAdmin ? loadPrivacyPage() : null),
});
