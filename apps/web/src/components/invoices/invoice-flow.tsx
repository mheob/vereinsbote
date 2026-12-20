import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useId, useMemo, useRef, useState } from 'react';

import type { Announce } from '@/components/announcements';
import type { ConfirmedWave } from '@/components/sending/confirm-call';
import { waveFailureMessage } from '@/components/sending/send-messages';
import { useDebouncedValue } from '@/components/use-debounced-value';
import type { InvoiceFlowPage } from '@/functions/invoices';
import { useT } from '@/i18n/use-t';

import { ConfirmInvoicesDialog } from './confirm-invoices-dialog';
import type { Removal } from './file-drop';
import { FileDrop, OldFilesNotice, RemoveFiles } from './file-drop';
import { InvoiceCard } from './invoice-card';
import type {
	DraftBlock,
	DraftWarning,
	DroppedFile,
	InvoiceDraft,
	InvoiceRun,
} from './invoice-draft';
import {
	admitsFile,
	assignableFiles,
	assignFile,
	blocksOf,
	confirmationOf,
	EMPTY_RUN,
	focusAfterRemoval,
	partnerCount,
	requiredOf,
	updateDraft,
	warningsOf,
	withoutFiles,
	withUploadedFile,
} from './invoice-draft';
import { refusalMessage, valueNames } from './invoice-messages';
import { InvoicePreview } from './invoice-preview';
import { earlierRunFileCount } from './old-files';
import type { ChangeRun } from './run-effects';
import { useFileReadings, useSentNumbers } from './run-effects';

/** How long the live region waits before it reads the counts again. */
const SUMMARY_DELAY_MS = 1000;

/** A failure of the flow, of its own functions or of the test mail. */
type FlowFailure = Parameters<typeof waveFailureMessage>[0];

const NO_BLOCKS: readonly DraftBlock[] = [];
const NO_FILES: readonly DroppedFile[] = [];
const NO_WARNINGS: readonly DraftWarning[] = [];

/**
 * Where the focus goes when the control that had it is gone: an invoice's heading by its key, or
 * „Dateien auswählen“ (null); `request` counts the moves, 0: none yet.
 */
type FocusMove = Readonly<{ key: string | null; request: number }>;

/**
 * The run of the flow: its state for the page, a function that changes it at once and one that
 * gives it as it is now. Every change goes through that function, so an upload, a reading and a
 * typed value that come one after the other each see the run the one before left.
 *
 * @returns The run, the function that changes it and the one that gives it.
 */
function useRun(): readonly [InvoiceRun, ChangeRun, () => InvoiceRun] {
	const [run, setRun] = useState<InvoiceRun>(EMPTY_RUN);
	const current = useRef(run);
	const change = useCallback<ChangeRun>((update) => {
		const next = update(current.current);
		if (next === current.current) return;
		current.current = next;
		setRun(next);
	}, []);
	const now = useCallback(() => current.current, []);
	return [run, change, now] as const;
}

/**
 * The invoice flow of an occasion (Design 8), one screen: the drop zone, one section per invoice,
 * the preview with the test mail, „… bestätigen“ with its dialog and „Alles verwerfen“. A live
 * region reads the counts after a pause. A template that cannot go out shows its problem only. The
 * flow's key comes from the page and is kept from its first load (ruling R19). When a removal or
 * an assignment takes away the control that had the focus, the focus moves to the next invoice's
 * heading, else to the file chooser.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.onConfirmed Called with the wave the confirmation made.
 * @param props.page What the page loaded.
 * @returns The flow.
 */
