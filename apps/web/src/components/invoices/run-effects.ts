/*
 * What the invoice flow does by itself once its invoices change: it reads the file of each new
 * invoice in the browser and asks the server for the partners the file's buyer matches (Design
 * 8.2, 8.3), and it asks which numbers of the run a wave of the occasion sent before (8.4). Each
 * answer goes into the run only while the invoice still waits for it.
 */
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useMemo, useRef } from 'react';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { useDebouncedValue } from '@/components/use-debounced-value';
import type { SuggestPartnersResult } from '@/functions/invoices';
import { checkInvoiceNumbers, suggestInvoicePartners } from '@/functions/invoices';
import { useT } from '@/i18n/use-t';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType } from '@/server/invoices/limits';

import type { Buyer, InvoiceDraft, InvoiceRun } from './invoice-draft';
import { applyReading, buyerOf, numbersOf, sourceOf, updateDraft, withSent } from './invoice-draft';
import { readDroppedFile } from './read-dropped-file';

/** How long the check of the numbers waits after the last key. */
const NUMBERS_DELAY_MS = 500;
/** Separates the numbers of the run in the debounced key; no number holds a line break. */
const NUMBER_SEPARATOR = '\n';

/**
 * Changes the run. The update runs at once, before the call returns, on the run as it is now (not
 * as the last render saw it).
 */
type ChangeRun = (update: (run: InvoiceRun) => InvoiceRun) => void;

/** A failure of the flow: the occasion is gone or changed. */
type OnFailure = (failure: InvoiceFlowFailure['failure']) => void;

/** What reading a file and suggesting its partners need. */
interface ReadingDeps {
	readonly announce: Announce;
	readonly bytes: ReadonlyMap<string, Uint8Array>;
	readonly change: ChangeRun;
	readonly documentType: DocumentType;
	readonly failed: string;
	readonly onFailure: OnFailure;
	readonly suggest: (
		request: Readonly<{ data: Readonly<{ buyer: Omit<Buyer, 'name'>; occasionId: string }> }>,
	) => Promise<SuggestPartnersResult>;
	readonly occasionId: string;
}

/**
 * Takes a reading into its invoice, while the invoice still waits for the reading of that file.
 *
 * @param deps The run and the occasion.
 * @param target The invoice and the file that was read.
 * @param target.key The invoice.
 * @param target.sourceId The file.
 * @param reading What reading it gave.
 * @returns The invoice with the reading, or null when it no longer waits for it.
 */
function takeReading(
	deps: ReadingDeps,
	{ key, sourceId }: Readonly<{ key: string; sourceId: string }>,
	reading: Awaited<ReturnType<typeof readDroppedFile>>,
): InvoiceDraft | null {
	let read: InvoiceDraft | null = null;
	deps.change((run) =>
		updateDraft(run, key, (current) => {
			if (current.reading !== 'pending' || sourceOf(current.files) !== sourceId) return current;
			read = applyReading(current, reading, deps.documentType);
			return read;
		}),
	);
	return read;
}

/**
 * Asks for the partners the buyer of a read file matches and puts them on the invoice.
 *
 * @param deps The run and the occasion.
 * @param key The invoice.
 * @param buyer The buyer of its file.
 */
async function suggestFor(deps: ReadingDeps, key: string, buyer: Buyer): Promise<void> {
	if (buyer.id === null && buyer.email === null) return;
	const data = { buyer: { email: buyer.email, id: buyer.id }, occasionId: deps.occasionId };
	const result = await settle(deps.suggest({ data }));
	if (result === undefined) return;
	if (result === FAILED) deps.announce(deps.failed, 'alert');
	else if (result.ok) {
		const { suggestions } = result;
		deps.change((run) => updateDraft(run, key, (current) => ({ ...current, suggestions })));
	} else deps.onFailure(result.failure);
}

/**
 * Reads the file of an invoice and suggests its partner. Never rejects.
 *
 * @param deps The run and the occasion.
 * @param draft The invoice as it was when its reading began.
 * @param sourceId The file to read: its XML, else its PDF.
 */
