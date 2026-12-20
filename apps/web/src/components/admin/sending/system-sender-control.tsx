import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useId, useTransition } from 'react';
import { Button } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/card';
import { useHydrated } from '@/components/use-hydrated';
import { submitSystemSender } from '@/functions/sending';
import { useT } from '@/i18n/use-t';

/**
 * „Systemmails“ of a sender: says whether it sends them, and the button that makes it the system
 * sender (replacing the one before) or removes the mark.
 *
 * @param props The props.
 * @param props.announce Announces results in the page's live region.
 * @param props.senderId The sender.
 * @param props.isSystem Whether it is the system sender.
 * @returns The section.
 */
export function SystemSenderControl({
	announce,
	isSystem,
	senderId,
}: Readonly<{ announce: Announce; senderId: string; isSystem: boolean }>): ReactNode {
	const t = useT();
	const router = useRouter();
	const hydrated = useHydrated();
	const headingId = useId();
	const save = useServerFn(submitSystemSender);
	const [isPending, startPending] = useTransition();
	const toggle = useCallback(() => {
		startPending(async () => {
			const result = await settle(save({ data: { senderId, system: !isSystem } }));
			if (result === undefined) return;
			if (result === FAILED) {
				announce(t('auth.requestFailed'), 'alert');
				return;
			}
			if (result.ok) {
				announce(t(isSystem ? 'sending.systemClearDone' : 'sending.systemSetDone'), 'status');
			} else {
				announce(
					t(result.failure === 'changed' ? 'sending.changed' : 'sending.senderGone'),
					'alert',
				);
			}
			startTransition(async () => router.invalidate());
		});
	}, [announce, isSystem, router, save, senderId, t]);
	return (
		<Card labelledBy={headingId}>
			<CardHeader headingId={headingId} title={t('sending.systemHeading')} />
			<CardBody>
				{isSystem ? (
					<span>
						<Badge tone="brand">{t('sending.systemSender')}</Badge>
					</span>
				) : null}
				<p>{t(isSystem ? 'sending.systemOn' : 'sending.systemOff')}</p>
			</CardBody>
			<CardFooter>
				<Button
					className={buttonClass('secondary')}
					isPending={!hydrated || isPending}
					onPress={toggle}
				>
					{t(isSystem ? 'sending.systemClear' : 'sending.systemSet')}
				</Button>
			</CardFooter>
		</Card>
	);
}
