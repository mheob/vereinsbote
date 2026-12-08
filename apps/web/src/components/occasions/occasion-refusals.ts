/*
 * How the occasion form shows what the server refused: at the name, at the date field, or in a line
 * of its own. Pure, so the form stays small.
 */
import type { MessageKey } from '@/i18n/translate';
import type { OccasionProblem } from '@/server/occasions/errors';
import type { OccasionFailure } from '@/server/occasions/failures';

/** The message of each refusal that belongs to no field (the name and the date field have one). */
const PROBLEM_MESSAGE: Readonly<Record<Exclude<OccasionProblem, 'field' | 'name'>, MessageKey>> = {
	archived: 'occasions.archivedInvalid',
	eventValues: 'occasions.eventValuesInvalid',
	invoiceValues: 'occasions.invoiceValuesInvalid',
	kind: 'occasions.kindInvalid',
	occasionValues: 'occasions.occasionValuesInvalid',
	rule: 'occasions.ruleInvalid',
	senderNotReleased: 'occasions.senderInvalid',
	templateArea: 'occasions.templateInvalid',
	trigger: 'occasions.triggerInvalid',
	unsubscribe: 'occasions.unsubscribeInvalid',
};

/** What the server refused; null before the first save and after a success. */
type FormState = Readonly<{
	failure: OccasionFailure['failure'];
	problem?: OccasionProblem;
}> | null;

/**
 * The message at the name for a refusal that belongs to it.
 *
 * @param state The refusal.
 * @returns The message key, or null when the refusal is not about the name.
 */
function nameMessage(state: FormState): MessageKey | null {
	if (state?.failure === 'nameTaken') return 'occasions.nameTaken';
	if (state?.failure === 'invalid' && state.problem === 'name') return 'occasions.nameInvalid';
	return null;
}

/**
 * Whether a refusal belongs to the date field: the area does not see it.
 *
 * @param state The refusal.
 * @returns True for a refused date field.
 */
function isFieldRefusal(state: FormState): boolean {
	return state?.failure === 'invalid' && state.problem === 'field';
}

/**
 * The message for a refusal that belongs to no field.
 *
 * @param state The refusal.
 * @returns The message key, or null.
 */
function formMessage(state: FormState): MessageKey | null {
	if (state?.failure === 'changed') return 'occasions.changed';
	if (state?.failure === 'gone') return 'occasions.gone';
	if (
		state?.failure !== 'invalid' ||
		state.problem === undefined ||
		state.problem === 'name' ||
		state.problem === 'field'
	) {
		return null;
	}
	return PROBLEM_MESSAGE[state.problem];
}

/**
 * The field errors the server's refusal sets: at the name or at the date field.
 *
 * @param state The refusal.
 * @param t Translates.
 * @returns The errors by field name.
 */
function serverErrors(
	state: FormState,
	t: (key: MessageKey) => string,
): Readonly<Record<string, string>> {
	const nameKey = nameMessage(state);
	if (nameKey !== null) return { name: t(nameKey) };
	return isFieldRefusal(state) ? { dateField: t('occasions.fieldInvalid') } : {};
}

export { formMessage, isFieldRefusal, nameMessage, serverErrors };
export type { FormState };
