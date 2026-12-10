/* oxlint-disable typescript/no-unsafe-type-assertion -- a redirect resolves a server function with undefined, which its type does not say */
import type { useServerFn } from '@tanstack/react-start';
import type { Mock } from 'vite-plus/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Announce } from '@/components/announcements';
import { renderHook } from '@/components/hook-harness';
import type { CheckNumbersResult, SuggestPartnersResult } from '@/functions/invoices';
import { checkInvoiceNumbers } from '@/functions/invoices';
import type { PartnerSuggestion } from '@/server/invoices/suggest';

import type { DroppedFile, InvoiceDraft, InvoiceRun } from './invoice-draft';
import { applyReading, EMPTY_RUN, withUploadedFile } from './invoice-draft';
import { readDroppedFile } from './read-dropped-file';
import type { FileReading } from './read/read-invoice-file';
import type { ChangeRun, NumbersDeps, ReadingDeps } from './run-effects';
import {
	checkNumbers,
	NUMBERS_TIMEOUT_MS,
	readDraft,
	suggestFor,
	takeReading,
	useSentNumbers,
} from './run-effects';

vi.mock(import('./read-dropped-file'), async (importOriginal) => ({
	...(await importOriginal()),
	readDroppedFile: vi.fn<typeof readDroppedFile>(),
}));

/**
 * A stable `t`, as the real hook gives one per language.
 *
 * @param key The text's key.
 * @returns The key.
 */
const translate = (key: string): string => key;

vi.mock(import('react'), async (importOriginal) => {
	const harness = await import('@/components/hook-harness');
	return {
		...(await importOriginal()),
		useCallback: harness.useCallback,
		useEffect: harness.useEffect,
		useMemo: harness.useMemo,
		useState: harness.useState,
	};
});
vi.mock(import('@tanstack/react-start'), async (importOriginal) => ({
	...(await importOriginal()),
	useServerFn: ((fn: unknown) => fn) as typeof useServerFn,
}));
vi.mock(import('@/functions/invoices'), async (importOriginal) => ({
	...(await importOriginal()),
	checkInvoiceNumbers: vi.fn<typeof checkInvoiceNumbers>(),
}));
vi.mock(import('@/i18n/use-t'), async (importOriginal) => ({
	...(await importOriginal()),
	useT: () => translate,
}));

const readMock = vi.mocked(readDroppedFile);

const PDF: DroppedFile = { id: 'a.pdf', name: 'a.pdf', type: 'application/pdf' };
const XML: DroppedFile = { id: 'a.xml', name: 'a.xml', type: 'application/xml' };
const XML_BYTES = new TextEncoder().encode('<Invoice/>');
const OCCASION_ID = 'occasion-1';

const READ: FileReading = {
	invoice: {
		buyerEmail: 'buchhaltung@firma.example',
		buyerId: 'K-1',
		buyerName: 'Firma Beispiel',
		currency: 'EUR',
		date: '2027-03-12',
		dueDate: '2027-03-26',
		number: 'RE-1',
		payable: '1234.56',
		root: 'ublInvoice',
		typeCode: '380',
	},
	ok: true,
	source: 'xml',
};

const SUGGESTION: PartnerSuggestion = {
	address: 'buchhaltung@firma.example',
	block: null,
	contactId: '7d1c2f4e-5a6b-4c8d-9e0f-1a2b3c4d5e6f',
	customerNumber: 'K-1',
	displayName: 'Firma Beispiel',
	email: 'buchhaltung@firma.example',
	invoiceEmail: null,
	matchedBy: 'customerNumber',
};

/**
 * A run with one invoice of a PDF and an XML file, not read yet.
 *
 * @returns The run.
 */
function pendingRun(): InvoiceRun {
	return withUploadedFile(withUploadedFile(EMPTY_RUN, PDF), XML);
}

/**
 * The first invoice of a run.
 *
 * @param run The run.
 * @returns The invoice.
 * @throws {Error} When there is none.
 */
function firstOf(run: InvoiceRun): InvoiceDraft {
	const [draft] = run.drafts;
	if (draft === undefined) throw new Error('No invoice.');
	return draft;
}

/**
 * A run with one read invoice, number RE-1.
 *
 * @param changes What differs on the invoice.
 * @returns The run.
 */
function readRun(changes: Partial<InvoiceDraft> = {}): InvoiceRun {
	const run = pendingRun();
	return { ...run, drafts: [{ ...applyReading(firstOf(run), READ, 'invoice'), ...changes }] };
}

