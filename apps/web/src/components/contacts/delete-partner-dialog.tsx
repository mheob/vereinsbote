import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useState, useTransition } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { submitDeletePartner } from '@/functions/contacts';
import { useT } from '@/i18n/use-t';

import { changeFailureMessage } from './change-failure';

/**
 * The button „Löschen“ of a partner and its dialog „{name} löschen?“. React Aria's modal keeps
 * the focus inside the dialog and returns it to the button when the dialog closes. After the
 * deletion the partner list opens and announces it; the name goes there in the history state,
 * never in the URL.
 *
 * @param props The props.
 * @param props.announce Announces a failure in the page's live region.
 * @param props.contactId The partner.
 * @param props.name The partner's name as the page shows it.
 * @returns The button with its dialog.
 */
export function DeletePartnerDialog({
	announce,
	contactId,
	name,
}: Readonly<{ announce: Announce; contactId: string; name: string }>): ReactNode {
	const t = useT();
	const router = useRouter();
	const hydrated = useHydrated();
	const remove = useServerFn(submitDeletePartner);
	const [isOpen, setIsOpen] = useState(false);
	const [isPending, startPending] = useTransition();
	const confirm = useCallback(() => {
		startPending(async () => {
			const result = await settle(remove({ data: { contactId } }));
			if (result === undefined) return;
			// A partner that is gone already (deleted in another tab) is what the user wanted: the page
			// shows a partner that no longer exists, so it leaves for the list like after a deletion.
			const gone = result !== FAILED && !result.ok && result.failure === 'contactNotFound';
			if (result !== FAILED && (result.ok || gone)) {
				await router.navigate({
					search: { kind: 'partner' },
					state: { deletedContact: name },
					to: '/contacts',
				});
				return;
			}
			setIsOpen(false);
			announce(t(changeFailureMessage(result)), 'alert');
		});
	}, [announce, contactId, name, remove, router, t]);
	// The dialog stays until the result is in: a click outside, Escape and the close slot wait.
	const onOpenChange = useCallback(
		(open: boolean) => {
			if (!open && isPending) return;
			setIsOpen(open);
		},
		[isPending],
	);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={buttonClass('danger')} isPending={!hydrated}>
				{t('partner.delete')}
			</Button>
			{/* While the partner is being deleted, neither a click outside nor Escape closes the dialog. */}
			<ModalOverlay
				className="fixed inset-0 z-10 flex items-center justify-center bg-overlay p-4"
				isDismissable={!isPending}
				isKeyboardDismissDisabled={isPending}
			>
				<Modal className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog className="flex flex-col gap-4 outline-none">
						<Heading className="text-xl font-bold" slot="title">
							{t('partner.deleteTitle', { name })}
						</Heading>
						<p>{t('partner.deleteText')}</p>
						<div className="flex justify-end gap-3">
							<Button className={buttonClass('secondary')} isDisabled={isPending} slot="close">
								{t('partner.cancel')}
							</Button>
							<Button className={buttonClass('danger')} isPending={isPending} onPress={confirm}>
								{t('partner.deleteConfirm')}
							</Button>
						</div>
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}
