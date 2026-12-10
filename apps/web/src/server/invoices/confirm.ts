/*
 * The confirmation of invoices (sub-plan 6a, Design 8.6): one wave of a run of the flow with one
 * outbox entry per invoice, its values (`invoice_entries`) and its own files (`attachments.entry_id`).
 * Everything is checked before any row exists; a refusal is a result, the transaction writes
 * nothing unless every check passed. A second confirmation of the same flow (`requestId`, ruling
 * R19) gets the wave of the first only when its entries carry exactly the requested files (ruling
 * R9: the earlier wave is looked up first, as `earlierWave` does, since a retry's files carry the
 * first wave already); otherwise it is `stale`. With the same files but another partner or other
 * values (a retry after a lost answer whose values were edited, or a second tab) it is `changed`
 * with the wave, which goes out with the values of the first confirmation (decision of #32). The
 * activity log gets `wave.created` with the count of mails only: no number, amount or address.
 */
import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import { OPTIONAL_SLOT_KEYS } from '@/mail/placeholders/registry';
import type { SalutationTexts } from '@/mail/placeholders/salutation';
import type { CompiledMail } from '@/mail/render/compile';
import { compareCodePoints } from '@/server/compare-code-points';
import type { Db } from '@/server/db/client';
import { attachments, invoiceEntries, outboxEntries, waveContacts } from '@/server/db/schema';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { getOccasion } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { assertArea } from '@/server/permissions/principal';
import type { SendingValueContext } from '@/server/templates/sending-values';
import { sendingValueContext, sendingValues } from '@/server/templates/sending-values';
import type { TemplateProblem } from '@/server/waves/compile-template';
import { WaveAttachmentsGoneError } from '@/server/waves/errors';
import type { PlannedMail } from '@/server/waves/merge';
import type { ContactRow } from '@/server/waves/recipients';
import type { FlowWave, WaveAttachment, WaveSender } from '@/server/waves/waves';
import {
	compileFor,
	contentTooLargeForGraph,
	earlierFlowWave,
	filledWithValues,
	freeAttachments,
	freeFilesOf,
	inSchedule,
	insertFlowWave,
	insertWaveEntries,
	loggedFlowWave,
	madeWave,
	senderOf,
	waveOfRequest,
} from '@/server/waves/waves';

import type { InvoiceValuesInput } from './limits';
import { MAX_INVOICES_PER_RUN } from './limits';
import type { InvoiceBlock, InvoiceRecipient } from './recipient';
import { invoiceRecipients } from './recipient';
import { invoiceOccasion } from './suggest';
import { invalidValueKeys, invoiceValues } from './values';

/** One invoice of a run: its partner, its files and its values. */
interface InvoiceItem {
	readonly contactId: string;
	readonly attachmentIds: readonly string[];
	readonly values: InvoiceValuesInput;
}

/** What the flow confirms. */
interface InvoiceConfirmation {
	readonly occasionId: string;
	/** The key of the flow, which the page of the flow got from the server (ruling R19). */
	readonly requestId: string;
	/** When the mails may go; null: at once. */
	readonly notBefore: Date | null;
	readonly invoices: readonly InvoiceItem[];
}

/**
 * Why a confirmation made no wave. `index` is the position of the invoice in the run. The keys of
 * `values` are placeholder keys, or `invoice.currency` for a currency that is no code or has no
 * amount.
 */
type InvoiceRefusal =
	| { readonly reason: 'template'; readonly problem: TemplateProblem }
	| { readonly reason: 'recipient'; readonly index: number; readonly block: InvoiceBlock | 'gone' }
	| { readonly reason: 'files'; readonly index: number }
	| { readonly reason: 'values'; readonly index: number; readonly keys: readonly string[] }
	| { readonly reason: 'duplicateNumber'; readonly indexes: readonly number[] }
	| { readonly reason: 'graphTooLarge'; readonly index: number }
	| { readonly reason: 'changed'; readonly waveId: string }
	| { readonly reason: 'schedule' | 'stale' | 'count' };

type ConfirmedInvoices = FlowWave | { readonly refused: InvoiceRefusal };

/** The file types an invoice carries, one of each at most. */
const INVOICE_FILE_TYPES: ReadonlySet<string> = new Set(['application/pdf', 'application/xml']);