/**
 * The run as the flow keeps it: every change applies at once.
 *
 * @param run The run at first.
 * @returns The function that changes it and the one that gives it.
 */
function store(run: InvoiceRun): { change: ChangeRun; now: () => InvoiceRun } {
	let current = run;
	return {
		change: (update) => {
			current = update(current);
		},
		now: () => current,
	};
}

/** The deps of a test, the run as it is now and the stand-ins of the callbacks. */
interface TestDeps<Deps> {
	readonly announce: Mock<Announce>;
	readonly deps: Deps;
	readonly now: () => InvoiceRun;
	readonly onFailure: Mock<(failure: 'changed' | 'gone') => void>;
}

/**
 * What reading needs, with stand-ins.
 *
 * @param run The run at first.
 * @param suggest The suggestion's server function.
 * @returns The deps, the run as it is now and the stand-ins.
 */
function readingDeps(run: InvoiceRun, suggest: ReadingDeps['suggest']): TestDeps<ReadingDeps> {
	const { change, now } = store(run);
	const announce = vi.fn<Announce>();
	const onFailure = vi.fn<ReadingDeps['onFailure']>();
	const deps: ReadingDeps = {
		announce,
		bytes: new Map([[XML.id, XML_BYTES]]),
		change,
		documentType: 'invoice',
		failed: 'failed',
		occasionId: OCCASION_ID,
		onFailure,
		suggest,
	};
	return { announce, deps, now, onFailure };
}

/**
 * What the check of the numbers needs, with stand-ins.
 *
 * @param run The run at first.
 * @param check The check's server function.
 * @returns The deps, the run as it is now and the stand-ins.
 */
function numbersDeps(run: InvoiceRun, check: NumbersDeps['check']): TestDeps<NumbersDeps> {
	const { change, now } = store(run);
	const announce = vi.fn<Announce>();
	const onFailure = vi.fn<NumbersDeps['onFailure']>();
	const deps: NumbersDeps = {
		announce,
		change,
		check,
		failed: 'check failed',
		occasionId: OCCASION_ID,
		onFailure,
	};
	return { announce, deps, now, onFailure };
}

/**
 * A suggestion's server function that answers with the given result.
 *
 * @param result The answer.
 * @returns The stand-in.
 */
function suggestAnswering(result: SuggestPartnersResult): Mock<ReadingDeps['suggest']> {
	return vi.fn<ReadingDeps['suggest']>().mockResolvedValue(result);
}

/**
 * A check's server function that answers with the given result.
 *
 * @param result The answer.
 * @returns The stand-in.
 */
function checkAnswering(result: CheckNumbersResult): Mock<NumbersDeps['check']> {
	return vi.fn<NumbersDeps['check']>().mockResolvedValue(result);
}

describe(takeReading, () => {
	it('takes a reading while the invoice waits for that file', () => {
		const { deps, now } = readingDeps(
			pendingRun(),
			suggestAnswering({ ok: true, suggestions: [] }),
		);
		const read = takeReading(deps, { key: PDF.id, sourceId: XML.id }, READ);

		expect(read?.values.number).toBe('RE-1');
		expect(firstOf(now())).toBe(read);
	});

	it('drops a reading the invoice no longer waits for', () => {
		const run = pendingRun();
		const { deps, now } = readingDeps(run, suggestAnswering({ ok: true, suggestions: [] }));

		expect(takeReading(deps, { key: PDF.id, sourceId: PDF.id }, READ)).toBeNull();
		expect(takeReading(deps, { key: 'gone.pdf', sourceId: XML.id }, READ)).toBeNull();
		expect(now()).toBe(run);
	});
});

