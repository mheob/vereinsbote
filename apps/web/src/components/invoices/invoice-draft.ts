/*
 * The invoices of a run of the flow as the page holds them (Design 8): their files, what reading
 * the files gave, the partner, the values as typed and the values of the file to compare with.
 * Pure: the page keeps the drafts in its state and asks these functions what to show and whether
 * the run can be confirmed. The checks are the server's (`invalidValueKeys`), so a run the page
 * lets through is not refused for its values.
 */
import type { Locale } from '@/i18n/locale';
import { normalizeEmail } from '@/server/auth/email';
import { documentKindOf, fitsDocumentType, unsignedAmount } from '@/server/invoices/document-type';
import type { DocumentType, InvoiceValuesInput } from '@/server/invoices/limits';
import {
	DEFAULT_CURRENCY,
	isAmount,
	MAX_BUYER_EMAIL_LENGTH,
	MAX_BUYER_ID_LENGTH,
	MAX_INVOICES_PER_RUN,
} from '@/server/invoices/limits';
import type { InvoiceBlock } from '@/server/invoices/recipient';
import type { PartnerChoice, PartnerSuggestion } from '@/server/invoices/suggest';
import { INVOICE_KEYS, invalidValueKeys, isInvoiceNumber } from '@/server/invoices/values';

import type { ReadInvoice } from './read/invoice-xml';
import type { DroppedFile, PairedFiles } from './read/pairing';
import { pairFiles } from './read/pairing';
import type { FileReading } from './read/read-invoice-file';

/** One invoice of the run. */
interface InvoiceDraft {
	/** Stays the same while the invoice exists: the id of its first file. */
	readonly key: string;
	readonly files: PairedFiles;
	/** What reading its file gave; `pending` while it is read, null when it is not read. */
	readonly reading: FileReading | 'pending' | null;
	/** The confirmed partner, or null. */
	readonly partner: PartnerChoice | null;
	/** The partners the buyer of the file matches. */
	readonly suggestions: readonly PartnerSuggestion[];
	/** The values as typed (or taken from the file). */
	readonly values: InvoiceValuesInput;
	/** The values the file gave, to tell a change (Design 8.3). */
	readonly fromFile: Partial<InvoiceValuesInput>;
	/** When a wave of the occasion sent this number before, as an ISO instant (Design 8.4). */
	readonly sentAt: string | null;
	/** Whether the last check of its number failed, so `sentAt` may miss a wave. */
	readonly numberUnchecked: boolean;
}

/** What an invoice warns about; warnings do not keep it from going out. */
type DraftWarning =
	| { readonly kind: 'buyerEmail' }
	| { readonly kind: 'changed'; readonly key: keyof InvoiceValuesInput; readonly fromFile: string }
	| { readonly kind: 'sent'; readonly at: string }
	| { readonly kind: 'unchecked' };

/** What keeps an invoice from going out. */
type DraftBlock =
	| { readonly kind: 'reading' }
	| { readonly kind: 'otherDocumentType' }
	| { readonly kind: 'recipient'; readonly block: InvoiceBlock }
	| { readonly kind: 'missing'; readonly keys: readonly string[] }
	| { readonly kind: 'invalid'; readonly keys: readonly string[] }
	| { readonly kind: 'noPartner' }
	| { readonly kind: 'duplicateNumber' };

/** What the checks of an invoice depend on besides the run. */
interface DraftContext {
	readonly documentType: DocumentType;
	/** The `invoice.*` keys the template needs (`InvoiceFlowPage.requiredKeys`). */
	readonly requiredKeys: readonly string[];
}

/** The files of the run, in the order they were uploaded, and the invoices they make. */
interface InvoiceRun {
	readonly files: readonly DroppedFile[];
	readonly drafts: readonly InvoiceDraft[];
}

/** The buyer a file names, as the partner suggestion and the partner form take it. */
interface Buyer {
	readonly name: string | null;
	/** The e-mail as written in the file; null when there is none or it is too long to look up. */
	readonly email: string | null;
	/** The identifier (BT-46); null when there is none or it is too long to look up. */
	readonly id: string | null;
}

/** One invoice as the confirmation sends it (`InvoiceItem` of the server). */
interface ConfirmedItem {
	readonly contactId: string;
	readonly attachmentIds: readonly string[];
	readonly values: InvoiceValuesInput;
}

