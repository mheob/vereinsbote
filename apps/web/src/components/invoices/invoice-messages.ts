/*
 * The texts of the invoice flow that depend on what an invoice holds or what the server returned:
 * the reading of a file, the blocks and warnings of an invoice, the refusals of a confirmation and
 * of an upload. Pure: the components translate what these return. Texts that name the document
 * follow the occasion's document type; the fixed sentences of the design stay as written. No
 * message carries a partner's data.
 */
import type { Message } from '@/components/sending/send-messages';
import { attachmentFailureMessage, problemMessage } from '@/components/sending/send-messages';
import type { Locale } from '@/i18n/locale';
import type { MessageKey } from '@/i18n/translate';
import type { AttachmentFailure } from '@/server/attachments/failures';
import { formatCalendarDate, formatClubDate } from '@/server/contacts/calendar';
import type { InvoiceRefusal } from '@/server/invoices/confirm';
import type { DocumentType, InvoiceValuesInput } from '@/server/invoices/limits';
import { MAX_INVOICES_PER_RUN } from '@/server/invoices/limits';
import type { InvoiceBlock } from '@/server/invoices/recipient';
import type { EditorPlaceholder } from '@/server/templates/editor-placeholders';
import { placeholderLabel } from '@/server/templates/editor-placeholders';

import { formatAmountInput } from './amount-input';
import type { DraftBlock, DraftWarning, InvoiceDraft } from './invoice-draft';

/** Names placeholder keys by their labels, in one line. */
type Names = (keys: readonly string[]) => string;

/** The key `invalidValueKeys` names a currency by; it is no placeholder. */
const CURRENCY_KEY = 'invoice.currency';

/** The placeholder key of each value an invoice warns about. */
const VALUE_KEYS: Readonly<Record<keyof InvoiceValuesInput, string>> = {
	amount: 'invoice.amount',
	currency: CURRENCY_KEY,
	date: 'invoice.date',
	dueDate: 'invoice.dueDate',
	note: 'invoice.note',
	number: 'invoice.number',
};

const READING_FAILURES = {
	doctype: 'invoices.reading.doctype',
	noXml: 'invoices.reading.noXml',
	notInvoice: 'invoices.reading.notInvoice',
	tooLarge: 'invoices.reading.tooLarge',
	unreadable: 'invoices.reading.unreadable',
} as const satisfies Readonly<Record<string, MessageKey>>;

/**
 * A message without parameters.
 *
 * @param key The text.
 * @returns The message.
 */
function plain(key: MessageKey): Message {
	return { key, params: {} };
}

/**
 * The names of values: the label of each placeholder, „Währung“ for the currency.
 *
 * @param keys The keys.
 * @param placeholders The placeholders of the area.
 * @param t The translation function.
 * @returns The names, comma separated.
 */
function valueNames(
	keys: readonly string[],
	placeholders: readonly EditorPlaceholder[],
	t: (key: MessageKey) => string,
): string {
	return keys
		.map((key) =>
			key === CURRENCY_KEY ? t('invoices.currency') : placeholderLabel(key, placeholders, t),
		)
		.join(', ');
}

/**
 * The heading of an invoice: „Rechnung 1“ or „Gutschrift 1“.
 *
 * @param documentType The occasion's document type.
 * @param index The invoice's position in the run.
 * @returns The message.
 */
function cardHeading(documentType: DocumentType, index: number): Message {
	return { key: `invoices.card.${documentType}`, params: { number: index + 1 } };
}

/**
 * What reading an invoice's file gave.
 *
 * @param reading The reading, `pending` while it runs, null when the file is not read.
 * @returns The message; null for no reading.
 */
function readingMessage(reading: InvoiceDraft['reading']): Message | null {
	if (reading === null) return null;
	if (reading === 'pending') return plain('invoices.reading.pending');
	if (reading.ok) return plain(`invoices.reading.${reading.source}`);
	return plain(READING_FAILURES[reading.reason]);
}

/**
 * Why an invoice cannot go to its partner.
 *
 * @param block The block of the partner, or `gone`.
 * @returns The key of the text.
 */