describe(readDraft, () => {
	beforeEach(() => {
		readMock.mockReset();
	});

	it('reads the file and puts the partners its buyer matches on the invoice', async () => {
		readMock.mockResolvedValue(READ);
		const suggest = suggestAnswering({ ok: true, suggestions: [SUGGESTION] });
		const { deps, now } = readingDeps(pendingRun(), suggest);
		await readDraft(deps, firstOf(now()), XML.id);

		expect(readMock).toHaveBeenCalledWith(XML_BYTES, 'application/xml');
		expect(suggest).toHaveBeenCalledWith({
			data: { buyer: { email: 'buchhaltung@firma.example', id: 'K-1' }, occasionId: OCCASION_ID },
		});
		expect(firstOf(now()).suggestions).toStrictEqual([SUGGESTION]);
	});

	it('says a file without its bytes is unreadable and asks for no partner', async () => {
		const suggest = suggestAnswering({ ok: true, suggestions: [] });
		const { deps, now } = readingDeps(pendingRun(), suggest);
		await readDraft({ ...deps, bytes: new Map() }, firstOf(now()), XML.id);

		expect(readMock).not.toHaveBeenCalled();
		expect(firstOf(now()).reading).toStrictEqual({ ok: false, reason: 'unreadable' });
		expect(suggest).not.toHaveBeenCalled();
	});
});

describe(suggestFor, () => {
	it('asks nothing for a buyer without customer number and e-mail', async () => {
		const suggest = suggestAnswering({ ok: true, suggestions: [] });
		const { deps } = readingDeps(readRun(), suggest);
		await suggestFor(deps, PDF.id, { email: null, id: null, name: 'Firma Beispiel' });

		expect(suggest).not.toHaveBeenCalled();
	});

	it('says a failed call and hands on a failure of the flow', async () => {
		const suggest = vi.fn<ReadingDeps['suggest']>();
		const { announce, deps, onFailure } = readingDeps(readRun(), suggest);
		const buyer = { email: null, id: 'K-1', name: null };
		suggest.mockRejectedValueOnce(new Error('offline'));
		await suggestFor(deps, PDF.id, buyer);

		expect(announce).toHaveBeenCalledWith('failed', 'alert');

		suggest.mockResolvedValueOnce({ failure: 'gone', ok: false });
		await suggestFor(deps, PDF.id, buyer);

		expect(onFailure).toHaveBeenCalledWith('gone');
	});

	it('changes nothing after a redirect', async () => {
		const run = readRun();
		const suggest = suggestAnswering(undefined as unknown as SuggestPartnersResult);
		const { announce, deps, now, onFailure } = readingDeps(run, suggest);
		await suggestFor(deps, PDF.id, { email: null, id: 'K-1', name: null });

		expect(now()).toBe(run);
		expect(announce).not.toHaveBeenCalled();
		expect(onFailure).not.toHaveBeenCalled();
	});
});

