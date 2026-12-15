import { describe, expect, it } from 'vite-plus/test';

import { isPgDeprecation } from './postgres-testing';

/**
 * A process warning as Node emits it.
 *
 * @param name The name of the warning.
 * @param message Its text.
 * @returns The warning.
 */
function warningOf(name: string, message: string): Error {
	const warning = new Error(message);
	warning.name = name;
	return warning;
}

describe(isPgDeprecation, () => {
	it('knows the deprecation of node-postgres by its text', () => {
		expect(
			isPgDeprecation(
				warningOf(
					'DeprecationWarning',
					'Client.activeQuery is deprecated and will be removed in pg@9.0',
				),
			),
		).toBe(true);
	});

	it('knows a deprecation of node-postgres by its name when the text is worded otherwise', () => {
		expect(
			isPgDeprecation(
				warningOf(
					'DeprecationWarning',
					'Calling client.query() while another query runs is deprecated.',
				),
			),
		).toBe(true);
	});

	it('leaves the warnings of other libraries and of Node alone', () => {
		expect(isPgDeprecation(warningOf('DeprecationWarning', 'Buffer() is deprecated.'))).toBe(false);
		expect(
			isPgDeprecation(warningOf('ExperimentalWarning', 'Type stripping is experimental.')),
		).toBe(false);
	});
});
