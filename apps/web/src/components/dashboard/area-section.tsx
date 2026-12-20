import { Link } from '@tanstack/react-router';
import { CalendarClock, HeartHandshake, MailX, Send, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useId, useMemo } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { UpcomingList } from '@/components/occasions/upcoming-list';
import { buttonClass } from '@/components/ui/button';
import { linkClass } from '@/components/ui/link';
import { useLocale, useT } from '@/i18n/use-t';
import { formatCalendarDate } from '@/server/contacts/calendar';
import type {
	AreaDashboard,
	AutomaticPart,
	BlockedDay,
	MissedMember,
	OtherwiseCase,
} from '@/server/dashboard/areas';
import {
	CATCH_UP_DAYS,
	MISSED_DAYS,
	OTHERWISE_PAST_DAYS,
	UPCOMING_DAYS,
} from '@/server/date-rules/limits';
import type { HiddenOccasion } from '@/server/date-rules/upcoming';

import { DashboardPart, LineList, PARTS_GRID } from './dashboard-parts';
import { areaSendingLines, problemText, reasonText } from './dashboard-texts';

const headerCellClass =
	'bg-surface-muted px-3 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';
const cellClass =
	'px-3 py-2 align-top outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';
const rowClass =
	'border-b border-line outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';

/** A column of a dashboard table: its header and what a row shows in it. */
interface TableColumn<T> {
	readonly id: string;
	readonly label: string;
	readonly cell: (item: T) => ReactNode;
}

/** A row of a dashboard table, with the key that tells it apart. */
type TableRow<T> = Readonly<{ id: string; item: T }>;

/**
 * A read-only list of the dashboard as a table with column headers (Design 10.3); the first
 * column heads each row. Without rows it says „nichts“ instead of going missing (Design 10.2).
 *
 * @param props The props.
 * @param props.columns The columns, in order.
 * @param props.label The table's name.
 * @param props.rows The rows.
 * @returns The table.
 */
function DashboardTable<T>({
	columns,
	label,
	rows,
}: Readonly<{
	columns: readonly TableColumn<T>[];
	label: string;
	rows: readonly TableRow<T>[];
}>): ReactNode {
	const t = useT();
	const renderEmptyState = useCallback(
		() => <p className="px-3 py-6">{t('dashboard.nothing')}</p>,
		[t],
	);
	// The cells read the columns: new columns (another language) render the rows anew.
	const dependencies = useMemo<readonly unknown[]>(() => [columns], [columns]);
	const rowHeader = columns[0]?.id;
	return (
		<div className="overflow-x-auto">
			<Table
				aria-label={label}
				className="w-full border-collapse outline-none data-focus-visible:outline-2 data-focus-visible:outline-focus"
			>
				<TableHeader className="border-b border-line-strong" columns={columns}>
					{(column) => (
						<Column
							className={headerCellClass}
							id={column.id}
							isRowHeader={column.id === rowHeader}
						>
							{column.label}
						</Column>
					)}
				</TableHeader>
				<TableBody
					className="data-empty:text-center"
					dependencies={dependencies}
					items={rows}
					renderEmptyState={renderEmptyState}
				>
					{(row) => (
						<Row className={rowClass} columns={columns} id={row.id}>
							{(column) => <Cell className={cellClass}>{column.cell(row.item)}</Cell>}
						</Row>
					)}
				</TableBody>
			</Table>
		</div>
	);
}

/**
 * A member of „bitte anders gratulieren“ as the link to its page, where the club finds another way
 * to reach it; a member that is gone is named so.
 *
 * @param props The props.
 * @param props.one The case.
 * @returns The link or the text.
 */
function OtherwiseMember({ one }: Readonly<{ one: OtherwiseCase }>): ReactNode {
	const t = useT();
	const { contactId, name } = one;
	const params = useMemo(() => ({ contactId: contactId ?? '' }), [contactId]);
	if (contactId === null || name === '') return t('dashboard.contactGone');
	return (
		<Link className={linkClass} params={params} to="/contacts/$contactId">
			{name}
		</Link>
	);
}

/**
 * The member cell of „bitte anders gratulieren“.
 *
 * @param one The case.
 * @returns The cell's content.
 */
function otherwiseMemberCell(one: OtherwiseCase): ReactNode {
	return <OtherwiseMember one={one} />;
}