/** A run without files. */
const EMPTY_RUN: InvoiceRun = { drafts: [], files: [] };

/** The id of a file `admitsFile` tries; no attachment id has this form. */
const PROBE_ID = 'probe:file';

/** The values of a new invoice. */
const EMPTY_VALUES: InvoiceValuesInput = {
	amount: null,
	currency: DEFAULT_CURRENCY,
	date: null,
	dueDate: null,
	note: '',
	number: '',
};

/** The values that can be required, in the order of the form. */
const REQUIRABLE: readonly (readonly [string, keyof InvoiceValuesInput])[] = [
	[INVOICE_KEYS.number, 'number'],
	[INVOICE_KEYS.date, 'date'],
	[INVOICE_KEYS.dueDate, 'dueDate'],
	[INVOICE_KEYS.amount, 'amount'],
];

/** The values a file gives, in the order the warnings name them. */
const FILE_VALUES: readonly (keyof InvoiceValuesInput)[] = [
	'number',
	'date',
	'dueDate',
	'amount',
	'currency',
];

/** An amount as typed: digits, then a comma or a point with one or two decimals. */
const TYPED_AMOUNT = /^\d{1,12}(?:[,.]\d{1,2})?$/u;

/**
 * An amount in the one form the server stores: no leading zeros, a point and two decimals.
 *
 * @param amount An amount with a point (`isAmount`).
 * @returns E.g. `1234.50` for `01234.5`; null for a text that is no amount.
 */
function canonicalAmount(amount: string): string | null {
	if (!isAmount(amount)) return null;
	const [whole = '', decimals = ''] = amount.split('.');
	return `${whole.replace(/^0+(?=\d)/u, '')}.${decimals.padEnd(2, '0')}`;
}

/**
 * Reads an amount as typed: a comma or a point before at most two decimals, no thousands
 * separators. Nothing is rounded: a text with more decimals is no amount.
 *
 * @param text The text of the field.
 * @returns The amount with a point and two decimals, or null.
 */
function parseAmountInput(text: string): string | null {
	const trimmed = text.trim();
	return TYPED_AMOUNT.test(trimmed) ? canonicalAmount(trimmed.replace(',', '.')) : null;
}

/**
 * An amount as the field shows it: with the decimal mark of the language, without separators.
 *
 * @param amount The amount with a point.
 * @param locale The language of the page.
 * @returns E.g. `1234,56` in German.
 */
function formatAmountInput(amount: string, locale: Locale): string {
	return locale === 'de' ? amount.replace('.', ',') : amount;
}

/**
 * The files of an invoice.
 *
 * @param files The paired files.
 * @returns The PDF, then the XML, each when there is one.
 */
function filesOf(files: PairedFiles): DroppedFile[] {
	return [files.pdf, files.xml].filter((file) => file !== null);
}

/**
 * The file an invoice reads its values from: the XML, else the PDF.
 *
 * @param files The paired files.
 * @returns The file's id.
 */
function sourceOf(files: PairedFiles): string | undefined {
	return (files.xml ?? files.pdf)?.id;
}

/**
 * A new invoice of some files.
 *
 * @param files The files.
 * @returns The invoice, to be read.
 */
function newDraft(files: PairedFiles): InvoiceDraft {
	return {
		files,
		fromFile: {},
		key: sourceOf({ pdf: files.pdf, xml: null }) ?? sourceOf(files) ?? '',
		numberUnchecked: false,
		partner: null,
		reading: 'pending',
		sentAt: null,
		suggestions: [],
		values: EMPTY_VALUES,
	};
}

/**
 * An invoice with other files: read again when the file to read changed.
 *
 * @param draft The invoice.
 * @param files Its files now.
 * @returns The invoice, the same object when nothing changed.
 */
function withFiles(draft: InvoiceDraft, files: PairedFiles): InvoiceDraft {
	if (files.pdf?.id === draft.files.pdf?.id && files.xml?.id === draft.files.xml?.id) return draft;
	const reread = sourceOf(files) !== sourceOf(draft.files);
	return { ...draft, files, ...(reread ? { reading: 'pending' as const } : {}) };
}

/**
 * The invoices so far with the files that are still in the run; an invoice without files ends.
 *
 * @param previous The invoices so far.
 * @param files All files of the run.
 * @returns The invoices that keep a file.
 */
