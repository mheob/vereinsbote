import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import { Button } from 'react-aria-components';

import type { Announce, Announcement } from '@/components/announcements';
import { Announcements } from '@/components/announcements';
import { ExportButton } from '@/components/privacy/export-button';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { useHydrated } from '@/components/use-hydrated';
import type { PartnerFormPage } from '@/functions/contacts';
import { loadPartnerForm } from '@/functions/contacts';
import { useLocale, useT } from '@/i18n/use-t';
import type { ContactDetail } from '@/server/contacts/contacts';

import { BounceSection } from './bounce-section';
import { contactFieldRows } from './contact-fields';
import { DeletePartnerDialog } from './delete-partner-dialog';
import { clearHistoryNotice } from './history-notice';
// oxlint-disable-next-line import/max-dependencies -- the page joins its parts, the building blocks and the server functions
import { PartnerForm } from './partner-form';
import { SuppressionPanel } from './suppression-panel';

/** What a field without value shows; screen readers hear „nicht angegeben“ instead. */
const NO_VALUE = '–';

/** The search of the list a contact's page leads back to, by kind. */
const LIST_SEARCH = { member: {}, partner: { kind: 'partner' } } as const;

/**
 * The fields of a contact as a description list; a field without value says so to screen
 * readers and shows a dash.
 *
 * @param props The props.
 * @param props.contact The contact as the user may see it.
 * @returns The section.
 */
function ContactFields({ contact }: Readonly<{ contact: ContactDetail }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	return (
		<Card labelledBy={headingId}>
			<CardHeader headingId={headingId} title={t('contact.detailsTitle')} />
			<CardBody>
				<dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
					{contactFieldRows(contact, locale).map((row) => (
						<div className="contents" key={row.id}>
							<dt className="font-semibold">{row.label}</dt>
							<dd className="mb-2 sm:mb-0">
								{row.value ?? (
									<>
										<span aria-hidden="true">{NO_VALUE}</span>
										<span className="sr-only">{t('contact.notSet')}</span>
									</>
								)}
							</dd>
						</div>
					))}
				</dl>
			</CardBody>
		</Card>
	);
}

/**
 * „Auskunft“: what the export holds and the button that downloads it (design 9.1).
 *
 * @param props The props.
 * @param props.announce Announces the result in the page's live region.
 * @param props.contactId The contact.
 * @returns The section.
 */
function ExportSection({
	announce,
	contactId,
}: Readonly<{ announce: Announce; contactId: string }>): ReactNode {
	const t = useT();
	const headingId = useId();
	return (
		<Card labelledBy={headingId}>
			<CardHeader headingId={headingId} title={t('contactExport.title')} />
			<CardBody>
				<p>{t('contactExport.text')}</p>
			</CardBody>
			<CardFooter>
				<ExportButton announce={announce} contactId={contactId} />
			</CardFooter>
		</Card>
	);
}

/**
 * A contact: name, the page's live region, the fields the user sees, the mark of an invalid
 * address, the suppression, the opt-outs and, for who keeps the kind, the export. Members are
 * read-only, with a hint to the member administration. A partner can be edited in place and
 * deleted by who manages partners; after saving, the focus returns to „Bearbeiten“ and
 * „Gespeichert.“ is announced. A partner just created on „Partner anlegen“ announces
 * „Gespeichert.“ once and focuses its heading (history state `partnerSaved`).
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.announcement The last announcement.
 * @param props.contact The contact as the user may see it.
 * @returns The page content.
 */
