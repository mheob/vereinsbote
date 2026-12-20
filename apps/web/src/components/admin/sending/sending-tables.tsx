import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCallback, useMemo } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';

import { linkClass } from '@/components/styles';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import type { OverviewConnection, OverviewSender } from '@/functions/sending';
import { useLocale, useT } from '@/i18n/use-t';

import { connectionStates } from './connection-states';

const tableClass =
	'w-full border-collapse outline-none data-focus-visible:outline-2 data-focus-visible:outline-focus';
const headerCellClass =
	'bg-surface-muted px-5 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';
const cellClass =
	'px-5 py-3 align-top outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';
const rowClass =
	'border-t border-line outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus';

/**
 * A link to the page of a connection.
 *
 * @param props The props.
 * @param props.id The connection.
 * @param props.name Its name.
 * @returns The link.
 */
function ConnectionLink({ id, name }: Readonly<{ id: string; name: string }>): ReactNode {
	const params = useMemo(() => ({ connectionId: id }), [id]);
	return (
		<Link className={linkClass} params={params} to="/admin/sending/connections/$connectionId">
			{name}
		</Link>
	);
}

/**
 * A link to the page of a sender.
 *
 * @param props The props.
 * @param props.id The sender.
 * @param props.email Its address.
 * @returns The link.
 */
function SenderLink({ email, id }: Readonly<{ id: string; email: string }>): ReactNode {
	const params = useMemo(() => ({ senderId: id }), [id]);
	return (
		<Link className={linkClass} params={params} to="/admin/sending/senders/$senderId">
			{email}
		</Link>
	);
}

/**
 * Today's count of a sender against its limit.
 *
 * @param quota The quota of its scope.
 * @param t The translation function.
 * @returns The text.
 */
function quotaText(quota: Readonly<OverviewSender['quota']>, t: ReturnType<typeof useT>): string {
	return quota.limit === null
		? t('sending.quotaUnlimited', { used: quota.used })
		: t('sending.quotaLimited', { limit: quota.limit, used: quota.used });
}

/**
 * The connections as a table: name (the link to its page), type, state and the number of senders.
 *
 * @param props The props.
 * @param props.connections The connections.
 * @returns The table.
 */
export function ConnectionsTable({
	connections,
}: Readonly<{ connections: readonly OverviewConnection[] }>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const renderEmptyState = useCallback(
		() => (
			<div className="p-5">
				<EmptyState>{t('sending.connectionsEmpty')}</EmptyState>
			</div>
		),
		[t],
	);
	return (
		<div className="relative overflow-x-auto">
			<Table aria-label={t('sending.connectionsCaption')} className={tableClass}>
				<TableHeader>
					<Column className={headerCellClass} isRowHeader>
						{t('sending.nameColumn')}
					</Column>
					<Column className={headerCellClass}>{t('sending.kindColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.stateColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.sendersColumn')}</Column>
				</TableHeader>
				<TableBody
					className="data-empty:text-center"
					items={connections}
					renderEmptyState={renderEmptyState}
				>
					{(item) => (
						<Row className={rowClass} id={item.id}>
							<Cell className={cellClass}>
								<ConnectionLink id={item.id} name={item.name} />
							</Cell>
							<Cell className={cellClass}>
								{t(item.kind === 'graph' ? 'sending.kindGraph' : 'sending.kindResend')}
							</Cell>
							<Cell className={cellClass}>
								<ul className="flex flex-wrap gap-1.5">
									{connectionStates(item, t, locale).map((state) => (
										<li key={state.text}>
											<Badge tone={state.tone}>{state.text}</Badge>
										</li>
									))}
								</ul>
							</Cell>
							<Cell className={cellClass}>{item.senders}</Cell>
						</Row>
					)}
				</TableBody>
			</Table>
		</div>
	);
}

/**
 * The senders as a table: address (the link to its page), connection, released areas, the mark of
 * the system sender, the queue (open, uncertain, failed) and today's count against the limit.
 *
 * @param props The props.
 * @param props.senders The senders.
 * @returns The table.
 */
export function SendersTable({
	senders,
}: Readonly<{ senders: readonly OverviewSender[] }>): ReactNode {
	const t = useT();
	const renderEmptyState = useCallback(
		() => (
			<div className="p-5">
				<EmptyState>{t('sending.sendersEmpty')}</EmptyState>
			</div>
		),
		[t],
	);
	return (
		<div className="relative overflow-x-auto">
			<Table aria-label={t('sending.sendersCaption')} className={tableClass}>
				<TableHeader>
					<Column className={headerCellClass} isRowHeader>
						{t('sending.addressColumn')}
					</Column>
					<Column className={headerCellClass}>{t('sending.connectionColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.areasColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.openColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.uncertainColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.failedColumn')}</Column>
					<Column className={headerCellClass}>{t('sending.quotaColumn')}</Column>
				</TableHeader>
				<TableBody
					className="data-empty:text-center"
					items={senders}
					renderEmptyState={renderEmptyState}
				>
					{(item) => (
						<Row className={rowClass} id={item.id}>
							<Cell className={cellClass}>
								<SenderLink email={item.email} id={item.id} />
								{item.isSystem ? (
									<span className="ml-2">
										<Badge tone="brand">{t('sending.systemSender')}</Badge>
									</span>
								) : null}
							</Cell>
							<Cell className={cellClass}>{item.connectionName}</Cell>
							<Cell className={cellClass}>
								{item.areaNames.length === 0 ? t('sending.noAreas') : item.areaNames.join(', ')}
							</Cell>
							<Cell className={cellClass}>{item.queue.open}</Cell>
							<Cell className={cellClass}>{item.queue.uncertain}</Cell>
							<Cell className={cellClass}>{item.queue.failed}</Cell>
							<Cell className={cellClass}>{quotaText(item.quota, t)}</Cell>
						</Row>
					)}
				</TableBody>
			</Table>
		</div>
	);
}