/** What a check found: the refusal, or nothing. */
type Check = InvoiceRefusal | null;

/** Thrown inside the transaction to roll it back when a file is gone. */
class FilesGoneAbortError extends Error {
	public readonly index: number;

	public constructor(index: number) {
		super('A file of an invoice is gone.');
		this.name = 'FilesGoneAbortError';
		this.index = index;
	}
}

/**
 * The invoice values a compiled mail needs: the keys of its `invoice.*` slots without a fallback,
 * but the note, whose slot is never required.
 *
 * @param mail The compiled mail.
 * @returns The keys, each once, sorted.
 */
function requiredInvoiceKeys(mail: Readonly<CompiledMail>): string[] {
	const keys = mail.slots
		.filter(({ fallback, key }) => key.startsWith('invoice.') && fallback === null)
		.map(({ key }) => key)
		.filter((key) => !OPTIONAL_SLOT_KEYS.has(key));
	return [...new Set(keys)].toSorted(compareCodePoints);
}

/**
 * The keys of the values the template uses and the invoice lacks.
 *
 * @param values The values of one invoice.
 * @param mail The compiled mail: its slots tell which values it uses.
 * @returns The keys, each once.
 */
function lackingValueKeys(
	values: Readonly<InvoiceValuesInput>,
	mail: Readonly<CompiledMail>,
): string[] {
	const given = invoiceValues(values);
	return requiredInvoiceKeys(mail).filter((key) => (given.get(key) ?? '').trim() === '');
}

/**
 * The keys of the values that are invalid, or that the template uses and the invoice lacks.
 *
 * @param values The values of one invoice.
 * @param mail The compiled mail.
 * @returns The invalid keys; only when there are none, the lacking ones.
 */
function badValueKeys(
	values: Readonly<InvoiceValuesInput>,
	mail: Readonly<CompiledMail>,
): string[] {
	const invalid = invalidValueKeys(values);
	return invalid.length > 0 ? invalid : lackingValueKeys(values, mail);
}

/**
 * Checks the values of every invoice.
 *
 * @param invoices The invoices.
 * @param mail The compiled mail.
 * @returns The refusal for the first invoice with bad values.
 */
function checkValues(invoices: readonly InvoiceItem[], mail: Readonly<CompiledMail>): Check {
	for (const [index, { values }] of invoices.entries()) {
		const keys = badValueKeys(values, mail);
		if (keys.length > 0) return { index, keys, reason: 'values' };
	}
	return null;
}

/**
 * Checks the recipient of every invoice.
 *
 * @param invoices The invoices.
 * @param recipients The partners by id.
 * @returns The refusal for the first invoice that cannot go to its partner.
 */
function checkRecipients(
	invoices: readonly InvoiceItem[],
	recipients: ReadonlyMap<string, InvoiceRecipient>,
): Check {
	for (const [index, { contactId }] of invoices.entries()) {
		const recipient = recipients.get(contactId);
		if (recipient === undefined) return { block: 'gone', index, reason: 'recipient' };
		if (recipient.block !== null) return { block: recipient.block, index, reason: 'recipient' };
	}
	return null;
}

/**
 * Whether the files of an invoice are fit: at least one, the user's own, PDF or XML, one of each
 * type at most.
 *
 * @param files The files.
 * @param userId Who confirms.
 * @returns True when fit.
 */
function filesFit(files: readonly WaveAttachment[], userId: string): boolean {
	if (files.length === 0) return false;
	if (
		files.some(
			({ createdByUserId, type }) => createdByUserId !== userId || !INVOICE_FILE_TYPES.has(type),
		)
	) {
		return false;
	}
	return new Set(files.map(({ type }) => type)).size === files.length;
}

/**
 * The free files of one invoice, or null when one is no free file of the occasion.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param ids The files.
 * @returns The files, or null.
 */
async function filesOfInvoice(
	db: Db,
	occasionId: string,
	ids: readonly string[],
): Promise<WaveAttachment[] | null> {
	try {
		return await freeAttachments(db, occasionId, ids, false);
	} catch (error) {
		if (error instanceof WaveAttachmentsGoneError) return null;
		throw error;
	}
}

