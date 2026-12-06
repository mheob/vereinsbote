import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useState, useTransition } from 'react';
import type { FormProps } from 'react-aria-components';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import { PostForm } from '@/components/post-form';
import type { ConfirmedWave } from '@/components/sending/confirm-dialog';
import type { When } from '@/components/sending/schedule';
import { defaultSchedule, scheduledInstant } from '@/components/sending/schedule';
import { StartFields } from '@/components/sending/schedule-field';
import { FAILED, settle } from '@/components/settle';
import { primaryButtonClass, secondaryButtonClass } from '@/components/styles';
import { SubmitButton } from '@/components/submit-button';
import { useHydrated } from '@/components/use-hydrated';
import { confirmInvoices } from '@/functions/invoices';
import { useLocale, useT } from '@/i18n/use-t';
import type { InvoiceRefusal } from '@/server/invoices/confirm';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType } from '@/server/invoices/limits';

import type { ConfirmedItem, DraftWarning, InvoiceDraft } from './invoice-draft';
import type { Names } from './invoice-messages';
import {
	cardHeading,
	confirmWarningMessage,
	documentCount,
	partnerCount,
	refusalMessage,
} from './invoice-messages';

/** What the confirmation sends besides the start. */
interface ConfirmInvoicesInput {
	readonly invoices: readonly ConfirmedItem[];
	readonly occasionId: string;
	readonly requestId: string;
}

const NO_WARNINGS: readonly DraftWarning[] = [];

/** The invoice a refusal names, if any. */
type RefusalIndex = number | null;

/**
 * The invoice a refusal is about.
 *
 * @param refusal The refusal.
 * @returns Its position in the run, the first of two with one number; null for the whole run.
 */
function refusalIndex(refusal: InvoiceRefusal): RefusalIndex {
	if ('index' in refusal) return refusal.index;
	if ('indexes' in refusal) return refusal.indexes[0] ?? null;
	return null;
}

/**
 * One invoice in the dialog's list: partner, number, invoice address and its warnings, a changed
 * value with both versions.
 *
 * @param props The props.
 * @param props.documentType The occasion's document type.
 * @param props.draft The invoice.
 * @param props.index Its position in the run.
 * @param props.names Names values by their labels.
 * @param props.warnings What it warns about.
 * @returns The list item.
 */
