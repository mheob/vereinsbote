import { describe, expect, it } from 'vite-plus/test';

import { choiceOf, TRIGGER_CHOICES, triggerOfChoice } from './trigger-choice';

describe('the trigger choice', () => {
	it('maps every choice to a trigger and back', () => {
		for (const choice of TRIGGER_CHOICES) {
			expect(choiceOf(triggerOfChoice(choice))).toBe(choice);
		}
	});

	it('gives the invoice trigger its document type and the others none', () => {
		expect(triggerOfChoice('invoice')).toStrictEqual({
			documentType: 'invoice',
			trigger: 'invoice',
		});
		expect(triggerOfChoice('creditNote')).toStrictEqual({
			documentType: 'creditNote',
			trigger: 'invoice',
		});
		expect(triggerOfChoice('dateRule')).toStrictEqual({ documentType: null, trigger: 'dateRule' });
		expect(triggerOfChoice('manual')).toStrictEqual({ documentType: null, trigger: 'manual' });
	});
});
