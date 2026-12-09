import { describe, expect, it } from 'vite-plus/test';

import type { Message } from '@/components/sending/send-messages';
import { de } from '@/i18n/de';
import { en } from '@/i18n/en';
import type { MessageKey } from '@/i18n/translate';
import { translate } from '@/i18n/translate';
import type { InvoiceRefusal } from '@/server/invoices/confirm';
import type { TemplateProblem } from '@/server/waves/compile-template';

import type { DraftBlock, DraftWarning } from './invoice-draft';
import {
	blockMessage,
	cardHeading,
	confirmWarningMessage,
	documentCount,
	numbersCheckMessage,
	partnerCount,
	readingMessage,
	refusalMessage,
	uploadFailureMessage,
	valueNames,
	warningMessage,
} from './invoice-messages';

const names = (keys: readonly string[]): string => keys.join(' + ');

const PROBLEMS: readonly TemplateProblem[] = [
	'compile',
	'eventValues',
	'invoiceValues',
	'missingBrand',
	'occasionValues',
	'unsubscribe',
];

const REFUSALS: readonly InvoiceRefusal[] = [
	...PROBLEMS.map((problem) => ({ problem, reason: 'template' as const })),
	...(['invalidEmail', 'noEmail', 'suppressed', 'gone'] as const).map((block) => ({
		block,
		index: 0,
		reason: 'recipient' as const,
	})),
	{ index: 1, reason: 'files' },
	{ index: 0, keys: ['invoice.amount', 'invoice.currency'], reason: 'values' },
	{ indexes: [0, 2], reason: 'duplicateNumber' },
	{ index: 0, reason: 'graphTooLarge' },
	{ reason: 'schedule' },
	{ reason: 'stale' },
	{ reason: 'changed', waveId: 'w' },
	{ reason: 'count' },
];

const BLOCKS: readonly DraftBlock[] = [
	{ kind: 'reading' },
	{ kind: 'otherDocumentType' },
	...(['invalidEmail', 'noEmail', 'suppressed'] as const).map((block) => ({
		block,
		kind: 'recipient' as const,
	})),
	{ keys: ['invoice.number'], kind: 'missing' },
	{ keys: ['invoice.amount'], kind: 'invalid' },
	{ kind: 'noPartner' },
	{ kind: 'duplicateNumber' },
];

const WARNINGS: readonly DraftWarning[] = [
	{ kind: 'buyerEmail' },
	{ fromFile: '1234.56', key: 'amount', kind: 'changed' },
	{ fromFile: '2027-03-12', key: 'date', kind: 'changed' },
	{ fromFile: 'RE-1', key: 'number', kind: 'changed' },
	{ at: '2027-03-01T08:00:00.000Z', kind: 'sent' },
	{ kind: 'unchecked' },
];

const DOCUMENT_TYPES = ['invoice', 'creditNote'] as const;

/**
 * The keys that lack a text in German or English.
 *
 * @param keys The keys.
 * @returns Those without a text in both languages.
 */
function withoutText(keys: readonly MessageKey[]): readonly MessageKey[] {
	return keys.filter((key) => !Object.hasOwn(de, key) || !Object.hasOwn(en, key));
}

/**
 * A message in German.
 *
 * @param message The message, or null.
 * @returns Its text, or an empty text for none.
 */
function germanText(message: Message | null): string {
	return message === null ? '' : translate('de', message.key, message.params);
}

describe(refusalMessage, () => {
	it('has a text in both languages for every refusal of a confirmation', () => {
		const keys = REFUSALS.flatMap((refusal) =>
			DOCUMENT_TYPES.map((type) => refusalMessage(refusal, type, names).key),
		);

		expect(withoutText(keys)).toStrictEqual([]);
	});

	it('names the invalid values and says when another run was confirmed', () => {
		expect(
			refusalMessage({ index: 0, keys: ['invoice.amount'], reason: 'values' }, 'invoice', names)
				.params,
		).toStrictEqual({ list: 'invoice.amount' });

		const stale = refusalMessage({ reason: 'stale' }, 'invoice', names);

		expect(translate('de', stale.key, stale.params)).toBe(
			'Inzwischen wurde ein anderer Durchgang bestätigt. Bitte lade die Seite neu.',
		);
	});

	it('says that a wave with the values of the first confirmation goes out', () => {
		const changed = refusalMessage({ reason: 'changed', waveId: 'w' }, 'invoice', names);

		expect(translate('de', changed.key, changed.params)).toBe(
			'Dieser Durchgang wurde schon bestätigt, mit anderen Partnern, Werten oder Dateien je Rechnung. Die Welle geht mit den Angaben der ersten Bestätigung hinaus. Stimmen sie nicht, stoppe die Welle, lade die Seite neu und lade die Dateien noch einmal hoch.',
		);
		expect(translate('en', changed.key, changed.params)).toBe(
			'This run was confirmed already, with other partners, values or files per invoice. The wave goes out as first confirmed. If that is wrong, stop the wave, reload the page and upload the files again.',
		);
	});
});

