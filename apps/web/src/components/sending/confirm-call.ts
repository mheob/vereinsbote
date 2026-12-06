/*
 * The confirmation of a wave as both flows make it, the manual send flow (Design 10.5) and the
 * invoice flow (8.5): „Sofort“ or „Geplant“ with a date and time on the club's clock, the check of
 * a planned start before any call, the call with its pending state, a lost answer said anew on
 * each failure, a refusal, a failure of the flow, and the occasion's page that announces the wave
 * once from the history state.
 */
import { useRouter } from '@tanstack/react-router';
import { startTransition, useCallback, useState, useTransition } from 'react';

import { FAILED, settle } from '@/components/settle';

import type { When } from './schedule';
import { defaultSchedule, scheduledInstant } from './schedule';

/**
 * A wave the confirmation made, or an earlier confirmation of the flow (`existing`): its mails and
 * when they start (null: at once), as the server has them.
 */
interface ConfirmedWave {
	readonly mails: number;
	readonly notBefore: Date | null;
	readonly existing: boolean;
}

/** A planned start on the club's clock. */
type ScheduledAt = ReturnType<typeof defaultSchedule>;

/** What a confirmation answered, in the terms both flows share. */
type ConfirmAnswer<Refusal, Failure> =
	| Readonly<{ kind: 'confirmed'; wave: ConfirmedWave }>
	| Readonly<{ kind: 'refused'; refusal: Refusal }>
	| Readonly<{ kind: 'failed'; failure: Failure }>;

/** What the confirmation of a flow needs. */
interface ConfirmCallOptions<Result, Refusal, Failure> {
	/** Calls the server function with the start (null: at once). */
	readonly call: (notBefore: Date | null) => Promise<Result>;
	/** Reads the server function's result. */
	readonly answerOf: (result: Result) => ConfirmAnswer<Refusal, Failure>;
	/** Called with the wave the confirmation made. */
	readonly onConfirmed: (wave: ConfirmedWave) => void;
	/** Called with a failure of the flow: the occasion or its files changed. */
	readonly onFailure: (failure: Failure) => void;
	/** The refusal of a planned start without a valid date and time, before any call. */
	readonly scheduleRefusal: Refusal;
}

/** The state of the confirmation and what changes it. */
interface ConfirmCall<Refusal> {
	readonly when: When;
	readonly at: ScheduledAt | null;
	readonly changeWhen: (value: When) => void;
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into
	readonly changeAt: (value: ScheduledAt | null) => void;
	readonly refusal: Refusal | null;
	/** Set after a failed call, so that a new alert element is read again; null: none. */
	readonly failedCall: number | null;
	readonly isPending: boolean;
	/** The form's submit: checks a planned start, then calls. */
	readonly submit: (event: Readonly<{ preventDefault: () => void }>) => void;
}

/**
 * The confirmation of a wave: „Sofort“ or „Geplant“ (proposed as of when the form mounts), the
 * check of a planned start, and the call. A call that failed (the answer was lost) is said, and a
 * retry sends the flow's key again, so it gets the same wave. After a redirect (the session ended)
 * nothing changes.
 *
 * @param options What the confirmation needs.
 * @returns The state and what changes it.
 */
function useConfirmCall<Result, Refusal, Failure>(
	options: ConfirmCallOptions<Result, Refusal, Failure>,
): ConfirmCall<Refusal> {
	const { answerOf, call, onConfirmed, onFailure, scheduleRefusal } = options;
	const [failedCall, setFailedCall] = useState<number | null>(null);
	const [isPending, startPending] = useTransition();
	const [when, setWhen] = useState<When>('now');
	const [at, setAt] = useState<ScheduledAt | null>(() => defaultSchedule(new Date()));
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const changeWhen = useCallback((value: When) => {
		setWhen(value);
		setRefusal(null);
	}, []);
	const changeAt = useCallback(
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into
		(value: ScheduledAt | null) => {
			setAt(value);
			setRefusal(null);
		},
		[],
	);
	const submit = useCallback(
		(event: Readonly<{ preventDefault: () => void }>) => {
			event.preventDefault();
			if (when === 'later' && at === null) {
				setRefusal(scheduleRefusal);
				return;
			}
			const notBefore = when === 'later' && at !== null ? scheduledInstant(at) : null;
			setFailedCall(null);
			startPending(async () => {
				const result = await settle(call(notBefore));
				if (result === undefined) return;
				if (result === FAILED) {
					setFailedCall((previous) => (previous ?? 0) + 1);
					return;
				}
				const answer = answerOf(result);
				// The server's start: an earlier confirmation of the flow may have set another.
				if (answer.kind === 'confirmed') onConfirmed(answer.wave);
				else if (answer.kind === 'refused') setRefusal(answer.refusal);
				else onFailure(answer.failure);
			});
		},
		[answerOf, at, call, onConfirmed, onFailure, scheduleRefusal, when],
	);
	return { at, changeAt, changeWhen, failedCall, isPending, refusal, submit, when };
}

/**
 * Leads to the occasion's page after a confirmation, which announces the wave once from the
 * history state, never from the URL; a wave an earlier confirmation of the flow made is announced
 * as such.
 *
 * @param occasionId The occasion.
 * @returns The function to call with the confirmed wave.
 */
function useWaveNotice(occasionId: string): (wave: ConfirmedWave) => void {
	const router = useRouter();
	return useCallback(
		(wave: ConfirmedWave) => {
			startTransition(async () => {
				await router.navigate({
					params: { occasionId },
					state: {
						waveNotice: {
							existing: wave.existing,
							mails: wave.mails,
							notBefore: wave.notBefore?.toISOString() ?? null,
						},
					},
					to: '/occasions/$occasionId',
				});
			});
		},
		[occasionId, router],
	);
}

export { useConfirmCall, useWaveNotice };
export type { ConfirmAnswer, ConfirmCall, ConfirmedWave, ScheduledAt };
