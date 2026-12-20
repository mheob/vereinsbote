import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useId, useState, useTransition } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import type { PageDirection } from '@/components/contacts/contact-table';
import { ContactPager } from '@/components/contacts/contact-table';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useHydrated } from '@/components/use-hydrated';
import { loadOrphans, submitOrphanDeletion } from '@/functions/privacy';
import type { Translate } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/use-t';
import { formatCalendarDate, todayInClubZone } from '@/server/contacts/calendar';
import type { ContactKind } from '@/server/contacts/fields';
import type { OrphanRef } from '@/server/privacy/orphan-request';
import { orphanPageCount } from '@/server/privacy/orphan-request';
import type { OrphanEntry, OrphanPage, OrphanRow } from '@/server/privacy/orphans';

/** The step of a page change. */
const PAGE_STEP: Readonly<Record<PageDirection, number>> = { next: 1, previous: -1 };

const headerCellClass =
	'bg-surface-muted px-5 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';
const cellClass = 'px-5 py-3 align-top';

/**
 * What an entry is, in words: „Sperre“, „Widerspruch für {Bereich}“, „Widerspruch für {Anlass}
 * ({Bereich})“ or „Rückläufer an {Adresse}“.
 *
 * @param t The texts.
 * @param entry The entry.
 * @returns The text.
 */
function entryText(t: Translate, entry: OrphanEntry): string {
	if (entry.type === 'suppression') return t('orphans.suppression');
	if (entry.type === 'areaOptOut') return t('orphans.areaOptOut', { area: entry.areaName });
	if (entry.type === 'occasionOptOut') {
		return t('orphans.occasionOptOut', { area: entry.areaName, occasion: entry.occasionName });
	}
	return t('orphans.bounce', { email: entry.email });
}

/**
 * The key of a row as a dialog names it: „Nr. 4711“, or the address of a partner without number.
 *
 * @param t The texts.
 * @param key The key of the row.
 * @returns The text.
 */
function keyText(t: Translate, key: OrphanRow['key']): string {
	return key.type === 'number' ? t('orphans.numberKey', { number: key.value }) : key.value;
}

/**
 * A stable React key of an entry.
 *
 * @param ref How a deletion names the entry.
 * @returns The key.
 */
function refKey(ref: OrphanRef): string {
	if (ref.type === 'optOut') return `optOut ${ref.id}`;
	return ref.type === 'bounce'
		? `bounce ${ref.contactKey} ${ref.email}`
		: `suppression ${ref.contactKey}`;
}

/**
 * The announcement of a deletion: how many entries went, and whether some were no longer orphaned.
 *
 * @param t The texts.
 * @param deleted How many entries went.
 * @param asked How many the user deleted.
 * @returns The text.
 */
function deletedMessage(t: Translate, deleted: number, asked: number): string {
	if (deleted === 0) return t('orphans.deletedNone');
	if (deleted < asked) return t('orphans.deletedPartly', { asked, count: deleted });
	return deleted === 1 ? t('orphans.deletedOne') : t('orphans.deleted', { count: deleted });
}

/**
 * A button that deletes entries after a confirmation dialog. React Aria's modal keeps the focus
 * inside the dialog and returns it to the button when it closes; while the entries are being
 * deleted, the dialog stays until the result is in.
 *
 * @param props The props.
 * @param props.describedBy The ids of what the button deletes (its row), if it is in a row.
 * @param props.label The button's text.
 * @param props.onConfirm Deletes; called by „Ja, löschen“.
 * @param props.text What the deletion means.
 * @param props.title The question of the dialog.
 * @returns The button with its dialog.
 */
