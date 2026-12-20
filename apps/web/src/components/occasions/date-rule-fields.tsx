/* oxlint-disable typescript/prefer-readonly-parameter-types -- a time of @internationalized/date is an immutable value whose class the rule cannot see into */
import type { Time } from '@internationalized/date';
import { ChevronDown } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { useCallback, useId, useMemo } from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	DateInput,
	DateSegment,
	FieldError,
	Input,
	Label,
	ListBox,
	ListBoxItem,
	NumberField,
	Popover,
	RadioGroup,
	Select,
	SelectValue,
	Text,
	TextField,
	TimeField,
} from 'react-aria-components';

import { Choice } from '@/components/admin/brand/choice';
import {
	dateInputClass,
	dateSegmentClass,
	inputClass,
	optionClass,
	popoverClass,
	selectButtonClass,
} from '@/components/ui/field';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { DateField } from '@/server/date-rules/limits';
import {
	DATE_FIELDS,
	MAX_RULE_VALUES,
	MAX_RULE_YEARS,
	MIN_RULE_YEARS,
} from '@/server/date-rules/limits';

import type { DateRuleDraft } from './rule-input';
import {
	groupChoices,
	groupKey,
	groupOfKey,
	seriesProblem,
	valuesProblem,
	yearsOf,
} from './rule-input';

/** A change of some of the rule's fields. */
type DraftChange = (patch: Readonly<Partial<DateRuleDraft>>) => void;

const WHOLE_NUMBER: Intl.NumberFormatOptions = { maximumFractionDigits: 0, useGrouping: false };
const fieldErrorClass = 'text-sm text-danger';
const helpClass = 'text-sm text-fg-muted';
// A set of strings, so a radio's value can be looked up without widening the list's type.
const DATE_FIELD_VALUES: ReadonlySet<string> = new Set(DATE_FIELDS);

/** The message at the single values for each of their problems. */
const VALUES_MESSAGE: Readonly<Record<NonNullable<ReturnType<typeof valuesProblem>>, MessageKey>> =
	{
		invalid: 'occasions.ruleValuesInvalid',
		missing: 'occasions.ruleMissing',
		tooMany: 'occasions.ruleValuesTooMany',
	};

/**
 * Narrows a radio value to a date field.
 *
 * @param value The value of the chosen radio.
 * @returns True for a date field.
 */
function isDateField(value: string): value is DateField {
	return DATE_FIELD_VALUES.has(value);
}

/**
 * The choice of the date field: the birthday or the membership anniversary. A refusal of the
 * server for a field the area does not see is shown here (the form's `validationErrors` under
 * `dateField`).
 *
 * @param props The props.
 * @param props.fieldRef The group, so the form can focus the chosen field after a refusal.
 * @param props.onChange Changes the draft.
 * @param props.value The chosen field.
 * @returns The radio group.
 */
function DateFieldChoice({
	fieldRef,
	onChange,
	value,
}: Readonly<{
	fieldRef: Ref<HTMLDivElement>;
	onChange: DraftChange;
	value: DateField;
}>): ReactNode {
	const t = useT();
	const change = useCallback(
		(chosen: string) => {
			if (isDateField(chosen)) onChange({ field: chosen });
		},
		[onChange],
	);
	return (
		<RadioGroup
			className="flex flex-col gap-2"
			name="dateField"
			onChange={change}
			ref={fieldRef}
			value={value}
		>
			<Label className="font-semibold">{t('occasions.dateFieldLabel')}</Label>
			{DATE_FIELDS.map((field) => (
				<div className="flex flex-col" key={field}>
					<Choice label={t(`occasions.dateField.${field}`)} value={field} />
					<span className={`pl-7 ${helpClass}`}>{t(`occasions.dateFieldHelp.${field}`)}</span>
				</div>
			))}
			<FieldError className={fieldErrorClass} />
		</RadioGroup>
	);
}

/**
 * A number of years of the series, read in the language of the page; out of range stays as typed
 * and is shown as an error, never clamped silently.
 *
 * @param props The props.
 * @param props.label The label.
 * @param props.missingKey The message when only the other number of the series is set.
 * @param props.onChange Called with the number, or null for an empty field.
 * @param props.partner The other number of the series; null while it is empty.
 * @param props.value The number; null while the field is empty.
 * @returns The field.
 */