function keptDrafts(
	previous: readonly InvoiceDraft[],
	files: readonly DroppedFile[],
): InvoiceDraft[] {
	const present = new Map(files.map((file) => [file.id, file]));
	const still = (file: DroppedFile | null): DroppedFile | null =>
		file === null ? null : (present.get(file.id) ?? null);
	return previous
		.map((draft) => withFiles(draft, { pdf: still(draft.files.pdf), xml: still(draft.files.xml) }))
		.filter(({ files: own }) => own.pdf !== null || own.xml !== null);
}

/**
 * The invoice that holds a file of a pair.
 *
 * @param drafts The invoices.
 * @param pair The files of a pair.
 * @returns Its position; -1 when none holds one.
 */
function ownerOf(drafts: readonly InvoiceDraft[], pair: PairedFiles): number {
	const ids = new Set(filesOf(pair).map(({ id }) => id));
	return drafts.findIndex(({ files: own }) => filesOf(own).some(({ id }) => ids.has(id)));
}

/**
 * The invoices of the run's files (Design 8.1): an invoice keeps what it had, a file joins an
 * invoice of the same name that lacks its type, every other file makes a new invoice, up to
 * `MAX_INVOICES_PER_RUN`.
 *
 * @param previous The invoices so far.
 * @param files All files of the run, in the order they were dropped.
 * @returns The invoices; a file that would make one more than allowed belongs to none.
 */
function draftsFromFiles(
	previous: readonly InvoiceDraft[],
	files: readonly DroppedFile[],
): InvoiceDraft[] {
	const kept = keptDrafts(previous, files);
	const known = new Set(kept.flatMap(({ files: own }) => filesOf(own).map(({ id }) => id)));
	const fresh = files.filter(({ id }) => !known.has(id));
	const singles = kept.filter(({ files: own }) => own.pdf === null || own.xml === null);
	const drafts = [...kept];
	for (const pair of pairFiles([...singles.flatMap(({ files: own }) => filesOf(own)), ...fresh])) {
		const owner = ownerOf(drafts, pair);
		const draft = drafts[owner];
		if (draft !== undefined) drafts[owner] = withFiles(draft, pair);
		else if (drafts.length < MAX_INVOICES_PER_RUN) drafts.push(newDraft(pair));
	}
	return drafts;
}

/**
 * The files another invoice could take for „XML zuordnen“ or „PDF zuordnen“: the files of the
 * other invoices that have only a file of the type the invoice lacks.
 *
 * @param drafts The invoices.
 * @param key The invoice that lacks a file.
 * @returns The files; none when the invoice has both.
 */
function assignableFiles(drafts: readonly InvoiceDraft[], key: string): DroppedFile[] {
	const target = drafts.find((draft) => draft.key === key);
	if (target === undefined || (target.files.pdf !== null) === (target.files.xml !== null)) {
		return [];
	}
	const lacking = target.files.pdf === null ? 'pdf' : 'xml';
	const other = lacking === 'pdf' ? 'xml' : 'pdf';
	return drafts
		.filter((draft) => draft.key !== key && draft.files[other] === null)
		.map((draft) => draft.files[lacking])
		.filter((file) => file !== null);
}

/**
 * Moves the single file of another invoice to an invoice that lacks its type; the other invoice
 * ends.
 *
 * @param drafts The invoices.
 * @param key The invoice that takes the file.
 * @param fileId The file.
 * @returns The invoices.
 */
function assignFile(drafts: readonly InvoiceDraft[], key: string, fileId: string): InvoiceDraft[] {
	const file = assignableFiles(drafts, key).find(({ id }) => id === fileId);
	if (file === undefined) return [...drafts];
	return drafts
		.filter((draft) => draft.key === key || !filesOf(draft.files).some(({ id }) => id === fileId))
		.map((draft) => {
			if (draft.key !== key) return draft;
			const files =
				file.type === 'application/pdf'
					? { ...draft.files, pdf: file }
					: { ...draft.files, xml: file };
			return withFiles(draft, files);
		});
}

/**
 * The values a read document gives.
 *
 * @param invoice What was read.
 * @returns The values; the amount without its sign, in the stored form when it is one.
 */
