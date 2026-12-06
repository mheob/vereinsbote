import { describe, expect, it } from 'vite-plus/test';

import { translate } from '@/i18n/translate';

import { fallbackOf, isMode, MODE_LABELS, modeFor, modeOf, modesOf } from './missing-modes';

const NOTE = 'invoice.note';
const FIRST_NAME = 'contact.firstName';

describe(modesOf, () => {
	it('offers required, empty and a text for a placeholder, also before one is chosen', () => {
		expect(modesOf(FIRST_NAME)).toStrictEqual(['required', 'empty', 'text']);
		expect(modesOf(null)).toStrictEqual(['required', 'empty', 'text']);
	});

	it('offers the personal note no choice that is required or keeps an empty paragraph', () => {
		expect(modesOf(NOTE)).toStrictEqual(['omit', 'text']);
	});
});

describe(modeOf, () => {
	it('reads the mode of a placeholder from its fallback', () => {
		expect(modeOf(FIRST_NAME, null)).toBe('required');
		expect(modeOf(FIRST_NAME, '')).toBe('empty');
		expect(modeOf(FIRST_NAME, 'Mitglied')).toBe('text');
		expect(modeOf(null, null)).toBe('required');
	});

	it('reads an empty or no fallback of the personal note as left out', () => {
		expect(modeOf(NOTE, null)).toBe('omit');
		expect(modeOf(NOTE, '')).toBe('omit');
		expect(modeOf(NOTE, 'Danke!')).toBe('text');
	});
});

describe(modeFor, () => {
	it('keeps a mode the placeholder offers', () => {
		expect(modeFor(FIRST_NAME, 'empty')).toBe('empty');
		expect(modeFor(NOTE, 'text')).toBe('text');
		expect(modeFor(NOTE, 'omit')).toBe('omit');
	});

	it('turns required and empty into left out when the note is chosen', () => {
		expect(modeFor(NOTE, 'required')).toBe('omit');
		expect(modeFor(NOTE, 'empty')).toBe('omit');
	});

	it('turns left out into required when another placeholder is chosen', () => {
		expect(modeFor(FIRST_NAME, 'omit')).toBe('required');
		expect(modeFor(null, 'omit')).toBe('required');
	});
});

describe(fallbackOf, () => {
	it('gives the fallback of each mode', () => {
		expect(fallbackOf('required', 'x')).toBeNull();
		expect(fallbackOf('empty', 'x')).toBe('');
		expect(fallbackOf('text', 'Danke!')).toBe('Danke!');
	});

	it('leaves the personal note without a fallback, so its empty paragraph is left out', () => {
		expect(fallbackOf('omit', 'x')).toBeNull();
	});
});

describe(isMode, () => {
	it('knows the keys of the modes only', () => {
		expect(['required', 'empty', 'omit', 'text'].every((key) => isMode(key))).toBe(true);
		expect(isMode('toString')).toBe(false);
		expect(isMode('')).toBe(false);
	});
});

describe('the labels of the modes', () => {
	it('never call the choice of the note required', () => {
		const [label, help] = MODE_LABELS.omit;

		expect(translate('de', label)).toBe('Weglassen');
		expect(translate('de', help)).toBe(
			'Ein Absatz nur mit diesem Platzhalter entfällt; neben anderem Text bleibt die Stelle leer.',
		);
		expect(translate('en', label)).toBe('Leave out');
		expect(translate('en', help)).toBe(
			'A paragraph holding only this placeholder is left out; next to other text the place stays empty.',
		);
	});

	it('have a label and a help text for every mode', () => {
		expect(Object.keys(MODE_LABELS).toSorted()).toStrictEqual([
			'empty',
			'omit',
			'required',
			'text',
		]);
	});
});