/**
 * Gives each item a key of its own: its place in the list, which the server ordered.
 *
 * @param prefix What the list is.
 * @param items The items.
 * @returns The rows.
 */
function rowsOf<T>(prefix: string, items: readonly T[]): TableRow<T>[] {
	return items.map((item, index) => ({ id: `${prefix}-${String(index)}`, item }));
}

/**
 * „Bitte anders gratulieren“ (Design 9.4, 10.2): the members of the next and the last days without
 * a usable address, with the occasion, the day and the reason.
 *
 * @param props The props.
 * @param props.area The area's name.
 * @param props.cases The cases, by day.
 * @returns The part.
 */
function OtherwisePart({
	area,
	cases,
}: Readonly<{ area: string; cases: readonly OtherwiseCase[] }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const columns = useMemo<readonly TableColumn<OtherwiseCase>[]>(
		() => [
			{
				cell: otherwiseMemberCell,
				id: 'member',
				label: t('upcoming.memberColumn'),
			},
			{ cell: (one) => one.occasionName, id: 'occasion', label: t('upcoming.occasionColumn') },
			{
				cell: (one) => formatCalendarDate(one.day, locale),
				id: 'day',
				label: t('upcoming.dayColumn'),
			},
			{
				cell: (one) => reasonText(one.reason, locale),
				id: 'reason',
				label: t('dashboard.reasonColumn'),
			},
		],
		[locale, t],
	);
	const rows = useMemo(() => rowsOf('otherwise', cases), [cases]);
	return (
		<DashboardPart heading={t('dashboard.otherwise.heading')} icon={HeartHandshake} wide>
			<p className="max-w-2xl">
				{t('dashboard.otherwise.intro', { days: UPCOMING_DAYS, past: OTHERWISE_PAST_DAYS })}
			</p>
			<DashboardTable
				columns={columns}
				label={t('dashboard.otherwise.caption', { area })}
				rows={rows}
			/>
		</DashboardPart>
	);
}

/**
 * „Verpasst“ (Design 8.3, 10.2): the members of the missed days of the last 30 days who got no
 * mail, with the occasion, the day and the years.
 *
 * @param props The props.
 * @param props.area The area's name.
 * @param props.missed The members, by day.
 * @returns The part.
 */
function MissedPart({
	area,
	missed,
}: Readonly<{ area: string; missed: readonly MissedMember[] }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const columns = useMemo<readonly TableColumn<MissedMember>[]>(
		() => [
			{ cell: (member) => member.name, id: 'member', label: t('upcoming.memberColumn') },
			{
				cell: (member) => member.occasionName,
				id: 'occasion',
				label: t('upcoming.occasionColumn'),
			},
			{
				cell: (member) => formatCalendarDate(member.day, locale),
				id: 'day',
				label: t('upcoming.dayColumn'),
			},
			{ cell: (member) => member.years, id: 'years', label: t('upcoming.yearsColumn') },
		],
		[locale, t],
	);
	const rows = useMemo(() => rowsOf('missed', missed), [missed]);
	return (
		<DashboardPart heading={t('dashboard.missed.heading')} icon={MailX} wide>
			<p className="max-w-2xl">{t('dashboard.missed.intro', { days: MISSED_DAYS })}</p>
			<DashboardTable
				columns={columns}
				label={t('dashboard.missed.caption', { area })}
				rows={rows}
			/>
		</DashboardPart>
	);
}

/**
 * „Probleme“ (Design 9.5, 10.2): the days the switched-on occasions could not send yet, with the
 * problem in words.
 *
 * @param props The props.
 * @param props.area The area's name.
 * @param props.problems The blocked days, by day.
 * @returns The part.
 */
function ProblemsPart({
	area,
	problems,
}: Readonly<{ area: string; problems: readonly BlockedDay[] }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const columns = useMemo<readonly TableColumn<BlockedDay>[]>(
		() => [
			{
				cell: (blocked) => blocked.occasionName,
				id: 'occasion',
				label: t('upcoming.occasionColumn'),
			},
			{
				cell: (blocked) => formatCalendarDate(blocked.day, locale),
				id: 'day',
				label: t('upcoming.dayColumn'),
			},
			{
				cell: (blocked) => problemText(blocked.problem, locale),
				id: 'problem',
				label: t('dashboard.problemColumn'),
			},
		],
		[locale, t],
	);
	const rows = useMemo(() => rowsOf('problem', problems), [problems]);
	return (
		<DashboardPart heading={t('dashboard.problems.heading')} icon={TriangleAlert} wide>
			<p className="max-w-2xl">{t('dashboard.problems.intro', { days: CATCH_UP_DAYS })}</p>
			<DashboardTable
				columns={columns}
				label={t('dashboard.problems.caption', { area })}
				rows={rows}
			/>
		</DashboardPart>
	);
}