function valuesOfFile(invoice: Readonly<ReadInvoice>): Partial<InvoiceValuesInput> {
	const number = invoice.number?.trim() ?? '';
	const currency = invoice.currency?.trim().toUpperCase() ?? '';
	const amount = invoice.payable === null ? null : unsignedAmount(invoice.payable.trim());
	return {
		...(number === '' ? {} : { number }),
		...(invoice.date === null ? {} : { date: invoice.date }),
		...(invoice.dueDate === null ? {} : { dueDate: invoice.dueDate }),
		...(amount === null ? {} : { amount: canonicalAmount(amount) ?? amount }),
		...(currency === '' ? {} : { currency }),
	};
}

/**
 * Takes the values of a read file into an invoice (Design 8.2): only where nothing was typed, the
 * amount with its currency (`EUR` unless the file names one), the amount of a credit note without
 * its sign (8.4). An amount that is not one the server takes (more than two decimals, zero) is not
 * taken: nothing is rounded. A file of the other document type is taken as read; it blocks.
 *
 * @param draft The invoice.
 * @param reading What reading its file gave.
 * @param documentType The occasion's document type.
 * @returns The invoice.
 */
function applyReading(
	draft: InvoiceDraft,
	reading: FileReading,
	documentType: DocumentType,
): InvoiceDraft {
	if (!reading.ok) return { ...draft, fromFile: {}, reading };
	if (!fitsDocumentType(documentType, documentKindOf(reading.invoice))) {
		return { ...draft, fromFile: {}, reading };
	}
	const fromFile = valuesOfFile(reading.invoice);
	const { values } = draft;
	const amount = typeof fromFile.amount === 'string' ? canonicalAmount(fromFile.amount) : null;
	const takesAmount = values.amount === null;
	return {
		...draft,
		fromFile,
		reading,
		values: {
			...values,
			amount: takesAmount ? amount : values.amount,
			currency: takesAmount ? (fromFile.currency ?? DEFAULT_CURRENCY) : values.currency,
			date: values.date ?? fromFile.date ?? null,
			dueDate: values.dueDate ?? fromFile.dueDate ?? null,
			number: values.number.trim() === '' ? (fromFile.number ?? values.number) : values.number,
		},
	};
}

/**
 * Whether the file named an amount that was not taken, because the server would not take it.
 *
 * @param draft The invoice.
 * @returns True then; the page says so at the field.
 */
function amountNotTaken(draft: InvoiceDraft): boolean {
	const { amount } = draft.fromFile;
	return typeof amount === 'string' && canonicalAmount(amount) === null;
}

/**
 * The values as the server gets them: the number and the note trimmed (the note keeps its inner
 * line breaks), a currency only with an amount.
 *
 * @param values The values as typed.
 * @returns The values to confirm.
 */
function itemValues(values: Readonly<InvoiceValuesInput>): InvoiceValuesInput {
	return {
		...values,
		currency: values.amount === null ? null : (values.currency?.trim() ?? DEFAULT_CURRENCY),
		note: values.note.trim(),
		number: values.number.trim(),
	};
}

/**
 * Whether a value differs from the file's: compared as the server stores it. A value the file gave
 * and the user cleared differs, too; the file's amount that was not taken (`amountNotTaken`) and
 * the currency of a cleared amount do not.
 *
 * @param key The value.
 * @param typed The values as typed.
 * @param inFile The file's version.
 * @returns True when the value differs from the file's.
 */
function differs(
	key: keyof InvoiceValuesInput,
	typed: InvoiceValuesInput,
	inFile: string,
): boolean {
	const value = itemValues(typed)[key];
	if (value === null || value === '') {
		if (key === 'currency') return false;
		return key !== 'amount' || canonicalAmount(inFile) !== null;
	}
	if (key === 'amount') return (canonicalAmount(value) ?? value) !== inFile;
	return value !== inFile;
}

/**
 * The warnings of an invoice (Design 8.3, 8.4): the buyer's e-mail is no address of the partner,
 * a value differs from the file, the number went out before or could not be checked.
 *
 * @param draft The invoice.
 * @returns The warnings.
 */
