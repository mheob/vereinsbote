import { createFileRoute, Link, useLoaderData } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { useWaveNotice } from '@/components/sending/confirm-call';
import { SendFlow } from '@/components/sending/send-flow';
import { linkClass } from '@/components/ui/link';
import { Page, PageHeader } from '@/components/ui/page';
import { loadSendFlow } from '@/functions/waves';
import { pageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * The manual send flow of an occasion (Design 10), for whoever may send in its area. An occasion
 * that does not exist, one the user may not send for and an archived one are "not found". After
 * the confirmation the occasion's page announces the wave once, from the history state, never
 * from the URL; a wave an earlier confirmation of the flow made is announced as such. The file name ends the occasion's segment with `_`, so the flow is a page of its
 * own and not a part of the occasion's page.
 */
export const Route = createFileRoute('/occasions/$occasionId_/send')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function SendFlowPage(): ReactNode {
		const t = useT();
		const page = useLoaderData({ from: '/occasions/$occasionId_/send' });
		const [announcement, announce] = useAnnouncer();
		const { occasion } = page;
		const params = useMemo(() => ({ occasionId: occasion.id }), [occasion.id]);
		const onConfirmed = useWaveNotice(occasion.id);
		return (
			<Page>
				<Link className={`self-start ${linkClass}`} params={params} to="/occasions/$occasionId">
					{t('send.back')}
				</Link>
				<PageHeader
					description={t('send.senderNote', { sender: page.sender.label })}
					title={t('send.title', { name: occasion.name })}
				/>
				<Announcements announcement={announcement} />
				<SendFlow announce={announce} onConfirmed={onConfirmed} page={page} />
			</Page>
		);
	},
	// A fresh load on every visit: the files, the template and the occasion may have changed.
	gcTime: 0,
	// The context is annotated: the loader reads `params`, and an unannotated `head` would keep
	// TypeScript from inferring the loader's data (like the occasion page).
	head: (context: Parameters<typeof pageHead>[0]) => pageHead(context, 'send.pageTitle'),
	loader: async ({ params }) => loadSendFlow({ data: { id: params.occasionId } }),
});
