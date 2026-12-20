import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import {
	startTransition,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useOptimistic,
	useRef,
	useState,
	useTransition,
} from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	ComboBox,
	FieldError,
	Input,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	useFilter,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardFooter } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClass, optionClass, popoverClass } from '@/components/ui/field';
import { useHydrated } from '@/components/use-hydrated';
import type { OccasionOptOutResult, OptOutResult } from '@/functions/contacts';
import { submitOccasionOptOut, submitOptOut, submitSuppression } from '@/functions/contacts';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/use-t';
import { formatClubDate } from '@/server/contacts/calendar';
import type { ContactDetail } from '@/server/contacts/contacts';

import { changeFailureMessage } from './change-failure';
import { LabelledCheckbox } from './import/labelled-checkbox';
import { matchingChoices } from './occasion-choices';

/** An area as the opt-out checkboxes need it. */
type OptOutArea = Readonly<{ id: string; name: string }>;

/**
 * The message of a refused or failed change.
 *
 * @param result The result of the server function, or `failed`.
 * @returns The key of the message.
 */
function failureMessage(
	result: Exclude<OccasionOptOutResult | OptOutResult, { ok: true }> | typeof FAILED,
): MessageKey {
	if (result !== FAILED && result.failure === 'areaNotFound') return 'contact.areaGone';
	if (result !== FAILED && result.failure === 'occasionNotFound') return 'contact.occasionGone';
	return changeFailureMessage(result);
}

/**
 * The suppression: since when it holds and, with the right, the button „Keine Mails mehr“ or
 * „Sperre aufheben“. The button keeps the focus and shows the new state at once; the page
 * reloads the contact afterwards.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.contact The contact.
 * @returns The section.
 */
function SuppressionSection({
	announce,
	contact,
}: Readonly<{ announce: Announce; contact: ContactDetail }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const router = useRouter();
	const hydrated = useHydrated();
	const headingId = useId();
	const save = useServerFn(submitSuppression);
	const [isPending, startPending] = useTransition();
	const [suppressed, showSuppressed] = useOptimistic(contact.suppression !== null);
	const toggle = useCallback(() => {
		const next = !suppressed;
		startPending(async () => {
			showSuppressed(next);
			const result = await settle(save({ data: { contactId: contact.id, suppressed: next } }));
			if (result === undefined) return;
			if (result !== FAILED && result.ok) {
				await router.invalidate();
				announce(t(next ? 'contact.suppressed' : 'contact.unsuppressed'), 'status');
			} else {
				announce(t(failureMessage(result)), 'alert');
			}
		});
	}, [announce, contact.id, router, save, showSuppressed, suppressed, t]);
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				actions={
					contact.suppression === null ? null : (
						// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
						<Badge tone="neutral">{t('contacts.suppressed')}</Badge>
					)
				}
				headingId={headingId}
				title={t('contact.suppressionTitle')}
			/>
			<CardBody>
				<p>
					{contact.suppression === null
						? t('contact.notSuppressed')
						: t('contact.suppressedSince', {
								date: formatClubDate(new Date(contact.suppression.at), locale),
							})}
				</p>
			</CardBody>
			{contact.canManage ? (
				<CardFooter>
					<Button
						className={buttonClass('secondary')}
						// Pending until hydrated: focusable, but a press does nothing yet.
						isPending={!hydrated || isPending}
						onPress={toggle}
					>
						{t(suppressed ? 'contact.unsuppress' : 'contact.suppress')}
					</Button>
				</CardFooter>
			) : null}
		</Card>
	);
}

/**
 * The opt-out of one area as a checkbox „Widerspruch für {area}“. A change is saved at once and
 * shown until the saved state arrives; a refused or failed save falls back to the stored state.
 * While a save runs the checkbox is read-only, so there is one save at a time.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.area The area.
 * @param props.contactId The contact.
 * @param props.since When the stored opt-out was recorded, or null without one.
 * @returns The checkbox with the date of the opt-out.
 */