function warningsOf(draft: InvoiceDraft): DraftWarning[] {
	const { partner, reading } = draft;
	const buyer =
		reading !== null && reading !== 'pending' && reading.ok
			? normalizeEmail(reading.invoice.buyerEmail ?? '')
			: '';
	const otherEmail =
		partner !== null && buyer !== '' && buyer !== partner.email && buyer !== partner.invoiceEmail;
	const changed = FILE_VALUES.flatMap((key): DraftWarning[] => {
		const inFile = draft.fromFile[key];
		return typeof inFile === 'string' && differs(key, draft.values, inFile)
			? [{ fromFile: inFile, key, kind: 'changed' }]
			: [];
	});
	return [
		...(otherEmail ? [{ kind: 'buyerEmail' as const }] : []),
		...changed,
		...(draft.sentAt === null ? [] : [{ at: draft.sentAt, kind: 'sent' as const }]),
		...(draft.numberUnchecked ? [{ kind: 'unchecked' as const }] : []),
	];
}

/**
 * The values an invoice needs: the template's, and always the number (Design 8.4).
 *
 * @param requiredKeys The `invoice.*` keys the template needs.
 * @returns The keys.
 */
function requiredOf(requiredKeys: readonly string[]): ReadonlySet<string> {
	return new Set([INVOICE_KEYS.number, ...requiredKeys]);
}

/**
 * The required values an invoice lacks.
 *
 * @param values The values to confirm.
 * @param requiredKeys The keys the template needs.
 * @returns The keys, the number always among them when it lacks, in the order of the form.
 */
function missingKeys(values: InvoiceValuesInput, requiredKeys: readonly string[]): string[] {
	const required = requiredOf(requiredKeys);
	return REQUIRABLE.filter(
		([key, field]) => required.has(key) && (values[field] === null || values[field] === ''),
	).map(([key]) => key);
}

/**
 * Whether the invoice's file is of the other document type.
 *
 * @param draft The invoice.
 * @param documentType The occasion's document type.
 * @returns True for a credit note in an occasion for invoices and the other way round.
 */
function ofOtherType(draft: InvoiceDraft, documentType: DocumentType): boolean {
	const { reading } = draft;
	if (reading === null || reading === 'pending' || !reading.ok) return false;
	return !fitsDocumentType(documentType, documentKindOf(reading.invoice));
}

/**
 * What keeps an invoice from going to its partner: none confirmed, or one it cannot go to.
 *
 * @param partner The confirmed partner, or null.
 * @returns The blocks.
 */
function partnerBlocks(partner: PartnerChoice | null): DraftBlock[] {
	if (partner === null) return [{ kind: 'noPartner' }];
	return partner.block === null ? [] : [{ block: partner.block, kind: 'recipient' }];
}

/**
 * What keeps the values of an invoice from going out: a required one lacks or one is invalid.
 *
 * @param values The values to confirm.
 * @param requiredKeys The keys the template needs.
 * @returns The blocks; a lacking value is not named invalid too.
 */
function valueBlocks(values: InvoiceValuesInput, requiredKeys: readonly string[]): DraftBlock[] {
	const missing = missingKeys(values, requiredKeys);
	const invalid = invalidValueKeys(values).filter((key) => !missing.includes(key));
	return [
		...(missing.length > 0 ? [{ keys: missing, kind: 'missing' as const }] : []),
		...(invalid.length > 0 ? [{ keys: invalid, kind: 'invalid' as const }] : []),
	];
}

/**
 * What keeps an invoice of the run from going out: its file is read or of the other document type,
 * it has no partner or one it cannot go to, a required value lacks or one is invalid, or another
 * invoice of the run has its number.
 *
 * @param drafts The invoices of the run.
 * @param index The invoice.
 * @param context The occasion's document type and the keys its template needs.
 * @returns The blocks; none when it can go out.
 */
function blocksOf(
	drafts: readonly InvoiceDraft[],
	index: number,
	context: Readonly<DraftContext>,
): DraftBlock[] {
	const draft = drafts[index];
	if (draft === undefined) return [];
	if (draft.reading === 'pending') return [{ kind: 'reading' }];
	if (ofOtherType(draft, context.documentType)) return [{ kind: 'otherDocumentType' }];
	const values = itemValues(draft.values);
	const duplicate =
		values.number !== '' &&
		drafts.some((other, at) => at !== index && other.values.number.trim() === values.number);
	return [
		...partnerBlocks(draft.partner),
		...valueBlocks(values, context.requiredKeys),
		...(duplicate ? [{ kind: 'duplicateNumber' as const }] : []),
	];
}

/**
 * The invoices as the confirmation sends them.
 *
 * @param drafts The invoices of the run.
 * @param context The occasion's document type and the keys its template needs.
 * @returns The invoices with their partner, files and values; null while there is none or one is
 *   blocked.
 */
