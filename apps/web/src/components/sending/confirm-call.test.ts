/* oxlint-disable typescript/no-unsafe-type-assertion -- stand-ins for the router, and a redirect resolves a server function with undefined, which its type does not say */
import { CalendarDateTime } from '@internationalized/date';
import type { useRouter } from '@tanstack/react-router';
import type { Mock } from 'vite-plus/test';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { renderHook } from '@/components/hook-harness';

import type { ConfirmAnswer, ConfirmCall, ConfirmedWave } from './confirm-call';
import { useConfirmCall, useWaveNotice } from './confirm-call';
import { scheduledInstant } from './schedule';

/** The router's `navigate`, and the transition the hook started last. */
const hoisted = vi.hoisted(() => {
	const state = {
		navigate: vi.fn<(options: unknown) => Promise<void>>(),
		pending: Promise.resolve() as Promise<unknown>,
		start: (action: () => unknown): void => {
			state.pending = Promise.resolve(action());
		},
	};
	return state;
});

vi.mock(import('react'), async (importOriginal) => {
	const harness = await import('@/components/hook-harness');
	return {
		...(await importOriginal()),
		startTransition: hoisted.start,
		useCallback: harness.useCallback,
		useState: harness.useState,
		useTransition: () => [false, hoisted.start],
	};
});

vi.mock(import('@tanstack/react-router'), async (importOriginal) => ({
	...(await importOriginal()),
	useRouter: (() => ({ navigate: hoisted.navigate })) as unknown as typeof useRouter,
}));

/** A result as a server function gives it. */
type Result = Readonly<{ ok: true } | { ok: false; reason: 'busy' } | { ok: false; gone: true }>;

const WAVE: ConfirmedWave = { existing: false, mails: 3, notBefore: null };

/**
 * Reads a result the way a flow does.
 *
 * @param result The result.
 * @returns The answer.
 */
function answerOf(result: Result): ConfirmAnswer<string, 'gone'> {
	if (result.ok) return { kind: 'confirmed', wave: WAVE };
	return 'reason' in result
		? { kind: 'refused', refusal: result.reason }
		: { failure: 'gone', kind: 'failed' };
}

/**
 * The hook with stand-ins for the call and the callbacks.
 *
 * @returns The rendered hook and the stand-ins.
 */
function setUp(): {
	call: Mock<(notBefore: Date | null) => Promise<Result>>;
	confirmCall: () => ConfirmCall<string>;
	onConfirmed: Mock<(wave: ConfirmedWave) => void>;
	onFailure: Mock<(failure: 'gone') => void>;
} {
	const call = vi.fn<(notBefore: Date | null) => Promise<Result>>();
	const onConfirmed = vi.fn<(wave: ConfirmedWave) => void>();
	const onFailure = vi.fn<(failure: 'gone') => void>();
	const rendered = renderHook(() =>
		useConfirmCall({ answerOf, call, onConfirmed, onFailure, scheduleRefusal: 'schedule' }),
	);
	return { call, confirmCall: () => rendered.result.current, onConfirmed, onFailure };
}

/**
 * Submits the form and waits for the call.
 *
 * @param submit The hook's submit.
 * @returns Whether the default was prevented.
 */
async function submitted(
	submit: (event: Readonly<{ preventDefault: () => void }>) => void,
): Promise<boolean> {
	let prevented = false;
	submit({
		preventDefault: () => {
			prevented = true;
		},
	});
	await hoisted.pending;
	return prevented;
}

describe(useConfirmCall, () => {
	beforeEach(() => {
		hoisted.pending = Promise.resolve();
		hoisted.navigate.mockReset();
	});

	it('confirms at once and hands on the wave', async () => {
		const { call, confirmCall, onConfirmed } = setUp();
		call.mockResolvedValue({ ok: true });

		expect(confirmCall().when).toBe('now');
		await expect(submitted(confirmCall().submit)).resolves.toBe(true);
		expect(call).toHaveBeenCalledWith(null);
		expect(onConfirmed).toHaveBeenCalledWith(WAVE);
	});

	it('sends a planned start as the instant of the club clock', async () => {
		const { call, confirmCall } = setUp();
		call.mockResolvedValue({ ok: true });
		const at = new CalendarDateTime(2027, 3, 12, 8, 30);
		confirmCall().changeWhen('later');
		confirmCall().changeAt(at);
		await submitted(confirmCall().submit);

		expect(call).toHaveBeenCalledWith(scheduledInstant(at));
	});

	it('refuses a planned start without a time before any call, until the start changes', async () => {
		const { call, confirmCall } = setUp();
		confirmCall().changeWhen('later');
		confirmCall().changeAt(null);
		await submitted(confirmCall().submit);

		expect(call).not.toHaveBeenCalled();
		expect(confirmCall().refusal).toBe('schedule');

		confirmCall().changeWhen('now');

		expect(confirmCall().refusal).toBeNull();
	});

	it('shows a refusal of the server and hands on a failure of the flow', async () => {
		const { call, confirmCall, onConfirmed, onFailure } = setUp();
		call.mockResolvedValueOnce({ ok: false, reason: 'busy' });
		await submitted(confirmCall().submit);

		expect(confirmCall().refusal).toBe('busy');

		call.mockResolvedValueOnce({ gone: true, ok: false });
		await submitted(confirmCall().submit);

		expect(onFailure).toHaveBeenCalledWith('gone');
		expect(onConfirmed).not.toHaveBeenCalled();
	});

	it('says a failed call and keeps quiet after a redirect', async () => {
		const { call, confirmCall, onConfirmed, onFailure } = setUp();
		call.mockRejectedValueOnce(new Error('offline'));
		await submitted(confirmCall().submit);

		expect(confirmCall().failedCall).toBe(1);

		call.mockResolvedValueOnce(undefined as unknown as Result);
		await submitted(confirmCall().submit);

		expect(confirmCall().failedCall).toBeNull();
		expect(onConfirmed).not.toHaveBeenCalled();
		expect(onFailure).not.toHaveBeenCalled();
	});
});

describe(useWaveNotice, () => {
	it('leads to the occasion with the wave in the history state', async () => {
		const { result } = renderHook(() => useWaveNotice('occasion-1'));
		result.current({
			existing: true,
			mails: 2,
			notBefore: new Date('2027-03-12T07:30:00.000Z'),
		});
		await hoisted.pending;

		expect(hoisted.navigate).toHaveBeenCalledWith({
			params: { occasionId: 'occasion-1' },
			state: {
				waveNotice: { existing: true, mails: 2, notBefore: '2027-03-12T07:30:00.000Z' },
			},
			to: '/occasions/$occasionId',
		});
	});
});
