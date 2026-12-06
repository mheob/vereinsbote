import { describe, expect, it } from 'vite-plus/test';

import type { MessageKey, MessageParams } from '@/i18n/translate';
import { translate } from '@/i18n/translate';

import { describePlaceholder } from './describe-placeholder';

/**
 * A translation function that shows the key and its parameters.
 *
 * @param key The key.
 * @param params The parameters.
 * @returns `key{…}`.
 */
function t(key: MessageKey, params: MessageParams = {}): string {
	return `${key}${JSON.stringify(params)}`;
}

describe(describePlaceholder, () => {
	it('says what happens when a value is missing', () => {
		const name = 'Vorname';

		expect(describePlaceholder({ fallback: null, key: 'contact.firstName' }, name, t)).toBe(
			`editor.placeholderRequired${JSON.stringify({ name })}`,
		);
		expect(describePlaceholder({ fallback: '', key: 'contact.firstName' }, name, t)).toBe(
			`editor.placeholderOptional${JSON.stringify({ name })}`,
		);
		expect(describePlaceholder({ fallback: 'Mitglied', key: 'contact.firstName' }, name, t)).toBe(
			`editor.placeholderWithFallback${JSON.stringify({ fallback: 'Mitglied', name })}`,
		);
	});

	it.each([null, ''])(
		'never calls the personal note required, also with the fallback %j',
		(fallback) => {
			const name = 'Persönlicher Satz';

			expect(describePlaceholder({ fallback, key: 'invoice.note' }, name, t)).toBe(
				`editor.placeholderOmitted${JSON.stringify({ name })}`,
			);
		},
	);

	it('names the fallback text of the personal note', () => {
		const name = 'Persönlicher Satz';

		expect(describePlaceholder({ fallback: 'Danke!', key: 'invoice.note' }, name, t)).toBe(
			`editor.placeholderWithFallback${JSON.stringify({ fallback: 'Danke!', name })}`,
		);
	});

	it('says in both languages that the note is optional and its own paragraph goes', () => {
		const ref = { fallback: null, key: 'invoice.note' } as const;
		const german = describePlaceholder(ref, 'Persönlicher Satz', (key, params) =>
			translate('de', key, params),
		);
		const english = describePlaceholder(ref, 'Personal note', (key, params) =>
			translate('en', key, params),
		);

		expect(german).toBe('Persönlicher Satz, optional – ein Absatz nur mit ihm entfällt ohne Wert');
		expect(english).toBe(
			'Personal note, optional – a paragraph holding only it is left out without a value',
		);
		expect(`${german} ${english}`).not.toMatch(/Pflicht|required/iu);
	});
});
