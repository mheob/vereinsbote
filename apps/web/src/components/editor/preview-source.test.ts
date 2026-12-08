import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_SALUTATIONS } from '@/mail/placeholders/salutation';

import { sampleValues, withSampleGroupValues } from './preview-source';

describe(sampleValues, () => {
	it('greets the sample member with the salutation of the template', () => {
		expect(sampleValues(DEFAULT_SALUTATIONS.du).get('salutation')).toBe('Liebe Anna');
		expect(sampleValues(DEFAULT_SALUTATIONS.sie).get('salutation')).toBe(
			'Sehr geehrte Frau Beispiel',
		);
		expect(sampleValues(DEFAULT_SALUTATIONS.du).get('contact.birthDate')).toBe('17.05.1985');
	});

	it('takes the sample contact of another kind', () => {
		expect(sampleValues(DEFAULT_SALUTATIONS.du, 'male').get('salutation')).toBe('Lieber Bernd');
		expect(sampleValues(DEFAULT_SALUTATIONS.du, 'diverse').get('salutation')).toBe('Hallo Kim');

		const organization = sampleValues(DEFAULT_SALUTATIONS.du, 'organization');

		expect(organization.get('salutation')).toBe('Sehr geehrte Damen und Herren');
		expect(organization.get('contact.organization')).toBe('Beispiel GmbH');
	});

	it('has the occasion values of a sample anniversary', () => {
		const values = sampleValues(DEFAULT_SALUTATIONS.du);

		expect(values.get('occasion.years')).toBe('40');
		expect(values.get('occasion.date')).toMatch(/^\d{1,2}\. \p{L}+ \d{4}$/u);
	});

	it('has the values of a sample invoice', () => {
		const values = sampleValues(DEFAULT_SALUTATIONS.du);

		expect(values.get('invoice.number')).toBe('RE-2027-0042');
		expect(values.get('invoice.amount')).toBe('1.234,56\u00A0€');
		expect(values.get('invoice.dueDate')).toBe('26. März 2027');
		expect(values.get('invoice.note')).toBe('Vielen Dank für eure Unterstützung beim Sommerfest!');
	});

	it('has the values of a sample event', () => {
		const values = sampleValues(DEFAULT_SALUTATIONS.du);

		expect(values.get('event.title')).toBe('Sommerfest');
		expect(values.get('event.location')).toBe('Vereinsheim, Am Sportplatz 1');
		expect(values.get('event.start')).toBe('Samstag, 12. Juni 2027, 18:00 Uhr');
		expect(values.get('event.end')).toBe('Samstag, 12. Juni 2027, 23:00 Uhr');
	});
});

describe(withSampleGroupValues, () => {
	it('adds the sample occasion, invoice and event values to the values of a real contact', () => {
		const values = withSampleGroupValues(
			new Map([
				['contact.firstName', 'Ben'],
				['salutation', 'Lieber Ben'],
			]),
		);

		expect(values.get('salutation')).toBe('Lieber Ben');
		expect(values.get('occasion.years')).toBe('40');
		expect(values.get('invoice.number')).toBe('RE-2027-0042');
		expect(values.get('event.title')).toBe('Sommerfest');
		expect(values.has('contact.birthDate')).toBe(false);
	});

	it('keeps a value of the contact over a sample', () => {
		expect(withSampleGroupValues(new Map([['event.title', 'Herbstfest']])).get('event.title')).toBe(
			'Herbstfest',
		);
	});
});
