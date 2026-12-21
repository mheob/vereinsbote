/*
 * The one rule for typed text: a control character (`\p{Cc}`, so NUL, tab, line breaks, escape,
 * DEL and the C1 range) is no part of a name, a subject or a title. PostgreSQL refuses NUL
 * (`22021`) and a text with other control characters can break a header line or a log line, so
 * every text input is checked here, at its field, before anything reaches the database.
 * Plain TypeScript: the forms check in the browser, the server again.
 */

import { z } from 'zod';

/** The message of the issue a text with a control character gets: forms map it to their own text. */
const CONTROL_CHARACTER_MESSAGE = 'controlCharacter';

const CONTROL_CHARACTER = /\p{Cc}/u;
const CONTROL_CHARACTERS = /\p{Cc}/gu;
const CONTROL_CHARACTER_BESIDES_LINE_BREAKS = /(?![\t\n\r])\p{Cc}/u;

/**
 * Tells whether a text has a control character: for a one-line text such as a name.
 *
 * @param value The text as typed.
 * @returns True when it has one (a tab and a line break count too).
 */
function hasControlCharacter(value: string): boolean {
	return CONTROL_CHARACTER.test(value);
}

/**
 * Tells whether a text has a control character other than tab, line feed and carriage return:
 * for a text of several lines such as a note.
 *
 * @param value The text as typed.
 * @returns True when it has one.
 */
function hasControlCharacterBesidesLineBreaks(value: string): boolean {
	return CONTROL_CHARACTER_BESIDES_LINE_BREAKS.test(value);
}

/**
 * Drops the control characters of a text that is no field to refuse, such as a search term:
 * the search runs without them instead of failing.
 *
 * @param value The text as typed.
 * @returns The text without control characters.
 */
function withoutControlCharacters(value: string): string {
	return value.replaceAll(CONTROL_CHARACTERS, '');
}

/**
 * The schema of a search term: at most `maxLength` characters, control characters dropped, so a
 * term with a NUL runs as the term without it instead of failing the query.
 *
 * @param maxLength The longest term.
 * @returns The schema.
 */
function searchText(maxLength: number): z.ZodPipe<z.ZodString, z.ZodTransform<string, string>> {
	return z.string().max(maxLength).transform(withoutControlCharacters);
}

/**
 * The schema of a one-line text: at most `maxLength` characters and no control character. The
 * refusal carries `CONTROL_CHARACTER_MESSAGE`, so a form shows it at the field.
 *
 * @param maxLength The longest text.
 * @returns The schema.
 */
function lineText(maxLength: number): z.ZodString {
	return z
		.string()
		.max(maxLength)
		.refine((value) => !hasControlCharacter(value), { error: CONTROL_CHARACTER_MESSAGE });
}

/**
 * The schema of a text of several lines: like `lineText`, but tab, line feed and carriage return
 * are allowed.
 *
 * @param maxLength The longest text.
 * @returns The schema.
 */
function multilineText(maxLength: number): z.ZodString {
	return z
		.string()
		.max(maxLength)
		.refine((value) => !hasControlCharacterBesidesLineBreaks(value), {
			error: CONTROL_CHARACTER_MESSAGE,
		});
}

/**
 * Tells whether any text inside a value, however deep in objects and lists, has a control
 * character besides tab, line feed and carriage return: for the content of a template, which is
 * stored as JSON, where PostgreSQL refuses a NUL too.
 *
 * @param value The value, as parsed JSON.
 * @returns True when a text inside has one.
 */
function hasControlCharacterDeep(value: unknown): boolean {
	if (typeof value === 'string') return hasControlCharacterBesidesLineBreaks(value);
	if (Array.isArray(value)) return value.some((entry) => hasControlCharacterDeep(entry));
	if (typeof value === 'object' && value !== null) {
		return Object.values(value).some((entry) => hasControlCharacterDeep(entry));
	}
	return false;
}

export {
	CONTROL_CHARACTER_MESSAGE,
	hasControlCharacter,
	hasControlCharacterBesidesLineBreaks,
	hasControlCharacterDeep,
	lineText,
	multilineText,
	searchText,
	withoutControlCharacters,
};
