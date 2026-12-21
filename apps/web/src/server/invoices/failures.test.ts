import { describe, expect, it } from 'vite-plus/test';

import { createTestDb } from '@/server/db/test-db';
import {
	OccasionChangedError,
	OccasionInvalidError,
	OccasionNotFoundError,
} from '@/server/occasions/errors';
import { ForbiddenError } from '@/server/permissions/principal';
import { testEnv } from '@/server/sending/testing';
import { createMemoryStorage } from '@/server/storage/memory';
import { APP_ORIGIN } from '@/server/templates/testing';
import { WaveImageGoneError } from '@/server/waves/errors';

import {
	confirmInvoicesResult,
	flowResult,
	invoiceFlowFailure,
	invoiceTestMailResult,
} from './failures';
import { insertInvoicePartner, setUpInvoiceClub, uploadInvoicePdf } from './testing';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const REQUEST_ID = '0b9f8e7d-6c5b-4a39-8281-7f6e5d4c3b2a';
const VALUES = {
	amount: '1234.56',
	currency: 'EUR',
	date: '2026-11-30',
	dueDate: '2026-12-14',
	note: '',
	number: 'RE-1',
};

describe(invoiceFlowFailure, () => {
	it('turns a gone, archived or forbidden occasion into gone and a changed one into changed', () => {
		const gone = { failure: 'gone', ok: false };

		expect(invoiceFlowFailure(new OccasionNotFoundError())).toStrictEqual(gone);
		expect(invoiceFlowFailure(new ForbiddenError())).toStrictEqual(gone);
		expect(invoiceFlowFailure(new OccasionInvalidError('archived'))).toStrictEqual(gone);
		expect(invoiceFlowFailure(new OccasionChangedError())).toStrictEqual({
			failure: 'changed',
			ok: false,
		});
		expect(invoiceFlowFailure(new Error('database down'))).toBeNull();
	});

	it('turns an image deleted since the compilation into changed, so the page loads anew', () => {
		expect(invoiceFlowFailure(new WaveImageGoneError())).toStrictEqual({
			failure: 'changed',
			ok: false,
		});
	});
});

/**
 * A result after a pause, as a domain function gives it.
 *
 * @param value The value.
 * @returns The result.
 */
async function ok(value: number): Promise<Readonly<{ ok: true; value: number }>> {
	await Promise.resolve();
	return { ok: true, value };
}

/**
 * A failure after a pause, as a domain function throws it.
 *
 * @param kind An expected refusal (the occasion is gone) or any other failure.
 * @returns Never.
 * @throws {OccasionNotFoundError} For `gone`.
 * @throws {Error} For `down`.
 */
async function fail(kind: 'down' | 'gone'): Promise<never> {
	await Promise.resolve();
	throw kind === 'gone' ? new OccasionNotFoundError() : new Error('database down');
}

describe(flowResult, () => {
	it('gives the result, the failure of an expected error, and throws any other', async () => {
		await expect(flowResult(async () => ok(1))).resolves.toStrictEqual({
			ok: true,
			value: 1,
		});
		await expect(flowResult(async () => fail('gone'))).resolves.toStrictEqual({
			failure: 'gone',
			ok: false,
		});
		await expect(flowResult(async () => fail('down'))).rejects.toThrow('database down');
	});
});

describe(confirmInvoicesResult, () => {
	it('gives the wave of a confirmation', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const contactId = await insertInvoicePartner(c.db, 'K-1');
		const file = await uploadInvoicePdf(c.db, c.sender, c.occasionId);
		const input = {
			invoices: [{ attachmentIds: [file], contactId, values: VALUES }],
			notBefore: null,
			occasionId: c.occasionId,
			requestId: REQUEST_ID,
		};
		const result = await confirmInvoicesResult(c.db, c.sender, input, APP_ORIGIN, NOW);

		expect(result).toMatchObject({ existing: false, mails: 1, notBefore: null, ok: true });
	});

	it('gives the refusal of a confirmation and the failure of a gone occasion', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const input = {
			invoices: [],
			notBefore: null,
			occasionId: c.occasionId,
			requestId: REQUEST_ID,
		};

		await expect(
			confirmInvoicesResult(c.db, c.sender, input, APP_ORIGIN, NOW),
		).resolves.toStrictEqual({
			failure: 'refused',
			ok: false,
			refusal: { reason: 'count' },
		});

		const gone = { ...input, occasionId: '5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c' };

		await expect(
			confirmInvoicesResult(c.db, c.sender, gone, APP_ORIGIN, NOW),
		).resolves.toStrictEqual({
			failure: 'gone',
			ok: false,
		});
	});
});

describe(invoiceTestMailResult, () => {
	it('turns a missing right into gone', async () => {
		const c = await setUpInvoiceClub(await createTestDb());
		const contactId = await insertInvoicePartner(c.db, 'K-1');
		const deps = {
			db: c.db,
			env: testEnv(),
			fetch: globalThis.fetch,
			now: () => NOW,
			storage: createMemoryStorage(),
		};
		const input = { attachmentIds: [], contactId, invoice: VALUES, occasionId: c.occasionId };

		await expect(invoiceTestMailResult(deps, c.editor, input)).resolves.toStrictEqual({
			failure: 'gone',
			ok: false,
		});
	});
});
