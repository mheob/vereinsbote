import { useCallback, useState } from 'react';

import type { OccasionKind } from '@/server/occasions/limits';
import { defaultUnsubscribe } from '@/server/occasions/limits';
import type { OccasionRecord } from '@/server/occasions/occasions';

import type { DateRuleDraft } from './rule-input';
import { draftOf } from './rule-input';
import type { TriggerChoice } from './trigger-choice';
import { choiceOf, triggerOfChoice } from './trigger-choice';

/** The trigger, the kind, the date rule and the unsubscribe link as the form holds them. */
interface TriggerChoices {
	/** The chosen trigger; the invoice trigger once per document type. */
	readonly trigger: TriggerChoice;
	/** The document type to save; null unless an invoice trigger is chosen. */
	readonly documentType: OccasionRecord['documentType'];
	/** The kind to save: personal for a date rule and an invoice occasion. */
	readonly kind: OccasionKind;
	readonly draft: DateRuleDraft;
	/** Whether to save the link: never for an invoice occasion. */
	readonly unsubscribe: boolean;
	readonly changeDraft: (patch: Readonly<Partial<DateRuleDraft>>) => void;
	readonly changeKind: (kind: OccasionKind) => void;
	readonly changeTrigger: (trigger: TriggerChoice) => void;
	readonly changeUnsubscribe: (unsubscribe: boolean) => void;
}

/**
 * The trigger, the kind, the date rule and the unsubscribe link as the form holds them. The kind of
 * a date rule or an invoice occasion is always personal, and an invoice occasion has no link; the
 * link follows the kind until the user decides it, and a saved occasion keeps its choice.
 *
 * @param occasion The occasion to change; null for a new one.
 * @returns The choices and what changes them.
 */
function useTriggerChoices(occasion: Readonly<OccasionRecord> | null): TriggerChoices {
	const [trigger, setTrigger] = useState<TriggerChoice>(
		occasion === null ? 'manual' : choiceOf(occasion),
	);
	const [draft, setDraft] = useState(() => draftOf(occasion?.dateRule ?? null));
	// The kind of a manual occasion; a date rule is always personal.
	const [manualKind, setManualKind] = useState<OccasionKind>(occasion?.kind ?? 'circular');
	const [unsubscribe, setUnsubscribe] = useState(
		occasion?.unsubscribe ?? defaultUnsubscribe('circular'),
	);
	const [unsubscribeTouched, setUnsubscribeTouched] = useState(occasion !== null);
	const changeKind = useCallback(
		(value: OccasionKind) => {
			setManualKind(value);
			if (!unsubscribeTouched) setUnsubscribe(defaultUnsubscribe(value));
		},
		[unsubscribeTouched],
	);
	const changeTrigger = useCallback(
		(value: TriggerChoice) => {
			setTrigger(value);
			const next = value === 'manual' ? manualKind : 'personal';
			if (!unsubscribeTouched) setUnsubscribe(defaultUnsubscribe(next));
		},
		[manualKind, unsubscribeTouched],
	);
	const changeDraft = useCallback((patch: Readonly<Partial<DateRuleDraft>>) => {
		setDraft((previous) => ({ ...previous, ...patch }));
	}, []);
	const changeUnsubscribe = useCallback((value: boolean) => {
		setUnsubscribeTouched(true);
		setUnsubscribe(value);
	}, []);
	return {
		changeDraft,
		changeKind,
		changeTrigger,
		changeUnsubscribe,
		documentType: triggerOfChoice(trigger).documentType,
		draft,
		kind: trigger === 'manual' ? manualKind : 'personal',
		trigger,
		unsubscribe: unsubscribe && (trigger === 'manual' || trigger === 'dateRule'),
	};
}

export { useTriggerChoices };
export type { TriggerChoices };
