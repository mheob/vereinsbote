import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';

import type { Announce } from '@/components/announcements';
import { MailPreview } from '@/components/preview/mail-preview';
import { useCompiledPreview } from '@/components/preview/use-compiled-preview';
import type { ContactSearch } from '@/components/sending/recipient-picker';
import { ContactPicker } from '@/components/sending/recipient-picker';
import { TestMailButton } from '@/components/sending/test-mail-button';
import { FAILED, settle } from '@/components/settle';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { AutomaticPreviewResult, AutomaticSection } from '@/functions/date-rules';
import {
	loadAutomaticPreview,
	searchPreviewMembers,
	submitAutomaticTestMail,
} from '@/functions/date-rules';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { MailSource } from '@/mail/render/compile';
import { mailSourceOf } from '@/mail/templates/mail-source';
import type { RecipientChoice } from '@/server/waves/recipient-search';

/** The values of the picked member. */
type ValuesState =
	| Readonly<{ status: 'contactGone' }>
	| Readonly<{ status: 'failed' }>
	| Readonly<{ status: 'loading' }>
	| Readonly<{ status: 'occasionGone' }>
	| Readonly<{ status: 'ready'; values: Readonly<Record<string, string>> }>;

/** The last answer, with the member it answered for. */
interface ValuesAnswer {
	readonly contactId: string;
	readonly state: Exclude<ValuesState, { status: 'loading' }>;
}

const NO_VALUES: ReadonlyMap<string, string> = new Map();

/** What stands in place of the mail while the picked member's values are not there. */
const WAITING: Readonly<Record<Exclude<ValuesState['status'], 'ready'>, MessageKey>> = {
	contactGone: 'send.previewContactGone',
	failed: 'auth.requestFailed',
	loading: 'preview.pending',
	occasionGone: 'occasions.gone',
};

/**
 * The state an answer of the server gives.
 *
 * @param result The result, or `failed` for a failed call.
 * @returns The values, or why there are none.
 */
function valuesStateOf(
	result: AutomaticPreviewResult | typeof FAILED,
): Exclude<ValuesState, { status: 'loading' }> {
	if (result === FAILED) return { status: 'failed' };
	if (result.ok) return { status: 'ready', values: result.values };
	return { status: result.failure === 'contactGone' ? 'contactGone' : 'occasionGone' };
}

/**
 * Loads the values of the picked member: those the user may see and the occasion values of its
 * next anniversary. An answer counts only for the member it was asked for.
 *
 * @param occasionId The occasion.
 * @param contactId The picked member, or null.
 * @returns The state of the values; `loading` without a member.
 */
function useMemberValues(occasionId: string, contactId: string | null): ValuesState {
	const load = useServerFn(loadAutomaticPreview);
	const [answer, setAnswer] = useState<ValuesAnswer | null>(null);
	useEffect(() => {
		let current = true;
		async function run(asked: string): Promise<void> {
			const result = await settle(load({ data: { contactId: asked, occasionId } }));
			if (!current || result === undefined) return;
			setAnswer({ contactId: asked, state: valuesStateOf(result) });
		}
		// oxlint-disable-next-line no-void -- `run` never rejects: `settle` catches a failed call
		if (contactId !== null) void run(contactId);
		return () => {
			current = false;
		};
	}, [contactId, load, occasionId]);
	return answer?.contactId === contactId ? answer.state : { status: 'loading' };
}

/**
 * The mail for the picked member, or what stands in its place.
 *
 * @param props The props.
 * @param props.picked Whether a member is picked.
 * @param props.section What the page loaded for the preview.
 * @param props.source The template as the preview compiles it.
 * @param props.state The values of the picked member.
 * @param props.unsubscribe Whether the occasion's mails carry the unsubscribe link.
 * @returns The preview.
 */
function PreviewBody({
	picked,
	section,
	source,
	state,
	unsubscribe,
}: Readonly<{
	picked: boolean;
	section: AutomaticSection;
	source: MailSource;
	state: ValuesState;
	unsubscribe: boolean;
}>): ReactNode {
	const t = useT();
	const values = useMemo(
		() => (state.status === 'ready' ? new Map(Object.entries(state.values)) : NO_VALUES),
		[state],
	);
	const preview = useCompiledPreview(source, section.preview.brand, section.appOrigin, values, {
		unsubscribe: unsubscribe ? 'with' : 'without',
	});
	if (!picked) return <p>{t('occasions.previewNone')}</p>;
	if (state.status !== 'ready') {
		return <output className="block">{t(WAITING[state.status])}</output>;
	}
	return (
		<MailPreview
			placeholders={section.preview.placeholders}
			state={preview}
			title={t('send.previewFrame')}
		/>
	);
}

/**
 * The preview of an occasion with a date rule (Design 6.5): a member found by a search over the
 * members' base fields, and the mail with the values the user may see and the occasion values of
 * the member's next anniversary, compiled in the browser like the editor's preview, with the
 * unsubscribe link as the occasion sends it. Whoever may send in the area gets the test mail to
 * their own address below it.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.occasionId The occasion.
 * @param props.onGone Called when the occasion is gone, archived or changed: the page loads anew.
 * @param props.section What the page loaded for the occasion's automatic parts.
 * @param props.unsubscribe Whether the occasion's mails carry the unsubscribe link.
 * @returns The section.
 */
export function AutomaticPreview({
	announce,
	occasionId,
	onGone,
	section,
	unsubscribe,
}: Readonly<{
	announce: Announce;
	occasionId: string;
	onGone: () => void;
	section: AutomaticSection;
	unsubscribe: boolean;
}>): ReactNode {
	const t = useT();
	const headingId = useId();
	const [picked, setPicked] = useState<Readonly<RecipientChoice> | null>(null);
	const searchFn = useServerFn(searchPreviewMembers);
	const search = useCallback<ContactSearch>(
		async (term) => searchFn({ data: { occasionId, term } }),
		[occasionId, searchFn],
	);
	const pick = useCallback(
		(contact: Readonly<RecipientChoice>) => {
			setPicked(contact);
			announce(t('send.previewShowing', { name: contact.name }), 'status');
		},
		[announce, t],
	);
	const state = useMemberValues(occasionId, picked?.id ?? null);
	const sendFn = useServerFn(submitAutomaticTestMail);
	const send = useCallback(
		async (contactId: string) => sendFn({ data: { contactId, occasionId } }),
		[occasionId, sendFn],
	);
	const { template } = section.preview;
	const source = useMemo(
		() => mailSourceOf(template.input, template.layouts, new Map(Object.entries(template.media))),
		[template],
	);
	return (
		<Card labelledBy={headingId}>
			<CardHeader headingId={headingId} title={t('occasions.previewHeading')} />
			<CardBody>
				<ContactPicker
					announce={announce}
					help={t('occasions.previewHelp')}
					label={t('occasions.previewPick')}
					onPick={pick}
					picked={picked}
					search={search}
				/>
				<PreviewBody
					picked={picked !== null}
					section={section}
					source={source}
					state={state}
					unsubscribe={unsubscribe}
				/>
				{section.ownAddress === null ? null : (
					<TestMailButton
						announce={announce}
						contactId={state.status === 'ready' ? (picked?.id ?? null) : null}
						help={t('occasions.testMailHelp', { address: section.ownAddress })}
						onFailure={onGone}
						ownAddress={section.ownAddress}
						placeholders={section.preview.placeholders}
						send={send}
					/>
				)}
			</CardBody>
		</Card>
	);
}
