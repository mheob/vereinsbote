/*
 * The choice of the trigger on the occasion form. The invoice trigger comes in two document types,
 * which the form offers as two choices (Design 6): „Rechnungen“ and „Gutschriften“. The server
 * stores the trigger and the document type apart; this maps between the two views.
 */
import type { DocumentType } from '@/server/invoices/limits';
import type { OccasionTrigger } from '@/server/occasions/limits';

/** What the form offers: a trigger, the invoice trigger once per document type. */
type TriggerChoice = 'creditNote' | 'dateRule' | 'invoice' | 'manual';

/** The choices in the order the form lists them. */
const TRIGGER_CHOICES: readonly TriggerChoice[] = ['manual', 'dateRule', 'invoice', 'creditNote'];

/**
 * The choice of a saved occasion.
 *
 * @param occasion The trigger and the document type of the occasion.
 * @param occasion.documentType The document type; null unless it is an invoice occasion.
 * @param occasion.trigger The trigger.
 * @returns The choice.
 */
function choiceOf(
	occasion: Readonly<{ documentType: DocumentType | null; trigger: OccasionTrigger }>,
): TriggerChoice {
	if (occasion.trigger === 'invoice') return occasion.documentType ?? 'invoice';
	return occasion.trigger;
}

/**
 * The trigger and the document type a choice stands for.
 *
 * @param choice The choice.
 * @returns The trigger, and the document type (null unless the choice is an invoice one).
 */
function triggerOfChoice(choice: TriggerChoice): {
	readonly documentType: DocumentType | null;
	readonly trigger: OccasionTrigger;
} {
	if (choice === 'invoice' || choice === 'creditNote') {
		return { documentType: choice, trigger: 'invoice' };
	}
	return { documentType: null, trigger: choice };
}

export { choiceOf, TRIGGER_CHOICES, triggerOfChoice };
export type { TriggerChoice };