/**
 * Reads the files of every invoice and checks them: free files of the occasion that the user
 * uploaded, and none that belongs to two invoices.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param userId Who confirms.
 * @param invoices The invoices.
 * @returns The refusal, or the files of each invoice.
 */
// oxlint-disable-next-line max-params -- the database, the occasion, the user and the invoices
async function readFiles(
	db: Db,
	occasionId: string,
	userId: string,
	invoices: readonly InvoiceItem[],
): Promise<InvoiceRefusal | WaveAttachment[][]> {
	const result: WaveAttachment[][] = [];
	const seen = new Set<string>();
	for (const [index, { attachmentIds }] of invoices.entries()) {
		// oxlint-disable-next-line no-await-in-loop -- one invoice after the other, the first refusal counts
		const files = await filesOfInvoice(db, occasionId, attachmentIds);
		if (files === null || !filesFit(files, userId) || files.some(({ id }) => seen.has(id))) {
			return { index, reason: 'files' };
		}
		for (const { id } of files) seen.add(id);
		result.push(files);
	}
	return result;
}

/**
 * The values the preparer fills an invoice's mail with, as far as the size is concerned: the
 * partner's values, then the invoice's own, in the order of the preparer. Never the unsubscribe
 * link: an invoice goes without one.
 *
 * @param ctx What the area's values depend on.
 * @param contact The partner.
 * @param salutation The salutation texts of the template.
 * @param values The values of the invoice.
 * @returns The value per placeholder key.
 */
// oxlint-disable-next-line max-params -- the context, the partner, the texts and the invoice
function probeValuesOf(
	ctx: Readonly<SendingValueContext>,
	contact: ContactRow,
	salutation: SalutationTexts,
	values: Readonly<InvoiceValuesInput>,
): Map<string, string> {
	const probe = sendingValues(ctx, contact, salutation);
	for (const [key, value] of invoiceValues(values)) probe.set(key, value);
	return probe;
}

/** What the Graph size probe of one invoice needs. */
interface InvoiceProbe {
	/** The invoice's files. */
	readonly files: readonly WaveAttachment[];
	/** The invoice address the mail goes to; null falls back to the sender's address. */
	readonly to: string | null;
	/** The values the preparer fills the mail with. */
	readonly values: ReadonlyMap<string, string>;
}

/**
 * The first invoice whose mail with its own values, files and recipient exceeds a Graph request.
 *
 * @param sender The sender.
 * @param mail The compiled mail.
 * @param probes What the probe of each invoice needs, in the order of the invoices.
 * @param now The `Date` header's time.
 * @returns The refusal, or nothing.
 */
// oxlint-disable-next-line max-params -- the sender, the mail, the probes and the clock
function checkGraphSize(
	sender: Readonly<WaveSender>,
	mail: CompiledMail,
	probes: readonly InvoiceProbe[],
	now: Date,
): Check {
	for (const [index, { files, to, values }] of probes.entries()) {
		const content = filledWithValues(mail, values);
		if (contentTooLargeForGraph(sender, content, files, null, now, to ?? undefined))
			return { index, reason: 'graphTooLarge' };
	}
	return null;
}

/**
 * The invoices that share a number with another invoice of the run.
 *
 * @param invoices The invoices.
 * @returns The refusal with their positions, or nothing.
 */
function checkNumbers(invoices: readonly InvoiceItem[]): Check {
	const counts = new Map<string, number>();
	for (const { values } of invoices)
		counts.set(values.number, (counts.get(values.number) ?? 0) + 1);
	const indexes = [...invoices.entries()]
		.filter(([, { values }]) => (counts.get(values.number) ?? 0) > 1)
		.map(([index]) => index);
	return indexes.length > 0 ? { indexes, reason: 'duplicateNumber' } : null;
}

/**
 * An amount with two decimals and without leading zeros, as the `numeric` column gives it back.
 *
 * @param amount The amount (`isAmount`), or null.
 * @returns E.g. `1234.50` for `1234.5`; null for null.
 */
function storedAmount(amount: string | null): string | null {
	if (amount === null) return null;
	const [whole = '', fraction = ''] = amount.split('.');
	return `${whole.replace(/^0+(?=\d)/u, '')}.${fraction.padEnd(2, '0')}`;
}

