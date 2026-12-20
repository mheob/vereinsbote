import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { Announcement } from '@/components/announcements';
import { Announcements } from '@/components/announcements';
import { linkClass } from '@/components/ui/link';
import { Page, PageHeader } from '@/components/ui/page';
import { useT } from '@/i18n/use-t';

/**
 * The frame of a page below „Versand“ in the administration (a connection, a sender, a new one):
 * the link back to the overview, the page's name and its live region.
 *
 * @param props The props.
 * @param props.announcement What the page's live region says.
 * @param props.children The cards of the page.
 * @param props.title The name of the page.
 * @returns The page.
 */
export function SendingPage({
	announcement,
	children,
	title,
}: Readonly<{ announcement: Announcement; children: ReactNode; title: string }>): ReactNode {
	const t = useT();
	return (
		<Page>
			<Link className={`self-start ${linkClass}`} to="/admin/sending">
				{t('sending.back')}
			</Link>
			<PageHeader title={title} />
			<Announcements announcement={announcement} />
			{children}
		</Page>
	);
}
