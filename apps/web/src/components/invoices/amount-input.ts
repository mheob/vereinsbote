/*
 * The amount of an invoice as the field takes and shows it. Pure and browser-safe.
 */
import type { Locale } from '@/i18n/locale';
import { isAmount } from '@/server/invoices/limits';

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

export { canonicalAmount, formatAmountInput, parseAmountInput };
