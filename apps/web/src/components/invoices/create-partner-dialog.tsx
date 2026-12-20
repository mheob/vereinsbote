import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PartnerForm } from '@/components/contacts/partner-form';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { loadPartnerForm } from '@/functions/contacts';
import { useT } from '@/i18n/use-t';
import type { PartnerInput } from '@/server/contacts/partner-form';
import type { PartnerForm as PartnerFormData } from '@/server/contacts/partners';

/** The values of a new partner before the prefill. */
const EMPTY_PARTNER: PartnerInput = {
	customerNumber: '',
	email: '',
	firstName: '',
	gender: 'unspecified',
	invoiceEmail: '',
	lastName: '',
	organization: '',
	tags: [],
};

/** The form as the dialog loaded it, or why it shows none. */
type FormState = PartnerFormData | 'failed' | 'forbidden' | 'loading';

/**
 * The partner form inside the dialog. It mounts each time the dialog opens and loads the form then:
 * the fields the user sees and, for a partner to edit, its stored values; the prefill goes over
 * them. The partner is saved as on its own page (`submitPartner`, with its checks and rights).
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.contactId The partner to edit, or null for a new one.
 * @param props.labelledBy The id of the dialog's heading.
 * @param props.onClose Closes the dialog.
 * @param props.onSaved Called with the partner's id once it is saved.
 * @param props.prefill The values that go over the loaded ones.
 * @returns The form, or what stands in its place.
 */
function PartnerDialogBody({
	announce,
	contactId,
	labelledBy,
	onClose,
	onSaved,
	prefill,
}: Readonly<{
	announce: Announce;
	contactId: string | null;
	labelledBy: string;
	onClose: () => void;
	onSaved: (contactId: string) => Promise<void>;
	prefill: Readonly<Partial<PartnerInput>>;
}>): ReactNode {
	const t = useT();
	const load = useServerFn(loadPartnerForm);
	const [state, setState] = useState<FormState>('loading');
	useEffect(() => {
		let current = true;
		async function run(): Promise<void> {
			const result = await settle(load({ data: contactId === null ? {} : { contactId } }));
			if (!current || result === undefined) return;
			if (result === FAILED) setState('failed');
			else if (result.canManage) {
				setState({
					customFields: result.customFields,
					protectedFields: result.protectedFields,
					tagSuggestions: result.tagSuggestions,
					values: { ...(result.values ?? EMPTY_PARTNER), ...prefill },
				});
			} else setState('forbidden');
		}
		// oxlint-disable-next-line no-void -- `run` never rejects: `settle` catches a failed call
		void run();
		return () => {
			current = false;
		};
	}, [contactId, load, prefill]);
	const saved = useCallback(
		async (id: string) => {
			onClose();
			await onSaved(id);
		},
		[onClose, onSaved],
	);
	if (state === 'loading')
		return <output className="block">{t('invoices.partnerFormLoading')}</output>;
	if (state === 'failed' || state === 'forbidden') {
		return (
			<>
				<p className="text-danger" role="alert">
					{t(state === 'failed' ? 'auth.requestFailed' : 'invoices.noCreateRight')}
				</p>
				<Button className={`self-end ${buttonClass('secondary')}`} slot="close">
					{t('send.cancel')}
				</Button>
			</>
		);
	}
	return (
		<PartnerForm
			announce={announce}
			contactId={contactId}
			form={state}
			labelledBy={labelledBy}
			onCancel={onClose}
			onSaved={saved}
		/>
	);
}

/**
 * A button and its dialog with the partner form (Design 8.3): „Partner anlegen“ with the buyer of
 * the file filled in, or „Als Rechnungs-E-Mail eintragen“ for the confirmed partner with the
 * buyer's e-mail as its invoice e-mail. Nothing is saved before the user saves the form. React
 * Aria's modal keeps the focus inside and returns it to the button.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.contactId The partner to edit, or null for a new one.
 * @param props.onSaved Called with the partner's id once it is saved.
 * @param props.prefill The values the form starts with over the loaded ones.
 * @param props.title The dialog's heading.
 * @param props.trigger The button's text.
 * @returns The button with its dialog.
 */
export function PartnerDialog({
	announce,
	contactId,
	onSaved,
	prefill,
	title,
	trigger,
}: Readonly<{
	announce: Announce;
	contactId: string | null;
	onSaved: (contactId: string) => Promise<void>;
	prefill: Readonly<Partial<PartnerInput>>;
	title: string;
	trigger: string;
}>): ReactNode {
	const hydrated = useHydrated();
	const headingId = useId();
	const [isOpen, setIsOpen] = useState(false);
	const close = useCallback(() => {
		setIsOpen(false);
	}, []);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={buttonClass('secondary')} isPending={!hydrated}>
				{trigger}
			</Button>
			<ModalOverlay
				className="fixed inset-0 z-10 flex items-center justify-center overflow-y-auto bg-overlay p-4"
				isDismissable={false}
			>
				<Modal className="max-h-full w-full max-w-3xl overflow-y-auto rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog aria-labelledby={headingId} className="flex flex-col gap-4 outline-none">
						<Heading className="text-lg font-semibold" id={headingId} slot="title">
							{title}
						</Heading>
						<PartnerDialogBody
							announce={announce}
							contactId={contactId}
							labelledBy={headingId}
							onClose={close}
							onSaved={onSaved}
							prefill={prefill}
						/>
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}