describe(blockMessage, () => {
	it('has a text in both languages for every block of an invoice', () => {
		const keys = BLOCKS.flatMap((block) =>
			DOCUMENT_TYPES.map((type) => blockMessage(block, type, names).key),
		);

		expect(withoutText(keys)).toStrictEqual([]);
	});

	it('says what a document of the other type is and that the partner gets no mails', () => {
		const credit = blockMessage({ kind: 'otherDocumentType' }, 'invoice', names);

		expect(translate('de', credit.key, credit.params)).toBe(
			'Das ist eine Gutschrift. Verschicke sie über einen Anlass für Gutschriften.',
		);

		const invoice = blockMessage({ kind: 'otherDocumentType' }, 'creditNote', names);

		expect(translate('de', invoice.key, invoice.params)).toBe(
			'Das ist eine Rechnung. Verschicke sie über einen Anlass für Rechnungen.',
		);

		const suppressed = blockMessage({ block: 'suppressed', kind: 'recipient' }, 'invoice', names);

		expect(translate('de', suppressed.key, suppressed.params)).toContain(
			'Für diesen Partner ist ‚Keine Mails mehr‘ gesetzt',
		);
	});
});

describe(readingMessage, () => {
	it('says why a file gave no values', () => {
		expect(germanText(readingMessage({ ok: false, reason: 'noXml' }))).toContain(
			'Keine XRechnung gefunden',
		);
		expect(germanText(readingMessage({ ok: false, reason: 'unreadable' }))).toContain(
			'Datei nicht lesbar',
		);

		const others = (['doctype', 'tooLarge', 'notInvoice'] as const).map((reason) =>
			germanText(readingMessage({ ok: false, reason })),
		);

		expect(others).not.toContain('');
		expect(readingMessage(null)).toBeNull();
		expect(germanText(readingMessage('pending'))).not.toBe('');
	});
});

describe(warningMessage, () => {
	it('has a text in both languages for every warning', () => {
		const keys = WARNINGS.map((warning) => warningMessage(warning, names, 'de').key);

		expect(withoutText(keys)).toStrictEqual([]);
	});

	it('names the changed value with its version in the file', () => {
		const message = warningMessage(
			{ fromFile: '1234.56', key: 'amount', kind: 'changed' },
			names,
			'de',
		);

		expect(message.params).toStrictEqual({ field: 'invoice.amount', value: '1234,56' });

		const date = warningMessage(
			{ fromFile: '2027-03-12', key: 'date', kind: 'changed' },
			names,
			'de',
		);

		expect(date.params).toStrictEqual({ field: 'invoice.date', value: '12.03.2027' });
	});
});

describe(uploadFailureMessage, () => {
	it('has a text for every refused upload of an invoice file', () => {
		const failures = [
			{ failure: 'archived', ok: false },
			{ failure: 'gone', ok: false },
			{ failure: 'locked', ok: false },
			{ failure: 'storageMissing', ok: false },
			...(['count', 'size', 'total', 'type'] as const).map((problem) => ({
				failure: 'invalid' as const,
				ok: false as const,
				problem,
			})),
		] as const;

		expect(withoutText(failures.map((failure) => uploadFailureMessage(failure)))).toStrictEqual([]);
	});
});

describe(cardHeading, () => {
	it('names an invoice or a credit note by its position', () => {
		const invoice = cardHeading('invoice', 0);

		expect(translate('de', invoice.key, invoice.params)).toBe('Rechnung 1');

		const credit = cardHeading('creditNote', 1);

		expect(translate('de', credit.key, credit.params)).toBe('Gutschrift 2');
	});
});