describe(checkNumbers, () => {
	const at = '2027-02-01T08:00:00.000Z';

	describe('with a call that does not answer', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('counts a check without an answer for 20 seconds as failed', async () => {
			const check = vi
				.fn<NumbersDeps['check']>()
				.mockReturnValue(Promise.withResolvers<CheckNumbersResult>().promise);
			const { announce, deps, now } = numbersDeps(readRun(), check);
			const done = checkNumbers(deps, ['RE-1'], () => true);
			await vi.advanceTimersByTimeAsync(NUMBERS_TIMEOUT_MS);

			await expect(done).resolves.toBe(true);
			expect(announce).toHaveBeenCalledWith('check failed', 'alert');
			expect(firstOf(now()).numberUnchecked).toBe(true);
		});

		it('waits for exactly NUMBERS_TIMEOUT_MS', async () => {
			const check = vi
				.fn<NumbersDeps['check']>()
				.mockReturnValue(Promise.withResolvers<CheckNumbersResult>().promise);
			const { announce, deps } = numbersDeps(readRun(), check);
			const done = checkNumbers(deps, ['RE-1'], () => true);
			await vi.advanceTimersByTimeAsync(NUMBERS_TIMEOUT_MS - 1);

			expect(announce).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(1);
			await done;

			expect(announce).toHaveBeenCalledWith('check failed', 'alert');
		});

		it('times out and never rejects without Promise.withResolvers', async () => {
			const check = vi
				.fn<NumbersDeps['check']>()
				.mockReturnValue(Promise.withResolvers<CheckNumbersResult>().promise);
			const descriptor = Object.getOwnPropertyDescriptor(Promise, 'withResolvers');
			Reflect.deleteProperty(Promise, 'withResolvers');
			try {
				const { announce, deps } = numbersDeps(readRun(), check);
				const done = checkNumbers(deps, ['RE-1'], () => true);
				await vi.advanceTimersByTimeAsync(NUMBERS_TIMEOUT_MS);

				await expect(done).resolves.toBe(true);
				expect(announce).toHaveBeenCalledWith('check failed', 'alert');
			} finally {
				Object.defineProperty(Promise, 'withResolvers', { ...descriptor });
			}
		});

		it('ignores an answer that comes after the timeout', async () => {
			const late = Promise.withResolvers<CheckNumbersResult>();
			const check = vi.fn<NumbersDeps['check']>().mockReturnValue(late.promise);
			const changes = vi.fn<ChangeRun>();
			const { deps } = numbersDeps(readRun(), check);
			const done = checkNumbers({ ...deps, change: changes }, ['RE-1'], () => true);
			await vi.advanceTimersByTimeAsync(NUMBERS_TIMEOUT_MS);
			await done;

			expect(changes).toHaveBeenCalledOnce();

			late.resolve({ ok: true, sent: [{ at, number: 'RE-1' }] });
			await vi.advanceTimersByTimeAsync(5000);

			expect(changes).toHaveBeenCalledOnce();
		});

		it('clears the timer when the answer comes first', async () => {
			const { deps } = numbersDeps(readRun(), checkAnswering({ ok: true, sent: [] }));
			await checkNumbers(deps, ['RE-1'], () => true);

			expect(vi.getTimerCount()).toBe(0);
		});
	});

	it('marks the invoices whose number a wave sent before', async () => {
		const check = checkAnswering({ ok: true, sent: [{ at, number: 'RE-1' }] });
		const { deps, now } = numbersDeps(readRun(), check);
		await checkNumbers(deps, ['RE-1'], () => true);

		expect(check).toHaveBeenCalledWith({ data: { numbers: ['RE-1'], occasionId: OCCASION_ID } });
		expect(firstOf(now()).sentAt).toBe(at);
	});

	it('says a failed check and marks the invoices unchecked until a check answers', async () => {
		const check = vi.fn<NumbersDeps['check']>();
		const { announce, deps, now } = numbersDeps(readRun(), check);
		check.mockRejectedValueOnce(new Error('offline'));
		await checkNumbers(deps, ['RE-1'], () => true);

		expect(announce).toHaveBeenCalledWith('check failed', 'alert');
		expect(firstOf(now()).numberUnchecked).toBe(true);

		check.mockResolvedValueOnce({ ok: true, sent: [] });
		await checkNumbers(deps, ['RE-1'], () => true);

		expect(firstOf(now()).numberUnchecked).toBe(false);
	});

	it('hands on a failure of the flow', async () => {
		const { deps, onFailure } = numbersDeps(
			readRun(),
			checkAnswering({ failure: 'changed', ok: false }),
		);
		await checkNumbers(deps, ['RE-1'], () => true);

		expect(onFailure).toHaveBeenCalledWith('changed');
	});

	it('clears every mark without a call when the run has no number', async () => {
		const check = checkAnswering({ ok: true, sent: [] });
		const run = readRun({ numberUnchecked: true, sentAt: at });
		const noNumber = { ...firstOf(run), values: { ...firstOf(run).values, number: '' } };
		const { deps, now } = numbersDeps({ ...run, drafts: [{ ...noNumber }] }, check);
		await checkNumbers(deps, [], () => true);

		expect(check).not.toHaveBeenCalled();
		expect(firstOf(now())).toMatchObject({ numberUnchecked: false, sentAt: null });
	});

	it('drops an answer that no longer counts, and keeps the run after a redirect', async () => {
		const run = readRun();
		const sent = numbersDeps(run, checkAnswering({ ok: true, sent: [{ at, number: 'RE-1' }] }));
		await checkNumbers(sent.deps, ['RE-1'], () => false);

		expect(sent.now()).toBe(run);

		const redirected = numbersDeps(run, checkAnswering(undefined as unknown as CheckNumbersResult));
		await checkNumbers(redirected.deps, ['RE-1'], () => true);

		expect(redirected.now()).toBe(run);
		expect(redirected.announce).not.toHaveBeenCalled();
	});
});

/**
 * Renders the hook on a run with one invoice; the run follows every change.
 *
 * @returns The hook's result, the run, a function that renders it with another number.
 */