function recipientMessage(block: InvoiceBlock | 'gone'): MessageKey {
	return `invoices.recipient.${block}`;
}

/**
 * What keeps an invoice from going out.
 *
 * @param block The block.
 * @param documentType The occasion's document type.
 * @param names Names the values by their labels.
 * @returns The message.
 */
function blockMessage(block: DraftBlock, documentType: DocumentType, names: Names): Message {
	switch (block.kind) {
		case 'reading': {
			return plain('invoices.block.reading');
		}
		case 'otherDocumentType': {
			return plain(
				documentType === 'invoice'
					? 'invoices.block.creditNoteInInvoices'
					: 'invoices.block.invoiceInCreditNotes',
			);
		}
		case 'recipient': {
			return plain(recipientMessage(block.block));
		}
		case 'missing': {
			return { key: 'invoices.block.missing', params: { list: names(block.keys) } };
		}
		case 'invalid': {
			return { key: 'invoices.block.invalid', params: { list: names(block.keys) } };
		}
		case 'noPartner': {
			return plain('invoices.block.noPartner');
		}
		case 'duplicateNumber': {
			return plain(`invoices.block.duplicateNumber.${documentType}`);
		}
		default: {
			throw new TypeError('Unknown block.');
		}
	}
}

/**
 * A value as the page shows it, typed or as in the file.
 *
 * @param key The value.
 * @param value The value: an amount with a point, a date as `YYYY-MM-DD`.
 * @param locale The language of the page.
 * @returns The amount with the language's decimal mark, a date in the language, else the text.
 */
function shownValue(key: keyof InvoiceValuesInput, value: string, locale: Locale): string {
	if (key === 'amount') return formatAmountInput(value, locale);
	if (key === 'date' || key === 'dueDate') return formatCalendarDate(value, locale);
	return value;
}

/**
 * What an invoice warns about.
 *
 * @param warning The warning.
 * @param names Names the values by their labels.
 * @param locale The language of the page, for dates and amounts.
 * @returns The message.
 */
function warningMessage(warning: DraftWarning, names: Names, locale: Locale): Message {
	if (warning.kind === 'buyerEmail') return plain('invoices.warning.buyerEmail');
	if (warning.kind === 'unchecked') return plain('invoices.warning.unchecked');
	if (warning.kind === 'sent') {
		return {
			key: 'invoices.warning.sent',
			params: { date: formatClubDate(new Date(warning.at), locale) },
		};
	}
	return {
		key: 'invoices.warning.changed',
		params: {
			field: names([VALUE_KEYS[warning.key]]),
			value: shownValue(warning.key, warning.fromFile, locale),
		},
	};
}

/**
 * What an invoice warns about in the confirmation dialog: a changed value with both versions
 * (Design 8.5), the others as at the invoice.
 *
 * @param warning The warning.
 * @param values The values as they will go out.
 * @param shown How the page shows values.
 * @param shown.locale The language of the page.
 * @param shown.names Names the values by their labels.
 * @returns The message.
 */
function confirmWarningMessage(
	warning: DraftWarning,
	values: Readonly<InvoiceValuesInput>,
	{ locale, names }: Readonly<{ locale: Locale; names: Names }>,
): Message {
	if (warning.kind !== 'changed') return warningMessage(warning, names, locale);
	const typed = (values[warning.key] ?? '').trim();
	const fromFile = shownValue(warning.key, warning.fromFile, locale);
	const field = names([VALUE_KEYS[warning.key]]);
	// A cleared value has no shown form (a date or an amount cannot format an empty text).
	if (typed === '') return { key: 'invoices.warning.changedEmpty', params: { field, fromFile } };
	return {
		key: 'invoices.warning.changedBoth',
		params: { field, fromFile, value: shownValue(warning.key, typed, locale) },
	};
}

/**
 * What the confirmation dialog says about the check of the numbers (Design 8.4, WCAG 4.1.3): that it
 * runs, that it failed, or, when a check ran while the dialog was open, its result.
 *
 * @param state How the check stands.
 * @param state.checking Whether the numbers are being checked.
 * @param state.sawCheck Whether a check ran while the dialog was open.
 * @param state.unchecked Whether an invoice's number could not be checked.
 * @param state.sent How many invoices carry a number that went out before.
 * @returns The message; null when there is nothing to say.
 */