/**
 * One invoice as a later confirmation of its flow compares it: the partner, the files and the
 * values, in one text.
 *
 * @param contactId The partner.
 * @param files The files.
 * @param values The values.
 * @returns The text; equal for equal invoices.
 */
function invoiceKey(
	contactId: string | null,
	files: readonly string[],
	values: Readonly<InvoiceValuesInput>,
): string {
	const { currency, date, dueDate, note, number } = values;
	const amount = storedAmount(values.amount);
	const sorted = files.toSorted(compareCodePoints);
	return JSON.stringify([contactId, sorted, number, date, dueDate, amount, currency, note]);
}

/**
 * The invoices a wave carries, each as `invoiceKey` writes it, and all their files.
 *
 * @param db The database or transaction.
 * @param waveId The wave.
 * @returns The keys of the invoices and the ids of the files.
 */
async function madeInvoices(
	db: Db,
	waveId: string,
): Promise<{ readonly keys: string[]; readonly files: ReadonlySet<string> }> {
	const files = await db
		.select({ entryId: attachments.entryId, id: attachments.id })
		.from(attachments)
		.where(and(eq(attachments.waveId, waveId), isNotNull(attachments.entryId)));
	const rows = await db
		.select({
			amount: invoiceEntries.amount,
			contactId: waveContacts.contactId,
			currency: invoiceEntries.currency,
			date: invoiceEntries.invoiceDate,
			dueDate: invoiceEntries.dueDate,
			entryId: invoiceEntries.entryId,
			note: invoiceEntries.note,
			number: invoiceEntries.number,
		})
		.from(invoiceEntries)
		.innerJoin(outboxEntries, eq(outboxEntries.id, invoiceEntries.entryId))
		.leftJoin(
			waveContacts,
			and(eq(waveContacts.entryId, invoiceEntries.entryId), eq(waveContacts.position, 0)),
		)
		.where(eq(outboxEntries.waveId, waveId));
	const keys = rows.map(({ contactId, entryId, ...values }) =>
		invoiceKey(
			contactId,
			files.filter((file) => file.entryId === entryId).map(({ id }) => id),
			values,
		),
	);
	return { files: new Set(files.map(({ id }) => id)), keys };
}

/**
 * The answer for a flow that made its wave already: the wave when it carries the requested
 * invoices; `stale` when it carries other files, `changed` when it carries the same files with
 * another partner or other values.
 *
 * @param db The database or transaction.
 * @param made The flow's wave.
 * @param input The confirmation.
 * @returns The wave or the refusal.
 */
async function existingOrStale(
	db: Db,
	made: FlowWave,
	input: Readonly<InvoiceConfirmation>,
): Promise<ConfirmedInvoices> {
	const { files, keys } = await madeInvoices(db, made.waveId);
	const ids = new Set(input.invoices.flatMap(({ attachmentIds }) => attachmentIds));
	if (ids.size !== files.size || [...ids].some((id) => !files.has(id))) {
		return { refused: { reason: 'stale' } };
	}
	const requested = input.invoices.map(({ attachmentIds, contactId, values }) =>
		invoiceKey(contactId, attachmentIds, values),
	);
	const same =
		requested.length === keys.length &&
		requested.toSorted(compareCodePoints).join('\n') ===
			keys.toSorted(compareCodePoints).join('\n');
	return same ? made : { refused: { reason: 'changed', waveId: made.waveId } };
}

/** What the transaction needs after the checks. */
interface InvoicePlan {
	readonly occasion: OccasionRecord;
	readonly mail: CompiledMail;
	readonly template: Awaited<ReturnType<typeof compileFor>>;
	readonly sender: WaveSender;
	readonly recipients: ReadonlyMap<string, InvoiceRecipient>;
}

/**
 * Locks the files of the run (`for update`, as `confirmWave` does) and checks that every one is
 * still free.
 *
 * @param tx The transaction.
 * @param occasionId The occasion.
 * @param input The confirmation.
 * @throws {FilesGoneAbortError} With the position of the first invoice that lost a file: deleted,
 *   or taken by another wave.
 */
