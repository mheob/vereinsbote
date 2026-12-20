import type { ReactNode } from 'react';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';

import { buttonClass } from '@/components/ui/button';

/**
 * The dialog of a „Löschen“ button on the admin pages, inside its `DialogTrigger`: the question,
 * what deleting means, „Abbrechen“ and the button that deletes. While the deletion runs, the
 * dialog stays open and cannot be dismissed.
 *
 * @param props The props.
 * @param props.title The question, e.g. „Vereinsrahmen löschen?“.
 * @param props.children What deleting means.
 * @param props.cancelLabel The label of the button that closes the dialog.
 * @param props.confirmLabel The label of the button that deletes.
 * @param props.isPending Whether the deletion runs.
 * @param props.onConfirm Deletes.
 * @returns The modal.
 */
export function DeleteModal({
	cancelLabel,
	children,
	confirmLabel,
	isPending,
	onConfirm,
	title,
}: Readonly<{
	cancelLabel: string;
	children: ReactNode;
	confirmLabel: string;
	isPending: boolean;
	onConfirm: () => void;
	title: string;
}>): ReactNode {
	return (
		<ModalOverlay
			className="fixed inset-0 z-10 flex items-center justify-center bg-overlay p-4"
			isDismissable={!isPending}
		>
			<Modal className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
				<Dialog className="flex flex-col gap-4 outline-none">
					<Heading className="text-xl font-bold" slot="title">
						{title}
					</Heading>
					{children}
					<div className="flex justify-end gap-3">
						<Button className={buttonClass('secondary')} isDisabled={isPending} slot="close">
							{cancelLabel}
						</Button>
						<Button className={buttonClass('danger')} isPending={isPending} onPress={onConfirm}>
							{confirmLabel}
						</Button>
					</div>
				</Dialog>
			</Modal>
		</ModalOverlay>
	);
}