async function readDraft(deps: ReadingDeps, draft: InvoiceDraft, sourceId: string): Promise<void> {
	const file = draft.files.xml?.id === sourceId ? draft.files.xml : draft.files.pdf;
	const bytes = deps.bytes.get(sourceId);
	const reading =
		file === null || bytes === undefined
			? ({ ok: false, reason: 'unreadable' } as const)
			: await readDroppedFile(bytes, file.type);
	const read = takeReading(deps, { key: draft.key, sourceId }, reading);
	const buyer = read?.partner === null ? buyerOf(read) : null;
	if (buyer !== null) await suggestFor(deps, draft.key, buyer);
}

/**
 * Reads the file of every invoice that waits for its reading, once per invoice and file.
 *
 * @param drafts The invoices of the run.
 * @param deps The run and the occasion; a stable object.
 */
function useReadingsOf(drafts: readonly InvoiceDraft[], deps: ReadingDeps): void {
	// The readings on their way, as `<invoice>:<file>`: a render during one starts none again.
	const reading = useRef(new Set<string>());
	useEffect(() => {
		const pending = drafts.filter((draft) => draft.reading === 'pending');
		for (const draft of pending) {
			const sourceId = sourceOf(draft.files);
			const id = `${draft.key}:${sourceId ?? ''}`;
			if (sourceId !== undefined && !reading.current.has(id)) {
				reading.current.add(id);
				const run = async (): Promise<void> => {
					await readDraft(deps, draft, sourceId);
					reading.current.delete(id);
				};
				// oxlint-disable-next-line no-void -- `readDraft` never rejects
				void run();
			}
		}
	}, [deps, drafts]);
}

/**
 * Reads new files and suggests their partners.
 *
 * @param drafts The invoices of the run.
 * @param options What reading needs.
 * @param options.announce Announces a failed suggestion.
 * @param options.bytes The bytes of the run's files, by id.
 * @param options.change Changes the run.
 * @param options.documentType The occasion's document type.
 * @param options.occasionId The occasion.
 * @param options.onFailure Called with a failure of the flow.
 */
function useFileReadings(
	drafts: readonly InvoiceDraft[],
	options: Readonly<Omit<ReadingDeps, 'failed' | 'suggest'>>,
): void {
	const t = useT();
	const suggest = useServerFn(suggestInvoicePartners);
	const { announce, bytes, change, documentType, occasionId, onFailure } = options;
	const deps = useMemo(
		(): ReadingDeps => ({
			announce,
			bytes,
			change,
			documentType,
			failed: t('auth.requestFailed'),
			occasionId,
			onFailure,
			suggest,
		}),
		[announce, bytes, change, documentType, occasionId, onFailure, suggest, t],
	);
	useReadingsOf(drafts, deps);
}

/**
 * Marks the invoices whose number a wave of the occasion sent before, after a pause in typing.
 *
 * @param drafts The invoices of the run.
 * @param options What the check needs.
 * @param options.change Changes the run.
 * @param options.occasionId The occasion.
 * @param options.onFailure Called with a failure of the flow; a failed call leaves the marks.
 */
function useSentNumbers(
	drafts: readonly InvoiceDraft[],
	{
		change,
		occasionId,
		onFailure,
	}: Readonly<{ change: ChangeRun; occasionId: string; onFailure: OnFailure }>,
): void {
	const check = useServerFn(checkInvoiceNumbers);
	const numbers = useMemo(() => numbersOf(drafts).join(NUMBER_SEPARATOR), [drafts]);
	const asked = useDebouncedValue(numbers, NUMBERS_DELAY_MS);
	useEffect(() => {
		let current = true;
		async function run(): Promise<void> {
			const list = asked === '' ? [] : asked.split(NUMBER_SEPARATOR);
			const result =
				list.length === 0 ? null : await settle(check({ data: { numbers: list, occasionId } }));
			if (!current || result === undefined || result === FAILED) return;
			if (result !== null && !result.ok) {
				onFailure(result.failure);
				return;
			}
			const sent = new Map((result?.sent ?? []).map(({ at, number }) => [number, at]));
			change((previous) => {
				const marked = withSent(previous.drafts, sent);
				return marked.every((draft, index) => draft === previous.drafts[index])
					? previous
					: { ...previous, drafts: marked };
			});
		}
		// oxlint-disable-next-line no-void -- `run` never rejects: `settle` catches a failed call
		void run();
		return () => {
			current = false;
		};
	}, [asked, change, check, occasionId, onFailure]);
}

export { useFileReadings, useSentNumbers };
export type { ChangeRun };
