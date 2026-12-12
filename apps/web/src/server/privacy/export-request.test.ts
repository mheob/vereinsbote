import { describe, expect, it } from 'vite-plus/test';

import { checkFormerExport, contactExportRequest, formerExportRequest } from './export-request';

const CONTACT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('the contact export request', () => {
	it('takes the id of a contact', () => {
		expect(contactExportRequest.parse({ contactId: CONTACT_ID })).toStrictEqual({
			contactId: CONTACT_ID,
		});
		expect(contactExportRequest.safeParse({ contactId: 'kein-kontakt' }).success).toBe(false);
	});
});

describe('the former contact export request', () => {
	it('cleans a number as the import and the partner form store it', () => {
		// A decomposed umlaut (as macOS may type it) and a tab around the number.
		expect(
			formerExportRequest.parse({ email: null, kind: 'member', number: '\tÖ-12 ' }),
		).toStrictEqual({ email: null, kind: 'member', number: 'Ö-12' });
		expect(
			formerExportRequest.parse({ email: null, kind: 'partner', number: ' K-7 ' }),
		).toStrictEqual({ email: null, kind: 'partner', number: 'K-7' });
	});

	it.each([
		['1', true],
		['9'.repeat(50), true],
		['9'.repeat(51), false],
		[' \t ', false],
	])('takes the number %j: %s', (number, taken) => {
		expect(formerExportRequest.safeParse({ email: null, kind: 'member', number }).success).toBe(
			taken,
		);
	});

	it('normalizes the address of a former partner', () => {
		expect(
			formerExportRequest.parse({ email: ' Alt@Example.org ', kind: 'partner', number: null }),
		).toStrictEqual({ email: 'alt@example.org', kind: 'partner', number: null });
	});

	it.each([
		['neither', { email: null, kind: 'partner', number: null }],
		['both', { email: 'info@example.org', kind: 'partner', number: 'K-7' }],
		['an address for a member', { email: 'anna@example.org', kind: 'member', number: null }],
		['an invalid address', { email: 'kein-at', kind: 'partner', number: null }],
		['an empty address', { email: ' ', kind: 'partner', number: null }],
	])('refuses %s', (_case, input) => {
		expect(formerExportRequest.safeParse(input).success).toBe(false);
	});
});

describe(checkFormerExport, () => {
	it('builds the request of a member number', () => {
		expect(checkFormerExport({ email: '', kind: 'member', number: ' 7004 ' })).toStrictEqual({
			ok: true,
			request: { email: null, kind: 'member', number: ' 7004 ' },
		});
	});

	it('builds the request of a partner address and ignores the address of a member', () => {
		expect(
			checkFormerExport({ email: 'alt@example.org', kind: 'partner', number: ' ' }),
		).toStrictEqual({
			ok: true,
			request: { email: 'alt@example.org', kind: 'partner', number: null },
		});
		expect(
			checkFormerExport({ email: 'alt@example.org', kind: 'member', number: '7004' }),
		).toStrictEqual({ ok: true, request: { email: null, kind: 'member', number: '7004' } });
	});

	it.each([
		['nothing typed', { email: '', kind: 'member', number: ' ' }, { number: 'missing' }],
		[
			'nothing typed for a partner',
			{ email: ' ', kind: 'partner', number: '' },
			{ number: 'missing' },
		],
		['both', { email: 'info@example.org', kind: 'partner', number: 'K-7' }, { email: 'both' }],
		['a long number', { email: '', kind: 'member', number: '9'.repeat(51) }, { number: 'tooLong' }],
		['an invalid address', { email: 'kein-at', kind: 'partner', number: '' }, { email: 'invalid' }],
	] as const)('refuses %s at its field', (_case, fields, errors) => {
		expect(checkFormerExport(fields)).toStrictEqual({ errors, ok: false });
	});
});
