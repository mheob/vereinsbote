import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import { MAX_SEARCH_LENGTH } from '@/server/contacts/list-query';
import type {
	ConfirmInvoicesResult,
	InvoiceFlowFailure,
	InvoiceTestMailResult,
} from '@/server/invoices/failures';
import type { InvoiceFlowPage, InvoicePartner } from '@/server/invoices/flow-page';
import type { SentNumber } from '@/server/invoices/flow-requests';
import {
	INVOICE_MAX_FREE_FILES,
	MAX_BUYER_EMAIL_LENGTH,
	MAX_BUYER_ID_LENGTH,
	MAX_INVOICE_NOTE_LENGTH,
	MAX_INVOICE_NUMBER_LENGTH,
	MAX_INVOICES_PER_RUN,
} from '@/server/invoices/limits';
import type { PartnerChoice, PartnerSuggestion } from '@/server/invoices/suggest';
import { searchText } from '@/validation/text';

/*
 * The server functions of the invoice flow (Design 8): its page, the partners of an invoice (the
 * suggestion from the file's buyer, the search, one partner with the preview's values), the
 * numbers sent before, the test mail, the confirmation and the removal of the user's old free
 * files. The files are uploaded and removed through the send flow's functions. Server modules are
 * imported inside the handlers, so they stay out of the client bundle. Each handler authorizes
 * itself from the session principal; the occasion gone, archived or out of the user's right since
 * the page loaded comes back as `gone`. The read values of a file are suggestions: the server
 * checks the values as it would typed ones.
 */

/** The suggestions for the buyer of a file. */
type SuggestPartnersResult =
	| Readonly<{ ok: true; suggestions: readonly PartnerSuggestion[] }>
	| InvoiceFlowFailure;

/** The partners a search found. */
type SearchPartnersResult =
	| Readonly<{ ok: true; partners: readonly PartnerChoice[] }>
	| InvoiceFlowFailure;

/** A partner with the values the preview shows, or it is gone (or no partner). */
type InvoicePartnerResult =
	| Readonly<{ ok: true; found: InvoicePartner }>
	| Readonly<{ ok: false; failure: 'contactGone' }>
	| InvoiceFlowFailure;

/** The numbers of the run a wave of the occasion sent before. */
type CheckNumbersResult = Readonly<{ ok: true; sent: readonly SentNumber[] }> | InvoiceFlowFailure;

/** How many old files were removed, or that no storage is set up. */
type DiscardFilesResult =
	| Readonly<{ ok: true; removed: number }>
	| Readonly<{ ok: false; failure: 'storageMissing' }>
	| InvoiceFlowFailure;

/** The longest id the page looks at; ids are 36 characters. */
const MAX_PAGE_ID_LENGTH = 100;
/** `YYYY-MM-DD`; the confirmation checks the day. */
const DATE_LENGTH = 10;
/** Twelve digits, a point and two decimals; the confirmation checks the form. */
const MAX_AMOUNT_LENGTH = 15;
/** An ISO 4217 code; the confirmation checks the form. */
const CURRENCY_LENGTH = 3;
/** A PDF and an XML. */
const MAX_FILES_PER_INVOICE = 2;

/** The id of an attachment: 22 characters of base64url. */
const attachmentId = z.string().regex(/^[\w-]{22}$/u);

