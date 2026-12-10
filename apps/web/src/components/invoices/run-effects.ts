/*
 * What the invoice flow does by itself once its invoices change: it reads the file of each new
 * invoice in the browser and asks the server for the partners the file's buyer matches (Design
 * 8.2, 8.3), and it asks which numbers of the run a wave of the occasion sent before (8.4). Each
 * answer goes into the run only while the invoice still waits for it. A check of the numbers that
 * failed is said and marks the invoices of those numbers as unchecked until a check succeeds.
 */
import { useServerFn } from '@tanstack/react-start';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { useDebouncedValue } from '@/components/use-debounced-value';
import type { CheckNumbersResult, SuggestPartnersResult } from '@/functions/invoices';
import { checkInvoiceNumbers, suggestInvoicePartners } from '@/functions/invoices';
import { useT } from '@/i18n/use-t';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType } from '@/server/invoices/limits';

import type { Buyer, InvoiceDraft, InvoiceRun } from './invoice-draft';
import {
	applyReading,
	buyerOf,
	numbersOf,
	sourceOf,
	updateDraft,
	withSent,
	withUncheckedNumbers,
} from './invoice-draft';
import { readDroppedFile } from './read-dropped-file';

/** How long the check of the numbers waits after the last key. */
const NUMBERS_DELAY_MS = 500;
/** How long a check of the numbers may take before it counts as failed, in milliseconds. */
const NUMBERS_TIMEOUT_MS = 20_000;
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

/** What the check of the numbers needs. */
interface NumbersDeps {
	readonly announce: Announce;
	readonly change: ChangeRun;
	readonly check: (
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the server function's validator gives the list as a mutable array
		request: Readonly<{ data: Readonly<{ numbers: string[]; occasionId: string }> }>,
	) => Promise<CheckNumbersResult>;
	/** The text that says a failed check. */
	readonly failed: string;
	readonly occasionId: string;
	readonly onFailure: OnFailure;
}

/**
 * The run with other invoices; the same run when none of them changed.
 *
 * @param run The run.
 * @param drafts Its invoices after a change.
 * @returns The run.
 */
function withDrafts(run: InvoiceRun, drafts: readonly InvoiceDraft[]): InvoiceRun {
	return drafts.every((draft, index) => draft === run.drafts[index]) ? run : { ...run, drafts };
}

/**
 * Takes the answer of a check of the numbers into the run.
 *
 * @param deps The run and the occasion.
 * @param numbers The numbers the check asked about.
 * @param result What the call gave; null when no number was asked.
 */
function takeNumbersAnswer(
	deps: NumbersDeps,
	numbers: readonly string[],
	result: Exclude<Awaited<ReturnType<NumbersDeps['check']>>, undefined> | typeof FAILED | null,
): void {
	if (result === FAILED) {
		deps.announce(deps.failed, 'alert');
		const unchecked = new Set(numbers);
		deps.change((run) => withDrafts(run, withUncheckedNumbers(run.drafts, unchecked)));
	} else if (result === null || result.ok) {
		const sent = new Map((result?.sent ?? []).map(({ at, number }) => [number, at]));
		const asked = new Set(numbers);
		deps.change((run) => withDrafts(run, withSent(run.drafts, sent, asked)));
	} else deps.onFailure(result.failure);
}

/**
 * Waits for a call, but only so long.
 *
 * @param call The call.
 * @param ms How long to wait.
 * @returns What `settle` gives for the call, or `FAILED` when it did not settle within `ms`. The
 *   timer is cleared when the call settles first, and a later answer is ignored.
 */
