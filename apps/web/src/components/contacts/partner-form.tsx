import { parseDate } from '@internationalized/date';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { FormProps } from 'react-aria-components';
import {
	Button,
	DateField,
	DateInput,
	DateSegment,
	FieldError,
	Input,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	Select,
	SelectValue,
	Text,
	TextField,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { FAILED, settle } from '@/components/settle';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui/button';
import { inputClass, optionClass, popoverClass, selectButtonClass } from '@/components/ui/field';
import { submitPartner } from '@/functions/contacts';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import { GENDERS } from '@/server/contacts/fields';
import { MAX_LENGTH } from '@/server/contacts/import/values';
import type { PartnerFieldErrors } from '@/server/contacts/partner-form';
import { invalidPartnerFields } from '@/server/contacts/partner-form';
import type { PartnerForm as PartnerFormData } from '@/server/contacts/partners';

import { changeFailureMessage } from './change-failure';
import type { DateFieldSegments } from './partner-input';
import {
	customFieldName,
	firstInvalidField,
	partnerErrorMessages,
	partnerFieldOrder,
	partlyTypedDates,
	readPartnerInput,
	withTag,
} from './partner-input';
// oxlint-disable-next-line import/max-dependencies -- the form joins its fields, the building blocks and the server functions
import { TagField } from './tag-field';

/** The base text fields with their label and longest value, in form order. */
const TEXT_FIELDS = [
	{ label: 'import.field.customerNumber', maxLength: MAX_LENGTH.number, name: 'customerNumber' },
	{ label: 'import.field.organization', maxLength: MAX_LENGTH.name, name: 'organization' },
	{ label: 'import.field.firstName', maxLength: MAX_LENGTH.name, name: 'firstName' },
	{ label: 'import.field.lastName', maxLength: MAX_LENGTH.name, name: 'lastName' },
	{ label: 'import.field.email', maxLength: MAX_LENGTH.email, name: 'email' },
	{
		description: 'partner.invoiceEmailHelp',
		label: 'partner.invoiceEmail',
		maxLength: MAX_LENGTH.email,
		name: 'invoiceEmail',
	},
] as const satisfies readonly Readonly<{
	description?: MessageKey;
	label: MessageKey;
	maxLength: number;
	name: string;
}>[];

/** The longest value of the protected text fields of the address. */
const ADDRESS_MAX_LENGTH: Readonly<Record<'city' | 'postalCode' | 'street', number>> = {
	city: MAX_LENGTH.name,
	postalCode: MAX_LENGTH.postalCode,
	street: MAX_LENGTH.name,
};

const fieldClass = 'flex flex-col gap-1';
const errorClass = 'text-sm text-danger';
const dateInputClass =
	'flex rounded-md border border-line-strong px-3 py-2 data-focus-within:outline-2 data-focus-within:outline-offset-2 data-focus-within:outline-focus data-invalid:border-danger';
const segmentClass =
	'rounded-sm px-0.5 tabular-nums outline-none data-focused:bg-brand data-focused:text-on-brand data-placeholder:text-fg-muted';

/** The address fields among the protected ones, in form order. */
const ADDRESS_FIELDS = ['street', 'postalCode', 'city'] as const;

/** What gets the focus in a field: a text input, the first segment of a date, the tag input. */
const FOCUSABLE = 'input:not([type="hidden"]):not([hidden]), [role="spinbutton"]';

/** The typed parts of a date field; React Aria marks an empty one `data-placeholder`. */
const DATE_SEGMENTS = '[role="spinbutton"]';

type SubmitHandler = NonNullable<FormProps['onSubmit']>;

/** The refused fields of the last check, a new object per refusal; null before the first. */
type ShownErrors = Readonly<{ fields: PartnerFieldErrors }> | null;

/**
 * A date of the form, typed in segments; the form gets it as `YYYY-MM-DD`. Its message stays
 * until the next check: React Aria would remove it when the field loses the focus, and the form
 * below would move under a pointer that is just pressing „Speichern“.
 *
 * @param props The props.
 * @param props.defaultValue The stored date as `YYYY-MM-DD`, or empty.
 * @param props.errorMessage The message of the last check, if the date was refused.
 * @param props.label The label.
 * @param props.name The name of the input.
 * @returns The field.
 */
function PartnerDateField({
	defaultValue,
	errorMessage,
	label,
	name,
}: Readonly<{
	defaultValue: string;
	errorMessage: string | undefined;
	label: string;
	name: string;
}>): ReactNode {
	return (
		<DateField
			className={fieldClass}
			data-field={name}
			defaultValue={defaultValue === '' ? null : parseDate(defaultValue)}
			isInvalid={errorMessage !== undefined}
			name={name}
		>
			<Label className="font-semibold">{label}</Label>
			<DateInput className={dateInputClass}>
				{(segment) => <DateSegment className={segmentClass} segment={segment} />}
			</DateInput>
			<FieldError className={errorClass}>{errorMessage}</FieldError>
		</DateField>
	);
}

/**
 * A text field of the form.
 *
 * @param props The props.
 * @param props.defaultValue The stored value, or empty.
 * @param props.description A help text under the input, or nothing.
 * @param props.label The label.
 * @param props.maxLength The longest value.
 * @param props.name The name of the input.
 * @returns The field.
 */
function PartnerTextField({
	defaultValue,
	description,
	label,
	maxLength,
	name,
}: Readonly<{
	defaultValue: string;
	description?: string;
	label: string;
	maxLength: number;
	name: string;
}>): ReactNode {
	return (
		<TextField
			autoComplete="off"
			className={fieldClass}
			data-field={name}
			defaultValue={defaultValue}
			maxLength={maxLength}
			name={name}
		>
			<Label className="font-semibold">{label}</Label>
			<Input className={inputClass} />
			{description === undefined ? null : (
				<Text className="text-sm text-fg-muted" slot="description">
					{description}
				</Text>
			)}
			<FieldError className={errorClass} />
		</TextField>
	);
}

/**
 * The partner form, to add a partner or to edit one in place: customer number, organization,
 * names, address, gender, the protected and custom fields the user sees, and the tags. The
 * browser checks the server's rules before sending; a refused field shows its message at the
 * field and the first one gets the focus. A missing name shows once, at „Firma“.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.contactId The partner to edit, or null for a new one.
 * @param props.form The fields the user sees, the tag suggestions and the stored values.
 * @param props.labelledBy The id of the heading that names the form.
 * @param props.onCancel Ends editing without saving; a new partner has no „Abbrechen“.
 * @param props.onSaved Called with the partner's id once it is saved.
 * @returns The form.
 */
export function PartnerForm({
	announce,
	contactId,
	form,
	labelledBy,
	onCancel,
	onSaved,
}: Readonly<{
	announce: Announce;
	contactId: string | null;
	form: PartnerFormData;
	labelledBy: string;
	onCancel?: () => void;
	onSaved: (contactId: string) => Promise<void>;
}>): ReactNode {
	const t = useT();
	const save = useServerFn(submitPartner);
	const formRef = useRef<HTMLFormElement>(null);
	const [tags, setTags] = useState<readonly string[]>(form.values?.tags ?? []);
	const [tagInput, setTagInput] = useState('');
	const [errors, setErrors] = useState<ShownErrors>(null);
	const [isPending, startPending] = useTransition();
	const values = form.values;
	const order = useMemo(() => partnerFieldOrder(form), [form]);
	const dateFields = useMemo(
		(): DateFieldSegments['name'][] => [
			...(form.protectedFields.includes('birthDate') ? (['birthDate'] as const) : []),
			...form.customFields
				.filter((field) => field.type === 'date')
				.map((field) => customFieldName(field.id)),
		],
		[form],
	);
	const messages = useMemo(
		() => Object.entries(partnerErrorMessages(errors?.fields ?? {})),
		[errors],
	);
	// The message per refused input; the dates and the tags show theirs themselves.
	const fieldMessages = useMemo(
		(): Readonly<Record<string, string>> =>
			Object.fromEntries(messages.map(([name, key]) => [name, t(key)])),
		[messages, t],
	);
	// A new object per refusal, so a refused field shows its error again after it was edited.
	const validationErrors = useMemo((): Readonly<Record<string, string>> => {
		const dates: readonly string[] = dateFields;
		return Object.fromEntries(
			Object.entries(fieldMessages).filter(([name]) => !dates.includes(name)),
		);
	}, [dateFields, fieldMessages]);
	useEffect(() => {
		// The first refused field gets the focus, so a screen reader reads it with its message.
		if (errors === null) return;
		const first = firstInvalidField(errors.fields, order);
		if (first === null) return;
		const field = formRef.current?.querySelector(`[data-field="${CSS.escape(first)}"]`);
		field?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
	}, [errors, order]);
	const onSubmit = useCallback<SubmitHandler>(
		(event) => {
			event.preventDefault();
			// Enter in a field submits as well; one save at a time.
			if (isPending) return;
			// A tag typed but not yet added is saved as well.
			const allTags = tagInput.trim() === '' ? tags : withTag(tags, tagInput, form.tagSuggestions);
			setTags(allTags);
			setTagInput('');
			const formElement = event.currentTarget;
			const input = readPartnerInput(new FormData(formElement), form, allTags);
			// A partly typed date reaches the form as empty; it is refused, not saved as nothing.
			const dates = dateFields.map((name) => ({
				name,
				segmentsFilled: [
					...(formElement
						.querySelector(`[data-field="${CSS.escape(name)}"]`)
						?.querySelectorAll<HTMLElement>(DATE_SEGMENTS) ?? []),
				].map((segment) => segment.dataset.placeholder === undefined),
			}));
			const refused = {
				...invalidPartnerFields(input, form.customFields),
				...partlyTypedDates(dates),
			};
			if (Object.keys(refused).length > 0) {
				setErrors({ fields: refused });
				return;
			}
			// The messages of the last check are answered; the server may refuse anew.
			setErrors(null);
			// Copies: the request takes plain arrays and records.
			const data = { ...input, custom: { ...input.custom }, tags: [...input.tags] };
			startPending(async () => {
				const result = await settle(
					save({ data: contactId === null ? data : { ...data, contactId } }),
				);
				if (result === undefined) return;
				if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
				else if (result.ok) await onSaved(result.contactId);
				else if ('fields' in result) setErrors({ fields: result.fields });
				else announce(t(changeFailureMessage(result)), 'alert');
			});
		},
		[announce, contactId, dateFields, form, isPending, onSaved, save, t, tagInput, tags],
	);
	return (
		<PostForm
			aria-labelledby={labelledBy}
			className="flex max-w-3xl flex-col gap-6"
			onSubmit={onSubmit}
			ref={formRef}
			// The form checks itself on submit; a field's message stays until the next check.
			validationBehavior="aria"
			validationErrors={validationErrors}
		>
			<div className="grid gap-4 sm:grid-cols-2">
				{TEXT_FIELDS.map((field) => (
					<PartnerTextField
						defaultValue={values?.[field.name] ?? ''}
						description={'description' in field ? t(field.description) : undefined}
						key={field.name}
						label={t(field.label)}
						maxLength={field.maxLength}
						name={field.name}
					/>
				))}
				<Select className={fieldClass} defaultValue={values?.gender ?? 'unspecified'} name="gender">
					<Label className="font-semibold">{t('import.field.gender')}</Label>
					<Button className={selectButtonClass}>
						<SelectValue />
						<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
					</Button>
					<Popover className={popoverClass}>
						<ListBox className="outline-none">
							{GENDERS.map((gender) => (
								<ListBoxItem className={optionClass} id={gender} key={gender}>
									{t(`import.gender.${gender}`)}
								</ListBoxItem>
							))}
						</ListBox>
					</Popover>
				</Select>
				{form.protectedFields.includes('birthDate') ? (
					<PartnerDateField
						defaultValue={values?.birthDate ?? ''}
						errorMessage={fieldMessages.birthDate}
						label={t('import.field.birthDate')}
						name="birthDate"
					/>
				) : null}
				{ADDRESS_FIELDS.filter((field) => form.protectedFields.includes(field)).map((field) => (
					<PartnerTextField
						defaultValue={values?.[field] ?? ''}
						key={field}
						label={t(`import.field.${field}`)}
						maxLength={ADDRESS_MAX_LENGTH[field]}
						name={field}
					/>
				))}
				{form.customFields.map((field) =>
					field.type === 'date' ? (
						<PartnerDateField
							defaultValue={values?.custom?.[field.id] ?? ''}
							errorMessage={fieldMessages[customFieldName(field.id)]}
							key={field.id}
							label={field.name}
							name={customFieldName(field.id)}
						/>
					) : (
						<PartnerTextField
							defaultValue={values?.custom?.[field.id] ?? ''}
							key={field.id}
							label={field.name}
							maxLength={MAX_LENGTH.customText}
							name={customFieldName(field.id)}
						/>
					),
				)}
			</div>
			<TagField
				announce={announce}
				errorMessage={fieldMessages.tags}
				input={tagInput}
				onChange={setTags}
				onInputChange={setTagInput}
				suggestions={form.tagSuggestions}
				tags={tags}
			/>
			<div className="flex flex-wrap gap-3">
				<SubmitButton isPending={isPending}>{t('partner.save')}</SubmitButton>
				{onCancel === undefined ? null : (
					<Button className={buttonClass('secondary')} onPress={onCancel}>
						{t('partner.cancel')}
					</Button>
				)}
			</div>
		</PostForm>
	);
}