describe(confirmWarningMessage, () => {
	it('names a changed value with both versions', () => {
		const values = {
			amount: '1200.00',
			currency: 'EUR',
			date: '2027-03-15',
			dueDate: null,
			note: '',
			number: 'RE-1',
		};
		const amount = confirmWarningMessage(
			{ fromFile: '1234.56', key: 'amount', kind: 'changed' },
			values,
			{ locale: 'de', names },
		);

		expect(translate('de', amount.key, amount.params)).toBe(
			'invoice.amount: 1200,00 (in der Datei: 1234,56)',
		);

		const date = confirmWarningMessage(
			{ fromFile: '2027-03-12', key: 'date', kind: 'changed' },
			values,
			{ locale: 'de', names },
		);

		expect(date.params).toStrictEqual({
			field: 'invoice.date',
			fromFile: '12.03.2027',
			value: '15.03.2027',
		});

		const sent = confirmWarningMessage({ kind: 'buyerEmail' }, values, { locale: 'de', names });

		expect(sent.key).toBe('invoices.warning.buyerEmail');
	});

	it('names a cleared value as empty instead of formatting it', () => {
		const values = {
			amount: '',
			currency: 'EUR',
			date: '  ',
			dueDate: '',
			note: '',
			number: 'RE-1',
		};
		const fromFiles = { amount: '1234.56', date: '2027-03-12', dueDate: '2027-03-12' } as const;
		const texts = (['amount', 'date', 'dueDate'] as const).map((key) => {
			const fromFile = fromFiles[key];
			const message = confirmWarningMessage({ fromFile, key, kind: 'changed' }, values, {
				locale: 'de',
				names,
			});

			return translate('de', message.key, message.params);
		});

		expect(texts).toStrictEqual([
			'invoice.amount: (leer) (in der Datei: 1234,56)',
			'invoice.date: (leer) (in der Datei: 12.03.2027)',
			'invoice.dueDate: (leer) (in der Datei: 12.03.2027)',
		]);
	});
});

describe(numbersCheckMessage, () => {
	const base = { checking: false, sawCheck: false, sent: 0, unchecked: false };

	it('says nothing without a check, and what ran, failed or found otherwise', () => {
		expect(numbersCheckMessage(base)).toBeNull();
		expect(numbersCheckMessage({ ...base, checking: true, sawCheck: true })?.key).toBe(
			'invoices.confirmChecking',
		);
		expect(numbersCheckMessage({ ...base, sawCheck: true, unchecked: true })?.key).toBe(
			'invoices.confirmNumbersFailed',
		);
		expect(numbersCheckMessage({ ...base, sawCheck: true })?.key).toBe('invoices.confirmChecked');

		const one = numbersCheckMessage({ ...base, sawCheck: true, sent: 1 });
		const two = numbersCheckMessage({ ...base, sawCheck: true, sent: 2 });

		expect([one?.key, two?.key, two?.params]).toStrictEqual([
			'invoices.confirmCheckedSentOne',
			'invoices.confirmCheckedSent',
			{ count: 2 },
		]);
	});

	it('has the texts in both languages', () => {
		const keys = [
			'invoices.confirmChecked',
			'invoices.confirmCheckedSent',
			'invoices.confirmCheckedSentOne',
			'invoices.warning.changedEmpty',
		] as const;

		expect(withoutText(keys)).toStrictEqual([]);
	});
});

describe(documentCount, () => {
	it('counts invoices, credit notes and partners in both languages', () => {
		const counts = [1, 3];
		const keys = [
			...counts.flatMap((count) => DOCUMENT_TYPES.map((type) => documentCount(type, count).key)),
			...counts.map((count) => partnerCount(count).key),
		];

		expect(withoutText(keys)).toStrictEqual([]);

		const one = documentCount('invoice', 1);

		expect(translate('de', one.key, one.params)).toBe('1 Rechnung');

		const three = documentCount('creditNote', 3);

		expect(translate('de', three.key, three.params)).toBe('3 Gutschriften');

		const partners = partnerCount(2);

		expect(translate('de', partners.key, partners.params)).toBe('2 Partner');
	});
});

/**
 * A text in German without parameters.
 *
 * @param key The key.
 * @returns The text.
 */
function germanKey(key: MessageKey): string {
	return translate('de', key);
}

describe(valueNames, () => {
	it('names the values by their labels and the currency', () => {
		expect(valueNames(['invoice.number', 'invoice.currency'], [], germanKey)).toBe(
			'Belegnummer, Währung',
		);
	});
});
