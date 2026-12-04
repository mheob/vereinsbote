import { useCallback, useMemo } from 'react';
import type { ReactNode, Ref } from 'react';
import { Label, RadioGroup, Text } from 'react-aria-components';

import { Choice } from '@/components/admin/brand/choice';
import { LabelledCheckbox } from '@/components/contacts/import/labelled-checkbox';
import { AreaSelect } from '@/components/templates/area-select';
import type { AreaChoice } from '@/components/templates/area-select';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { OccasionKind, OccasionTrigger } from '@/server/occasions/limits';
import { overlappingNames } from '@/server/occasions/overlaps';
import type { ActiveRule } from '@/server/occasions/overlaps';

import { DateRuleFields } from './date-rule-fields';
import { OverlapNote } from './occasion-details';
import type { DateRuleDraft } from './rule-input';

const KINDS: readonly OccasionKind[] = ['personal', 'circular'];
const TRIGGERS: readonly OccasionTrigger[] = ['manual', 'dateRule'];
// Sets of strings, so a radio's value can be looked up without widening the lists' types.
const KIND_VALUES: ReadonlySet<string> = new Set(KINDS);
const TRIGGER_VALUES: ReadonlySet<string> = new Set(TRIGGERS);
const helpClass = 'text-sm text-gray-700';

/**
 * Narrows a radio value to a trigger.
 *
 * @param value The value of the chosen radio.
 * @returns True for a trigger.
 */
function isTrigger(value: string): value is OccasionTrigger {
	return TRIGGER_VALUES.has(value);
}

/**
 * Narrows a radio value to a kind.
 *
 * @param value The value of the chosen radio.
 * @returns True for a kind.
 */
function isKind(value: string): value is OccasionKind {
	return KIND_VALUES.has(value);
}

/**
 * The choice of the trigger of a new occasion with a line of help under each: manual or a date
 * rule. It cannot be changed after the occasion was created, which the group says.
 *
 * @param props The props.
 * @param props.onChange Called with the chosen trigger.
 * @param props.value The chosen trigger.
 * @returns The radio group.
 */
function TriggerField({
	onChange,
	value,
}: Readonly<{ onChange: (trigger: OccasionTrigger) => void; value: OccasionTrigger }>): ReactNode {
	const t = useT();
	const change = useCallback(
		(chosen: string) => {
			if (isTrigger(chosen)) onChange(chosen);
		},
		[onChange],
	);
	return (
		<RadioGroup className="flex flex-col gap-2" onChange={change} value={value}>
			<Label className="font-semibold">{t('occasions.triggerLabel')}</Label>
			{TRIGGERS.map((choice) => (
				<div className="flex flex-col" key={choice}>
					<Choice label={t(`occasions.trigger.${choice}`)} value={choice} />
					<span className={`pl-7 ${helpClass}`}>{t(`occasions.triggerHelp.${choice}`)}</span>
				</div>
			))}
			<Text className={helpClass} slot="description">
				{t('occasions.triggerFixed')}
			</Text>
		</RadioGroup>
	);
}

/**
 * The choice of the kind with a line of help under each: personal or circular.
 *
 * @param props The props.
 * @param props.onChange Called with the chosen kind.
 * @param props.value The chosen kind.
 * @returns The radio group.
 */
function KindField({
	onChange,
	value,
}: Readonly<{ onChange: (kind: OccasionKind) => void; value: OccasionKind }>): ReactNode {
	const t = useT();
	const change = useCallback(
		(chosen: string) => {
			if (isKind(chosen)) onChange(chosen);
		},
		[onChange],
	);
	return (
		<RadioGroup className="flex flex-col gap-2" onChange={change} value={value}>
			<Label className="font-semibold">{t('occasions.kindLabel')}</Label>
			{KINDS.map((choice) => (
				<div className="flex flex-col" key={choice}>
					<Choice label={t(`occasions.kind.${choice}`)} value={choice} />
					<span className={`pl-7 ${helpClass}`}>{t(`occasions.kindHelp.${choice}`)}</span>
				</div>
			))}
		</RadioGroup>
	);
}