function OptOutCheckbox({
	announce,
	area,
	contactId,
	since,
}: Readonly<{
	announce: Announce;
	area: OptOutArea;
	contactId: string;
	since: string | null;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const router = useRouter();
	const save = useServerFn(submitOptOut);
	const [optedOut, showOptedOut] = useOptimistic(since !== null);
	const [isPending, startPending] = useTransition();
	const onChange = useCallback(
		(next: boolean) => {
			// One save at a time: a second click before the first result is in would race it, and the
			// announcements could arrive in the wrong order.
			if (isPending) return;
			startPending(async () => {
				showOptedOut(next);
				const result = await settle(save({ data: { areaId: area.id, contactId, optedOut: next } }));
				if (result === undefined) return;
				if (result !== FAILED && result.ok) {
					await router.invalidate();
					const message = next ? 'contact.optedOut' : 'contact.optOutRemoved';
					announce(t(message, { area: area.name }), 'status');
					return;
				}
				// A deleted area leaves the list once the page is loaded anew.
				if (result !== FAILED && result.failure === 'areaNotFound') await router.invalidate();
				announce(t(failureMessage(result)), 'alert');
			});
		},
		[announce, area, contactId, isPending, router, save, showOptedOut, t],
	);
	return (
		<li className="flex flex-wrap items-center gap-x-3">
			<LabelledCheckbox
				isReadOnly={isPending}
				isSelected={optedOut}
				label={t('contact.optOut', { area: area.name })}
				onChange={onChange}
			/>
			{since === null ? null : (
				<span className="text-sm text-fg-muted">
					{t('contact.since', { date: formatClubDate(new Date(since), locale) })}
				</span>
			)}
		</li>
	);
}

/**
 * The opt-outs per area. Without the right a list of the opt-outs; with it a checkbox per area.
 *
 * @param props The props.
 * @param props.announce Announces the result of a change.
 * @param props.contact The contact.
 * @returns The section.
 */
function OptOutSection({
	announce,
	contact,
}: Readonly<{ announce: Announce; contact: ContactDetail }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	const helpId = useId();
	const since = new Map(contact.optOuts.map((optOut) => [optOut.areaId, optOut.at]));
	let content: ReactNode = <EmptyState>{t('contact.noOptOuts')}</EmptyState>;
	if (contact.canManage) {
		content = (
			<ul aria-describedby={helpId} aria-labelledby={headingId} className="flex flex-col gap-2">
				{contact.areas.map((area) => (
					<OptOutCheckbox
						announce={announce}
						area={area}
						contactId={contact.id}
						key={area.id}
						since={since.get(area.id) ?? null}
					/>
				))}
			</ul>
		);
	} else if (contact.optOuts.length > 0) {
		content = (
			<ul aria-labelledby={headingId} className="list-disc pl-6">
				{contact.optOuts.map((optOut) => (
					<li key={optOut.areaId}>
						{t('contact.optOutSince', {
							area: optOut.areaName,
							date: formatClubDate(new Date(optOut.at), locale),
						})}
					</li>
				))}
			</ul>
		);
	}
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
				description={<span id={helpId}>{t('contact.optOutsHelp')}</span>}
				headingId={headingId}
				title={t('contact.optOutsTitle')}
			/>
			<CardBody>{content}</CardBody>
		</Card>
	);
}

/** An opt-out of one occasion as the list shows it. */
type OccasionOptOutItem = ContactDetail['occasionOptOuts'][number];

/**
 * One opt-out of an occasion: the occasion with its area, a mark when it is archived, since when,
 * and with the right the button „aufheben“. An archived occasion's opt-out can be removed too.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.canManage Whether the user may remove it.
 * @param props.contactId The contact.
 * @param props.optOut The opt-out.
 * @param props.onRemoved Called after the opt-out was removed, to move the focus on.
 * @returns The list item.
 */