async function settleWithin<T>(
	call: Promise<T>,
	ms: number,
): Promise<Awaited<ReturnType<typeof settle<T>>>> {
	// oxlint-disable-next-line init-declarations -- set by the executor below, which runs at once
	let timer: ReturnType<typeof setTimeout> | undefined;
	// oxlint-disable-next-line promise/avoid-new -- `Promise.withResolvers` is missing in Safari before 17.4
	const timeout = new Promise<typeof FAILED>((resolve) => {
		timer = setTimeout(() => {
			resolve(FAILED);
		}, ms);
	});
	try {
		return await Promise.race([settle(call), timeout]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Asks which numbers a wave of the occasion sent before and marks the invoices with them (Design
 * 8.4). A failed call, or one without an answer for `NUMBERS_TIMEOUT_MS`, is said, and the invoices
 * of those numbers say that the check failed until one succeeds. Never rejects.
 *
 * @param deps The run and the occasion.
 * @param numbers The numbers to ask about; none: no call, and every mark of the run goes.
 * @param isCurrent Whether the answer still counts (the check was not asked for again meanwhile).
 * @returns Whether the check was answered, also with a failure; false for an answer that no longer
 *   counts and after a redirect.
 */
async function checkNumbers(
	deps: NumbersDeps,
	numbers: readonly string[],
	isCurrent: () => boolean,
): Promise<boolean> {
	const data = { numbers: [...numbers], occasionId: deps.occasionId };
	const result =
		numbers.length === 0 ? null : await settleWithin(deps.check({ data }), NUMBERS_TIMEOUT_MS);
	if (!isCurrent() || result === undefined) return false;
	takeNumbersAnswer(deps, numbers, result);
	return true;
}

/** What `useSentNumbers` gives the flow. */
interface SentNumbers {
	/** Whether the numbers of the run are still being checked (a pause in typing or a check). */
	readonly checking: boolean;
	/** Checks again while an invoice's number is unchecked. */
	readonly retry: () => void;
}

/**
 * Counts the checks asked for again; each one runs the check anew.
 *
 * @param drafts The invoices of the run.
 * @returns The count and a function that asks again while an invoice's number is unchecked.
 */
function useRetries(drafts: readonly InvoiceDraft[]): [number, () => void] {
	const [attempt, setAttempt] = useState(0);
	const unchecked = drafts.some((draft) => draft.numberUnchecked);
	const retry = useCallback(() => {
		if (unchecked) setAttempt((previous) => previous + 1);
	}, [unchecked]);
	return [attempt, retry];
}

/**
 * Marks the invoices whose number a wave of the occasion sent before, after a pause in typing.
 *
 * @param drafts The invoices of the run.
 * @param options What the check needs.
 * @param options.announce Announces a failed check.
 * @param options.change Changes the run.
 * @param options.occasionId The occasion.
 * @param options.onFailure Called with a failure of the flow.
 * @returns Whether the numbers are being checked, and a function that checks again while an
 *   invoice's number is unchecked.
 */
function useSentNumbers(
	drafts: readonly InvoiceDraft[],
	options: Readonly<Omit<NumbersDeps, 'check' | 'failed'>>,
): SentNumbers {
	const t = useT();
	const check = useServerFn(checkInvoiceNumbers);
	const { announce, change, occasionId, onFailure } = options;
	const [attempt, retry] = useRetries(drafts);
	// The numbers and the attempt of the check that answered last.
	const [answered, setAnswered] = useState<string | null>(null);
	const numbers = useMemo(() => numbersOf(drafts).join(NUMBER_SEPARATOR), [drafts]);
	const asked = useDebouncedValue(numbers, NUMBERS_DELAY_MS);
	const deps = useMemo(
		(): NumbersDeps => ({
			announce,
			change,
			check,
			failed: t('invoices.numbersCheckFailed'),
			occasionId,
			onFailure,
		}),
		[announce, change, check, occasionId, onFailure, t],
	);
	useEffect(() => {
		let current = true;
		const list = asked === '' ? [] : asked.split(NUMBER_SEPARATOR);
		const run = async (): Promise<void> => {
			if (await checkNumbers(deps, list, () => current)) setAnswered(`${attempt}:${asked}`);
		};
		// oxlint-disable-next-line no-void -- `run` never rejects: `checkNumbers` settles a failed call
		void run();
		return () => {
			current = false;
		};
	}, [asked, attempt, deps]);
	return { checking: answered !== `${attempt}:${numbers}`, retry };
}

export {
	checkNumbers,
	NUMBERS_TIMEOUT_MS,
	readDraft,
	suggestFor,
	takeReading,
	useFileReadings,
	useSentNumbers,
};
export type { ChangeRun, NumbersDeps, ReadingDeps, SentNumbers };
