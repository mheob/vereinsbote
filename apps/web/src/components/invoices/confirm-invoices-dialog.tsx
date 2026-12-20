import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useId, useMemo, useState } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import { PostForm } from '@/components/post-form';
import type { ConfirmAnswer, ConfirmedWave } from '@/components/sending/confirm-call';
import { useConfirmCall } from '@/components/sending/confirm-call';
import { StartFields } from '@/components/sending/schedule-field';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui/button';
import { linkClass } from '@/components/ui/link';
import { useHydrated } from '@/components/use-hydrated';
import { useMountedText } from '@/components/use-mounted-text';
import { confirmInvoices } from '@/functions/invoices';
import { useLocale, useT } from '@/i18n/use-t';
import type { InvoiceRefusal } from '@/server/invoices/confirm';
import type { ConfirmInvoicesResult, InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType } from '@/server/invoices/limits';

import type { ConfirmedItem, DraftWarning, InvoiceDraft } from './invoice-draft';
import type { Names } from './invoice-messages';
import {
	cardHeading,
	confirmWarningMessage,
	documentCount,
	numbersCheckMessage,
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

/** A planned start without a valid date and time, refused before any call. */
const SCHEDULE_REFUSAL: InvoiceRefusal = { reason: 'schedule' };

/**
 * Reads the result of a confirmation.
 *
 * @param result The result of `confirmInvoices`.
 * @returns The wave, the refusal or the failure of the flow.
 */
function answerOf(
	result: ConfirmInvoicesResult,
): ConfirmAnswer<InvoiceRefusal, InvoiceFlowFailure['failure']> {
	if (result.ok) {
		const { existing, mails, notBefore } = result;
		return { kind: 'confirmed', wave: { existing, mails, notBefore } };
	}
	if (result.failure === 'refused') return { kind: 'refused', refusal: result.refusal };
	return { failure: result.failure, kind: 'failed' };
}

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
 * The link to the wave a first confirmation of the flow made, for a confirmation with other values
 * (`changed`): there it can be stopped.
 *
 * @param props The props.
 * @param props.waveId The wave.
 * @returns The link.
 */
function ChangedWaveLink({ waveId }: Readonly<{ waveId: string }>): ReactNode {
	const t = useT();
	const params = useMemo(() => ({ waveId }), [waveId]);
	return (
		<Link className={`self-start ${linkClass}`} params={params} to="/sending/waves/$waveId">
			{t('invoices.refusal.changedLink')}
		</Link>
	);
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
 * While the numbers are being checked (Design 8.4) the dialog says so and the confirmation waits, so
 * a number sent before is never confirmed unwarned; once the check failed the dialog says that and
 * the confirmation is possible again, since a sent number is a warning that stops nothing. A check
 * that ran while the dialog was open ends with its result (how many numbers went out before). The
 * dialog's own live region says all of it: the page's is hidden while the dialog is open.
 *
 * @param props The props.
 * @param props.checking Whether the numbers of the run are being checked.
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
	checking,
	documentType,
	drafts,
	input,
	names,
	onConfirmed,
	onFailure,
	warnings,
}: Readonly<{
	checking: boolean;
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
	const call = useCallback(
		async (notBefore: Date | null) =>
			confirm({
				data: {
					...input,
					invoices: input.invoices.map((item) => ({
						attachmentIds: [...item.attachmentIds],
						contactId: item.contactId,
						values: { ...item.values },
					})),
					notBefore,
				},
			}),
		[confirm, input],
	);
	const { at, changeAt, changeWhen, failedCall, isPending, refusal, submit, when } = useConfirmCall(
		{
			answerOf,
			call,
			onConfirmed,
			onFailure,
			scheduleRefusal: SCHEDULE_REFUSAL,
		},
	);
	const atRefused = refusal?.reason === 'schedule';
	const refused =
		refusal === null || atRefused ? null : refusalMessage(refusal, documentType, names);
	const checkId = useId();
	// A check that runs while the dialog is open ends with a result the live region reads.
	const [sawCheck, setSawCheck] = useState(checking);
	if (checking && !sawCheck) setSawCheck(true);
	const checkMessage = numbersCheckMessage({
		checking,
		sawCheck,
		sent: warnings.filter((own) => own.some((warning) => warning.kind === 'sent')).length,
		unchecked: drafts.some((draft) => draft.numberUnchecked),
	});
	// The region mounts empty: some screen readers skip text that is in a region from the start.
	const announcedCheck = useMountedText(
		checkMessage === null ? null : t(checkMessage.key, checkMessage.params),
	);
	const submitUnlessChecking = useCallback(
		(event: Readonly<{ preventDefault: () => void }>) => {
			if (checking) event.preventDefault();
			else submit(event);
		},
		[checking, submit],
	);
	const index = refusal === null ? null : refusalIndex(refusal);
	const refusedHeading = index === null ? null : cardHeading(documentType, index);
	return (
		<PostForm className="flex flex-col gap-4" onSubmit={submitUnlessChecking}>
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
			{/*
			 * Always there, so the note that comes or goes is announced. The button points at the span: a
			 * description does not read the content of an `output`.
			 */}
			<output aria-live="polite" className="block text-sm font-semibold text-warning">
				<span id={checkId}>{announcedCheck}</span>
			</output>
			{refused === null ? null : (
				<p className="font-semibold text-danger" role="alert">
					{refusedHeading === null
						? t(refused.key, refused.params)
						: t('invoices.refusalAt', {
								heading: t(refusedHeading.key, refusedHeading.params),
								text: t(refused.key, refused.params),
							})}
				</p>
			)}
			{refusal?.reason === 'changed' ? <ChangedWaveLink waveId={refusal.waveId} /> : null}
			{failedCall === null ? null : (
				<p className="font-semibold text-danger" key={failedCall} role="alert">
					{t('auth.requestFailed')}
				</p>
			)}
			<div className="flex flex-wrap justify-end gap-3">
				<Button className={buttonClass('secondary')} isDisabled={isPending} slot="close">
					{t('send.cancel')}
				</Button>
				<SubmitButton
					describedBy={checkMessage === null ? undefined : checkId}
					isPending={isPending || checking}
				>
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
 * @param props.checking Whether the numbers of the run are being checked.
 * @param props.documentType The occasion's document type.
 * @param props.drafts The invoices of the run.
 * @param props.input The invoices as confirmed, or null while one is blocked; the occasion and key.
 * @param props.names Names values by their labels.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.onOpen Called when the dialog opens.
 * @param props.partners How many partners the invoices go to.
 * @param props.warnings The warnings of each invoice.
 * @returns The button with its dialog.
 */
export function ConfirmInvoicesDialog({
	checking,
	documentType,
	drafts,
	input,
	names,
	onConfirmed,
	onFailure,
	onOpen,
	partners,
	warnings,
}: Readonly<{
	checking: boolean;
	documentType: DocumentType;
	drafts: readonly InvoiceDraft[];
	input: ConfirmInvoicesInput | null;
	names: Names;
	onConfirmed: (wave: ConfirmedWave) => void;
	onFailure: (failure: InvoiceFlowFailure['failure']) => void;
	onOpen: () => void;
	partners: number;
	warnings: readonly (readonly DraftWarning[])[];
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const [isOpen, setIsOpen] = useState(false);
	const openChange = useCallback(
		(open: boolean) => {
			if (open) onOpen();
			setIsOpen(open);
		},
		[onOpen],
	);
	const fail = useCallback(
		(failure: InvoiceFlowFailure['failure']) => {
			setIsOpen(false);
			onFailure(failure);
		},
		[onFailure],
	);
	const blockedId = useId();
	const documents = documentCount(documentType, drafts.length);
	const partnerText = partnerCount(partners);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={openChange}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={`self-start ${buttonClass('primary')}`} isPending={!hydrated}>
				{t(`invoices.confirmOpen.${documentType}`)}
			</Button>
			<ModalOverlay className="fixed inset-0 z-10 flex items-center justify-center overflow-y-auto bg-overlay p-4">
				<Modal className="max-h-full w-full max-w-xl overflow-y-auto rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog
						aria-describedby={input === null ? blockedId : undefined}
						className="flex flex-col gap-4 outline-none"
					>
						<Heading className="text-lg font-semibold" slot="title">
							{t('invoices.confirmTitle', {
								documents: t(documents.key, documents.params),
								partners: t(partnerText.key, partnerText.params),
							})}
						</Heading>
						{input === null ? (
							<>
								<p className="font-semibold text-danger" id={blockedId}>
									{t(`invoices.confirmBlocked.${documentType}`)}
								</p>
								<Button className={`self-end ${buttonClass('secondary')}`} slot="close">
									{t('send.cancel')}
								</Button>
							</>
						) : (
							<ConfirmForm
								checking={checking}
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