function DeleteOrphansDialog({
	describedBy,
	label,
	onConfirm,
	text,
	title,
}: Readonly<{
	describedBy?: string;
	label: string;
	onConfirm: () => Promise<void>;
	text: string;
	title: string;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const [isOpen, setIsOpen] = useState(false);
	const [isPending, startPending] = useTransition();
	const confirm = useCallback(() => {
		startPending(async () => {
			await onConfirm();
			// The close and the focus request of the page must commit in the same render, so the
			// focus lands on the heading and not on the trigger that React Aria restores it to.
			setIsOpen(false);
		});
	}, [onConfirm]);
	return (
		<DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button
				aria-describedby={describedBy}
				className={buttonClass('danger')}
				isPending={!hydrated}
			>
				{label}
			</Button>
			<ModalOverlay
				className="fixed inset-0 z-10 flex items-center justify-center bg-overlay p-4"
				isDismissable={!isPending}
			>
				<Modal className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog className="flex flex-col gap-4 outline-none">
						<Heading className="text-xl font-bold" slot="title">
							{title}
						</Heading>
						<p>{text}</p>
						<div className="flex justify-end gap-3">
							<Button className={buttonClass('secondary')} isDisabled={isPending} slot="close">
								{t('orphans.cancel')}
							</Button>
							<Button className={buttonClass('danger')} isPending={isPending} onPress={confirm}>
								{t('orphans.deleteConfirm')}
							</Button>
						</div>
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}

/**
 * One entry: its key (the row header), what it is, when it was made, since when it is orphaned
 * („noch nicht erfasst“ until the daily run has seen it), from when the run deletes it, and
 * „Löschen“, which the key and the entry describe.
 *
 * @param props The props.
 * @param props.onDelete Deletes entries.
 * @param props.row The entry.
 * @returns The row.
 */
function OrphanTableRow({
	onDelete,
	row,
}: Readonly<{
	onDelete: (refs: readonly OrphanRef[]) => Promise<void>;
	row: OrphanRow;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headerId = useId();
	const entryId = useId();
	const entry = entryText(t, row.entry);
	const day = (at: string): string => formatCalendarDate(todayInClubZone(new Date(at)), locale);
	const { ref } = row;
	const deleteRow = useCallback(async () => onDelete([ref]), [onDelete, ref]);
	return (
		<tr className="border-t border-line">
			<th className={headerCellClass} id={headerId} scope="row">
				{row.key.value}
			</th>
			<td className={cellClass} id={entryId}>
				{entry}
			</td>
			<td className={cellClass}>{day(row.createdAt)}</td>
			<td className={cellClass}>
				{row.orphanedSince === null ? t('orphans.notRecorded') : day(row.orphanedSince)}
			</td>
			<td className={cellClass}>
				{row.deletesOn === null
					? t('orphans.deletesOnOpen')
					: formatCalendarDate(row.deletesOn, locale)}
			</td>
			<td className={cellClass}>
				<DeleteOrphansDialog
					describedBy={`${headerId} ${entryId}`}
					label={t('orphans.delete')}
					onConfirm={deleteRow}
					text={t('orphans.deleteText')}
					title={t('orphans.deleteTitle', { entry, key: keyText(t, row.key) })}
				/>
			</td>
		</tr>
	);
}

/**
 * The entries of one page. Without entries the table says so.
 *
 * @param props The props.
 * @param props.kind The kind, which names the key column.
 * @param props.onDelete Deletes entries.
 * @param props.rows The entries.
 * @returns The table.
 */
function OrphanTable({
	kind,
	onDelete,
	rows,
}: Readonly<{
	kind: ContactKind;
	onDelete: (refs: readonly OrphanRef[]) => Promise<void>;
	rows: readonly OrphanRow[];
}>): ReactNode {
	const t = useT();
	return (
		<div className="relative overflow-x-auto">
			<table aria-label={t(`orphans.title.${kind}`)} className="w-full border-collapse">
				<thead>
					<tr>
						<th className={headerCellClass} scope="col">
							{t(`orphans.keyColumn.${kind}`)}
						</th>
						<th className={headerCellClass} scope="col">
							{t('orphans.entryColumn')}
						</th>
						<th className={headerCellClass} scope="col">
							{t('orphans.createdColumn')}
						</th>
						<th className={headerCellClass} scope="col">
							{t('orphans.orphanedColumn')}
						</th>
						<th className={headerCellClass} scope="col">
							{t('orphans.deletesOnColumn')}
						</th>
						<th className={headerCellClass} scope="col">
							{t('orphans.actionsColumn')}
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td className="px-5 py-6" colSpan={6}>
								<EmptyState>{t('orphans.empty')}</EmptyState>
							</td>
						</tr>
					) : (
						rows.map((row) => (
							<OrphanTableRow key={refKey(row.ref)} onDelete={onDelete} row={row} />
						))
					)}
				</tbody>
			</table>
		</div>
	);
}

/** The page as shown, and how it was reached. */
type ListState = Readonly<{ page: OrphanPage; pagedBy: PageDirection | null }>;

/**
 * The orphaned entries of a kind with „Alle angezeigten löschen“, the table and the page change.
 * The page is the component's state and goes to the server by POST (`loadOrphans`). After a
 * deletion the page loads anew (an emptied last page goes back one), the result is announced and
 * `onDeleted` moves the focus.
 *
 * @param props The props.
 * @param props.announce Announces results in the page's live region.
 * @param props.initial The first page.
 * @param props.kind The kind.
 * @param props.onDeleted Called after a deletion, once the page shows the new state.
 * @returns The list.
 */
export function OrphanList({
	announce,
	initial,
	kind,
	onDeleted,
}: Readonly<{
	announce: Announce;
	initial: OrphanPage;
	kind: ContactKind;
	onDeleted: () => void;
}>): ReactNode {
	const t = useT();
	const load = useServerFn(loadOrphans);
	const remove = useServerFn(submitOrphanDeletion);
	const [isPending, startPending] = useTransition();
	const [state, setState] = useState<ListState>({ page: initial, pagedBy: null });
	const current = state.page.page;
	const fetchPage = useCallback(
		async (page: number) => settle(load({ data: { kind, page } })),
		[kind, load],
	);
	const onPage = useCallback(
		(direction: PageDirection) => {
			startPending(async () => {
				const result = await fetchPage(current + PAGE_STEP[direction]);
				if (result === undefined) return;
				if (result === FAILED || result === null) {
					announce(t('auth.requestFailed'), 'alert');
					return;
				}
				setState({ page: result, pagedBy: direction });
				const pages = orphanPageCount(result.total);
				announce(t('contacts.pageShown', { page: result.page, pages }), 'status');
			});
		},
		[announce, current, fetchPage, t],
	);
	const onDelete = useCallback(
		async (refs: readonly OrphanRef[]): Promise<void> => {
			const result = await settle(remove({ data: { kind, refs: [...refs] } }));
			if (result === undefined) return;
			if (result === FAILED) {
				announce(t('auth.requestFailed'), 'alert');
				return;
			}
			let page = await fetchPage(current);
			if (page !== undefined && page !== FAILED && page?.rows.length === 0) {
				// The last page emptied: the one before it is the last now.
				const last = orphanPageCount(page.total);
				if (last < page.page) page = await fetchPage(last);
			}
			if (page === undefined) return;
			if (page === FAILED || page === null) {
				// The delete went through; say so with the reload error.
				announce(
					`${deletedMessage(t, result.deleted, refs.length)} ${t('auth.requestFailed')}`,
					'alert',
				);
			} else {
				setState({ page, pagedBy: null });
				announce(deletedMessage(t, result.deleted, refs.length), 'status');
				onDeleted();
			}
		},
		[announce, current, fetchPage, kind, onDeleted, remove, t],
	);
	const { rows, total } = state.page;
	const deleteShown = useCallback(
		async () => onDelete(rows.map((row) => row.ref)),
		[onDelete, rows],
	);
	return (
		<Card as="div">
			{rows.length > 0 ? (
				<div className="flex justify-end border-b border-line px-5 py-3">
					<DeleteOrphansDialog
						label={t('orphans.deleteAll')}
						onConfirm={deleteShown}
						text={
							rows.length === 1
								? t('orphans.deleteAllTextOne')
								: t('orphans.deleteAllText', { count: rows.length })
						}
						title={t('orphans.deleteAllTitle')}
					/>
				</div>
			) : null}
			<OrphanTable kind={kind} onDelete={onDelete} rows={rows} />
			<ContactPager
				isPending={isPending}
				onPage={onPage}
				page={current}
				pagedBy={state.pagedBy}
				pages={orphanPageCount(total)}
			/>
		</Card>
	);
}