async function lockFiles(
	tx: Db,
	occasionId: string,
	input: Readonly<InvoiceConfirmation>,
): Promise<void> {
	const all = input.invoices.flatMap(({ attachmentIds }) => attachmentIds);
	try {
		await freeAttachments(tx, occasionId, all, true);
	} catch (error) {
		if (!(error instanceof WaveAttachmentsGoneError)) throw error;
		// The free files stay locked; a file that is gone or held by a wave never becomes free again.
		const rows = await tx
			.select({ id: attachments.id })
			.from(attachments)
			.where(freeFilesOf(occasionId, all));
		const free = new Set(rows.map(({ id }) => id));
		for (const [index, { attachmentIds }] of input.invoices.entries()) {
			if (attachmentIds.some((id) => !free.has(id))) throw new FilesGoneAbortError(index);
		}
		throw error;
	}
}

/**
 * The mails of the run: one per invoice, to the invoice address of its partner.
 *
 * @param plan The plan.
 * @param input The confirmation.
 * @returns The planned mails, in the order of the invoices.
 */
function plannedMails(plan: InvoicePlan, input: Readonly<InvoiceConfirmation>): PlannedMail[] {
	return input.invoices.map(({ contactId }) => {
		const recipient = plan.recipients.get(contactId);
		const address = recipient?.address ?? null;
		if (recipient === undefined || address === null) {
			throw new Error('The recipient of an invoice has no address.');
		}
		return { address, contacts: [recipient.contact] };
	});
}

/**
 * Inserts the entries of the wave with the values and the files of each invoice.
 *
 * @param tx The transaction.
 * @param plan The plan.
 * @param input The confirmation.
 * @param waveId The wave.
 * @param now The instant.
 * @returns The number of mails.
 */
// oxlint-disable-next-line max-params -- the transaction, the plan, the input, the wave and the clock
async function insertInvoices(
	tx: Db,
	plan: InvoicePlan,
	input: Readonly<InvoiceConfirmation>,
	waveId: string,
	now: Date,
): Promise<number> {
	const invoices = input.invoices.map((invoice) => ({ ...invoice, entryId: crypto.randomUUID() }));
	const mails = plannedMails(plan, input);
	// One entry id per invoice and mail, in their order; `insertWaveEntries` throws on any other count.
	await insertWaveEntries(tx, {
		entryIds: invoices.map(({ entryId }) => entryId),
		mails,
		notBefore: input.notBefore ?? now,
		priority: 'personal',
		senderId: plan.sender.id,
		waveId,
	});
	await tx.insert(invoiceEntries).values(
		invoices.map(({ entryId, values }) => ({
			amount: values.amount,
			currency: values.currency,
			dueDate: values.dueDate,
			entryId,
			invoiceDate: values.date,
			note: values.note,
			number: values.number,
			occasionId: plan.occasion.id,
		})),
	);
	for (const { attachmentIds, entryId } of invoices) {
		// oxlint-disable-next-line no-await-in-loop -- one statement at a time on the transaction
		await tx
			.update(attachments)
			.set({ entryId, waveId })
			.where(inArray(attachments.id, [...attachmentIds]));
	}
	return mails.length;
}

/**
 * Makes the wave in one transaction.
 *
 * @param tx The transaction.
 * @param actor Who confirms.
 * @param plan The plan.
 * @param input The confirmation.
 * @param now The instant.
 * @returns The wave, the flow's earlier wave, or `stale`.
 */
// oxlint-disable-next-line max-params -- the transaction, the actor, the plan, the input and the clock
async function createInvoiceWave(
	tx: Db,
	actor: Principal,
	plan: InvoicePlan,
	input: Readonly<InvoiceConfirmation>,
	now: Date,
): Promise<ConfirmedInvoices> {
	const { occasion } = plan;
	const { notBefore, requestId } = input;
	// No event: only a manual wave has one. Kind and link come from the occasion, which is personal
	// and sends no unsubscribe link (`occasions_date_rule_check`).
	const waveId = await insertFlowWave(tx, actor, {
		event: null,
		notBefore,
		occasion,
		requestId,
		senderId: plan.sender.id,
		template: plan.template,
	});
	if (waveId === null)
		return existingOrStale(tx, await madeWave(tx, requestId, occasion.id), input);
	await lockFiles(tx, occasion.id, input);
	const mails = await insertInvoices(tx, plan, input, waveId, now);
	return loggedFlowWave(tx, actor, { mails, notBefore, occasionId: occasion.id, waveId });
}

