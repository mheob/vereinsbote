import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useId, useMemo, useState, useTransition } from 'react';
import { Button, Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { linkClass } from '@/components/ui/link';
import { Notice } from '@/components/ui/notice';
import { useHydrated } from '@/components/use-hydrated';
import type { UpcomingResult } from '@/functions/date-rules';
import {
	loadUpcoming,
	submitReleaseDateRuleMail,
	submitStopDateRuleMail,
} from '@/functions/date-rules';
import { useLocale, useT } from '@/i18n/use-t';
import { formatCalendarDate } from '@/server/contacts/calendar';
import { UPCOMING_DAYS } from '@/server/date-rules/limits';
import type { UpcomingMail } from '@/server/date-rules/upcoming';

import type { MailAction } from './upcoming-texts';
import {
	mailActionAriaKey,
	mailActionMessage,
	mailActionOf,
	upcomingStateKey,
} from './upcoming-texts';

const headerCellClass =
	'bg-surface-muted px-5 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';
const cellClass =
	'px-5 py-3 align-top outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';
const rowClass =
	'border-t border-line outline-none data-hovered:bg-surface-muted data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';

/** A coming mail as a row of the table, with the key that tells it apart. */
interface MailRow {
	readonly id: string;
	readonly mail: UpcomingMail;
}

/** Records the refusal a row shows, or clears it (null). */
type Refuse = (rowId: string, text: string | null) => void;

/**
 * The member of a mail as the link to its page (base fields only).
 *
 * @param props The props.
 * @param props.mail The mail.
 * @returns The link.
 */
function MemberLink({ mail }: Readonly<{ mail: UpcomingMail }>): ReactNode {
	const params = useMemo(() => ({ contactId: mail.contactId }), [mail.contactId]);
	return (
		<Link className={linkClass} params={params} to="/contacts/$contactId">
			{mail.name}
		</Link>
	);
}

/**
 * The occasion of a mail as the link to its page.
 *
 * @param props The props.
 * @param props.mail The mail.
 * @returns The link.
 */
function OccasionLink({ mail }: Readonly<{ mail: UpcomingMail }>): ReactNode {
	const params = useMemo(() => ({ occasionId: mail.occasionId }), [mail.occasionId]);
	return (
		<Link className={linkClass} params={params} to="/occasions/$occasionId">
			{mail.occasionName}
		</Link>
	);
}

/**
 * The button of a row (Design 9.2): „Stoppen“ for a coming mail, „Freigeben“ for a stopped one.
 * The server checks the right again. After the answer the list loads anew, then the result is
 * announced; a refusal is also shown at the row.
 *
 * @param props The props.
 * @param props.action What the button does.
 * @param props.announce Announces the result in the page's live region.
 * @param props.mail The mail.
 * @param props.onChanged Loads the list anew.
 * @param props.refuse Shows a refusal at the row, or clears it.
 * @param props.rowId The row.
 * @param props.withOccasion Whether the list names the occasion of each mail; the button's name
 *   then names it too.
 * @returns The button.
 */
function MailActionButton({
	action,
	announce,
	mail,
	onChanged,
	refuse,
	rowId,
	withOccasion,
}: Readonly<{
	action: MailAction;
	announce: Announce;
	mail: UpcomingMail;
	onChanged: () => Promise<void>;
	refuse: Refuse;
	rowId: string;
	withOccasion: boolean;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const hydrated = useHydrated();
	const stop = useServerFn(submitStopDateRuleMail);
	const release = useServerFn(submitReleaseDateRuleMail);
	const [isPending, startPending] = useTransition();
	const { contactId, name, occasionId, year } = mail;
	const onPress = useCallback(() => {
		startPending(async () => {
			const data = { contactId, occasionId, year };
			const result = await settle(action === 'stop' ? stop({ data }) : release({ data }));
			if (result === undefined) return;
			if (result === FAILED) {
				announce(t('auth.requestFailed'), 'alert');
				return;
			}
			const { message, tone } = mailActionMessage(action, result, name);
			const text = t(message.key, message.params);
			refuse(rowId, tone === 'alert' ? text : null);
			await onChanged();
			announce(text, tone);
		});
	}, [
		action,
		announce,
		contactId,
		name,
		occasionId,
		onChanged,
		refuse,
		release,
		rowId,
		stop,
		t,
		year,
	]);
	const day = formatCalendarDate(mail.day, locale);
	return (
		<Button
			aria-label={t(mailActionAriaKey(action, withOccasion), {
				day,
				name,
				occasion: mail.occasionName,
			})}
			className={buttonClass('secondary', 'sm')}
			// Pending until hydrated: focusable, but a press does nothing yet.
			isPending={!hydrated || isPending}
			onPress={onPress}
		>
			{t(action === 'stop' ? 'upcoming.stop' : 'upcoming.release')}
		</Button>
	);
}

/**
 * The coming mails as a table (Design 9.1): the member (base fields) as the link to its page, the
 * occasion where the list spans several (the dashboard, Design 10.2), the day, the years and the
 * state, never the date of the field. Whoever may send in the area stops a coming mail and
 * releases a stopped one (Design 9.2); a refusal stays at its row. Without mails the table says so.
 *
 * @param props The props.
 * @param props.announce Announces results in the page's live region.
 * @param props.canSend Whether the user may stop and release: `send` in the area.
 * @param props.emptyText What the table says without mails.
 * @param props.label The table's name.
 * @param props.mails The mails, by day.
 * @param props.onChanged Loads the list anew after a stop or a release.
 * @param props.withOccasion Whether the table names the occasion of each mail, as the link to its
 *   page: true where the list spans several occasions.
 * @returns The table.
 */
export function UpcomingList({
	announce,
	canSend,
	emptyText,
	label,
	mails,
	onChanged,
	withOccasion,
}: Readonly<{
	announce: Announce;
	canSend: boolean;
	emptyText: string;
	label: string;
	mails: readonly UpcomingMail[];
	onChanged: () => Promise<void>;
	withOccasion: boolean;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const [refusals, setRefusals] = useState<ReadonlyMap<string, string>>(new Map());
	const refuse = useCallback<Refuse>((rowId, text) => {
		setRefusals((previous) => {
			const next = new Map(previous);
			if (text === null) next.delete(rowId);
			else next.set(rowId, text);
			return next;
		});
	}, []);
	const rows = useMemo<readonly MailRow[]>(
		() => mails.map((mail) => ({ id: `${mail.occasionId}:${mail.contactId}:${mail.day}`, mail })),
		[mails],
	);
	const renderEmptyState = useCallback(
		() => (
			<div className="p-5">
				<EmptyState>{emptyText}</EmptyState>
			</div>
		),
		[emptyText],
	);
	// What the rows read besides their mail: a change renders them anew.
	const rowDependencies = useMemo<readonly unknown[]>(
		() => [announce, canSend, locale, onChanged, refusals, refuse, withOccasion],
		[announce, canSend, locale, onChanged, refusals, refuse, withOccasion],
	);
	return (
		<div className="overflow-x-auto">
			<Table
				aria-label={label}
				className="w-full border-collapse outline-none data-focus-visible:outline-2 data-focus-visible:outline-focus"
			>
				<TableHeader>
					<Column className={headerCellClass} isRowHeader>
						{t('upcoming.memberColumn')}
					</Column>
					{withOccasion ? (
						<Column className={headerCellClass}>{t('upcoming.occasionColumn')}</Column>
					) : null}
					<Column className={headerCellClass}>{t('upcoming.dayColumn')}</Column>
					<Column className={headerCellClass}>{t('upcoming.yearsColumn')}</Column>
					<Column className={headerCellClass}>{t('upcoming.stateColumn')}</Column>
					{canSend ? (
						<Column className={headerCellClass}>{t('upcoming.actionsColumn')}</Column>
					) : null}
				</TableHeader>
				<TableBody
					className="data-empty:text-center"
					dependencies={rowDependencies}
					items={rows}
					renderEmptyState={renderEmptyState}
				>
					{({ id, mail }) => {
						const action = mailActionOf(mail.state);
						const refusal = refusals.get(id);
						return (
							<Row className={rowClass} id={id}>
								<Cell className={cellClass}>
									<MemberLink mail={mail} />
								</Cell>
								{withOccasion ? (
									<Cell className={cellClass}>
										<OccasionLink mail={mail} />
									</Cell>
								) : null}
								<Cell className={cellClass}>{formatCalendarDate(mail.day, locale)}</Cell>
								<Cell className={cellClass}>{mail.years}</Cell>
								<Cell className={cellClass}>{t(upcomingStateKey(mail.state))}</Cell>
								{canSend ? (
									<Cell className={cellClass}>
										{action === null ? null : (
											<MailActionButton
												action={action}
												announce={announce}
												mail={mail}
												onChanged={onChanged}
												refuse={refuse}
												rowId={id}
												withOccasion={withOccasion}
											/>
										)}
										{refusal === undefined ? null : (
											<p className="mt-1 max-w-xs text-sm text-danger">{refusal}</p>
										)}
									</Cell>
								) : null}
							</Row>
						);
					}}
				</TableBody>
			</Table>
		</div>
	);
}

/**
 * The coming mails of an occasion on its page (Design 6.5): today and the next days, with
 * stopping and releasing for whoever may send in its area; after each the list loads anew. When
 * the area no longer sees the rule's field, there is no list (Design 6.3).
 *
 * @param props The props.
 * @param props.active Whether the occasion is switched on; while it is off the list says nothing
 *   goes out.
 * @param props.announce Announces results in the page's live region.
 * @param props.areaId The occasion's area.
 * @param props.canSend Whether the user may stop and release: `send` in the area.
 * @param props.initial The list the page loaded.
 * @param props.name The occasion's name, for the table's name.
 * @param props.occasionId The occasion.
 * @returns The section.
 */
export function OccasionUpcoming({
	active,
	announce,
	areaId,
	canSend,
	initial,
	name,
	occasionId,
}: Readonly<{
	active: boolean;
	announce: Announce;
	areaId: string;
	canSend: boolean;
	initial: UpcomingResult;
	name: string;
	occasionId: string;
}>): ReactNode {
	const t = useT();
	const headingId = useId();
	const load = useServerFn(loadUpcoming);
	const [upcoming, setUpcoming] = useState(initial);
	const reload = useCallback(async () => {
		const result = await settle(load({ data: { areaId, occasionId } }));
		if (result === undefined) return;
		if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
		else setUpcoming(result);
	}, [announce, areaId, load, occasionId, t]);
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				description={t('occasions.upcomingIntro', { days: UPCOMING_DAYS })}
				headingId={headingId}
				title={t('occasions.upcomingHeading')}
			/>
			{active ? null : (
				<div className="px-5 pt-4">
					<Notice tone="info">{t('occasions.upcomingOff')}</Notice>
				</div>
			)}
			{'problem' in upcoming ? (
				<div className="px-5 py-4">
					<Notice tone="warning">{t('occasions.upcomingField')}</Notice>
				</div>
			) : (
				<UpcomingList
					announce={announce}
					canSend={canSend}
					emptyText={t('occasions.upcomingEmpty')}
					label={t('occasions.upcomingCaption', { name })}
					mails={upcoming.mails}
					onChanged={reload}
					withOccasion={false}
				/>
			)}
		</Card>
	);
}
