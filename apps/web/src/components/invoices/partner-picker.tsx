import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import type { ContactSearch } from '@/components/sending/recipient-picker';
import { ContactPicker } from '@/components/sending/recipient-picker';
import { FAILED, settle } from '@/components/settle';
import { secondaryButtonClass } from '@/components/styles';
import { useHydrated } from '@/components/use-hydrated';
import { loadInvoicePartner, searchInvoicePartners } from '@/functions/invoices';
import { useT } from '@/i18n/use-t';
import { normalizeEmail } from '@/server/auth/email';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { PartnerChoice, PartnerSuggestion } from '@/server/invoices/suggest';
import type { RecipientChoice } from '@/server/waves/recipient-search';

import { PartnerDialog } from './create-partner-dialog';
import type { Buyer } from './invoice-draft';

/** A failure of the flow: the occasion is gone or changed. */
type FlowFailure = InvoiceFlowFailure['failure'];

/**
 * Where the focus goes once the control that had it is gone: „Anderen Partner wählen“ after a
 * partner was confirmed, the search after that button; `request` counts the moves, 0: none yet.
 */
type FocusMove = Readonly<{ request: number; to: 'change' | 'search' }>;

/**
 * A partner as the search box lists it.
 *
 * @param partner The partner.
 * @returns The choice of the box.
 */
function toRecipientChoice(partner: PartnerChoice): RecipientChoice {
	return {
		email: partner.address,
		id: partner.contactId,
		kind: 'partner',
		name: partner.displayName,
	};
}

/**
 * Whether the dialog should offer the buyer's e-mail as the partner's invoice e-mail: the file
 * names one that is neither the partner's e-mail nor its invoice e-mail (Design 8.3).
 *
 * @param partner The confirmed partner.
 * @param buyer The buyer of the file.
 * @returns The buyer's e-mail then, else null.
 */
function offeredInvoiceEmail(partner: PartnerChoice, buyer: Buyer | null): string | null {
	if (buyer?.email === null || buyer?.email === undefined) return null;
	const email = normalizeEmail(buyer.email);
	return email === partner.email || email === partner.invoiceEmail ? null : email;
}

/**
 * One partner of the suggestion with its button „Bestätigen“.
 *
 * @param props The props.
 * @param props.onConfirm Called with the partner.
 * @param props.suggestion The partner.
 * @returns The list item.
 */