/**
 * Loads the occasion of the run for the lookup of an earlier wave: it needs `send` in its area and
 * must be an invoice occasion; an archived one is allowed here.
 *
 * @param db The database.
 * @param actor Who confirms.
 * @param occasionId The occasion.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When it is gone, unreadable or no invoice occasion.
 * @throws {ForbiddenError} Without `send` in the area.
 */
async function occasionOfRun(
	db: Db,
	actor: Principal,
	occasionId: string,
): Promise<OccasionRecord> {
	const occasion = await getOccasion(db, actor, occasionId);
	// Unlike a manual flow (`assertSendsByHand`): another trigger is not found, as for the flow's page.
	if (occasion.trigger !== 'invoice') throw new OccasionNotFoundError();
	assertArea(actor, occasion.areaId, 'send');
	return occasion;
}

/**
 * The first invoice too large for a Graph sender; a sender of another provider has no limit and
 * costs no query.
 *
 * @param db The database.
 * @param sender The sender.
 * @param base The occasion, the compiled mail, the template and the partners.
 * @param invoices The invoices.
 * @param files The files of each invoice, in the order of the invoices.
 * @param now The `Date` header's time.
 * @returns The refusal, or nothing.
 */
// oxlint-disable-next-line max-params -- the database, the sender, the base, the invoices, their files and the clock
async function graphSizeRefusal(
	db: Db,
	sender: Readonly<WaveSender>,
	base: Readonly<Pick<InvoicePlan, 'mail' | 'occasion' | 'recipients' | 'template'>>,
	invoices: readonly InvoiceItem[],
	files: readonly (readonly WaveAttachment[])[],
	now: Date,
): Promise<Check> {
	if (sender.provider !== 'graph') return null;
	// Runs queries in parallel: before any transaction.
	const ctx = await sendingValueContext(db, base.occasion.areaId);
	const probes = invoices.map(({ contactId, values }, index): InvoiceProbe => {
		const own = files[index];
		if (own === undefined) throw new Error('An invoice has no list of files.');
		const recipient = base.recipients.get(contactId);
		return {
			files: own,
			to: recipient?.address ?? null,
			values:
				recipient === undefined
					? invoiceValues(values)
					: probeValuesOf(ctx, recipient.contact, base.template.salutationTexts, values),
		};
	});
	return checkGraphSize(sender, base.mail, probes, now);
}

/**
 * The checks of the run that need the files and the sender: files, Graph size, numbers, start.
 *
 * @param db The database.
 * @param actor Who confirms.
 * @param input The confirmation.
 * @param base The occasion, the compiled mail, the template and the partners.
 * @param now The instant.
 * @returns The sender, or the refusal.
 */
// oxlint-disable-next-line max-params -- the database, the actor, the input, the base and the clock
async function checkFilesAndStart(
	db: Db,
	actor: Principal,
	input: Readonly<InvoiceConfirmation>,
	base: Readonly<Pick<InvoicePlan, 'mail' | 'occasion' | 'recipients' | 'template'>>,
	now: Date,
): Promise<InvoiceRefusal | WaveSender> {
	const { invoices } = input;
	const files = await readFiles(db, base.occasion.id, actor.userId, invoices);
	if ('reason' in files) return files;
	const sender = await senderOf(db, base.occasion.senderId);
	const refused =
		(await graphSizeRefusal(db, sender, base, invoices, files, now)) ?? checkNumbers(invoices);
	if (refused !== null) return refused;
	return inSchedule(input.notBefore, now) ? sender : { reason: 'schedule' };
}

/**
 * The checks of the run that need the partners and the files, in the order of Design 8.6.
 *
 * @param db The database.
 * @param actor Who confirms.
 * @param input The confirmation.
 * @param base The occasion, the template and the compiled mail.
 * @param now The instant.
 * @returns The plan, or the refusal.
 */