export function ContactDetails({
	announce,
	announcement,
	contact,
}: Readonly<{
	announce: Announce;
	announcement: Announcement;
	contact: ContactDetail;
}>): ReactNode {
	const t = useT();
	const router = useRouter();
	const hydrated = useHydrated();
	const created = useLocation({ select: (location) => location.state.partnerSaved === true });
	const headingRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (!created) return;
		headingRef.current?.focus();
		announce(t('partner.saved'), 'status');
		clearHistoryNotice(globalThis.history, 'partnerSaved');
	}, [announce, created, t]);
	const editHeadingId = useId();
	const editHeadingRef = useRef<HTMLHeadingElement>(null);
	const editButtonRef = useRef<HTMLButtonElement>(null);
	const loadForm = useServerFn(loadPartnerForm);
	// Loaded when „Bearbeiten“ is pressed, so the page itself reads nothing for the form.
	const [form, setForm] = useState<PartnerFormPage | null>(null);
	const [isLoadingForm, startLoadingForm] = useTransition();
	const [isEditing, setIsEditing] = useState(false);
	const wasEditing = useRef(false);
	useEffect(() => {
		// The form names itself when it opens; when it closes, the focus returns to „Bearbeiten“.
		if (isEditing) editHeadingRef.current?.focus();
		else if (wasEditing.current) editButtonRef.current?.focus();
		wasEditing.current = isEditing;
	}, [isEditing]);
	const startEditing = useCallback(() => {
		// An earlier message is about the partner before this edit.
		announce('', 'status');
		startLoadingForm(async () => {
			const loaded = await settle(loadForm({ data: { contactId: contact.id } }));
			// After a redirect (the session ended) the redirect takes over.
			if (loaded === undefined) return;
			if (loaded === FAILED || !loaded.canManage) {
				announce(t('auth.requestFailed'), 'alert');
				return;
			}
			setForm(loaded);
			setIsEditing(true);
		});
	}, [announce, contact.id, loadForm, t]);
	const stopEditing = useCallback(() => {
		setIsEditing(false);
		// The next edit reads the form again: its tags and values may have changed meanwhile.
		setForm(null);
	}, []);
	const onSaved = useCallback(async () => {
		await router.invalidate();
		stopEditing();
		announce(t('partner.saved'), 'status');
	}, [announce, router, stopEditing, t]);
	const focusHeading = useCallback(() => {
		headingRef.current?.focus();
	}, []);
	const editable = form?.canManage === true ? form : null;
	const canEdit = contact.kind === 'partner' && contact.canManage;
	// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
	const backLink = (
		<Link className={buttonClass('secondary')} search={LIST_SEARCH[contact.kind]} to="/contacts">
			<ArrowLeft aria-hidden="true" className="size-4" />
			{t('contact.backToList')}
		</Link>
	);
	return (
		<Page>
			<PageHeader
				actions={backLink}
				description={contact.name.secondary ?? undefined}
				headingRef={headingRef}
				title={contact.name.primary}
			/>
			<Announcements announcement={announcement} />
			{editable !== null && isEditing ? (
				<Card labelledBy={editHeadingId}>
					<CardHeader
						headingId={editHeadingId}
						headingRef={editHeadingRef}
						title={t('partner.editTitle')}
					/>
					<CardBody>
						<PartnerForm
							announce={announce}
							contactId={contact.id}
							form={editable}
							labelledBy={editHeadingId}
							onCancel={stopEditing}
							onSaved={onSaved}
						/>
					</CardBody>
				</Card>
			) : (
				<>
					<ContactFields contact={contact} />
					{contact.kind === 'member' ? (
						<Notice tone="info">{t('contact.memberHint')}</Notice>
					) : null}
					{canEdit ? (
						<div className="flex flex-wrap gap-3">
							<Button
								className={buttonClass('secondary')}
								// Pending until hydrated: focusable, but a press does nothing yet.
								isPending={!hydrated || isLoadingForm}
								onPress={startEditing}
								ref={editButtonRef}
							>
								{t('partner.edit')}
							</Button>
							<DeletePartnerDialog
								announce={announce}
								contactId={contact.id}
								name={contact.name.primary}
							/>
						</div>
					) : null}
				</>
			)}
			<BounceSection announce={announce} contact={contact} onCleared={focusHeading} />
			<SuppressionPanel announce={announce} contact={contact} />
			{contact.canManage ? <ExportSection announce={announce} contactId={contact.id} /> : null}
		</Page>
	);
}
