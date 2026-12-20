import { useServerFn } from '@tanstack/react-start';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	Select,
	SelectValue,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { MailPreview } from '@/components/preview/mail-preview';
import { useCompiledPreview } from '@/components/preview/use-compiled-preview';
import { TestMailButton } from '@/components/sending/test-mail-button';
import { FAILED, settle } from '@/components/settle';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { optionClass, popoverClass, selectButtonClass } from '@/components/ui/field';
import type { InvoiceFlowPage } from '@/functions/invoices';
import { loadInvoicePartner, sendInvoiceTestMail } from '@/functions/invoices';
import { useT } from '@/i18n/use-t';
import { mailSourceOf } from '@/mail/templates/mail-source';
import { invoiceValues } from '@/server/invoices/values';
import type { WaveFailure } from '@/server/waves/failures';

import type { InvoiceDraft } from './invoice-draft';
import { filesOf, itemValues, shownValues } from './invoice-draft';
import { cardHeading } from './invoice-messages';
import { valuesRefusal } from './invoice-test-mail';

/** The placeholder values of a partner, as the server loaded them for one partner. */
type PartnerValues = Readonly<{ contactId: string; values: Readonly<Record<string, string>> }>;

/** An invoice the preview can show: one with a confirmed partner. */
interface PreviewChoice {
	readonly id: string;
	readonly draft: InvoiceDraft;
	readonly index: number;
}

/**
 * The placeholder values of the chosen invoice's partner, the ones the user may see
 * (`previewValues`), loaded when the partner changes.
 *
 * @param contactId The partner, or null.
 * @param options What loading needs.
 * @param options.announce Announces a failed load.
 * @param options.occasionId The occasion.
 * @param options.onFailure Called with a failure of the flow.
 * @returns The values; null while they load or without a partner.
 */
function usePartnerValues(
	contactId: string | null,
	{
		announce,
		occasionId,
		onFailure,
	}: Readonly<{
		announce: Announce;
		occasionId: string;
		onFailure: (failure: WaveFailure['failure']) => void;
	}>,
): Readonly<Record<string, string>> | null {
	const t = useT();
	const load = useServerFn(loadInvoicePartner);
	const [loaded, setLoaded] = useState<PartnerValues | null>(null);
	useEffect(() => {
		let current = true;
		async function run(id: string): Promise<void> {
			const result = await settle(load({ data: { contactId: id, occasionId } }));
			if (!current || result === undefined) return;
			if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
			else if (result.ok) setLoaded({ contactId: id, values: result.found.values });
			else if (result.failure === 'contactGone') announce(t('contact.gone'), 'alert');
			else onFailure(result.failure);
		}
		// oxlint-disable-next-line no-void -- `run` never rejects: `settle` catches a failed call
		if (contactId !== null) void run(contactId);
		return () => {
			current = false;
		};
	}, [announce, contactId, load, occasionId, onFailure, t]);
	return loaded?.contactId === contactId ? loaded.values : null;
}

/**
 * The mail of the chosen invoice, the names of its files and its test mail.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.chosen The invoice, which has a partner.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.page What the page loaded.
 * @returns The preview.
 */