function mounted(): {
	readonly now: () => InvoiceRun;
	readonly rerender: (number: string) => void;
	readonly result: { current: ReturnType<typeof useSentNumbers> };
	readonly announce: Mock<Announce>;
} {
	const { change: apply, now } = store(readRun());
	const announce = vi.fn<Announce>();
	const onFailure = vi.fn<ReadingDeps['onFailure']>();
	let render: () => void = vi.fn<() => void>();
	// The flow renders again after every change of the run.
	const change: ChangeRun = (update) => {
		apply(update);
		render();
	};
	const hook = renderHook(() =>
		useSentNumbers(now().drafts, { announce, change, occasionId: OCCASION_ID, onFailure }),
	);
	render = () => {
		hook.rerender();
	};
	return {
		announce,
		now,
		rerender: (number) => {
			change((run) => ({
				...run,
				drafts: run.drafts.map((draft) => ({ ...draft, values: { ...draft.values, number } })),
			}));
		},
		result: hook.result,
	};
}

describe(useSentNumbers, () => {
	const checkMock = vi.mocked(checkInvoiceNumbers);

	beforeEach(() => {
		vi.useFakeTimers();
		checkMock.mockReset();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('says the numbers are being checked until the check answers', async () => {
		checkMock.mockResolvedValue({ ok: true, sent: [] });
		const { result } = mounted();

		expect(result.current.checking).toBe(true);

		await vi.advanceTimersByTimeAsync(0);

		expect(result.current.checking).toBe(false);
	});

	it('is checking again while a changed number waits for its pause and its check', async () => {
		checkMock.mockResolvedValue({ ok: true, sent: [] });
		const { rerender, result } = mounted();
		await vi.advanceTimersByTimeAsync(0);
		rerender('RE-2');

		expect(result.current.checking).toBe(true);

		await vi.advanceTimersByTimeAsync(500);

		expect(checkMock).toHaveBeenLastCalledWith({
			data: { numbers: ['RE-2'], occasionId: OCCASION_ID },
		});
		expect(result.current.checking).toBe(false);
	});

	it('keeps checking when an answer is dropped as stale, until the check of the new number answers', async () => {
		const first = Promise.withResolvers<CheckNumbersResult>();
		const second = Promise.withResolvers<CheckNumbersResult>();
		checkMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		const { rerender, result } = mounted();
		await vi.advanceTimersByTimeAsync(0);
		rerender('RE-2');
		await vi.advanceTimersByTimeAsync(500);

		expect(checkMock).toHaveBeenCalledTimes(2);

		first.resolve({ ok: true, sent: [] });
		await vi.advanceTimersByTimeAsync(0);

		expect(result.current.checking).toBe(true);

		second.resolve({ ok: true, sent: [] });
		await vi.advanceTimersByTimeAsync(0);

		expect(result.current.checking).toBe(false);
	});

	it('asks again on retry after a failed check and only then', async () => {
		checkMock.mockRejectedValueOnce(new Error('offline'));
		const { announce, now, result } = mounted();
		await vi.advanceTimersByTimeAsync(0);

		expect(announce).toHaveBeenCalledWith('invoices.numbersCheckFailed', 'alert');
		expect(firstOf(now()).numberUnchecked).toBe(true);

		const at = '2027-02-01T08:00:00.000Z';
		checkMock.mockResolvedValueOnce({ ok: true, sent: [{ at, number: 'RE-1' }] });
		result.current.retry();

		expect(result.current.checking).toBe(true);

		await vi.advanceTimersByTimeAsync(0);

		expect(checkMock).toHaveBeenCalledTimes(2);
		expect(firstOf(now())).toMatchObject({ numberUnchecked: false, sentAt: at });
	});

	it('stops checking after the timeout and asks again on retry', async () => {
		checkMock.mockReturnValueOnce(Promise.withResolvers<CheckNumbersResult>().promise);
		const { announce, result } = mounted();
		await vi.advanceTimersByTimeAsync(NUMBERS_TIMEOUT_MS);

		expect(result.current.checking).toBe(false);
		expect(announce).toHaveBeenCalledWith('invoices.numbersCheckFailed', 'alert');

		checkMock.mockResolvedValueOnce({ ok: true, sent: [] });
		result.current.retry();

		expect(result.current.checking).toBe(true);

		await vi.advanceTimersByTimeAsync(0);

		expect(checkMock).toHaveBeenCalledTimes(2);
		expect(result.current.checking).toBe(false);
	});

	it('does not ask again on retry while no number is unchecked', async () => {
		checkMock.mockResolvedValue({ ok: true, sent: [] });
		const { result } = mounted();
		await vi.advanceTimersByTimeAsync(0);
		result.current.retry();
		await vi.advanceTimersByTimeAsync(0);

		expect(checkMock).toHaveBeenCalledOnce();
	});
});