function YearsField({
	label,
	missingKey,
	onChange,
	partner,
	value,
}: Readonly<{
	label: string;
	missingKey: MessageKey;
	onChange: (value: number | null) => void;
	partner: number | null;
	value: number | null;
}>): ReactNode {
	const t = useT();
	const change = useCallback(
		(changed: number) => {
			onChange(yearsOf(changed));
		},
		[onChange],
	);
	const validate = useCallback(
		(typed: number) => {
			const problem = seriesProblem(yearsOf(typed), partner);
			if (problem === null) return null;
			return t(problem === 'missing' ? missingKey : 'occasions.ruleYearsRange');
		},
		[missingKey, partner, t],
	);
	return (
		<NumberField
			className="flex flex-col gap-1"
			commitBehavior="validate"
			formatOptions={WHOLE_NUMBER}
			maxValue={MAX_RULE_YEARS}
			minValue={MIN_RULE_YEARS}
			onChange={change}
			validate={validate}
			value={value ?? Number.NaN}
		>
			<Label className="font-semibold">{label}</Label>
			<Input className={`w-28 ${inputClass}`} />
			<FieldError className={fieldErrorClass} />
		</NumberField>
	);
}

/**
 * „ab X alle N Jahre“: the start and the step of the series, both set or both empty.
 *
 * @param props The props.
 * @param props.draft The rule as the form holds it.
 * @param props.onChange Changes the draft.
 * @returns The fieldset.
 */
function SeriesFields({
	draft,
	onChange,
}: Readonly<{ draft: DateRuleDraft; onChange: DraftChange }>): ReactNode {
	const t = useT();
	const helpId = useId();
	const changeStart = useCallback(
		(start: number | null) => {
			onChange({ start });
		},
		[onChange],
	);
	const changeStep = useCallback(
		(step: number | null) => {
			onChange({ step });
		},
		[onChange],
	);
	return (
		<fieldset aria-describedby={helpId} className="flex flex-col gap-2">
			<legend className="mb-2 font-semibold">{t('occasions.ruleSeriesLegend')}</legend>
			<div className="flex flex-wrap gap-4">
				<YearsField
					label={t('occasions.ruleStartLabel')}
					missingKey="occasions.ruleStartMissing"
					onChange={changeStart}
					partner={draft.step}
					value={draft.start}
				/>
				<YearsField
					label={t('occasions.ruleStepLabel')}
					missingKey="occasions.ruleStepMissing"
					onChange={changeStep}
					partner={draft.start}
					value={draft.step}
				/>
			</div>
			<p className={helpClass} id={helpId}>
				{t('occasions.ruleSeriesHelp')}
			</p>
		</fieldset>
	);
}

/**
 * The single values: whole numbers from 1 to 150, separated by commas, with the error at the
 * field before anything is sent. Without a series at least one value is needed.
 *
 * @param props The props.
 * @param props.onChange Changes the draft.
 * @param props.start The start of the series; null while it is empty.
 * @param props.value The text of the field.
 * @returns The field.
 */
function ValuesField({
	onChange,
	start,
	value,
}: Readonly<{ onChange: DraftChange; start: number | null; value: string }>): ReactNode {
	const t = useT();
	const change = useCallback(
		(valuesText: string) => {
			onChange({ valuesText });
		},
		[onChange],
	);
	const validate = useCallback(
		(text: string) => {
			const problem = valuesProblem(text, start);
			return problem === null ? null : t(VALUES_MESSAGE[problem], { max: MAX_RULE_VALUES });
		},
		[start, t],
	);
	return (
		<TextField className="flex flex-col gap-1" onChange={change} validate={validate} value={value}>
			<Label className="font-semibold">{t('occasions.ruleValuesLabel')}</Label>
			<Input className={`max-w-sm ${inputClass}`} />
			<Text className={helpClass} slot="description">
				{t('occasions.ruleValuesHelp', { max: MAX_RULE_VALUES })}
			</Text>
			<FieldError className={fieldErrorClass} />
		</TextField>
	);
}