const pageRequest = z.object({ id: z.string().max(MAX_PAGE_ID_LENGTH) });
const occasionRequest = z.object({ occasionId: z.uuid() });
const invoiceNumber = z.string().trim().max(MAX_INVOICE_NUMBER_LENGTH);
/** The values of an invoice, bounded; their form is checked as the confirmation checks it. */
const invoiceValues = z.object({
	amount: z.string().max(MAX_AMOUNT_LENGTH).nullable(),
	currency: z.string().max(CURRENCY_LENGTH).nullable(),
	date: z.string().max(DATE_LENGTH).nullable(),
	dueDate: z.string().max(DATE_LENGTH).nullable(),
	note: z.string().max(MAX_INVOICE_NOTE_LENGTH),
	number: invoiceNumber,
});
const suggestRequest = occasionRequest.extend({
	buyer: z.object({
		email: z.string().max(MAX_BUYER_EMAIL_LENGTH).nullable(),
		id: z.string().max(MAX_BUYER_ID_LENGTH).nullable(),
	}),
});
const searchRequest = occasionRequest.extend({ term: searchText(MAX_SEARCH_LENGTH) });
const partnerRequest = occasionRequest.extend({ contactId: z.uuid() });
const numbersRequest = occasionRequest.extend({
	numbers: z.array(invoiceNumber).max(MAX_INVOICES_PER_RUN),
});
const invoiceFiles = z.array(attachmentId).max(MAX_FILES_PER_INVOICE);
const confirmedInvoice = z.object({
	attachmentIds: invoiceFiles,
	contactId: z.uuid(),
	values: invoiceValues,
});
const testMailRequest = partnerRequest.extend({
	attachmentIds: invoiceFiles,
	invoice: invoiceValues,
});
const confirmRequest = occasionRequest.extend({
	invoices: z.array(confirmedInvoice).max(MAX_INVOICES_PER_RUN),
	/** Null: at once. */
	notBefore: z.date().nullable(),
	/** The key of the flow, which the flow's page got from the server (ruling R19). */
	requestId: z.uuid(),
});
const discardRequest = occasionRequest.extend({
	keep: z.array(attachmentId).max(INVOICE_MAX_FREE_FILES),
});

/**
 * The page of the invoice flow. An occasion that does not exist, one the user may not send for,
 * an archived one and one of another trigger are "not found", like the send flow.
 */
