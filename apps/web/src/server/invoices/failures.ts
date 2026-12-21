/*
 * The expected refusals of the invoice flow's functions as results. The occasion gone, archived,
 * turned unreadable or out of the user's right to send since the page loaded is `gone` (the page
 * cannot go on); a changed occasion, or an image of the compiled mail deleted since the
 * compilation (the brand changed), is `changed`. Anything else that is no expected refusal stays
 * an error.
 */
import type { Db } from '@/server/db/client';
import {
	OccasionChangedError,
	OccasionInvalidError,
	OccasionNotFoundError,
} from '@/server/occasions/errors';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';
import { WaveImageGoneError } from '@/server/waves/errors';
import type { SendTestMailResult } from '@/server/waves/failures';
import { sendTestMailResult } from '@/server/waves/failures';
import type { TestMailDeps, TestMailInput } from '@/server/waves/test-mail';

import type { InvoiceConfirmation, InvoiceRefusal } from './confirm';
import { confirmInvoices } from './confirm';

/** Why a function of the flow could not run: the occasion is gone for the user, or changed. */
type InvoiceFlowFailure = Readonly<{ ok: false; failure: 'changed' | 'gone' }>;

/**
 * A confirmation: the wave with its mails and its start (null: at once), `existing` when an
 * earlier confirmation of the same flow made it; or why there is none.
 */
type ConfirmInvoicesResult =
	| Readonly<{
			ok: true;
			waveId: string;
			mails: number;
			notBefore: Date | null;
			existing: boolean;
	  }>
	| Readonly<{ ok: false; failure: 'refused'; refusal: InvoiceRefusal }>
	| InvoiceFlowFailure;

/** A test mail of an invoice, or why it did not go. */
type InvoiceTestMailResult = SendTestMailResult | InvoiceFlowFailure;

/**
 * The failure of an error of the flow.
 *
 * @param error What was thrown.
 * @returns The failure, or null when the error is not an expected refusal.
 */
function invoiceFlowFailure(error: unknown): InvoiceFlowFailure | null {
	if (error instanceof OccasionChangedError || error instanceof WaveImageGoneError) {
		return { failure: 'changed', ok: false };
	}
	if (
		error instanceof OccasionNotFoundError ||
		error instanceof ForbiddenError ||
		(error instanceof OccasionInvalidError && error.problem === 'archived')
	) {
		return { failure: 'gone', ok: false };
	}
	return null;
}

/**
 * Runs a function of the flow and turns its expected errors into results.
 *
 * @param run The function.
 * @returns What it gave, or the failure.
 * @throws {Error} Any error that is no expected refusal.
 */
async function flowResult<T>(run: () => Promise<T>): Promise<T | InvoiceFlowFailure> {
	try {
		return await run();
	} catch (error) {
		const failure = invoiceFlowFailure(error);
		if (failure === null) throw error;
		return failure;
	}
}

/**
 * Confirms a run of invoices and turns its refusals and expected errors into results.
 *
 * @param db The database.
 * @param actor Who sends.
 * @param input The occasion, the flow's key, the start and the invoices.
 * @param appOrigin The origin of the app.
 * @param now The instant.
 * @returns The wave, or why there is none.
 */
// oxlint-disable-next-line max-params -- the same parameters as `confirmInvoices`
async function confirmInvoicesResult(
	db: Db,
	actor: Principal,
	input: Readonly<InvoiceConfirmation>,
	appOrigin: string,
	now: Date,
): Promise<ConfirmInvoicesResult> {
	return flowResult(async (): Promise<ConfirmInvoicesResult> => {
		const confirmed = await confirmInvoices(db, actor, input, appOrigin, now);
		if ('refused' in confirmed)
			return { failure: 'refused', ok: false, refusal: confirmed.refused };
		const { existing, mails, notBefore, waveId } = confirmed;
		return { existing, mails, notBefore, ok: true, waveId };
	});
}

/**
 * Sends the test mail of an invoice and turns a lost right into `gone`, like the other functions
 * of the flow.
 *
 * @param deps The database, the environment, the storage, `fetch` and the clock.
 * @param actor Who tests.
 * @param input The occasion, the partner, the invoice's files and its values.
 * @returns The outcome.
 */
async function invoiceTestMailResult(
	deps: TestMailDeps,
	actor: Principal,
	input: TestMailInput,
): Promise<InvoiceTestMailResult> {
	return flowResult(async () => sendTestMailResult(deps, actor, input));
}

export { confirmInvoicesResult, flowResult, invoiceFlowFailure, invoiceTestMailResult };
export type { ConfirmInvoicesResult, InvoiceFlowFailure, InvoiceTestMailResult };
