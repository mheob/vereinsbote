import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useId, useState } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import { PostForm } from '@/components/post-form';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { confirmWave } from '@/functions/waves';
import { useLocale, useT } from '@/i18n/use-t';
import type { WaveEvent } from '@/server/events/event';
import type { ConfirmWaveResult, WaveFailure } from '@/server/waves/failures';
import type { RecipientSelection } from '@/server/waves/recipients';
import type { WaveRefusal } from '@/server/waves/waves';

import type { ConfirmAnswer, ConfirmedWave } from './confirm-call';
import { useConfirmCall } from './confirm-call';
import { beginsBeforeWave, eventWhen } from './event-input';
import { StartFields } from './schedule-field';
import { selectionRequest } from './selection';
import { blockOf, confirmRefusalMessage } from './send-messages';
import type { SummaryState } from './summary-state';
import { WaveSummaryView } from './wave-summary';

/** What the confirmation sends besides the start. */
interface ConfirmInput {
	readonly attachmentIds: readonly string[];
	/** The checked event of the wave; null for none. */
	readonly event: WaveEvent | null;
	readonly occasionId: string;
	readonly requestId: string;
	readonly selection: RecipientSelection;
}

/** The refusal of a planned start without a valid date and time, before any call. */
const SCHEDULE_REFUSAL: WaveRefusal = 'scheduleOutOfRange';

/**
 * Reads the result of a confirmation.
 *
 * @param result The result of `confirmWave`.
 * @returns The wave, the refusal or the failure of the flow.
 */
function answerOf(result: ConfirmWaveResult): ConfirmAnswer<WaveRefusal, WaveFailure['failure']> {
	if (result.ok) {
		const { existing, mails, notBefore } = result;
		return { kind: 'confirmed', wave: { existing, mails, notBefore } };
	}
	if (result.failure === 'refused') return { kind: 'refused', refusal: result.reason };
	return { failure: result.failure, kind: 'failed' };
}

/**
 * The event of the wave as the dialog names it: title, when and where, the calendar file, and a
 * warning when it begins before the wave goes out (it is sent all the same).
 *
 * @param props The props.
 * @param props.beforeStart Whether the event begins before the wave's start.
 * @param props.event The checked event.
 * @param props.warningId The id of the warning, which describes the confirmation button.
 * @returns The paragraphs.
 */
function EventNote({
	beforeStart,
	event,
	warningId,
}: Readonly<{ beforeStart: boolean; event: Readonly<WaveEvent>; warningId: string }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const { location, title } = event;
	return (
		<div className="flex flex-col gap-1">
			<p>{t('send.event.confirm', { location, title, when: eventWhen(event, locale) })}</p>
			{event.ics ? <p>{t('send.event.confirmIcs')}</p> : null}
			{/*
			 * Always there, so a warning that comes or goes with „Sofort“ or „Geplant“ is announced. The
			 * button points at the span: a description does not read the content of an `output`.
			 */}
			<output aria-live="polite" className="block text-sm font-semibold text-warning">
				<span id={warningId}>{beforeStart ? t('send.event.confirmBeforeStart') : null}</span>
			</output>
		</div>
	);
}

/**
 * The form inside the dialog: the numbers, the event, „Sofort“ or „Geplant“ with a date and time on
 * the club's clock (Europe/Berlin), and the confirmation. It mounts each time the dialog opens, so
 * the proposed start and its bounds are those of that moment. A call that failed (the answer was
 * lost) is said inside the dialog, which stays open: the modal hides the page from screen readers,
 * and a retry sends the flow's key again, so it gets the same wave.
 *
 * @param props The props.
 * @param props.attachments How many files the mail carries.
 * @param props.eventInvalid Whether the event is used but does not pass the checks: it blocks.
 * @param props.input The occasion, the selection, the files, the event and the flow's key.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.onFailure Called with a failure of the flow; the dialog closes then.
 * @param props.summary The numbers of the wave.
 * @returns The form.
 */
