import { describe, expect, it } from 'vite-plus/test';

import { formatAmountInput, parseAmountInput } from './amount-input';

describe(parseAmountInput, () => {
	it('reads an amount with a comma or a point and up to two decimals', () => {
		expect(parseAmountInput('1234,5')).toBe('1234.50');
		expect(parseAmountInput(' 1234.56 ')).toBe('1234.56');
		expect(parseAmountInput('007')).toBe('7.00');
	});

	it('reads no amount with thousands separators, more decimals or zero', () => {
		expect(parseAmountInput('1.234,56')).toBeNull();
		expect(parseAmountInput('12,345')).toBeNull();
		expect(parseAmountInput('0')).toBeNull();
		expect(parseAmountInput('')).toBeNull();
	});
});

describe(formatAmountInput, () => {
	it('writes the amount with the decimal mark of the language', () => {
		expect(formatAmountInput('1234.56', 'de')).toBe('1234,56');
		expect(formatAmountInput('1234.56', 'en')).toBe('1234.56');
	});
});