// oxlint-disable-next-line max-params -- the database, the actor, the input, the base and the clock
async function checkRun(
	db: Db,
	actor: Principal,
	input: Readonly<InvoiceConfirmation>,
	base: Readonly<Pick<InvoicePlan, 'mail' | 'occasion' | 'template'>>,
	now: Date,
): Promise<InvoicePlan | InvoiceRefusal> {
	const { invoices } = input;
	const recipients = await invoiceRecipients(
		db,
		invoices.map(({ contactId }) => contactId),
	);
	const early = checkValues(invoices, base.mail) ?? checkRecipients(invoices, recipients);
	if (early !== null) return early;
	const sender = await checkFilesAndStart(db, actor, input, { ...base, recipients }, now);
	return 'reason' in sender ? sender : { ...base, recipients, sender };
}

/**
 * Runs the checks before the transaction, in the order of Design 8.6.
 *
 * @param db The database.
 * @param actor Who confirms.
 * @param input The confirmation.
 * @param appOrigin The origin of the app.
 * @param now The instant.
 * @returns The plan, or the refusal.
 */
// oxlint-disable-next-line max-params -- the parameters of `confirmInvoices`
async function planInvoices(
	db: Db,
	actor: Principal,
	input: Readonly<InvoiceConfirmation>,
	appOrigin: string,
	now: Date,
): Promise<InvoicePlan | InvoiceRefusal> {
	const { length } = input.invoices;
	if (length === 0 || length > MAX_INVOICES_PER_RUN) return { reason: 'count' };
	const occasion = await invoiceOccasion(db, actor, input.occasionId);
	const template = await compileFor(db, actor, { ...occasion, event: null }, appOrigin);
	const { mail, problem } = template;
	if (problem !== null || mail === null)
		return { problem: problem ?? 'compile', reason: 'template' };
	return checkRun(db, actor, input, { mail, occasion, template }, now);
}

/**
 * The answer for a refusal. Files that are not free may be those a confirmation of the same flow
 * took while this one checked (a double click): then that wave is the answer, as `planOrMade` does
 * for a manual wave.
 *
 * @param db The database.
 * @param input The confirmation.
 * @param occasionId The occasion.
 * @param refusal The refusal.
 * @returns The flow's wave (or `stale`) for a `files` refusal when the flow made one, else the refusal.
 */
// oxlint-disable-next-line max-params -- the database, the input, the occasion and the refusal
async function refusedOrMade(
	db: Db,
	input: Readonly<InvoiceConfirmation>,
	occasionId: string,
	refusal: InvoiceRefusal,
): Promise<ConfirmedInvoices> {
	const made =
		refusal.reason === 'files' ? await waveOfRequest(db, input.requestId, occasionId) : null;
	return made === null ? { refused: refusal } : existingOrStale(db, made, input);
}

/**
 * Confirms a run of invoices as one wave (Design 8.6).
 *
 * @param db The database.
 * @param actor Who sends; needs `send` in the occasion's area and the contact list.
 * @param input The occasion, the flow's key, the start and the invoices.
 * @param appOrigin The origin of the app (`APP_URL`).
 * @param now The instant.
 * @returns The wave, or why it was refused; the wave of an earlier confirmation of the flow is
 *   marked `existing`.
 * @throws {OccasionNotFoundError} When the occasion is gone, unreadable or no invoice occasion.
 * @throws {ForbiddenError} Without `send` in the area or without the contact list.
 * @throws {OccasionInvalidError} When the occasion is archived (`archived`) and the flow made no
 *   wave.
 * @throws {OccasionChangedError} When the occasion changed while the wave was made.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function confirmInvoices(
	db: Db,
	actor: Principal,
	input: Readonly<InvoiceConfirmation>,
	appOrigin: string,
	now: Date,
): Promise<ConfirmedInvoices> {
	const occasion = await occasionOfRun(db, actor, input.occasionId);
	const made = await earlierFlowWave(db, occasion, input.requestId);
	if (made !== null) return existingOrStale(db, made, input);
	const plan = await planInvoices(db, actor, input, appOrigin, now);
	if ('reason' in plan) return refusedOrMade(db, input, occasion.id, plan);
	try {
		return await db.transaction(async (tx) => createInvoiceWave(tx, actor, plan, input, now));
	} catch (error) {
		if (!(error instanceof FilesGoneAbortError)) throw error;
		return refusedOrMade(db, input, occasion.id, { index: error.index, reason: 'files' });
	}
}

export { confirmInvoices, filesFit, requiredInvoiceKeys };
export type { ConfirmedInvoices, InvoiceConfirmation, InvoiceItem, InvoiceRefusal };
