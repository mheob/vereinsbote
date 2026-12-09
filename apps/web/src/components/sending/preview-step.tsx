import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useMemo } from 'react';

import type { Announce } from '@/components/announcements';
import { MailPreview } from '@/components/preview/mail-preview';
import { useCompiledPreview } from '@/components/preview/use-compiled-preview';
import type { SendFlowPage } from '@/functions/waves';
import { sendTestMail } from '@/functions/waves';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { MailSource } from '@/mail/render/compile';
import type { WaveEvent } from '@/server/events/event';
import { eventValues } from '@/server/events/event';
import type { SendTestMailResult, WaveFailure } from '@/server/waves/failures';
import type { RecipientPreview } from '@/server/waves/recipient-preview';
import type { RecipientChoice } from '@/server/waves/recipient-search';
import type { RecipientSelection } from '@/server/waves/recipients';

import { RecipientPicker } from './recipient-picker';
import type { ValuesState } from './recipient-values';
import { useRecipientValues } from './recipient-values';
import { TestMailButton } from './test-mail-button';

const NO_VALUES: ReadonlyMap<string, string> = new Map();

/** The test mail of an event that does not pass the checks: refused before any call. */
const EVENT_REFUSED: SendTestMailResult = {
	failure: 'refused',
	keys: [],
	ok: false,
	reason: 'event',
};

/** What stands in place of the mail while the picked contact's values are not there. */
const WAITING: Readonly<Record<Exclude<ValuesState['status'], 'ready'>, MessageKey>> = {
	failed: 'auth.requestFailed',
	gone: 'send.previewContactGone',
	loading: 'preview.pending',
};

/**
 * What the preview says about whom the mail goes to: several contacts of one address, or why the
 * picked contact gets none.
 *
 * @param props The props.
 * @param props.preview The preview.
 * @returns The note, or nothing.
 */
function RecipientNote({ preview }: Readonly<{ preview: RecipientPreview }>): ReactNode {
	const t = useT();
	if (preview.excluded !== null) {
		return (
			<p className="max-w-2xl font-semibold">
				{t('send.previewExcluded', { reason: t(`send.reason.${preview.excluded}`) })}
			</p>
		);
	}
	const [first] = preview.names;
	if (preview.names.length < 2 || first === undefined) return null;
	return (
		<p className="max-w-2xl">
			{t('send.previewMerged', { first, names: preview.names.join(', ') })}
		</p>
	);
}

/**
 * The mail for the picked contact, or what stands in its place: with the event's values put in as
 * the confirmation puts them in; while the template needs an event the flow has not got, a note.
 *
 * @param props The props.
 * @param props.event The checked event of the wave, or null.
 * @param props.eventRequired Whether the template needs an event.
 * @param props.page What the page loaded.
 * @param props.picked Whether a contact is picked.
 * @param props.source The template as the preview compiles it.
 * @param props.state The values of the picked contact.
 * @returns The preview.
 */
function PreviewBody({
	event,
	eventRequired,
	page,
	picked,
	source,
	state,
}: Readonly<{
	event: Readonly<WaveEvent> | null;
	eventRequired: boolean;
	page: SendFlowPage;
	picked: boolean;
	source: MailSource;
	state: ValuesState;
}>): ReactNode {
	const t = useT();
	const values = useMemo(
		() => (state.status === 'ready' ? new Map(Object.entries(state.preview.values)) : NO_VALUES),
		[state],
	);
	const fixed = useMemo(() => (event === null ? NO_VALUES : eventValues(event)), [event]);
	const preview = useCompiledPreview(source, page.brand, page.appOrigin, values, {
		fixed,
		unsubscribe: page.occasion.unsubscribe ? 'with' : 'without',
	});
	if (eventRequired && event === null) return <p>{t('send.previewEventMissing')}</p>;
	if (!picked) return <p>{t('send.previewNone')}</p>;
	if (state.status !== 'ready') {
		return <output className="block">{t(WAITING[state.status])}</output>;
	}
	return (
		<>
			<RecipientNote preview={state.preview} />
			<MailPreview
				placeholders={page.placeholders}
				state={preview}
				title={t('send.previewFrame')}
			/>
		</>
	);
}

/**
 * The third step of the send flow (Design 10.3, 10.4, 11.2): the mail for a contact of the
 * selection, with the values the user may see and the event of the wave, compiled in the browser
 * like the editor's preview and with the unsubscribe link as the occasion sends it; for a circular
 * the mail of the contact's address. Below it the test mail to the user's own address, with the
 * event (and its calendar file) the wave would carry; an event that does not pass the checks
 * refuses it before any call.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.attachmentIds The files of the flow.
 * @param props.event The checked event of the wave, or null.
 * @param props.eventInvalid Whether the event is used but does not pass the checks.
 * @param props.eventRequired Whether the template needs an event.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.onPick Called with the contact the user picked.
 * @param props.page What the page loaded.
 * @param props.picked The picked contact, or null.
 * @param props.selection The selection of the flow.
 * @param props.source The template as the preview compiles it.
 * @returns The step.
 */
export function PreviewStep({
	announce,
	attachmentIds,
	event,
	eventInvalid,
	eventRequired,
	onFailure,
	onPick,
	page,
	picked,
	selection,
	source,
}: Readonly<{
	announce: Announce;
	attachmentIds: readonly string[];
	event: Readonly<WaveEvent> | null;
	eventInvalid: boolean;
	eventRequired: boolean;
	onFailure: (failure: WaveFailure['failure']) => void;
	onPick: (contact: Readonly<RecipientChoice>) => void;
	page: SendFlowPage;
	picked: Readonly<RecipientChoice> | null;
	selection: RecipientSelection;
	source: MailSource;
}>): ReactNode {
	const t = useT();
	const state = useRecipientValues(page.occasion.id, picked, selection, onFailure);
	const sendTest = useServerFn(sendTestMail);
	const occasionId = page.occasion.id;
	const send = useCallback(
		async (contactId: string): Promise<SendTestMailResult> =>
			eventInvalid
				? EVENT_REFUSED
				: sendTest({
						data: { attachmentIds: [...attachmentIds], contactId, event, occasionId },
					}),
		[attachmentIds, event, eventInvalid, occasionId, sendTest],
	);
	return (
		<div className="flex flex-col gap-6">
			<RecipientPicker
				announce={announce}
				help={t('send.previewHelp')}
				label={t('send.previewPick')}
				occasionId={page.occasion.id}
				onPick={onPick}
				picked={picked}
				selection={selection}
			/>
			<PreviewBody
				event={event}
				eventRequired={eventRequired}
				page={page}
				picked={picked !== null}
				source={source}
				state={state}
			/>
			<TestMailButton
				announce={announce}
				contactId={state.status === 'ready' ? state.preview.contactId : null}
				help={t('send.testMailHelp', { address: page.ownAddress })}
				onFailure={onFailure}
				ownAddress={page.ownAddress}
				placeholders={page.placeholders}
				send={send}
			/>
		</div>
	);
}