function OccasionOptOutRow({
	announce,
	canManage,
	contactId,
	onRemoved,
	optOut,
}: Readonly<{
	announce: Announce;
	canManage: boolean;
	contactId: string;
	onRemoved: () => void;
	optOut: OccasionOptOutItem;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const router = useRouter();
	const hydrated = useHydrated();
	const save = useServerFn(submitOccasionOptOut);
	const [isPending, startPending] = useTransition();
	const remove = useCallback(() => {
		startPending(async () => {
			const result = await settle(
				save({ data: { contactId, occasionId: optOut.occasionId, optedOut: false } }),
			);
			if (result === undefined) return;
			if (result !== FAILED && result.ok) {
				await router.invalidate();
				announce(t('contact.occasionOptOutRemoved', { occasion: optOut.occasionName }), 'status');
				onRemoved();
				return;
			}
			announce(t(failureMessage(result)), 'alert');
		});
	}, [announce, contactId, onRemoved, optOut, router, save, t]);
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1">
			<span>
				{t('contact.occasionOptOutItem', {
					area: optOut.areaName,
					date: formatClubDate(new Date(optOut.at), locale),
					occasion: optOut.occasionName,
				})}
				{optOut.archived ? ` (${t('contact.occasionArchived')})` : ''}
			</span>
			{canManage ? (
				<Button
					aria-label={t('contact.occasionOptOutRemove', { occasion: optOut.occasionName })}
					className={buttonClass('secondary', 'sm')}
					isPending={!hydrated || isPending}
					onPress={remove}
				>
					{t('contact.occasionOptOutRemoveLabel')}
				</Button>
			) : null}
		</li>
	);
}

/**
 * The box „Widerspruch für einen Anlass hinzufügen“: the occasions with their area, the ones the
 * contact objected to already left out. A pick is saved at once; a refusal shows at the field.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.contact The contact.
 * @param props.focusRequests How often the focus was asked for; the focus moves to the input when it grows.
 * @returns The box.
 */
function OccasionOptOutAdd({
	announce,
	contact,
	focusRequests,
}: Readonly<{
	announce: Announce;
	contact: ContactDetail;
	focusRequests: number;
}>): ReactNode {
	const t = useT();
	const router = useRouter();
	const inputRef = useRef<HTMLInputElement>(null);
	// A focus moved by script (after an opt-out was removed) must not open the suggestions: the open
	// list would hide the rest of the page from assistive technology. Until the user leaves the
	// box, it opens on typing only.
	const [blurredAt, setBlurredAt] = useState(0);
	const scripted = focusRequests > blurredAt;
	useEffect(() => {
		if (focusRequests > 0) inputRef.current?.focus();
	}, [focusRequests]);
	const onBlur = useCallback(() => {
		setBlurredAt(focusRequests);
	}, [focusRequests]);
	const save = useServerFn(submitOccasionOptOut);
	const [error, setError] = useState<string | null>(null);
	const [input, setInput] = useState('');
	const { contains } = useFilter({ sensitivity: 'base' });
	const choices = useMemo(() => {
		const taken = new Set(contact.occasionOptOuts.map(({ occasionId }) => occasionId));
		return contact.occasionChoices.filter(({ id }) => !taken.has(id));
	}, [contact.occasionChoices, contact.occasionOptOuts]);
	// The box gets its items from here, so React Aria does not filter them: the typed text does, on
	// the text each option shows.
	const items = useMemo(
		() =>
			matchingChoices(
				choices,
				input,
				(choice) =>
					t('contact.occasionOptOutOption', { area: choice.areaName, occasion: choice.name }),
				contains,
			),
		[choices, contains, input, t],
	);
	const renderEmpty = useCallback(
		() => <span className="block px-3 py-1.5">{t('contact.occasionOptOutNone')}</span>,
		[t],
	);
	const onPick = useCallback(
		(key: Key | null) => {
			const choice = choices.find(({ id }) => id === key);
			if (choice === undefined) return;
			setInput('');
			setError(null);
			startTransition(async () => {
				const result = await settle(
					save({ data: { contactId: contact.id, occasionId: choice.id, optedOut: true } }),
				);
				if (result === undefined) return;
				if (result !== FAILED && result.ok) {
					await router.invalidate();
					announce(t('contact.occasionOptOutSaved', { occasion: choice.name }), 'status');
					return;
				}
				// A gone or archived occasion leaves the choices once the page is loaded anew.
				if (result !== FAILED && result.failure === 'occasionNotFound') await router.invalidate();
				const message = t(failureMessage(result));
				setError(message);
				announce(message, 'alert');
			});
		},
		[announce, choices, contact.id, router, save, t],
	);
	return (
		<ComboBox
			allowsEmptyCollection
			className="flex max-w-sm flex-col gap-1"
			inputValue={input}
			isInvalid={error !== null}
			items={items}
			menuTrigger={scripted ? 'input' : 'focus'}
			onBlur={onBlur}
			onChange={onPick}
			onInputChange={setInput}
			value={null}
		>
			<Label className="font-semibold">{t('contact.occasionOptOutAdd')}</Label>
			<Input className={inputClass} ref={inputRef} />
			<FieldError className="text-sm text-danger">{error}</FieldError>
			<Popover className={popoverClass}>
				<ListBox className="max-h-60 overflow-auto outline-none" renderEmptyState={renderEmpty}>
					{(item: ContactDetail['occasionChoices'][number]) => {
						const text = t('contact.occasionOptOutOption', {
							area: item.areaName,
							occasion: item.name,
						});
						return (
							<ListBoxItem className={optionClass} id={item.id} textValue={text}>
								{text}
							</ListBoxItem>
						);
					}}
				</ListBox>
			</Popover>
		</ComboBox>
	);
}