function confirmationOf(
	drafts: readonly InvoiceDraft[],
	context: Readonly<DraftContext>,
): ConfirmedItem[] | null {
	if (drafts.length === 0) return null;
	const items: ConfirmedItem[] = [];
	for (const [index, draft] of drafts.entries()) {
		if (draft.partner === null || blocksOf(drafts, index, context).length > 0) return null;
		items.push({
			attachmentIds: filesOf(draft.files).map(({ id }) => id),
			contactId: draft.partner.contactId,
			values: itemValues(draft.values),
		});
	}
	return items;
}

/**
 * How many partners the invoices go to.
 *
 * @param drafts The invoices.
 * @returns The number of different confirmed partners.
 */
function partnerCount(drafts: readonly InvoiceDraft[]): number {
	return new Set(drafts.flatMap(({ partner }) => (partner === null ? [] : [partner.contactId])))
		.size;
}

/**
 * The numbers of the run, to ask which went out before.
 *
 * @param drafts The invoices.
 * @returns The trimmed numbers, each once, without those no invoice can have (`isInvoiceNumber`).
 */
function numbersOf(drafts: readonly InvoiceDraft[]): string[] {
	return [...new Set(drafts.map(({ values }) => values.number.trim()))].filter((number) =>
		isInvoiceNumber(number),
	);
}

/**
 * Marks the invoices whose number went out before, after a check of the run's numbers. Only an
 * invoice whose number the check asked about (or that has no number a check asks about) takes the
 * answer; a number typed since stays as it is.
 *
 * @param drafts The invoices.
 * @param sent When each number went out, by number.
 * @param asked The numbers the answered check asked about.
 * @returns The invoices, the same objects where nothing changed.
 */
function withSent(
	drafts: readonly InvoiceDraft[],
	sent: ReadonlyMap<string, string>,
	asked: ReadonlySet<string>,
): InvoiceDraft[] {
	return drafts.map((draft) => {
		const number = draft.values.number.trim();
		if (isInvoiceNumber(number) && !asked.has(number)) return draft;
		const sentAt = sent.get(number) ?? null;
		return sentAt === draft.sentAt && !draft.numberUnchecked
			? draft
			: { ...draft, numberUnchecked: false, sentAt };
	});
}

/**
 * Marks the invoices whose number a failed check asked for (Design 8.4): it is not known whether
 * a wave sent it before.
 *
 * @param drafts The invoices.
 * @param numbers The numbers the check asked for.
 * @returns The invoices, the same objects where nothing changed.
 */
function withUncheckedNumbers(
	drafts: readonly InvoiceDraft[],
	numbers: ReadonlySet<string>,
): InvoiceDraft[] {
	return drafts.map((draft) =>
		draft.numberUnchecked || !numbers.has(draft.values.number.trim())
			? draft
			: { ...draft, numberUnchecked: true },
	);
}

/**
 * Where the focus goes once an invoice is removed: to the invoice that followed it, else to the one
 * before it.
 *
 * @param before The invoices before the removal.
 * @param after The invoices after it.
 * @param key The removed invoice.
 * @returns The key of that invoice; null when none is left (the focus goes to the file chooser).
 */
function focusAfterRemoval(
	before: readonly InvoiceDraft[],
	after: readonly InvoiceDraft[],
	key: string,
): string | null {
	const left = new Set(after.map((draft) => draft.key));
	const index = before.findIndex((draft) => draft.key === key);
	const following = before.slice(index + 1).find((draft) => left.has(draft.key));
	const preceding = before.slice(0, Math.max(index, 0)).findLast((draft) => left.has(draft.key));
	return (following ?? preceding)?.key ?? null;
}

/**
 * The run with one more uploaded file.
 *
 * @param run The run.
 * @param file The file.
 * @returns The run with the file and its invoices formed anew.
 */
function withUploadedFile(run: InvoiceRun, file: DroppedFile): InvoiceRun {
	const files = [...run.files, file];
	return { drafts: draftsFromFiles(run.drafts, files), files };
}

/**
 * The run without some files: an invoice loses them, one left without a file ends.
 *
 * @param run The run.
 * @param removed The ids of the removed files.
 * @returns The run; the same object when none of its files was removed.
 */