export function InvoiceFlow({
	announce,
	onConfirmed,
	page,
}: Readonly<{
	announce: Announce;
	onConfirmed: (wave: ConfirmedWave) => void;
	page: InvoiceFlowPage;
}>): ReactNode {
	const t = useT();
	const router = useRouter();
	const headingId = useId();
	const { documentType, id: occasionId } = page.occasion;
	// oxlint-disable-next-line react/hook-use-state -- kept from the first render, never set
	const [requestId] = useState(() => page.requestId);
	const [run, change, runNow] = useRun();
	// The bytes of the run's files, to read them; never sent again. One map for the page's life.
	// oxlint-disable-next-line react/hook-use-state -- kept from the first render, never set
	const [bytes] = useState(() => new Map<string, Uint8Array>());
	const onFailure = useCallback(
		(failure: FlowFailure) => {
			announce(t(waveFailureMessage(failure)), 'alert');
			// The occasion or its files changed: the page loads them anew; the run stays.
			if (failure === 'attachmentsGone' || failure === 'changed') {
				startTransition(async () => router.invalidate());
			}
		},
		[announce, router, t],
	);
	useFileReadings(run.drafts, {
		announce,
		bytes,
		change,
		documentType,
		occasionId,
		onFailure,
	});
	const { checking: numbersChecking, retry: retryNumbers } = useSentNumbers(run.drafts, {
		announce,
		change,
		occasionId,
		onFailure,
	});
	// The files removed here: the page still lists them as free until it loads anew.
	const [removedIds, setRemovedIds] = useState<readonly string[]>([]);
	const [focus, setFocus] = useState<FocusMove>({ key: null, request: 0 });
	const moveFocus = useCallback((key: string | null) => {
		setFocus((previous) => ({ key, request: previous.request + 1 }));
	}, []);
	const admits = useCallback(
		(file: Omit<DroppedFile, 'id'>) => admitsFile(runNow(), file),
		[runNow],
	);
	const uploaded = useCallback(
		(file: DroppedFile, data: Uint8Array) => {
			bytes.set(file.id, data);
			change((current) => withUploadedFile(current, file));
		},
		[bytes, change],
	);
	// Takes the removed files out of the run and says so: one invoice (its key) or all (null).
	const removed = useCallback(
		({ refusal, removed: ids }: Removal, key: string | null) => {
			for (const id of ids) bytes.delete(id);
			setRemovedIds((previous) => [...previous, ...ids]);
			const before = runNow().drafts;
			change((current) => withoutFiles(current, ids));
			const after = runNow().drafts;
			const done =
				key === null
					? t('invoices.discarded')
					: t(`invoices.removed.${documentType}`, { count: after.length });
			announce(refusal ?? done, refusal === null ? 'status' : 'alert');
			// The pressed button goes with its invoice, „Alles verwerfen“ with the last invoice.
			if (key === null ? after.length === 0 : !after.some((draft) => draft.key === key)) {
				moveFocus(key === null ? null : focusAfterRemoval(before, after, key));
			}
		},
		[announce, bytes, change, documentType, moveFocus, runNow, t],
	);
	const discarded = useCallback(
		(removal: Removal) => {
			removed(removal, null);
		},
		[removed],
	);
	const oldDiscarded = useCallback(() => {
		moveFocus(null);
	}, [moveFocus]);
	const update = useCallback(
		(key: string, changeDraft: (draft: InvoiceDraft) => InvoiceDraft) => {
			change((current) => updateDraft(current, key, changeDraft));
		},
		[change],
	);
	const assign = useCallback(
		(key: string, fileId: string) => {
			change((current) => ({ ...current, drafts: assignFile(current.drafts, key, fileId) }));
			// The choice goes once the invoice has both files.
			moveFocus(key);
		},
		[change, moveFocus],
	);
	const names = useCallback(
		(keys: readonly string[]) => valueNames(keys, page.placeholders, t),
		[page.placeholders, t],
	);
	const context = useMemo(
		() => ({ documentType, requiredKeys: page.requiredKeys }),
		[documentType, page.requiredKeys],
	);
	const required = useMemo(() => requiredOf(page.requiredKeys), [page.requiredKeys]);
	const { drafts, files } = run;
	const blocks = useMemo(
		() => drafts.map((_, index) => blocksOf(drafts, index, context)),
		[context, drafts],
	);
	const warnings = useMemo(() => drafts.map((draft) => warningsOf(draft)), [drafts]);
	const assignable = useMemo(
		() => drafts.map((draft) => assignableFiles(drafts, draft.key)),
		[drafts],
	);
	const input = useMemo(() => {
		const invoices = confirmationOf(drafts, context);
		return invoices === null ? null : { invoices, occasionId, requestId };
	}, [context, drafts, occasionId, requestId]);
	const discardAsk = useMemo(
		() => ({
			cancel: t('invoices.discardAllCancel'),
			text: t(files.length === 1 ? 'invoices.discardAllTextOne' : 'invoices.discardAllText', {
				count: files.length,
			}),
			title: t('invoices.discardAllTitle'),
		}),
		[files.length, t],
	);
	const fileIds = useMemo(() => files.map(({ id }) => id), [files]);
	const ready = blocks.filter((found) => found.length === 0).length;
	const warned = warnings.reduce((sum, found) => sum + found.length, 0);
	const summary =
		drafts.length === 0
			? ''
			: t(`invoices.summary.${documentType}`, { count: drafts.length, ready, warnings: warned });
	const spoken = useDebouncedValue(summary, SUMMARY_DELAY_MS);
	if (page.problem !== null) {
		const problem = refusalMessage(
			{ problem: page.problem, reason: 'template' },
			documentType,
			names,
		);
		return <p className="max-w-2xl font-semibold text-danger">{t(problem.key, problem.params)}</p>;
	}
	return (
		<div className="flex flex-col gap-8">
			<OldFilesNotice
				announce={announce}
				count={earlierRunFileCount(page.ownFreeFileIds, [...fileIds, ...removedIds])}
				keep={fileIds}
				occasionId={occasionId}
				onDiscarded={oldDiscarded}
				onFailure={onFailure}
			/>
			<FileDrop
				admits={admits}
				announce={announce}
				documentType={documentType}
				focusRequest={focus.key === null ? focus.request : 0}
				occasionId={occasionId}
				onUploaded={uploaded}
			/>
			<section aria-labelledby={headingId} className="flex flex-col gap-6">
				<h2 className="text-lg font-semibold" id={headingId}>
					{t(`invoices.listHeading.${documentType}`)}
				</h2>
				<output aria-live="polite" className="block">
					{spoken}
				</output>
				{drafts.length === 0 ? <p>{t(`invoices.empty.${documentType}`)}</p> : null}
				{drafts.map((draft, index) => (
					<InvoiceCard
						announce={announce}
						assignable={assignable[index] ?? NO_FILES}
						blocks={blocks[index] ?? NO_BLOCKS}
						documentType={documentType}
						draft={draft}
						focusRequest={focus.key === draft.key ? focus.request : 0}
						index={index}
						key={draft.key}
						mayCreatePartner={page.mayCreatePartner}
						names={names}
						occasionId={occasionId}
						onAssign={assign}
						onFailure={onFailure}
						onRemoved={removed}
						onUpdate={update}
						required={required}
						warnings={warnings[index] ?? NO_WARNINGS}
					/>
				))}
			</section>
			{drafts.length === 0 ? null : (
				<>
					<InvoicePreview announce={announce} drafts={drafts} onFailure={onFailure} page={page} />
					<div className="flex flex-wrap items-start gap-2">
						<ConfirmInvoicesDialog
							checking={numbersChecking}
							documentType={documentType}
							drafts={drafts}
							input={input}
							names={names}
							onConfirmed={onConfirmed}
							onFailure={onFailure}
							onOpen={retryNumbers}
							partners={partnerCount(drafts)}
							warnings={warnings}
						/>
						<RemoveFiles confirmation={discardAsk} files={files} onRemoved={discarded}>
							{t('invoices.discardAll')}
						</RemoveFiles>
					</div>
				</>
			)}
		</div>
	);
}
