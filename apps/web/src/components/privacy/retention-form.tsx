import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode, RefObject } from 'react';
import { useActionState, useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { ButtonContext, FieldError, Input, Label, NumberField, Text } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { FAILED, settle } from '@/components/settle';
import { inputClass } from '@/components/styles';
import { SubmitButton } from '@/components/submit-button';
import { useFormSubmit } from '@/components/use-form-submit';
import { submitRetention } from '@/functions/privacy';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { RetentionMonths, RetentionSetting } from '@/server/privacy/retention-limits';
import { isValidRetentionMonths, RETENTION_LIMITS } from '@/server/privacy/retention-limits';

/** Whole months only: the field takes no decimal separator and shows no grouping. */
const MONTH_FORMAT: Intl.NumberFormatOptions = { maximumFractionDigits: 0, useGrouping: false };

/** The fields in the order of the form, with their label and help. */
const FIELDS: readonly Readonly<{
	help: MessageKey;
	label: MessageKey;
	setting: RetentionSetting;
}>[] = [
	{ help: 'privacy.sendLogHelp', label: 'privacy.sendLogMonths', setting: 'sendLogMonths' },
	{ help: 'privacy.auditLogHelp', label: 'privacy.auditLogMonths', setting: 'auditLogMonths' },
	{ help: 'privacy.orphanHelp', label: 'privacy.orphanMonths', setting: 'orphanMonths' },
];

/** The setting the server refused last; a new object per refusal. */
type RefusedState = Readonly<{ setting: RetentionSetting }> | null;

/**
 * Reads the months of a setting from the submitted form.
 *
 * @param formData The submitted form.
 * @param setting The setting.
 * @returns The months, NaN when the field is empty.
 */
function monthsField(formData: FormData, setting: RetentionSetting): number {
	const value = formData.get(setting);
	return typeof value === 'string' && value !== '' ? Number(value) : Number.NaN;
}

/**
 * One period: a whole number of months inside its range, with its help below. Out of range stays
 * as typed and shows the error, never clamped silently.
 *
 * @param props The props.
 * @param props.defaultValue The stored months.
 * @param props.help The description, below the input.
 * @param props.inputRef The ref of the visible input, for the focus after a refusal.
 * @param props.invalidMessage The error of a value out of range.
 * @param props.label The label.
 * @param props.setting The setting.
 * @returns The field.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a ref is a mutable handle by design
function RetentionField({
	defaultValue,
	help,
	inputRef,
	invalidMessage,
	label,
	setting,
}: Readonly<{
	defaultValue: number;
	help: string;
	inputRef: RefObject<HTMLInputElement | null>;
	invalidMessage: string;
	label: string;
	setting: RetentionSetting;
}>): ReactNode {
	const validate = useCallback(
		(value: number) => (isValidRetentionMonths(setting, value) ? null : invalidMessage),
		[invalidMessage, setting],
	);
	return (
		<NumberField
			className="flex flex-col gap-1"
			commitBehavior="validate"
			defaultValue={defaultValue}
			formatOptions={MONTH_FORMAT}
			isRequired
			maxValue={RETENTION_LIMITS[setting].max}
			minValue={RETENTION_LIMITS[setting].min}
			name={setting}
			validate={validate}
		>
			<Label className="font-semibold">{label}</Label>
			<Input className={`w-24 ${inputClass}`} ref={inputRef} />
			<Text className="text-sm text-gray-700" slot="description">
				{help}
			</Text>
			<FieldError className="text-sm text-red-700" />
		</NumberField>
	);
}

/**
 * The form „Löschfristen“: after how many months the app deletes the send log, the activity log
 * and orphaned entries. Months out of range keep their value and show the error at the field, in
 * the browser and after a refusal of the server.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.retention The stored periods.
 * @returns The section with the form.
 */
export function RetentionForm({
	announce,
	retention,
}: Readonly<{ announce: Announce; retention: RetentionMonths }>): ReactNode {
	const t = useT();
	const save = useServerFn(submitRetention);
	const router = useRouter();
	const headingId = useId();
	// Refs on the visible inputs: a NumberField's `name` sits on a hidden sibling input.
	const auditLogRef = useRef<HTMLInputElement>(null);
	const orphanRef = useRef<HTMLInputElement>(null);
	const sendLogRef = useRef<HTMLInputElement>(null);
	const inputRefs = useMemo(
		(): Readonly<Record<RetentionSetting, RefObject<HTMLInputElement | null>>> => ({
			auditLogMonths: auditLogRef,
			orphanMonths: orphanRef,
			sendLogMonths: sendLogRef,
		}),
		[],
	);
	const invalidMessage = useCallback(
		(setting: RetentionSetting): string =>
			t('privacy.invalid', {
				max: RETENTION_LIMITS[setting].max,
				min: RETENTION_LIMITS[setting].min,
			}),
		[t],
	);
	const [state, submitForm, isPending] = useActionState(
		async (_previous: RefusedState, formData: FormData): Promise<RefusedState> => {
			const result = await settle(
				save({
					data: {
						auditLogMonths: monthsField(formData, 'auditLogMonths'),
						orphanMonths: monthsField(formData, 'orphanMonths'),
						sendLogMonths: monthsField(formData, 'sendLogMonths'),
					},
				}),
			);
			if (result === undefined) return null;
			if (result === FAILED) {
				announce(t('auth.requestFailed'), 'alert');
				return null;
			}
			if (!result.ok) return { setting: result.setting };
			await router.invalidate();
			announce(t('privacy.retentionSaved'), 'status');
			return null;
		},
		null,
	);
	const onSubmit = useFormSubmit(submitForm);
	const validationErrors = useMemo(
		(): Readonly<Record<string, string>> =>
			state === null ? {} : { [state.setting]: invalidMessage(state.setting) },
		[invalidMessage, state],
	);
	useEffect(() => {
		// A refused value gets the focus, so a screen reader reads it with its error.
		if (state !== null) inputRefs[state.setting].current?.focus();
	}, [inputRefs, state]);
	return (
		<section aria-labelledby={headingId} className="flex max-w-xl flex-col gap-4">
			<h2 className="text-xl font-bold" id={headingId}>
				{t('privacy.retentionTitle')}
			</h2>
			<PostForm aria-labelledby={headingId} onSubmit={onSubmit} validationErrors={validationErrors}>
				<div className="flex flex-col gap-4">
					{FIELDS.map(({ help, label, setting }) => (
						<RetentionField
							defaultValue={retention[setting]}
							help={`${t(help)} ${t('privacy.retentionNote')}`}
							invalidMessage={invalidMessage(setting)}
							inputRef={inputRefs[setting]}
							key={setting}
							label={t(label)}
							setting={setting}
						/>
					))}
					{/* The fields' own button slots are for steppers; the submit button is none. */}
					<ButtonContext value={null}>
						<div>
							<SubmitButton isPending={isPending}>{t('privacy.save')}</SubmitButton>
						</div>
					</ButtonContext>
				</div>
			</PostForm>
		</section>
	);
}