const loadInvoiceFlow = createServerFn({ method: 'GET' })
	.validator(pageRequest)
	.handler(async ({ data }): Promise<InvoiceFlowPage> => {
		const [{ requireRequestPrincipal }, { loadInvoiceFlowPage }, { invoiceFlowFailure }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/invoices/flow-page'),
				import('@/server/invoices/failures'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		// oxlint-disable-next-line typescript/only-throw-error -- the router shows its not-found page
		if (!z.uuid().safeParse(data.id).success) throw notFound();
		try {
			return await loadInvoiceFlowPage(context.db, principal, data.id, context.env);
		} catch (error) {
			// oxlint-disable-next-line typescript/only-throw-error -- see above
			if (invoiceFlowFailure(error) !== null) throw notFound();
			throw error;
		}
	});

/** The partners the buyer of a file matches: by customer number, else by e-mail. */
const suggestInvoicePartners = createServerFn({ method: 'POST' })
	.validator(suggestRequest)
	.handler(async ({ data }): Promise<SuggestPartnersResult> => {
		const [{ requireRequestPrincipal }, { suggestPartners }, { flowResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/invoices/suggest'),
			import('@/server/invoices/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return flowResult(async () => ({
			ok: true as const,
			suggestions: await suggestPartners(context.db, principal, data.occasionId, data.buyer),
		}));
	});

/** Searches the partners over base fields; the term goes by POST, never into a URL. */
const searchInvoicePartners = createServerFn({ method: 'POST' })
	.validator(searchRequest)
	.handler(async ({ data }): Promise<SearchPartnersResult> => {
		const [{ requireRequestPrincipal }, { searchInvoicePartners: search }, { flowResult }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/invoices/suggest'),
				import('@/server/invoices/failures'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		return flowResult(async () => ({
			ok: true as const,
			partners: await search(context.db, principal, data.occasionId, data.term),
		}));
	});

/** One partner with its invoice address, its block and the values the preview shows. */
const loadInvoicePartner = createServerFn({ method: 'POST' })
	.validator(partnerRequest)
	.handler(async ({ data }): Promise<InvoicePartnerResult> => {
		const [{ requireRequestPrincipal }, { invoicePartner }, { flowResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/invoices/flow-page'),
			import('@/server/invoices/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		return flowResult(async (): Promise<InvoicePartnerResult> => {
			const found = await invoicePartner(context.db, principal, data.occasionId, data.contactId);
			return found === null ? { failure: 'contactGone', ok: false } : { found, ok: true };
		});
	});

/** The numbers of the run that a wave of the occasion sent before, with when (Design 8.4). */
const checkInvoiceNumbers = createServerFn({ method: 'POST' })
	.validator(numbersRequest)
	.handler(async ({ data }): Promise<CheckNumbersResult> => {
		const [{ requireRequestPrincipal }, { checkInvoiceNumbers: check }, { flowResult }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/invoices/flow-requests'),
				import('@/server/invoices/failures'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		return flowResult(async () => ({
			ok: true as const,
			sent: await check(context.db, principal, data.occasionId, data.numbers),
		}));
	});

/**
 * Sends the test mail of an invoice to the signed-in user, at once through the occasion's sender,
 * with the invoice's files and values; the request waits for the provider's answer.
 */
const sendInvoiceTestMail = createServerFn({ method: 'POST' })
	.validator(testMailRequest)
	.handler(async ({ data }): Promise<InvoiceTestMailResult> => {
		const [{ requireRequestPrincipal }, { invoiceTestMailResult }] = await Promise.all([
			import('@/platform/request-principal'),
			import('@/server/invoices/failures'),
		]);
		const { context, principal } = await requireRequestPrincipal();
		const deps = {
			db: context.db,
			env: context.env,
			fetch: globalThis.fetch,
			now: () => new Date(),
			storage: context.storage,
		};
		return invoiceTestMailResult(deps, principal, data);
	});

/**
 * Confirms the invoices of a run as one wave (Design 8.6). A second confirmation of the same run
 * gets the same wave, marked as existing; a run sent at once starts its first mails right after
 * the response.
 */
const confirmInvoices = createServerFn({ method: 'POST' })
	.validator(confirmRequest)
	.handler(async ({ data }): Promise<ConfirmInvoicesResult> => {
		const [{ requireRequestPrincipal }, { confirmInvoicesResult }, { kickAfterConfirmation }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/invoices/failures'),
				import('@/server/sending/kick'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		const result = await confirmInvoicesResult(
			context.db,
			principal,
			data,
			context.env.appUrl.origin,
			new Date(),
		);
		if (result.ok && result.notBefore === null) kickAfterConfirmation(context);
		return result;
	});

/** Removes the user's free files of the occasion but those of the current run („Verwerfen“). */
const discardOwnInvoiceFiles = createServerFn({ method: 'POST' })
	.validator(discardRequest)
	.handler(async ({ data }): Promise<DiscardFilesResult> => {
		const [{ requireRequestPrincipal }, { discardOwnInvoiceFiles: discard }, { flowResult }] =
			await Promise.all([
				import('@/platform/request-principal'),
				import('@/server/invoices/flow-requests'),
				import('@/server/invoices/failures'),
			]);
		const { context, principal } = await requireRequestPrincipal();
		const { storage } = context;
		if (storage === null) return { failure: 'storageMissing', ok: false };
		return flowResult(async () => ({
			ok: true as const,
			removed: await discard(context.db, storage, principal, data.occasionId, data.keep),
		}));
	});

export {
	checkInvoiceNumbers,
	confirmInvoices,
	discardOwnInvoiceFiles,
	loadInvoiceFlow,
	loadInvoicePartner,
	searchInvoicePartners,
	sendInvoiceTestMail,
	suggestInvoicePartners,
};
export type {
	CheckNumbersResult,
	DiscardFilesResult,
	InvoicePartnerResult,
	SearchPartnersResult,
	SuggestPartnersResult,
};
export type { InvoiceFlowPage } from '@/server/invoices/flow-page';
