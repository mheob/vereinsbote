/* oxlint-disable typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into */

import type { CalendarDate } from '@internationalized/date';
import { parseDate, toCalendarDate } from '@internationalized/date';
import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import type { DateValue } from 'react-aria-components';
import {
	DateField,
	DateInput,
	DateSegment,
	FieldError,
	Input,
	Label,
	Text,
	TextArea,
	TextField,
} from 'react-aria-components';

import { dateInputClass, dateSegmentClass, inputClass } from '@/components/styles';
import type { Locale } from '@/i18n/locale';
import { useLocale, useT } from '@/i18n/use-t';
import type { InvoiceValuesInput } from '@/server/invoices/limits';
import {
	isAmount,
	isCurrency,
	MAX_INVOICE_NOTE_LENGTH,
	MAX_INVOICE_NUMBER_LENGTH,
} from '@/server/invoices/limits';
import { INVOICE_KEYS } from '@/server/invoices/values';

import { formatAmountInput, parseAmountInput } from './invoice-draft';
import { valueFieldErrors } from './value-field-errors';

const fieldClass = 'flex flex-col gap-1';
const helpClass = 'text-sm text-gray-700';
const errorClass = 'text-sm text-red-700';

/** Twelve digits, a mark and two decimals: the longest amount. */
const AMOUNT_INPUT_LENGTH = 15;
/** An ISO 4217 code. */
const CURRENCY_LENGTH = 3;

/** Changes some values of the invoice. */
type ChangeValues = (changes: Partial<InvoiceValuesInput>) => void;

/**
 * A date as the field takes it.
 *
 * @param iso The date as `YYYY-MM-DD`, or null.
 * @returns The date; null for none or one that is no day.
 */
function dateOf(iso: string | null): CalendarDate | null {
	if (iso === null) return null;
	try {
		return parseDate(iso);
	} catch {
		return null;
	}
}

/**
 * The amount an invoice keeps for a text of the field: the stored form when it is an amount, the
 * text itself when it is none (the invoice then says the amount is invalid), null when empty.
 * Nothing is rounded.
 *
 * @param text The text of the field.
 * @returns The amount.
 */
function amountOf(text: string): string | null {
	const trimmed = text.trim();
	if (trimmed === '') return null;
	return parseAmountInput(trimmed) ?? trimmed;
}

/**
 * The text of the field for an amount of the invoice.
 *
 * @param amount The amount.
 * @param locale The language of the page.
 * @returns The text.
 */
function textOf(amount: string | null, locale: Locale): string {
	if (amount === null) return '';
	return isAmount(amount) ? formatAmountInput(amount, locale) : amount;
}

/**
 * A date of the invoice.
 *
 * @param props The props.
 * @param props.isInvalid Whether the date is no day (only a file can give one).
 * @param props.isRequired Whether the template needs it.
 * @param props.label The label.
 * @param props.onChange Called with the date as `YYYY-MM-DD`, or null.
 * @param props.value The date, or null.
 * @returns The field.
 */
function InvoiceDateField({
	isInvalid,
	isRequired,
	label,
	onChange,
	value,
}: Readonly<{
	isInvalid: boolean;
	isRequired: boolean;
	label: string;
	onChange: (value: string | null) => void;
	value: string | null;
}>): ReactNode {
	const t = useT();
	const change = useCallback(
		(changed: DateValue | null) => {
			onChange(changed === null ? null : toCalendarDate(changed).toString());
		},
		[onChange],
	);
	return (
		<DateField
			className={fieldClass}
			isInvalid={isInvalid}
			isRequired={isRequired}
			onChange={change}
			validationBehavior="aria"
			value={dateOf(value)}
		>
			<Label className="font-semibold">{label}</Label>
			<DateInput className={dateInputClass}>
				{(segment) => <DateSegment className={dateSegmentClass} segment={segment} />}
			</DateInput>
			<FieldError className={errorClass}>{t('invoices.dateInvalid')}</FieldError>
		</DateField>
	);
}

/**
 * The amount: a comma or a point before at most two decimals, no thousands separators. The field
 * keeps the text as typed; the invoice keeps the amount in the stored form, or the text when it is
 * none, so a text that is no amount blocks the invoice instead of being rounded or dropped.
 *
 * @param props The props.
 * @param props.amount The amount of the invoice.
 * @param props.isRequired Whether the template needs it.
 * @param props.notTaken The amount of the file that was not taken, or null.
 * @param props.onChange Called with the amount.
 * @returns The field.
 */