function PreviewBody({
	announce,
	chosen,
	onFailure,
	page,
}: Readonly<{
	announce: Announce;
	chosen: PreviewChoice;
	onFailure: (failure: WaveFailure['failure']) => void;
	page: InvoiceFlowPage;
}>): ReactNode {
	const t = useT();
	const { documentType, id: occasionId } = page.occasion;
	const { draft } = chosen;
	const partnerValues = usePartnerValues(draft.partner?.contactId ?? null, {
		announce,
		occasionId,
		onFailure,
	});
	const invoice = draft.values;
	const values = useMemo(() => {
		const all = new Map(Object.entries(partnerValues ?? {}));
		for (const [key, value] of invoiceValues(shownValues(invoice))) all.set(key, value);
		return all;
	}, [invoice, partnerValues]);
	const { template } = page;
	const source = useMemo(
		() => mailSourceOf(template.input, template.layouts, new Map(Object.entries(template.media))),
		[template],
	);
	const preview = useCompiledPreview(source, page.brand, page.appOrigin, values, {
		unsubscribe: 'without',
	});
	// The currency is no placeholder: a refused test mail names it by its label.
	const placeholders = useMemo(
		() => [
			...page.placeholders,
			{
				group: 'invoice' as const,
				key: 'invoice.currency',
				labelKey: null,
				name: t('invoices.currency'),
			},
		],
		[page.placeholders, t],
	);
	const files = useMemo(() => filesOf(draft.files), [draft.files]);
	const sendTest = useServerFn(sendInvoiceTestMail);
	const send = useCallback(
		async (contactId: string) => {
			// Values the server would refuse never leave the browser: the answer names them.
			const typed = itemValues(invoice);
			const refused = valuesRefusal(typed);
			if (refused !== null) return refused;
			return sendTest({
				data: { attachmentIds: files.map(({ id }) => id), contactId, invoice: typed, occasionId },
			});
		},
		[files, invoice, occasionId, sendTest],
	);
	return (
		<>
			{partnerValues === null ? (
				<output className="block">{t('preview.pending')}</output>
			) : (
				<MailPreview placeholders={placeholders} state={preview} title={t('send.previewFrame')} />
			)}
			<p>{t('invoices.previewAttachments', { names: files.map(({ name }) => name).join(', ') })}</p>
			<TestMailButton
				announce={announce}
				contactId={draft.partner?.contactId ?? null}
				help={t(`invoices.testMailHelp.${documentType}`, { address: page.ownAddress })}
				onFailure={onFailure}
				ownAddress={page.ownAddress}
				placeholders={placeholders}
				send={send}
			/>
		</>
	);
}

/**
 * The preview of one invoice of the run (Design 8.5): the mail with the values of its confirmed
 * partner and the invoice, compiled in the browser like the send flow's preview and without the
 * unsubscribe link, the names of its files, and the test mail of that invoice to the user's own
 * address with its files and values. Only an invoice with a confirmed partner can be shown.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.drafts The invoices of the run.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.page What the page loaded.
 * @returns The preview's section.
 */
export function InvoicePreview({
	announce,
	drafts,
	onFailure,
	page,
}: Readonly<{
	announce: Announce;
	drafts: readonly InvoiceDraft[];
	onFailure: (failure: WaveFailure['failure']) => void;
	page: InvoiceFlowPage;
}>): ReactNode {
	const t = useT();
	const headingId = useId();
	const { documentType } = page.occasion;
	const [chosenKey, setChosenKey] = useState<Key | null>(null);
	const choices = useMemo(
		() =>
			drafts.flatMap((draft, index): PreviewChoice[] =>
				draft.partner === null ? [] : [{ draft, id: draft.key, index }],
			),
		[drafts],
	);
	const chosen = choices.find(({ id }) => id === chosenKey) ?? choices[0] ?? null;
	const optionText = useCallback(
		(choice: PreviewChoice) => {
			const heading = cardHeading(documentType, choice.index);
			return t('invoices.previewOption', {
				heading: t(heading.key, heading.params),
				name: choice.draft.partner?.displayName ?? '',
			});
		},
		[documentType, t],
	);
	return (
		<Card labelledBy={headingId}>
			<CardHeader headingId={headingId} title={t('invoices.previewHeading')} />
			<CardBody>
				{chosen === null ? (
					<p>{t(`invoices.previewNone.${documentType}`)}</p>
				) : (
					<>
						<Select
							className="flex max-w-md flex-col gap-1"
							onChange={setChosenKey}
							value={chosen.id}
						>
							<Label className="font-semibold">{t('invoices.previewFor')}</Label>
							<Button className={selectButtonClass}>
								<SelectValue />
								<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
							</Button>
							<Popover className={popoverClass}>
								<ListBox className="outline-none" items={choices}>
									{(choice: PreviewChoice) => (
										<ListBoxItem
											className={optionClass}
											id={choice.id}
											textValue={optionText(choice)}
										>
											{optionText(choice)}
										</ListBoxItem>
									)}
								</ListBox>
							</Popover>
						</Select>
						<PreviewBody announce={announce} chosen={chosen} onFailure={onFailure} page={page} />
					</>
				)}
			</CardBody>
		</Card>
	);
}
