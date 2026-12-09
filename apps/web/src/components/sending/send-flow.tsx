import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useId, useMemo, useState } from 'react';
import { Button } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { primaryButtonClass, secondaryButtonClass } from '@/components/styles';
import { useDebouncedValue } from '@/components/use-debounced-value';
import { useHydrated } from '@/components/use-hydrated';
import type { SendFlowPage } from '@/functions/waves';
import { useT } from '@/i18n/use-t';
import type { RecipientChoice } from '@/server/waves/recipient-search';

import { AttachmentStep } from './attachment-step';
import type { ConfirmedWave } from './confirm-dialog';
import { ConfirmDialog } from './confirm-dialog';
import { chosenIdsOf, useFlowAttachments } from './flow-attachments';
import { useFlowEvent } from './flow-event';
import { stepHeading, useSteps } from './flow-steps';
import { PreviewStep } from './preview-step';
import { RecipientStep } from './recipient-step';
import type { SelectionDraft } from './selection';
import { INITIAL_DRAFT, selectionOf } from './selection';
import { waveFailureMessage } from './send-messages';
import { useWaveCount } from './wave-count';

/** How long the count waits after the last change of the selection. */
const COUNT_DELAY_MS = 300;

/**
 * The manual send flow of an occasion (Design 10, 11): recipients, attachments with the event of
 * the wave, preview with the test mail, and the confirmation in a dialog. The numbers of the wave
 * are counted by the server as the selection, the files and the event change. The event is
 * required when the template uses an event placeholder; it is checked as the server checks it, on
 * the club's today as of when the flow appeared, and goes with the count, the preview, the test
 * mail and the confirmation only when it passes. Each step change moves the focus to the step's
 * heading and announces it. The flow's key comes from the server with the page (ruling R19) and is
 * kept from the first load: a second confirmation, also in another tab opened before the first,
 * gets the same wave.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.page What the page loaded.
 * @returns The flow.
 */
export function SendFlow({
	announce,
	onConfirmed,
	page,
}: Readonly<{
	announce: Announce;
	onConfirmed: (wave: ConfirmedWave) => void;
	page: SendFlowPage;
}>): ReactNode {
	const t = useT();
	const router = useRouter();
	const hydrated = useHydrated();
	const headingId = useId();
	const occasionId = page.occasion.id;
	const { headingRef, move, step } = useSteps(announce);
	const [draft, setDraft] = useState<SelectionDraft>(INITIAL_DRAFT);
	const [picked, setPicked] = useState<Readonly<RecipientChoice> | null>(null);
	const [recount, setRecount] = useState(0);
	// The key of the flow (ruling R19): the server's, kept from the first load; a reload of the
	// page's data after a failure keeps it, so the flow cannot make a second wave.
	// oxlint-disable-next-line react/hook-use-state -- kept from the first render, never set
	const [requestId] = useState(() => page.requestId);
	const { add, attachments, choose, chosen, remove } = useFlowAttachments(page.attachments);
	const selection = useMemo(() => selectionOf(draft), [draft]);
	const counted = useDebouncedValue(selection, COUNT_DELAY_MS);
	const {
		counted: typedEvent,
		event,
		invalid: eventInvalid,
		section: eventSection,
		source,
	} = useFlowEvent(page);
	// The count gets a wrong event as typed, so it names the event problem, not a missing event.
	const countedEvent = useDebouncedValue(typedEvent, COUNT_DELAY_MS);
	// The files the mail carries: at first the user's own uploads only.
	const attachmentIds = useMemo(() => chosenIdsOf(attachments, chosen), [attachments, chosen]);
	const request = useMemo(
		() => ({ attachmentIds, event: countedEvent, recount, selection: counted }),
		[attachmentIds, counted, countedEvent, recount],
	);
	const onFailure = useCallback(
		(failure: Parameters<typeof waveFailureMessage>[0]) => {
			announce(t(waveFailureMessage(failure)), 'alert');
			// The files or the occasion changed: the page loads them anew.
			if (failure === 'attachmentsGone' || failure === 'changed') {
				startTransition(async () => router.invalidate());
			}
		},
		[announce, router, t],
	);
	const summary = useWaveCount(occasionId, request, onFailure);
	const confirmInput = useMemo(
		() => ({ attachmentIds, event, occasionId, requestId, selection }),
		[attachmentIds, event, occasionId, requestId, selection],
	);
	const back = useCallback(() => {
		move('back');
	}, [move]);
	const forward = useCallback(() => {
		move('forward');
	}, [move]);
	const countAgain = useCallback(() => {
		setRecount((count) => count + 1);
	}, []);
	const pick = useCallback(
		(contact: Readonly<RecipientChoice>) => {
			setPicked(contact);
			announce(t('send.previewShowing', { name: contact.name }), 'status');
		},
		[announce, t],
	);
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-6">
			<h2 className="text-xl font-bold outline-none" id={headingId} ref={headingRef} tabIndex={-1}>
				{stepHeading(t, step)}
			</h2>
			{step === 'recipients' ? (
				<RecipientStep
					announce={announce}
					draft={draft}
					groups={page.groups}
					occasionId={occasionId}
					onChange={setDraft}
					summary={summary}
					tags={page.tags}
				/>
			) : null}
			{step === 'attachments' ? (
				<AttachmentStep
					announce={announce}
					attachments={attachments}
					chosen={chosen}
					event={eventSection}
					graph={page.sender.provider === 'graph'}
					occasionId={occasionId}
					onAdded={add}
					onChosen={choose}
					onRemoved={remove}
					summary={summary}
				/>
			) : null}
			{step === 'preview' ? (
				<PreviewStep
					announce={announce}
					attachmentIds={attachmentIds}
					event={event}
					eventInvalid={eventInvalid}
					eventRequired={eventSection.required}
					onFailure={onFailure}
					onPick={pick}
					page={page}
					picked={picked}
					selection={selection}
					source={source}
				/>
			) : null}
			<div className="flex flex-wrap gap-3">
				{step === 'recipients' ? null : (
					<Button className={secondaryButtonClass} isPending={!hydrated} onPress={back}>
						{t('send.previous')}
					</Button>
				)}
				{step === 'preview' ? (
					<ConfirmDialog
						attachments={attachmentIds.length}
						eventInvalid={eventInvalid}
						input={confirmInput}
						name={page.occasion.name}
						onConfirmed={onConfirmed}
						onFailure={onFailure}
						onOpen={countAgain}
						summary={summary}
					/>
				) : (
					<Button className={primaryButtonClass} isPending={!hydrated} onPress={forward}>
						{t('send.next')}
					</Button>
				)}
			</div>
		</section>
	);
}