/**
 * The note on the occasions whose field the area no longer sees (ruling R25): the list leaves out
 * their mails, and an admin can change that; nothing without such occasions.
 *
 * @param props The props.
 * @param props.hidden The occasions.
 * @returns The note, or nothing.
 */
function HiddenOccasionsNote({
	hidden,
}: Readonly<{ hidden: readonly HiddenOccasion[] }>): ReactNode {
	const t = useT();
	if (hidden.length === 0) return null;
	const occasions = hidden.map(({ name }) => t('occasions.quoted', { name })).join(', ');
	return <p className="max-w-2xl">{t('dashboard.upcoming.hidden', { occasions })}</p>;
}

/**
 * The automatic mails of an area: the coming ones with stopping and releasing for whoever may send
 * there (and the occasions whose field the area no longer sees by name), „bitte anders
 * gratulieren“, the missed members and the problems.
 *
 * @param props The props.
 * @param props.announce Announces the result of a stop or a release in the page's live region.
 * @param props.area The area's name.
 * @param props.automatic The automatic part of the area's data.
 * @param props.canSend Whether the user may stop and release: `send` in the area.
 * @param props.onChanged Loads the dashboard anew after a stop or a release.
 * @returns The parts.
 */
function AutomaticParts({
	announce,
	area,
	automatic,
	canSend,
	onChanged,
}: Readonly<{
	announce: Announce;
	area: string;
	automatic: AutomaticPart;
	canSend: boolean;
	onChanged: () => Promise<void>;
}>): ReactNode {
	const t = useT();
	const { missed, otherwise, problems, upcoming } = automatic;
	return (
		<>
			<DashboardPart heading={t('dashboard.upcoming.heading')} icon={CalendarClock} wide>
				<p>{t('occasions.upcomingIntro', { days: UPCOMING_DAYS })}</p>
				<HiddenOccasionsNote hidden={upcoming.hidden} />
				{'problem' in upcoming ? null : (
					<UpcomingList
						announce={announce}
						canSend={canSend}
						emptyText={t('dashboard.nothing')}
						label={t('dashboard.upcoming.caption', { area })}
						mails={upcoming.mails}
						onChanged={onChanged}
						withOccasion
					/>
				)}
			</DashboardPart>
			<OtherwisePart area={area} cases={otherwise} />
			<MissedPart area={area} missed={missed} />
			<ProblemsPart area={area} problems={problems} />
		</>
	);
}

/**
 * The section of one area on the dashboard (Design 10.2), for a user with `read` in it: its
 * automatic mails when it has an occasion with a date rule, and always its sending numbers with
 * the link to the sending overview.
 *
 * @param props The props.
 * @param props.announce Announces the result of a stop or a release in the page's live region.
 * @param props.dashboard The area's data.
 * @param props.heading The section's heading: the area and the user's level in it.
 * @param props.onChanged Loads the dashboard anew after a stop or a release.
 * @returns The section.
 */
export function AreaSection({
	announce,
	dashboard,
	heading,
	onChanged,
}: Readonly<{
	announce: Announce;
	dashboard: AreaDashboard;
	heading: string;
	onChanged: () => Promise<void>;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	const { automatic, canSend, name, sending } = dashboard;
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-4">
			<h2 className="text-xl font-bold tracking-tight" id={headingId}>
				{heading}
			</h2>
			<div className={PARTS_GRID}>
				{automatic === null ? null : (
					<AutomaticParts
						announce={announce}
						area={name}
						automatic={automatic}
						canSend={canSend}
						onChanged={onChanged}
					/>
				)}
				<DashboardPart heading={t('dashboard.sending.heading')} icon={Send}>
					<LineList lines={areaSendingLines(sending, locale)} />
					<Link className={`self-start ${buttonClass('secondary', 'sm')}`} to="/sending">
						{t('dashboard.sending.link')}
					</Link>
				</DashboardPart>
			</div>
		</section>
	);
}
