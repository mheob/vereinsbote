/*
 * What happens when the value of a placeholder is missing, as the placeholder dialog offers it:
 * „Pflicht“ (no fallback), „Leer lassen“ (an empty fallback) or „Text“ (a fallback text). An
 * optional key (the personal note, `OPTIONAL_SLOT_KEYS`) is never required, and its own paragraph
 * is left out without a value, so it offers „Weglassen“ (no fallback) and „Text“ only: no choice
 * calls it required or keeps an empty paragraph.
 */
import type { MessageKey } from '@/i18n/translate';
import { OPTIONAL_SLOT_KEYS } from '@/mail/placeholders/registry';

/** What happens when the value is missing. */
type MissingMode = 'required' | 'empty' | 'omit' | 'text';

const MODES: readonly MissingMode[] = ['required', 'empty', 'text'];
const OPTIONAL_MODES: readonly MissingMode[] = ['omit', 'text'];

/** The label and the help text of each mode. */
const MODE_LABELS: Readonly<Record<MissingMode, readonly [MessageKey, MessageKey]>> = {
	empty: ['editor.missing.empty', 'editor.missing.emptyHelp'],
	omit: ['editor.missing.omit', 'editor.missing.omitHelp'],
	required: ['editor.missing.required', 'editor.missing.requiredHelp'],
	text: ['editor.missing.text', 'editor.missing.textHelp'],
};

/**
 * Whether a key is optional (the personal note).
 *
 * @param key The placeholder key, or null before one is chosen.
 * @returns True for an optional key.
 */
function isOptional(key: string | null): boolean {
	return key !== null && OPTIONAL_SLOT_KEYS.has(key);
}

/**
 * The modes a placeholder offers.
 *
 * @param key The placeholder key, or null before one is chosen.
 * @returns The modes in the order of the dialog.
 */
function modesOf(key: string | null): readonly MissingMode[] {
	return isOptional(key) ? OPTIONAL_MODES : MODES;
}

/**
 * The mode of a placeholder's fallback.
 *
 * @param key The placeholder key, or null before one is chosen.
 * @param fallback The fallback: null for none, `''` for empty, else a text.
 * @returns The mode.
 */
function modeOf(key: string | null, fallback: string | null): MissingMode {
	if (fallback !== null && fallback !== '') return 'text';
	if (isOptional(key)) return 'omit';
	return fallback === null ? 'required' : 'empty';
}

/**
 * The mode as a placeholder offers it, after the user chose another key: a mode the key offers
 * stays, else the first one it offers takes its place.
 *
 * @param key The placeholder key, or null before one is chosen.
 * @param mode The mode chosen so far.
 * @returns The mode.
 */
function modeFor(key: string | null, mode: MissingMode): MissingMode {
	const modes = modesOf(key);
	return modes.includes(mode) ? mode : (modes[0] ?? mode);
}

/**
 * Whether a key of the radio group names a mode.
 *
 * @param key The key.
 * @returns True for a mode.
 */
function isMode(key: string): key is MissingMode {
	return Object.hasOwn(MODE_LABELS, key);
}

/**
 * The fallback of a mode.
 *
 * @param mode The mode.
 * @param text The fallback text for `text`.
 * @returns The fallback of the placeholder: null for required or left out, `''` for empty.
 */
function fallbackOf(mode: MissingMode, text: string): string | null {
	if (mode === 'text') return text;
	return mode === 'empty' ? '' : null;
}

export { fallbackOf, isMode, MODE_LABELS, modeFor, modeOf, modesOf };
export type { MissingMode };
