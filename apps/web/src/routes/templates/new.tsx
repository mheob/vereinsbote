import { createFileRoute, useLoaderData, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useMemo } from 'react';

import { CreateTemplateForm } from '@/components/templates/create-template-form';
import { Card, CardBody } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { loadNewTemplate } from '@/functions/templates';
import { pageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';

/**
 * Creates a template: the area (only those the user may edit), how to start, name and subject.
 * Without `edit` in any area the page says so; the server function refuses as well. The new
 * template's page opens afterwards.
 */
export const Route = createFileRoute('/templates/new')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function NewTemplatePage(): ReactNode {
		const t = useT();
		const router = useRouter();
		const data = useLoaderData({ from: '/templates/new' });
		const editable = useMemo(() => data.areas.filter(({ canEdit }) => canEdit), [data.areas]);
		const onCreated = useCallback(
			(templateId: string) => {
				startTransition(async () => {
					await router.navigate({ params: { templateId }, to: '/templates/$templateId' });
				});
			},
			[router],
		);
		const onGone = useCallback(() => {
			startTransition(async () => router.invalidate());
		}, [router]);
		return (
			<Page>
				<PageHeader title={t('templates.new')} />
				{editable.length === 0 ? (
					<Notice tone="info">{t('templates.createForbiddenText')}</Notice>
				) : (
					<Card as="div">
						<CardBody>
							<CreateTemplateForm
								appOrigin={data.appOrigin}
								areas={editable}
								brand={data.brand}
								onCreated={onCreated}
								onGone={onGone}
							/>
						</CardBody>
					</Card>
				)}
			</Page>
		);
	},
	gcTime: 0,
	head: (context) => pageHead(context, 'templates.new'),
	loader: async () => loadNewTemplate(),
});