function ConfirmForm({
	attachments,
	eventInvalid,
	input,
	onConfirmed,
	onFailure,
	summary,
}: Readonly<{
	attachments: number;
	eventInvalid: boolean;
	input: ConfirmInput;
	onConfirmed: (wave: ConfirmedWave) => void;
	onFailure: (failure: WaveFailure['failure']) => void;
	summary: SummaryState;
}>): ReactNode {
	const t = useT();
	const confirm = useServerFn(confirmWave);
	const call = useCallback(
		async (notBefore: Date | null) =>
			confirm({
				data: {
					...input,
					attachmentIds: [...input.attachmentIds],
					notBefore,
					selection: selectionRequest(input.selection),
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
	// oxlint-disable-next-line react/hook-use-state -- kept from the first render, never set: „Sofort“ means when the dialog opened
	const [openedAt] = useState(() => new Date());
	const warningId = useId();
	const beforeStart = input.event !== null && beginsBeforeWave(input.event, when, at, openedAt);
	const blocked = blockOf(summary.status === 'ready' ? summary.summary : null, eventInvalid);
	const atRefused = refusal === SCHEDULE_REFUSAL;
	return (
		<PostForm className="flex flex-col gap-4" onSubmit={submit}>
			<p>{t('send.confirmIntro')}</p>
			{/* The reason that blocks the wave stands once, below the numbers. */}
			<WaveSummaryView
				attachments={attachments}
				live={false}
				state={summary}
				withAttachments
				withProblems={false}
			/>
			{input.event === null ? null : (
				<EventNote beforeStart={beforeStart} event={input.event} warningId={warningId} />
			)}
			<StartFields at={at} isInvalid={atRefused} onAt={changeAt} onWhen={changeWhen} when={when} />
			{refusal === null || atRefused ? null : (
				<p className="font-semibold text-danger" role="alert">
					{t(confirmRefusalMessage(refusal))}
				</p>
			)}
			{failedCall === null ? null : (
				<p className="font-semibold text-danger" key={failedCall} role="alert">
					{t('auth.requestFailed')}
				</p>
			)}
			{blocked === null ? null : (
				<div className="flex flex-col gap-1 text-danger">
					<p className="font-semibold">{t('send.confirmBlocked')}</p>
					<p>{t(blocked)}</p>
				</div>
			)}
			<div className="flex flex-wrap justify-end gap-3">
				<Button className={buttonClass('secondary')} isDisabled={isPending} slot="close">
					{t('send.cancel')}
				</Button>
				{blocked === null ? (
					<SubmitButton
						describedBy={beforeStart ? warningId : undefined}
						isPending={isPending || summary.status !== 'ready'}
					>
						{t(when === 'later' ? 'send.confirmLater' : 'send.confirmNow')}
					</SubmitButton>
				) : null}
			</div>
		</PostForm>
	);
}

/**
 * The button „Versand bestätigen …“ and its dialog (Design 10.5, 11.1): all numbers of the wave,
 * its event, „Sofort“ or „Geplant“, and the confirmation, which makes the wave. The flow's key goes
 * with it, so a double click, a retry after a lost answer or a second tab gets the same wave.
 * Opening the dialog counts the wave anew. React Aria's modal keeps the focus inside and returns it
 * to the button.
 *
 * @param props The props.
 * @param props.attachments How many files the mail carries.
 * @param props.eventInvalid Whether the event is used but does not pass the checks: it blocks.
 * @param props.input The occasion, the selection, the files, the event and the flow's key.
 * @param props.name The name of the occasion.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.onOpen Called when the dialog opens.
 * @param props.summary The numbers of the wave.
 * @returns The button with its dialog.
 */
export function ConfirmDialog({
	attachments,
	eventInvalid,
	input,
	name,
	onConfirmed,
	onFailure,
	onOpen,
	summary,
}: Readonly<{
	attachments: number;
	eventInvalid: boolean;
	input: ConfirmInput;
	name: string;
	onConfirmed: (wave: ConfirmedWave) => void;
	onFailure: (failure: WaveFailure['failure']) => void;
	onOpen: () => void;
	summary: SummaryState;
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
		(failure: WaveFailure['failure']) => {
			setIsOpen(false);
			onFailure(failure);
		},
		[onFailure],
	);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={openChange}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={buttonClass('primary')} isPending={!hydrated}>
				{t('send.confirmOpen')}
			</Button>
			<ModalOverlay className="fixed inset-0 z-10 flex items-center justify-center overflow-y-auto bg-overlay p-4">
				<Modal className="w-full max-w-xl rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog className="flex flex-col gap-4 outline-none">
						<Heading className="text-lg font-semibold" slot="title">
							{t('send.confirmTitle', { name })}
						</Heading>
						<ConfirmForm
							attachments={attachments}
							eventInvalid={eventInvalid}
							input={input}
							onConfirmed={onConfirmed}
							onFailure={fail}
							summary={summary}
						/>
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}

export type { ConfirmInput };
export type { ConfirmedWave } from './confirm-call';