function SuggestionItem({
	onConfirm,
	suggestion,
}: Readonly<{
	onConfirm: (partner: PartnerChoice) => void;
	suggestion: PartnerSuggestion;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const confirm = useCallback(() => {
		onConfirm(suggestion);
	}, [onConfirm, suggestion]);
	return (
		<li className="flex flex-wrap items-center gap-3">
			<span>
				{t('invoices.suggestion', {
					matchedBy: t(`invoices.matchedBy.${suggestion.matchedBy}`),
					name: suggestion.displayName,
				})}
			</span>
			<Button
				aria-label={t('invoices.confirmPartnerAria', { name: suggestion.displayName })}
				className={secondaryButtonClass}
				isPending={!hydrated}
				onPress={confirm}
			>
				{t('invoices.confirmPartner')}
			</Button>
		</li>
	);
}

/**
 * The partner of an invoice (Design 8.3): the partners the buyer of the file matches, each with
 * „Bestätigen“ (also the only one: a person confirms every invoice), the search over base fields
 * and „Partner anlegen“ with the buyer filled in; once confirmed the partner with its customer
 * number and the address the mail goes to, „Anderen Partner wählen“ and, when the file names
 * another e-mail, the offer to save it as the partner's invoice e-mail. Creating and editing a
 * partner need its right; without it the invoice says so. The button that was pressed goes with
 * the view, so the focus moves to the other view's first control.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.buyer The buyer of the file, or null.
 * @param props.isRead Whether the file was read (the suggestion is known).
 * @param props.mayCreatePartner Whether the user may create and edit partners.
 * @param props.occasionId The occasion.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.onPartner Called with the confirmed partner, or null to choose another.
 * @param props.partner The confirmed partner, or null.
 * @param props.suggestions The partners the buyer matches.
 * @returns The partner part of the invoice.
 */
export function PartnerPicker({
	announce,
	buyer,
	isRead,
	mayCreatePartner,
	occasionId,
	onFailure,
	onPartner,
	partner,
	suggestions,
}: Readonly<{
	announce: Announce;
	buyer: Buyer | null;
	isRead: boolean;
	mayCreatePartner: boolean;
	occasionId: string;
	onFailure: (failure: FlowFailure) => void;
	onPartner: (partner: PartnerChoice | null) => void;
	partner: PartnerChoice | null;
	suggestions: readonly PartnerSuggestion[];
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const searchFn = useServerFn(searchInvoicePartners);
	const loadFn = useServerFn(loadInvoicePartner);
	// The partners the search listed, by id, to confirm the picked one with its address.
	const found = useRef(new Map<string, PartnerChoice>());
	const changeButton = useRef<HTMLButtonElement>(null);
	const searchBox = useRef<HTMLDivElement>(null);
	const [focus, setFocus] = useState<FocusMove>({ request: 0, to: 'change' });
	useEffect(() => {
		if (focus.request === 0) return;
		if (focus.to === 'change') changeButton.current?.focus();
		else searchBox.current?.querySelector('input')?.focus();
	}, [focus]);
	const confirm = useCallback(
		(chosen: PartnerChoice) => {
			onPartner(chosen);
			setFocus((previous) => ({ request: previous.request + 1, to: 'change' }));
			announce(t('invoices.partnerConfirmed', { name: chosen.displayName }), 'status');
		},
		[announce, onPartner, t],
	);
	const search = useCallback<ContactSearch>(
		async (term) => {
			const result = await searchFn({ data: { occasionId, term } });
			if (!result.ok) {
				onFailure(result.failure);
				return { ok: false };
			}
			for (const choice of result.partners) found.current.set(choice.contactId, choice);
			return { contacts: result.partners.map(toRecipientChoice), ok: true };
		},
		[occasionId, onFailure, searchFn],
	);
	const pick = useCallback(
		(contact: Readonly<RecipientChoice>) => {
			const chosen = found.current.get(contact.id);
			if (chosen !== undefined) confirm(chosen);
		},
		[confirm],
	);
	// A saved partner is confirmed with its address and block as the server has them now.
	const saved = useCallback(
		async (contactId: string) => {
			const result = await settle(loadFn({ data: { contactId, occasionId } }));
			if (result === undefined) return;
			if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
			else if (result.ok) confirm(result.found.partner);
			else if (result.failure === 'contactGone') announce(t('contact.gone'), 'alert');
			else onFailure(result.failure);
		},
		[announce, confirm, loadFn, occasionId, onFailure, t],
	);
	const choose = useCallback(() => {
		onPartner(null);
		setFocus((previous) => ({ request: previous.request + 1, to: 'search' }));
	}, [onPartner]);
	const newPartner = useMemo(
		(): Partial<{ email: string; organization: string }> => ({
			...(buyer?.name === null || buyer?.name === undefined ? {} : { organization: buyer.name }),
			...(buyer?.email === null || buyer?.email === undefined ? {} : { email: buyer.email }),
		}),
		[buyer],
	);
	const invoiceEmail = partner === null ? null : offeredInvoiceEmail(partner, buyer);
	const asInvoiceEmail = useMemo(() => ({ invoiceEmail: invoiceEmail ?? '' }), [invoiceEmail]);
	if (partner !== null) {
		return (
			<div className="flex flex-col items-start gap-2">
				<h4 className="font-semibold">{t('invoices.partnerHeading')}</h4>
				<p>{partner.displayName}</p>
				{partner.customerNumber === null ? null : (
					<p>{t('invoices.customerNumber', { number: partner.customerNumber })}</p>
				)}
				{partner.address === null ? null : (
					<p>{t('invoices.mailTo', { address: partner.address })}</p>
				)}
				<Button
					className={secondaryButtonClass}
					isPending={!hydrated}
					onPress={choose}
					ref={changeButton}
				>
					{t('invoices.changePartner')}
				</Button>
				{invoiceEmail !== null && mayCreatePartner ? (
					<>
						<p className="max-w-2xl">{t('invoices.useBuyerEmailHelp', { email: invoiceEmail })}</p>
						<PartnerDialog
							announce={announce}
							contactId={partner.contactId}
							onSaved={saved}
							prefill={asInvoiceEmail}
							title={t('invoices.editPartnerTitle', { name: partner.displayName })}
							trigger={t('invoices.useBuyerEmail')}
						/>
					</>
				) : null}
			</div>
		);
	}
	return (
		<div className="flex flex-col items-start gap-3">
			<h4 className="font-semibold">{t('invoices.partnerHeading')}</h4>
			{buyer?.name === null || buyer?.name === undefined ? null : (
				<p>{t('invoices.buyer', { name: buyer.name })}</p>
			)}
			{suggestions.length > 0 ? (
				<ul aria-label={t('invoices.suggestionsLabel')} className="flex flex-col gap-2">
					{suggestions.map((suggestion) => (
						<SuggestionItem
							key={suggestion.contactId}
							onConfirm={confirm}
							suggestion={suggestion}
						/>
					))}
				</ul>
			) : null}
			{isRead && suggestions.length === 0 ? <p>{t('invoices.noSuggestions')}</p> : null}
			<div ref={searchBox}>
				<ContactPicker
					announce={announce}
					help={t('send.pickHelp')}
					label={t('invoices.searchLabel')}
					onPick={pick}
					picked={null}
					search={search}
				/>
			</div>
			{mayCreatePartner ? (
				<PartnerDialog
					announce={announce}
					contactId={null}
					onSaved={saved}
					prefill={newPartner}
					title={t('invoices.createPartnerTitle')}
					trigger={t('invoices.createPartner')}
				/>
			) : (
				<p className="max-w-2xl">{t('invoices.noCreateRight')}</p>
			)}
		</div>
	);
}