function AmountField({
	amount,
	isRequired,
	notTaken,
	onChange,
}: Readonly<{
	amount: string | null;
	isRequired: boolean;
	notTaken: string | null;
	onChange: (amount: string | null) => void;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const [text, setText] = useState(() => textOf(amount, locale));
	// The amount the field last gave or showed: another one came from the file and is shown.
	const [shown, setShown] = useState(amount);
	if (shown !== amount) {
		setShown(amount);
		setText(textOf(amount, locale));
	}
	const change = useCallback(
		(value: string) => {
			const next = amountOf(value);
			setText(value);
			setShown(next);
			onChange(next);
		},
		[onChange],
	);
	const isInvalid = text.trim() !== '' && parseAmountInput(text) === null;
	return (
		<TextField
			className={fieldClass}
			inputMode="decimal"
			isInvalid={isInvalid}
			isRequired={isRequired}
			maxLength={AMOUNT_INPUT_LENGTH}
			onChange={change}
			validationBehavior="aria"
			value={text}
		>
			<Label className="font-semibold">{t('mail.placeholder.invoice.amount')}</Label>
			<Input autoComplete="off" className={inputClass} />
			<Text className={helpClass} slot="description">
				{notTaken === null
					? t('invoices.amountHelp')
					: t('invoices.amountNotTaken', { value: notTaken })}
			</Text>
			<FieldError className={errorClass}>{t('invoices.amountInvalid')}</FieldError>
		</TextField>
	);
}

/**
 * The values of an invoice (Design 8.4): number, date, due date, amount with currency and the
 * optional personal note, filled from the file and changeable. The fields the template needs are
 * marked required; a value that is there but invalid shows its error at its field
 * (`valueFieldErrors`), and the invoice itself says what lacks or is invalid.
 *
 * @param props The props.
 * @param props.notTaken The amount of the file that was not taken, or null.
 * @param props.onChange Called with changed values.
 * @param props.required The keys the template needs, the number always among them.
 * @param props.values The values of the invoice.
 * @returns The fields.
 */
export function InvoiceValuesFields({
	notTaken,
	onChange,
	required,
	values,
}: Readonly<{
	notTaken: string | null;
	onChange: ChangeValues;
	required: ReadonlySet<string>;
	values: InvoiceValuesInput;
}>): ReactNode {
	const t = useT();
	const label = useCallback(
		(key: keyof typeof INVOICE_KEYS): string => t(`mail.placeholder.${INVOICE_KEYS[key]}`),
		[t],
	);
	const changeNumber = useCallback(
		(number: string) => {
			onChange({ number });
		},
		[onChange],
	);
	const changeDate = useCallback(
		(date: string | null) => {
			onChange({ date });
		},
		[onChange],
	);
	const changeDueDate = useCallback(
		(dueDate: string | null) => {
			onChange({ dueDate });
		},
		[onChange],
	);
	const changeAmount = useCallback(
		(amount: string | null) => {
			onChange({ amount });
		},
		[onChange],
	);
	const changeCurrency = useCallback(
		(currency: string) => {
			onChange({ currency: currency.toUpperCase() });
		},
		[onChange],
	);
	const changeNote = useCallback(
		(note: string) => {
			onChange({ note });
		},
		[onChange],
	);
	const currency = values.currency ?? '';
	const errors = valueFieldErrors(values);
	return (
		<fieldset className="flex flex-col gap-4">
			<legend className="mb-2 font-semibold">{t('invoices.valuesHeading')}</legend>
			<div className="grid gap-4 sm:grid-cols-2">
				<TextField
					className={fieldClass}
					isInvalid={errors.number}
					isRequired
					maxLength={MAX_INVOICE_NUMBER_LENGTH}
					onChange={changeNumber}
					validationBehavior="aria"
					value={values.number}
				>
					<Label className="font-semibold">{label('number')}</Label>
					<Input autoComplete="off" className={inputClass} />
					<FieldError className={errorClass}>{t('invoices.numberInvalid')}</FieldError>
				</TextField>
				<InvoiceDateField
					isInvalid={errors.date}
					isRequired={required.has(INVOICE_KEYS.date)}
					label={label('date')}
					onChange={changeDate}
					value={values.date}
				/>
				<InvoiceDateField
					isInvalid={errors.dueDate}
					isRequired={required.has(INVOICE_KEYS.dueDate)}
					label={label('dueDate')}
					onChange={changeDueDate}
					value={values.dueDate}
				/>
				<AmountField
					amount={values.amount}
					isRequired={required.has(INVOICE_KEYS.amount)}
					notTaken={notTaken}
					onChange={changeAmount}
				/>
				<TextField
					className={fieldClass}
					isInvalid={values.amount !== null && !isCurrency(currency.trim())}
					maxLength={CURRENCY_LENGTH}
					onChange={changeCurrency}
					validationBehavior="aria"
					value={currency}
				>
					<Label className="font-semibold">{t('invoices.currency')}</Label>
					<Input autoComplete="off" className={inputClass} />
					<Text className={helpClass} slot="description">
						{t('invoices.currencyHelp')}
					</Text>
					<FieldError className={errorClass}>{t('invoices.currencyInvalid')}</FieldError>
				</TextField>
			</div>
			<TextField
				className={`${fieldClass} max-w-2xl`}
				isInvalid={errors.note}
				maxLength={MAX_INVOICE_NOTE_LENGTH}
				onChange={changeNote}
				validationBehavior="aria"
				value={values.note}
			>
				<Label className="font-semibold">{t('invoices.note')}</Label>
				<TextArea className={inputClass} rows={3} />
				<Text className={helpClass} slot="description">
					{t('invoices.noteHelp')}
				</Text>
				<FieldError className={errorClass}>{t('invoices.noteInvalid')}</FieldError>
			</TextField>
		</fieldset>
	);
}