/**
 * The opt-outs of single occasions: the list (archived occasions marked) and, with the right, the
 * box to add one. After a removal the focus goes to the box.
 *
 * @param props The props.
 * @param props.announce Announces the result of a change.
 * @param props.contact The contact.
 * @returns The section.
 */
function OccasionOptOutSection({
	announce,
	contact,
}: Readonly<{ announce: Announce; contact: ContactDetail }>): ReactNode {
	const t = useT();
	const headingId = useId();
	const helpId = useId();
	const [focusRequests, setFocusRequests] = useState(0);
	const focusBox = useCallback(() => {
		setFocusRequests((count) => count + 1);
	}, []);
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				// oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- static markup of a card or page head, not worth a memo
				description={<span id={helpId}>{t('contact.occasionOptOutHelp')}</span>}
				headingId={headingId}
				title={t('contact.occasionOptOutsTitle')}
			/>
			<CardBody>
				{contact.occasionOptOuts.length === 0 ? (
					<EmptyState>{t('contact.noOccasionOptOuts')}</EmptyState>
				) : (
					<ul aria-describedby={helpId} aria-labelledby={headingId} className="flex flex-col gap-2">
						{contact.occasionOptOuts.map((optOut) => (
							<OccasionOptOutRow
								announce={announce}
								canManage={contact.canManage}
								contactId={contact.id}
								key={optOut.occasionId}
								onRemoved={focusBox}
								optOut={optOut}
							/>
						))}
					</ul>
				)}
				{contact.canManage ? (
					<OccasionOptOutAdd announce={announce} contact={contact} focusRequests={focusRequests} />
				) : null}
			</CardBody>
		</Card>
	);
}

/**
 * The suppression and the opt-outs of a contact. Who may manage the contact's kind changes them
 * here; everybody else sees them.
 *
 * @param props The props.
 * @param props.announce Announces the result of a change.
 * @param props.contact The contact.
 * @returns The two sections.
 */
export function SuppressionPanel({
	announce,
	contact,
}: Readonly<{ announce: Announce; contact: ContactDetail }>): ReactNode {
	return (
		<>
			<SuppressionSection announce={announce} contact={contact} />
			<OptOutSection announce={announce} contact={contact} />
			<OccasionOptOutSection announce={announce} contact={contact} />
		</>
	);
}