/**
 * The trigger and what follows from it: for a new occasion the choice of the trigger, for a saved
 * one the trigger as text (it never changes); then the kind of a manual occasion, or the fixed
 * kind and the fields of a date rule with the note on overlapping occasions (Design 6.1). The note
 * follows the field and the group as they are chosen, in a live region.
 *
 * @param props The props.
 * @param props.activeRules The switched-on date rules to compare with.
 * @param props.areaId The chosen area.
 * @param props.draft The date rule as the form holds it.
 * @param props.fieldRef The group of the date field, so the form can focus it after a refusal.
 * @param props.groups The groups of the members.
 * @param props.kind The kind of a manual occasion.
 * @param props.occasionId The occasion; null for a new one, whose trigger can still be chosen.
 * @param props.onDraft Changes the date rule.
 * @param props.onKind Called with the chosen kind.
 * @param props.onTrigger Called with the chosen trigger.
 * @param props.trigger The trigger.
 * @returns The fields.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the ref of the date field is mutable by design
function TriggerFields({
	activeRules,
	areaId,
	draft,
	fieldRef,
	groups,
	kind,
	occasionId,
	onDraft,
	onKind,
	onTrigger,
	trigger,
}: Readonly<{
	activeRules: readonly ActiveRule[];
	areaId: string;
	draft: DateRuleDraft;
	fieldRef: Ref<HTMLDivElement>;
	groups: readonly string[];
	kind: OccasionKind;
	occasionId: string | null;
	onDraft: (patch: Readonly<Partial<DateRuleDraft>>) => void;
	onKind: (kind: OccasionKind) => void;
	onTrigger: (trigger: OccasionTrigger) => void;
	trigger: OccasionTrigger;
}>): ReactNode {
	const t = useT();
	const { field, group } = draft;
	const overlaps = useMemo(
		() => overlappingNames({ areaId, field, group, id: occasionId }, activeRules),
		[activeRules, areaId, field, group, occasionId],
	);
	return (
		<>
			{occasionId === null ? (
				<TriggerField onChange={onTrigger} value={trigger} />
			) : (
				<p>{t(trigger === 'dateRule' ? 'occasions.triggerDateRule' : 'occasions.triggerManual')}</p>
			)}
			{trigger === 'dateRule' ? (
				<>
					<p>{t('occasions.kindFixed')}</p>
					<DateRuleFields draft={draft} fieldRef={fieldRef} groups={groups} onChange={onDraft} />
					<output aria-live="polite" className="block">
						<OverlapNote names={overlaps} />
					</output>
				</>
			) : (
				<KindField onChange={onKind} value={kind} />
			)}
		</>
	);
}

/**
 * Whether the mails carry an unsubscribe link, with the line that says how it is preset.
 *
 * @param props The props.
 * @param props.isSelected Whether they carry it.
 * @param props.onChange Called with the new choice.
 * @returns The checkbox with its help.
 */
function UnsubscribeField({
	isSelected,
	onChange,
}: Readonly<{ isSelected: boolean; onChange: (isSelected: boolean) => void }>): ReactNode {
	const t = useT();
	return (
		<div className="flex flex-col gap-1">
			<LabelledCheckbox
				isSelected={isSelected}
				label={t('occasions.unsubscribeLabel')}
				onChange={onChange}
			/>
			<span className={`pl-7 ${helpClass}`}>{t('occasions.unsubscribeHelp')}</span>
		</div>
	);
}

/**
 * A select of the template or sender choices of the area, or the sentence that there are none.
 *
 * @param props The props.
 * @param props.choices The choices of the area.
 * @param props.emptyKey The sentence for no choice.
 * @param props.label The label of the select.
 * @param props.onChange Called with the id of the chosen one.
 * @param props.value The id of the chosen one.
 * @returns The select or the sentence.
 */
function ChoiceField({
	choices,
	emptyKey,
	label,
	onChange,
	value,
}: Readonly<{
	choices: readonly Readonly<AreaChoice>[];
	emptyKey: MessageKey;
	label: string;
	onChange: (id: string) => void;
	value: string;
}>): ReactNode {
	const t = useT();
	const shown = useMemo(() => choices.map(({ id, name }) => ({ id, name })), [choices]);
	if (shown.length === 0) return <p>{t(emptyKey)}</p>;
	return <AreaSelect areas={shown} label={label} onChange={onChange} value={value} />;
}

export { ChoiceField, TriggerFields, UnsubscribeField };
