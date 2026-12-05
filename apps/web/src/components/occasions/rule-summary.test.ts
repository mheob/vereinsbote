import { describe, expect, it } from 'vite-plus/test';

import type { Translate } from '@/i18n/translate';
import { translate } from '@/i18n/translate';

import { ruleSummary, ruleTiming, triggerText } from './rule-summary';

const de: Translate = (key, params) => translate('de', key, params);
const en: Translate = (key, params) => translate('en', key, params);

describe(ruleSummary, () => {
	it('names the field and the series alone', () => {
		const rule = { field: 'birthDate', start: 30, step: 10, values: [] } as const;

		expect(ruleSummary(rule, de)).toBe('Geburtstag: ab 30 alle 10 Jahre');
		expect(ruleSummary(rule, en)).toBe('Birthday: from 30 every 10 years');
	});

	it('says every year for a step of one', () => {
		const rule = { field: 'birthDate', start: 18, step: 1, values: [] } as const;

		expect(ruleSummary(rule, de)).toBe('Geburtstag: ab 18 jedes Jahr');
		expect(ruleSummary(rule, en)).toBe('Birthday: every year from 18');
	});

	it('adds the single values after the series', () => {
		const rule = { field: 'birthDate', start: 30, step: 10, values: [25, 75] } as const;

		expect(ruleSummary(rule, de)).toBe('Geburtstag: ab 30 alle 10 Jahre, außerdem 25 und 75');
		expect(ruleSummary(rule, en)).toBe('Birthday: from 30 every 10 years, also 25 and 75');
	});

	it('lists the single values alone', () => {
		const rule = { field: 'birthDate', start: null, step: null, values: [18, 30, 50] } as const;

		expect(ruleSummary(rule, de)).toBe('Geburtstag: 18, 30 und 50');
		expect(ruleSummary(rule, en)).toBe('Birthday: 18, 30 and 50');
	});

	it('names one single value without a list', () => {
		const rule = { field: 'birthDate', start: null, step: null, values: [65] } as const;

		expect(ruleSummary(rule, de)).toBe('Geburtstag: 65');
		expect(ruleSummary(rule, en)).toBe('Birthday: 65');
	});

	it('names the entry date as the membership anniversary', () => {
		const rule = { field: 'entryDate', start: 10, step: 5, values: [1] } as const;

		expect(ruleSummary(rule, de)).toBe('Mitgliedsjubiläum: ab 10 alle 5 Jahre, außerdem 1');
		expect(ruleSummary(rule, en)).toBe('Membership anniversary: from 10 every 5 years, also 1');
	});
});

describe(ruleTiming, () => {
	it('names the time and every member without a group', () => {
		const rule = { group: null, sendTime: '08:00' };

		expect(ruleTiming(rule, de)).toBe('Um 08:00 Uhr an alle Mitglieder.');
		expect(ruleTiming(rule, en)).toBe('At 08:00 to all members.');
	});

	it('names the group', () => {
		const rule = { group: 'Fußball', sendTime: '17:30' };

		expect(ruleTiming(rule, de)).toBe('Um 17:30 Uhr an die Mitglieder der Gruppe „Fußball“.');
		expect(ruleTiming(rule, en)).toBe('At 17:30 to the members of the group “Fußball”.');
	});
});

describe(triggerText, () => {
	const dateRule = {
		field: 'entryDate',
		group: null,
		sendTime: '08:00',
		start: null,
		step: null,
		values: [25],
	} as const;

	it('says manual for an occasion without a date rule', () => {
		expect(triggerText({ activeSince: null, dateRule: null, documentType: null }, de)).toBe(
			'Manuell',
		);
		expect(triggerText({ activeSince: null, dateRule: null, documentType: null }, en)).toBe(
			'Manual',
		);
	});

	it('names the document type of an invoice occasion', () => {
		const invoice = { activeSince: null, dateRule: null } as const;

		expect(triggerText({ ...invoice, documentType: 'invoice' }, de)).toBe('Rechnungen');
		expect(triggerText({ ...invoice, documentType: 'creditNote' }, de)).toBe('Gutschriften');
		expect(triggerText({ ...invoice, documentType: 'invoice' }, en)).toBe('Invoices');
		expect(triggerText({ ...invoice, documentType: 'creditNote' }, en)).toBe('Credit notes');
	});

	it('names the field and whether the rule is on', () => {
		expect(triggerText({ activeSince: '2027-03-12', dateRule, documentType: null }, de)).toBe(
			'Mitgliedsjubiläum, ein',
		);
		expect(triggerText({ activeSince: null, dateRule, documentType: null }, de)).toBe(
			'Mitgliedsjubiläum, aus',
		);
		expect(triggerText({ activeSince: '2027-03-12', dateRule, documentType: null }, en)).toBe(
			'Membership anniversary, on',
		);
		expect(triggerText({ activeSince: null, dateRule, documentType: null }, en)).toBe(
			'Membership anniversary, off',
		);
	});
});