/**
 * The time of day on the club's clock, to the minute, in 24 hours.
 *
 * @param props The props.
 * @param props.onChange Changes the draft.
 * @param props.value The time; null while it is incomplete.
 * @returns The field.
 */
function SendTimeField({
	onChange,
	value,
}: Readonly<{ onChange: DraftChange; value: Time | null }>): ReactNode {
	const t = useT();
	const change = useCallback(
		(sendTime: Time | null) => {
			onChange({ sendTime });
		},
		[onChange],
	);
	return (
		<TimeField
			className="flex flex-col gap-1"
			granularity="minute"
			hourCycle={24}
			isRequired
			onChange={change}
			shouldForceLeadingZeros
			value={value}
		>
			<Label className="font-semibold">{t('occasions.sendTimeLabel')}</Label>
			<DateInput className={dateInputClass}>
				{(segment) => <DateSegment className={dateSegmentClass} segment={segment} />}
			</DateInput>
			<Text className={helpClass} slot="description">
				{t('occasions.sendTimeHelp')}
			</Text>
			<FieldError className={fieldErrorClass}>{t('occasions.sendTimeInvalid')}</FieldError>
		</TimeField>
	);
}

/**
 * The group of the members the rule sends to, or every member; the choices are the groups the
 * contact list's group filter offers.
 *
 * @param props The props.
 * @param props.choices The groups to offer, at least one.
 * @param props.onChange Changes the draft.
 * @param props.value The chosen group, or null for every member.
 * @returns The select.
 */
function GroupField({
	choices,
	onChange,
	value,
}: Readonly<{
	choices: readonly string[];
	onChange: DraftChange;
	value: string | null;
}>): ReactNode {
	const t = useT();
	const items = useMemo(
		() => [
			{ id: groupKey(null), name: t('occasions.groupAll') },
			...choices.map((group) => ({ id: groupKey(group), name: group })),
		],
		[choices, t],
	);
	const change = useCallback(
		(key: Key | null) => {
			if (typeof key === 'string') onChange({ group: groupOfKey(key) });
		},
		[onChange],
	);
	return (
		<Select className="flex max-w-sm flex-col gap-1" onChange={change} value={groupKey(value)}>
			<Label className="font-semibold">{t('occasions.groupLabel')}</Label>
			<Button className={selectButtonClass}>
				<SelectValue />
				<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
			</Button>
			<Text className={helpClass} slot="description">
				{t('occasions.groupHelp')}
			</Text>
			<Popover className={popoverClass}>
				<ListBox className="outline-none">
					{items.map(({ id, name }) => (
						<ListBoxItem className={optionClass} id={id} key={id}>
							{name}
						</ListBoxItem>
					))}
				</ListBox>
			</Popover>
		</Select>
	);
}

/**
 * The fields of a date rule (Design 6.1): the date field, the series „ab X alle N Jahre“, the
 * single values, the time of day and, when the members have groups, the group. Each shows its
 * error at the field before the form is sent; the server checks the rule again.
 *
 * @param props The props.
 * @param props.draft The rule as the form holds it.
 * @param props.fieldRef The group of the date field, so the form can focus it after a refusal.
 * @param props.groups The groups of the members.
 * @param props.onChange Changes the draft.
 * @returns The fields.
 */
export function DateRuleFields({
	draft,
	fieldRef,
	groups,
	onChange,
}: Readonly<{
	draft: DateRuleDraft;
	fieldRef: Ref<HTMLDivElement>;
	groups: readonly string[];
	onChange: DraftChange;
}>): ReactNode {
	const choices = useMemo(() => groupChoices(groups, draft.group), [draft.group, groups]);
	return (
		<>
			<DateFieldChoice fieldRef={fieldRef} onChange={onChange} value={draft.field} />
			<SeriesFields draft={draft} onChange={onChange} />
			<ValuesField onChange={onChange} start={draft.start} value={draft.valuesText} />
			<SendTimeField onChange={onChange} value={draft.sendTime} />
			{choices.length === 0 ? null : (
				<GroupField choices={choices} onChange={onChange} value={draft.group} />
			)}
		</>
	);
}
