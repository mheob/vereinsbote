import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useId, useTransition } from 'react';
import { Button } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/card';
import { useHydrated } from '@/components/use-hydrated';
import { submitClearBounce } from '@/functions/contacts';
import { useLocale, useT } from '@/i18n/use-t';
import { formatClubDate } from '@/server/contacts/calendar';
import type { ContactDetail } from '@/server/contacts/contacts';

import { changeFailureMessage } from './change-failure';

type BounceMark = NonNullable<ContactDetail['bounce']>;

/**
 * One mark „E-Mail ungültig“ (a hard bounce): since when it holds and, for who has `edit` in its
 * area, the button „Markierung aufheben“. The section goes once the mark is cleared; the focus
 * then moves to the page's heading (`onCleared`) and the page announces it.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.contactId The contact.
 * @param props.field Which address the mark is on.
 * @param props.mark The mark.
 * @param props.onCleared Called once the mark is cleared and the page is loaded anew.
 * @returns The section.
 */
function MarkSection({
	announce,
	contactId,
	field,
	mark,
	onCleared,
}: Readonly<{
	announce: Announce;
	contactId: string;
	field: 'email' | 'invoiceEmail';
	mark: BounceMark;
	onCleared: () => void;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const router = useRouter();
	const hydrated = useHydrated();
	const headingId = useId();
	const clear = useServerFn(submitClearBounce);
	const [isPending, startPending] = useTransition();
	const onPress = useCallback(() => {
		startPending(async () => {
			const result = await settle(clear({ data: { contactId, field } }));
			if (result === undefined) return;
			if (result === FAILED || !result.ok) {
				announce(t(changeFailureMessage(result)), 'alert');
				return;
			}
			await router.invalidate();
			onCleared();
			announce(t('contact.bounceCleared'), 'status');
		});
	}, [announce, clear, contactId, field, onCleared, router, t]);
	const invoice = field === 'invoiceEmail';
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
				actions={<Badge tone="warning">{t('contacts.invalidEmail')}</Badge>}
				headingId={headingId}
				title={t(invoice ? 'contact.invoiceBounceTitle' : 'contact.bounceTitle')}
			/>
			<CardBody>
				<p>
					{t(invoice ? 'contact.invoiceBounceText' : 'contact.bounceText', {
						date: formatClubDate(new Date(mark.at), locale),
					})}
				</p>
			</CardBody>
			{mark.canClear ? (
				<CardFooter>
					<Button
						className={buttonClass('secondary')}
						// Pending until hydrated: focusable, but a press does nothing yet.
						isPending={!hydrated || isPending}
						onPress={onPress}
					>
						{t('contact.clearBounce')}
					</Button>
				</CardFooter>
			) : null}
		</Card>
	);
}

/**
 * The marks „E-Mail ungültig“ of the contact's addresses: one section for the address and one for
 * a partner's invoice e-mail, which is left out when it equals the address (both show the same
 * mark, and clearing it clears both). Without a mark there is no section.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.contact The contact.
 * @param props.onCleared Called once a mark is cleared and the page is loaded anew.
 * @returns The sections, or nothing.
 */
export function BounceSection({
	announce,
	contact,
	onCleared,
}: Readonly<{ announce: Announce; contact: ContactDetail; onCleared: () => void }>): ReactNode {
	const sharesAddress = contact.invoiceEmail === contact.email;
	return (
		<>
			{contact.bounce === null ? null : (
				<MarkSection
					announce={announce}
					contactId={contact.id}
					field="email"
					mark={contact.bounce}
					onCleared={onCleared}
				/>
			)}
			{contact.invoiceEmailBounce === null || sharesAddress ? null : (
				<MarkSection
					announce={announce}
					contactId={contact.id}
					field="invoiceEmail"
					mark={contact.invoiceEmailBounce}
					onCleared={onCleared}
				/>
			)}
		</>
	);
}
