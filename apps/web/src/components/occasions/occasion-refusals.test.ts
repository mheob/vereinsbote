import { describe, expect, it } from 'vite-plus/test';

import type { MessageKey } from '@/i18n/translate';
import type { OccasionProblem } from '@/server/occasions/errors';

import type { FormState } from './occasion-refusals';
import { formMessage, isFieldRefusal, nameMessage, serverErrors } from './occasion-refusals';

/**
 * A refusal of the server for an invalid input.
 *
 * @param problem What was invalid.
 * @returns The form's state.
 */
function invalid(problem: OccasionProblem): FormState {
	return { failure: 'invalid', problem };
}

const t = (key: MessageKey): string => `t:${key}`;

const FORM_PROBLEMS: readonly (readonly [OccasionProblem, MessageKey])[] = [
	['archived', 'occasions.archivedInvalid'],
	['eventValues', 'occasions.eventValuesInvalid'],
	['invoiceValues', 'occasions.invoiceValuesInvalid'],
	['kind', 'occasions.kindInvalid'],
	['occasionValues', 'occasions.occasionValuesInvalid'],
	['rule', 'occasions.ruleInvalid'],
	['senderNotReleased', 'occasions.senderInvalid'],
	['templateArea', 'occasions.templateInvalid'],
	['trigger', 'occasions.triggerInvalid'],
	['unsubscribe', 'occasions.unsubscribeInvalid'],
];

describe(nameMessage, () => {
	it('shows a taken name and an invalid name at the name', () => {
		expect(nameMessage({ failure: 'nameTaken' })).toBe('occasions.nameTaken');
		expect(nameMessage(invalid('name'))).toBe('occasions.nameInvalid');
	});

	it('leaves the name alone before a save and for any other refusal', () => {
		expect(nameMessage(null)).toBeNull();
		expect(nameMessage(invalid('field'))).toBeNull();
		expect(nameMessage({ failure: 'gone' })).toBeNull();
	});
});

describe(isFieldRefusal, () => {
	it('puts a date field the area does not see at the date field', () => {
		expect(isFieldRefusal(invalid('field'))).toBe(true);
	});

	it('puts nothing else there', () => {
		expect(isFieldRefusal(null)).toBe(false);
		expect(isFieldRefusal(invalid('rule'))).toBe(false);
		expect(isFieldRefusal({ failure: 'changed' })).toBe(false);
	});
});

describe(formMessage, () => {
	it('says when the occasion changed or is gone', () => {
		expect(formMessage({ failure: 'changed' })).toBe('occasions.changed');
		expect(formMessage({ failure: 'gone' })).toBe('occasions.gone');
	});

	it.each(FORM_PROBLEMS)('gives the refusal %s a line of its own', (problem, key) => {
		expect(formMessage(invalid(problem))).toBe(key);
	});

	it('gives no line for a refusal shown at a field, nor before a save', () => {
		expect(formMessage(null)).toBeNull();
		expect(formMessage({ failure: 'nameTaken' })).toBeNull();
		expect(formMessage(invalid('name'))).toBeNull();
		expect(formMessage(invalid('field'))).toBeNull();
		expect(formMessage({ failure: 'invalid' })).toBeNull();
	});
});

describe(serverErrors, () => {
	it('sets the error of the name', () => {
		expect(serverErrors({ failure: 'nameTaken' }, t)).toStrictEqual({
			name: 't:occasions.nameTaken',
		});
		expect(serverErrors(invalid('name'), t)).toStrictEqual({ name: 't:occasions.nameInvalid' });
	});

	it('sets the error of the date field', () => {
		expect(serverErrors(invalid('field'), t)).toStrictEqual({
			dateField: 't:occasions.fieldInvalid',
		});
	});

	it('sets no field error for a refusal of the form', () => {
		expect(serverErrors(null, t)).toStrictEqual({});
		expect(serverErrors(invalid('rule'), t)).toStrictEqual({});
		expect(serverErrors({ failure: 'gone' }, t)).toStrictEqual({});
	});
});