function ConfirmItem({
	documentType,
	draft,
	index,
	names,
	warnings,
}: Readonly<{
	documentType: DocumentType;
	draft: InvoiceDraft;
	index: number;
	names: Names;
	warnings: readonly DraftWarning[];
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const heading = cardHeading(documentType, index);
	return (
		<li className="flex flex-col gap-1">
			<span className="font-semibold">
				{t('invoices.confirmItem', {
					address: draft.partner?.address ?? '',
					heading: t(heading.key, heading.params),
					name: draft.partner?.displayName ?? '',
					number: draft.values.number.trim(),
				})}
			</span>
			{warnings.length === 0 ? null : (
				<ul className="list-disc pl-6">
					{warnings.map((warning) => {
						const message = confirmWarningMessage(warning, draft.values, { locale, names });
						const text = t(message.key, message.params);
						return <li key={text}>{text}</li>;
					})}
				</ul>
			)}
		</li>
	);
}

/**
 * The form inside the dialog: the list, „Sofort“ or „Geplant“ and the confirmation. It mounts each
 * time the dialog opens, so the proposed start and its bounds are those of that moment. A refusal
 * is said inside the dialog, which stays open; one about an invoice names it. A call that failed
 * is said as well: a retry sends the flow's key again and gets the same wave.
 *
 * @param props The props.
 * @param props.documentType The occasion's document type.
 * @param props.drafts The invoices of the run.
 * @param props.input The invoices as confirmed, the occasion and the flow's key.
 * @param props.names Names values by their labels.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.onFailure Called with a failure of the flow; the dialog closes then.
 * @param props.warnings The warnings of each invoice.
 * @returns The form.
 */
function ConfirmForm({
	documentType,
	drafts,
	input,
	names,
	onConfirmed,
	onFailure,
	warnings,
}: Readonly<{
	documentType: DocumentType;
	drafts: readonly InvoiceDraft[];
	input: ConfirmInvoicesInput;
	names: Names;
	onConfirmed: (wave: ConfirmedWave) => void;
	onFailure: (failure: InvoiceFlowFailure['failure']) => void;
	warnings: readonly (readonly DraftWarning[])[];
}>): ReactNode {
	const t = useT();
	const confirm = useServerFn(confirmInvoices);
	// Counts the failed calls since the last try: a new alert element per failure is read again.
	const [failedCall, setFailedCall] = useState<number | null>(null);
	const [isPending, startPending] = useTransition();
	const [when, setWhen] = useState<When>('now');
	const [at, setAt] = useState<ReturnType<typeof defaultSchedule> | null>(() =>
		defaultSchedule(new Date()),
	);
	const [refusal, setRefusal] = useState<InvoiceRefusal | null>(null);
	const changeWhen = useCallback((value: When) => {
		setWhen(value);
		setRefusal(null);
	}, []);
	const changeAt = useCallback(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into
		(value: ReturnType<typeof defaultSchedule> | null) => {
			setAt(value);
			setRefusal(null);
		},
		[],
	);
	const onSubmit = useCallback<NonNullable<FormProps['onSubmit']>>(
		(event) => {
			event.preventDefault();
			if (when === 'later' && at === null) {
				setRefusal({ reason: 'schedule' });
				return;
			}
			const notBefore = when === 'later' && at !== null ? scheduledInstant(at) : null;
			setFailedCall(null);
			startPending(async () => {
				const data = {
					...input,
					invoices: input.invoices.map((item) => ({
						attachmentIds: [...item.attachmentIds],
						contactId: item.contactId,
						values: { ...item.values },
					})),
					notBefore,
				};
				const result = await settle(confirm({ data }));
				if (result === undefined) return;
				if (result === FAILED) {
					setFailedCall((previous) => (previous ?? 0) + 1);
				} else if (result.ok) {
					// The server's start: an earlier confirmation of the run may have set another.
					const { existing, mails } = result;
					onConfirmed({ existing, mails, notBefore: result.notBefore });
				} else if (result.failure === 'refused') {
					setRefusal(result.refusal);
				} else {
					onFailure(result.failure);
				}
			});
		},
		[at, confirm, input, onConfirmed, onFailure, when],
	);
	const atRefused = refusal?.reason === 'schedule';
	const refused =
		refusal === null || atRefused ? null : refusalMessage(refusal, documentType, names);
	const index = refusal === null ? null : refusalIndex(refusal);
	const refusedHeading = index === null ? null : cardHeading(documentType, index);
	return (
		<PostForm className="flex flex-col gap-4" onSubmit={onSubmit}>
			<ul className="flex flex-col gap-3">
				{drafts.map((draft, position) => (
					<ConfirmItem
						documentType={documentType}
						draft={draft}
						index={position}
						key={draft.key}
						names={names}
						warnings={warnings[position] ?? NO_WARNINGS}
					/>
				))}
			</ul>
			<StartFields at={at} isInvalid={atRefused} onAt={changeAt} onWhen={changeWhen} when={when} />
			{refused === null ? null : (
				<p className="font-semibold text-red-700" role="alert">
					{refusedHeading === null
						? t(refused.key, refused.params)
						: t('invoices.refusalAt', {
								heading: t(refusedHeading.key, refusedHeading.params),
								text: t(refused.key, refused.params),
							})}
				</p>
			)}
			{failedCall === null ? null : (
				<p className="font-semibold text-red-700" key={failedCall} role="alert">
					{t('auth.requestFailed')}
				</p>
			)}
			<div className="flex flex-wrap justify-end gap-3">
				<Button className={secondaryButtonClass} isDisabled={isPending} slot="close">
					{t('send.cancel')}
				</Button>
				<SubmitButton isPending={isPending}>
					{t(when === 'later' ? 'send.confirmLater' : 'send.confirmNow')}
				</SubmitButton>
			</div>
		</PostForm>
	);
}

/**
 * The button „… bestätigen“ and its dialog (Design 8.5): „N Rechnungen an N Partner“ with the list
 * of partners, numbers and invoice addresses and the warnings, „Sofort“ or „Geplant“, and the
 * confirmation, which makes the wave. The flow's key goes with it, so a double click or a retry
 * after a lost answer gets the same wave. While an invoice is blocked the dialog says so instead.
 *
 * @param props The props.
 * @param props.documentType The occasion's document type.
 * @param props.drafts The invoices of the run.
 * @param props.input The invoices as confirmed, or null while one is blocked; the occasion and key.
 * @param props.names Names values by their labels.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.partners How many partners the invoices go to.
 * @param props.warnings The warnings of each invoice.
 * @returns The button with its dialog.
 */
export function ConfirmInvoicesDialog({
	documentType,
	drafts,
	input,
	names,
	onConfirmed,
	onFailure,
	partners,
	warnings,
}: Readonly<{
	documentType: DocumentType;
	drafts: readonly InvoiceDraft[];
	input: ConfirmInvoicesInput | null;
	names: Names;
	onConfirmed: (wave: ConfirmedWave) => void;
	onFailure: (failure: InvoiceFlowFailure['failure']) => void;
	partners: number;
	warnings: readonly (readonly DraftWarning[])[];
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const [isOpen, setIsOpen] = useState(false);
	const fail = useCallback(
		(failure: InvoiceFlowFailure['failure']) => {
			setIsOpen(false);
			onFailure(failure);
		},
		[onFailure],
	);
	const documents = documentCount(documentType, drafts.length);
	const partnerText = partnerCount(partners);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={`self-start ${primaryButtonClass}`} isPending={!hydrated}>
				{t(`invoices.confirmOpen.${documentType}`)}
			</Button>
			<ModalOverlay className="fixed inset-0 z-10 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
				<Modal className="max-h-full w-full max-w-xl overflow-y-auto rounded-md bg-white p-6 shadow-lg">
					<Dialog className="flex flex-col gap-4 outline-none">
						<Heading className="text-xl font-bold" slot="title">
							{t('invoices.confirmTitle', {
								documents: t(documents.key, documents.params),
								partners: t(partnerText.key, partnerText.params),
							})}
						</Heading>
						{input === null ? (
							<>
								<p className="font-semibold text-red-700">
									{t(`invoices.confirmBlocked.${documentType}`)}
								</p>
								<Button className={`self-end ${secondaryButtonClass}`} slot="close">
									{t('send.cancel')}
								</Button>
							</>
						) : (
							<ConfirmForm
								documentType={documentType}
								drafts={drafts}
								input={input}
								names={names}
								onConfirmed={onConfirmed}
								onFailure={fail}
								warnings={warnings}
							/>
						)}
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}

export type { ConfirmInvoicesInput };