function numbersCheckMessage({
	checking,
	sawCheck,
	sent,
	unchecked,
}: Readonly<{
	checking: boolean;
	sawCheck: boolean;
	sent: number;
	unchecked: boolean;
}>): Message | null {
	if (checking) return plain('invoices.confirmChecking');
	if (unchecked) return plain('invoices.confirmNumbersFailed');
	if (!sawCheck) return null;
	if (sent === 0) return plain('invoices.confirmChecked');
	return {
		key: sent === 1 ? 'invoices.confirmCheckedSentOne' : 'invoices.confirmCheckedSent',
		params: { count: sent },
	};
}

/**
 * How many documents: „1 Rechnung“, „3 Gutschriften“.
 *
 * @param documentType The occasion's document type.
 * @param count The number.
 * @returns The message.
 */
function documentCount(documentType: DocumentType, count: number): Message {
	return {
		key: count === 1 ? `invoices.count.${documentType}One` : `invoices.count.${documentType}`,
		params: { count },
	};
}

/**
 * How many partners: „1 Partner“, „3 Partner“.
 *
 * @param count The number.
 * @returns The message.
 */
function partnerCount(count: number): Message {
	return {
		key: count === 1 ? 'invoices.count.partnerOne' : 'invoices.count.partner',
		params: { count },
	};
}

/** The refusals of a confirmation whose text needs nothing but the refusal. */
const PLAIN_REFUSALS = {
	changed: 'invoices.refusal.changed',
	graphTooLarge: 'send.graphTooLarge',
	schedule: 'send.scheduleOutOfRange',
	stale: 'invoices.refusal.stale',
} as const satisfies Partial<Record<InvoiceRefusal['reason'], MessageKey>>;

/**
 * Why a confirmation made no wave.
 *
 * @param refusal The refusal.
 * @param documentType The occasion's document type.
 * @param names Names the values by their labels.
 * @returns The message.
 */
function refusalMessage(
	refusal: InvoiceRefusal,
	documentType: DocumentType,
	names: Names,
): Message {
	switch (refusal.reason) {
		case 'template': {
			return plain(
				refusal.problem === 'unsubscribe'
					? 'invoices.problem.unsubscribe'
					: problemMessage(refusal.problem),
			);
		}
		case 'recipient': {
			return plain(recipientMessage(refusal.block));
		}
		case 'files': {
			return plain(`invoices.refusal.files.${documentType}`);
		}
		case 'values': {
			return { key: 'invoices.refusal.values', params: { list: names(refusal.keys) } };
		}
		case 'duplicateNumber': {
			return plain(`invoices.block.duplicateNumber.${documentType}`);
		}
		case 'changed':
		case 'graphTooLarge':
		case 'schedule':
		case 'stale': {
			return plain(PLAIN_REFUSALS[refusal.reason]);
		}
		case 'count': {
			return {
				key: `invoices.refusal.count.${documentType}`,
				params: { max: MAX_INVOICES_PER_RUN },
			};
		}
		default: {
			throw new TypeError('Unknown refusal.');
		}
	}
}

/**
 * Why an upload of an invoice file was refused: the room of an invoice occasion is the user's own
 * (20 files, 40 MB), and only PDF and XML make an invoice.
 *
 * @param failure The failure.
 * @returns The key of the text.
 */
function uploadFailureMessage(failure: AttachmentFailure): MessageKey {
	if (failure.failure === 'invalid' && failure.problem !== 'size') {
		return `invoices.upload.${failure.problem}`;
	}
	return attachmentFailureMessage(failure);
}

export {
	blockMessage,
	cardHeading,
	confirmWarningMessage,
	documentCount,
	numbersCheckMessage,
	partnerCount,
	readingMessage,
	recipientMessage,
	refusalMessage,
	uploadFailureMessage,
	valueNames,
	warningMessage,
};
export type { Names };
