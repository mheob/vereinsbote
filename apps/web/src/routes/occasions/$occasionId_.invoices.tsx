import { createFileRoute, Link, useLoaderData, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useMemo } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { InvoiceFlow } from '@/components/invoices/invoice-flow';
import type { ConfirmedWave } from '@/components/sending/confirm-dialog';
import { linkClass } from '@/components/styles';
import type { InvoiceFlowPage as FlowPage } from '@/functions/invoices';
import { loadInvoiceFlow } from '@/functions/invoices';
import { pageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * The invoice flow of an occasion with the trigger „Rechnung“ (Design 8), for whoever may send in
 * its area and sees the partners. An occasion that does not exist, one the user may not send for,
 * an archived one and one of another trigger are "not found". After the confirmation the
 * occasion's page announces the wave once, from the history state, never from the URL. The file
 * name ends the occasion's segment with `_`, so the flow is a page of its own and not a part of
 * the occasion's page. The texts name invoices or credit notes as the occasion sends them.
 */
export const Route = createFileRoute('/occasions/$occasionId_/invoices')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function InvoiceFlowPage(): ReactNode {
		const t = useT();
		const router = useRouter();
		const page = useLoaderData({ from: '/occasions/$occasionId_/invoices' });
		const [announcement, announce] = useAnnouncer();
		const { occasion } = page;
		const params = useMemo(() => ({ occasionId: occasion.id }), [occasion.id]);
		const onConfirmed = useCallback(
			(wave: ConfirmedWave) => {
				startTransition(async () => {
					await router.navigate({
						params,
						state: {
							waveNotice: {
								existing: wave.existing,
								mails: wave.mails,
								notBefore: wave.notBefore?.toISOString() ?? null,
							},
						},
						to: '/occasions/$occasionId',
					});
				});
			},
			[params, router],
		);
		return (
			<>
				<Link className={`self-start ${linkClass}`} params={params} to="/occasions/$occasionId">
					{t('send.back')}
				</Link>
				<div className="flex flex-col gap-2">
					<h1 className="text-2xl font-bold">
						{t(`invoices.title.${occasion.documentType}`, { name: occasion.name })}
					</h1>
					<p>{t('send.senderNote', { sender: page.sender.label })}</p>
					<Announcements announcement={announcement} />
				</div>
				<InvoiceFlow announce={announce} onConfirmed={onConfirmed} page={page} />
			</>
		);
	},
	// A fresh load on every visit: the files, the template and the occasion may have changed.
	gcTime: 0,
	// The context is annotated: the loader reads `params`, and an unannotated `head` would keep
	// TypeScript from inferring the loader's data (like the occasion page).
	head: (context: Parameters<typeof pageHead>[0] & Readonly<{ loaderData?: FlowPage }>) =>
		pageHead(
			context,
			`invoices.pageTitle.${context.loaderData?.occasion.documentType ?? 'invoice'}`,
		),
	loader: async ({ params }) => loadInvoiceFlow({ data: { id: params.occasionId } }),
});