function withoutFiles(run: InvoiceRun, removed: ReadonlySet<string>): InvoiceRun {
	if (!run.files.some(({ id }) => removed.has(id))) return run;
	const files = run.files.filter(({ id }) => !removed.has(id));
	return { drafts: draftsFromFiles(run.drafts, files), files };
}

/**
 * Whether a file would belong to an invoice of the run: it pairs with one, or the run has room
 * for one more invoice. Asked before the file is uploaded.
 *
 * @param run The run.
 * @param file The file's name and type; its id is not looked at.
 * @returns False when it would make one invoice more than allowed.
 */
function admitsFile(run: InvoiceRun, file: Omit<DroppedFile, 'id'>): boolean {
	const probe: DroppedFile = { ...file, id: PROBE_ID };
	return draftsFromFiles(run.drafts, [...run.files, probe]).some((draft) =>
		filesOf(draft.files).some(({ id }) => id === PROBE_ID),
	);
}

/**
 * The run with one invoice changed.
 *
 * @param run The run.
 * @param key The invoice.
 * @param update Changes it.
 * @returns The run; the same object when the invoice is gone or did not change.
 */
function updateDraft(
	run: InvoiceRun,
	key: string,
	update: (draft: InvoiceDraft) => InvoiceDraft,
): InvoiceRun {
	const index = run.drafts.findIndex((draft) => draft.key === key);
	const draft = run.drafts[index];
	if (draft === undefined) return run;
	const changed = update(draft);
	if (changed === draft) return run;
	return { ...run, drafts: run.drafts.with(index, changed) };
}

/**
 * The text of a file for the suggestion, when it is short enough to look up.
 *
 * @param text The text as written in the file.
 * @param max The most characters the suggestion takes.
 * @returns The trimmed text; null when it is empty or longer.
 */
function bounded(text: string | null, max: number): string | null {
	const trimmed = text?.trim() ?? '';
	return trimmed === '' || trimmed.length > max ? null : trimmed;
}

/**
 * The buyer the file of an invoice names (Design 8.2): for the suggestion and to fill the form of
 * a new partner.
 *
 * @param draft The invoice.
 * @param draft.reading What reading its file gave.
 * @returns The buyer; null while the file is read or when it gave no invoice.
 */
function buyerOf({ reading }: Pick<InvoiceDraft, 'reading'>): Buyer | null {
	if (reading === null || reading === 'pending' || !reading.ok) return null;
	const { buyerEmail, buyerId, buyerName } = reading.invoice;
	return {
		email: bounded(buyerEmail, MAX_BUYER_EMAIL_LENGTH),
		id: bounded(buyerId, MAX_BUYER_ID_LENGTH),
		name: bounded(buyerName, Number.POSITIVE_INFINITY),
	};
}

/**
 * The values the preview can show: those the server would take, the others left out (an amount
 * without its currency, a currency without an amount).
 *
 * @param values The values as typed.
 * @returns The values for `invoiceValues`.
 */
function shownValues(values: Readonly<InvoiceValuesInput>): InvoiceValuesInput {
	const confirmed = itemValues(values);
	const invalid = new Set(invalidValueKeys(confirmed));
	const amountShown = !invalid.has(INVOICE_KEYS.amount) && !invalid.has('invoice.currency');
	return {
		...confirmed,
		amount: amountShown ? confirmed.amount : null,
		currency: amountShown ? confirmed.currency : null,
		date: invalid.has(INVOICE_KEYS.date) ? null : confirmed.date,
		dueDate: invalid.has(INVOICE_KEYS.dueDate) ? null : confirmed.dueDate,
	};
}

export {
	admitsFile,
	amountNotTaken,
	applyReading,
	assignableFiles,
	assignFile,
	blocksOf,
	buyerOf,
	confirmationOf,
	draftsFromFiles,
	EMPTY_RUN,
	filesOf,
	focusAfterRemoval,
	formatAmountInput,
	itemValues,
	numbersOf,
	parseAmountInput,
	partnerCount,
	requiredOf,
	shownValues,
	sourceOf,
	updateDraft,
	warningsOf,
	withoutFiles,
	withSent,
	withUncheckedNumbers,
	withUploadedFile,
};
export type {
	Buyer,
	ConfirmedItem,
	DraftBlock,
	DraftContext,
	DraftWarning,
	InvoiceDraft,
	InvoiceRun,
};
export type { DroppedFile } from './read/pairing';
