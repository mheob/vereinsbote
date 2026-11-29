import { useServerFn } from '@tanstack/react-start';
import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FieldError, Input, Label, TextField } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { FAILED, settle } from '@/components/settle';
import { inputClass } from '@/components/styles';
import { SubmitButton } from '@/components/submit-button';
import { AreaSelect } from '@/components/templates/area-select';
import { resolveAreaId } from '@/components/templates/resolve-area';
import { useFormSubmit } from '@/components/use-form-submit';
import { submitCreateOccasion, submitUpdateOccasion } from '@/functions/occasions';
import type {
	CreateOccasionResult,
	NewOccasionPage,
	OccasionArea,
	SaveOccasionResult,
	SenderChoice,
	TemplateChoice,
} from '@/functions/occasions';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { OccasionProblem } from '@/server/occasions/errors';
import type { OccasionFailure } from '@/server/occasions/failures';
import { defaultUnsubscribe, MAX_OCCASION_NAME_LENGTH } from '@/server/occasions/limits';
import type { OccasionKind, OccasionTrigger } from '@/server/occasions/limits';
import type { OccasionRecord } from '@/server/occasions/occasions';

import { ChoiceField, TriggerFields, UnsubscribeField } from './occasion-fields';
import { draftOf, inputOf } from './rule-input';
import type { DateRuleDraft, DateRuleRequest } from './rule-input';

/** The message of each refusal that belongs to no field (the name and the date field have one). */
const PROBLEM_MESSAGE: Readonly<Record<Exclude<OccasionProblem, 'field' | 'name'>, MessageKey>> = {
	archived: 'occasions.archivedInvalid',
	kind: 'occasions.kindInvalid',
	occasionValues: 'occasions.occasionValuesInvalid',
	rule: 'occasions.ruleInvalid',
	senderNotReleased: 'occasions.senderInvalid',
	templateArea: 'occasions.templateInvalid',
	trigger: 'occasions.triggerInvalid',
};

/** What the server refused; null before the first save and after a success. */
type FormState = Readonly<{
	failure: OccasionFailure['failure'];
	problem?: OccasionProblem;
}> | null;

/** What a save sends besides the name. */
interface Choices {
	readonly areaId: string;
	readonly kind: OccasionKind;
	readonly senderId: string;
	readonly templateId: string;
	readonly unsubscribe: boolean;
	/** The date rule as the form holds it; null for a manual occasion. */
	readonly dateRule: DateRuleDraft | null;
}

/** The trigger, the kind, the date rule and the unsubscribe link as the form holds them. */
interface TriggerChoices {
	readonly trigger: OccasionTrigger;
	/** The kind to save: personal for a date rule. */
	readonly kind: OccasionKind;
	readonly draft: DateRuleDraft;
	readonly unsubscribe: boolean;
	readonly changeDraft: (patch: Readonly<Partial<DateRuleDraft>>) => void;
	readonly changeKind: (kind: OccasionKind) => void;
	readonly changeTrigger: (trigger: OccasionTrigger) => void;
	readonly changeUnsubscribe: (unsubscribe: boolean) => void;
}

/** What a save needs to tell its page. */
interface SaveCallbacks {
	readonly announce: Announce;
	readonly onCreated?: (id: string) => void;
	readonly onGone: () => void;
	readonly onSaved?: (version: number) => void;
}

/**
 * The message at the name for a refusal that belongs to it.
 *
 * @param state The refusal.
 * @returns The message key, or null when the refusal is not about the name.
 */
function nameMessage(state: FormState): MessageKey | null {
	if (state?.failure === 'nameTaken') return 'occasions.nameTaken';
	if (state?.failure === 'invalid' && state.problem === 'name') return 'occasions.nameInvalid';
	return null;
}

/**
 * Whether a refusal belongs to the date field: the area does not see it.
 *
 * @param state The refusal.
 * @returns True for a refused date field.
 */
function isFieldRefusal(state: FormState): boolean {
	return state?.failure === 'invalid' && state.problem === 'field';
}

/**
 * The message for a refusal that belongs to no field.
 *
 * @param state The refusal.
 * @returns The message key, or null.
 */
function formMessage(state: FormState): MessageKey | null {
	if (state?.failure === 'changed') return 'occasions.changed';
	if (state?.failure === 'gone') return 'occasions.gone';
	if (
		state?.failure !== 'invalid' ||
		state.problem === undefined ||
		state.problem === 'name' ||
		state.problem === 'field'
	) {
		return null;
	}
	return PROBLEM_MESSAGE[state.problem];
}

/**
 * The field errors the server's refusal sets: at the name or at the date field.
 *
 * @param state The refusal.
 * @param t Translates.
 * @returns The errors by field name.
 */
function serverErrors(
	state: FormState,
	t: (key: MessageKey) => string,
): Readonly<Record<string, string>> {
	const nameKey = nameMessage(state);
	if (nameKey !== null) return { name: t(nameKey) };
	return isFieldRefusal(state) ? { dateField: t('occasions.fieldInvalid') } : {};
}

/**
 * The action of the form: creates the occasion or saves it, and turns a refusal into the state
 * the form shows.
 *
 * @param occasion The occasion to change, or null for a new one.
 * @param choices What the form holds besides the name.
 * @param callbacks The live region and what to do with a success or a vanished area.
 * @returns The state of the form and its submit handler.
 */
function useOccasionSave(
	occasion: Readonly<OccasionRecord> | null,
	choices: Readonly<Choices>,
	callbacks: Readonly<SaveCallbacks>,
): readonly [FormState, ReturnType<typeof useFormSubmit>] {
	const { announce, onCreated, onGone, onSaved } = callbacks;
	const t = useT();
	const create = useServerFn(submitCreateOccasion);
	const update = useServerFn(submitUpdateOccasion);
	// The version a save gives, so the next save of the same page is not refused as changed.
	const [version, setVersion] = useState(occasion?.version ?? 1);
	const [state, submitForm] = useActionState(
		async (_previous: FormState, formData: FormData): Promise<FormState> => {
			const name = formData.get('name');
			const { areaId, dateRule: draft, ...rest } = choices;
			let dateRule: DateRuleRequest | null = null;
			if (draft !== null) {
				dateRule = inputOf(draft);
				// The fields refuse such a draft before the form is sent; this is the last guard.
				if (dateRule === null) return { failure: 'invalid', problem: 'rule' };
			}
			const input = { ...rest, dateRule, name: typeof name === 'string' ? name : '' };
			const call: Promise<CreateOccasionResult | SaveOccasionResult> =
				occasion === null
					? create({ data: { areaId, input } })
					: update({ data: { id: occasion.id, input, version } });
			const result = await settle(call);
			if (result === undefined) return null;
			if (result === FAILED) {
				announce(t('auth.requestFailed'), 'alert');
				return null;
			}
			if (!result.ok) {
				if (result.failure === 'gone') onGone();
				return 'problem' in result
					? { failure: result.failure, problem: result.problem }
					: { failure: result.failure };
			}
			if ('id' in result) {
				onCreated?.(result.id);
				return null;
			}
			setVersion(result.version);
			announce(t('occasions.saved'), 'status');
			onSaved?.(result.version);
			return null;
		},
		null,
	);
	const onSubmit = useFormSubmit(submitForm);
	return [state, onSubmit];
}

/**
 * The trigger, the kind, the date rule and the unsubscribe link as the form holds them. The kind of
 * a date rule is always personal; the link follows the kind until the user decides it, and a saved
 * occasion keeps its choice.
 *
 * @param occasion The occasion to change; null for a new one.
 * @returns The choices and what changes them.
 */
function useTriggerChoices(occasion: Readonly<OccasionRecord> | null): TriggerChoices {
	const [trigger, setTrigger] = useState<OccasionTrigger>(occasion?.trigger ?? 'manual');
	const [draft, setDraft] = useState(() => draftOf(occasion?.dateRule ?? null));
	// The kind of a manual occasion; a date rule is always personal.
	const [manualKind, setManualKind] = useState<OccasionKind>(occasion?.kind ?? 'circular');
	const [unsubscribe, setUnsubscribe] = useState(
		occasion?.unsubscribe ?? defaultUnsubscribe('circular'),
	);
	const [unsubscribeTouched, setUnsubscribeTouched] = useState(occasion !== null);
	const changeKind = useCallback(
		(value: OccasionKind) => {
			setManualKind(value);
			if (!unsubscribeTouched) setUnsubscribe(defaultUnsubscribe(value));
		},
		[unsubscribeTouched],
	);
	const changeTrigger = useCallback(
		(value: OccasionTrigger) => {
			setTrigger(value);
			const next = value === 'dateRule' ? 'personal' : manualKind;
			if (!unsubscribeTouched) setUnsubscribe(defaultUnsubscribe(next));
		},
		[manualKind, unsubscribeTouched],
	);
	const changeDraft = useCallback((patch: Readonly<Partial<DateRuleDraft>>) => {
		setDraft((previous) => ({ ...previous, ...patch }));
	}, []);
	const changeUnsubscribe = useCallback((value: boolean) => {
		setUnsubscribeTouched(true);
		setUnsubscribe(value);
	}, []);
	return {
		changeDraft,
		changeKind,
		changeTrigger,
		changeUnsubscribe,
		draft,
		kind: trigger === 'dateRule' ? 'personal' : manualKind,
		trigger,
		unsubscribe,
	};
}

/**
 * The form of an occasion: the area and the trigger (new occasions only; neither changes later),
 * the name, the kind, the template of the area, a sender released to it and whether the mails
 * carry an unsubscribe link. The link is preset by the kind until the user decides it. An occasion
 * with a date rule is always personal and has the fields of its rule; a new one is switched off.
 *
 * @param props The props.
 * @param props.activeRules The switched-on date rules, for the note on overlapping occasions.
 * @param props.announce Announces results in the page's live region.
 * @param props.areas The areas an occasion can be created in; the occasion's own for a change.
 * @param props.groups The groups of the members, for the group of a date rule.
 * @param props.occasion The occasion to change; null for a new one.
 * @param props.onCreated Called with the id of a new occasion.
 * @param props.onGone Called when the area or the occasion is gone, so the page loads it anew.
 * @param props.onSaved Called after a save with the new version.
 * @param props.senders The senders released to the areas.
 * @param props.templates The templates of the areas.
 * @returns The form.
 */
export function OccasionForm({
	activeRules,
	announce,
	areas,
	groups,
	occasion,
	onCreated,
	onGone,
	onSaved,
	senders,
	templates,
}: Readonly<{
	activeRules: NewOccasionPage['activeRules'];
	announce: Announce;
	areas: readonly Readonly<OccasionArea>[];
	groups: readonly string[];
	occasion: Readonly<OccasionRecord> | null;
	onCreated?: (id: string) => void;
	onGone: () => void;
	onSaved?: (version: number) => void;
	senders: readonly Readonly<SenderChoice>[];
	templates: readonly Readonly<TemplateChoice>[];
}>): ReactNode {
	const t = useT();
	const nameRef = useRef<HTMLInputElement>(null);
	const dateFieldRef = useRef<HTMLDivElement>(null);
	const isNew = occasion === null;
	const [chosenAreaId, setChosenAreaId] = useState(occasion?.areaId ?? areas[0]?.id ?? '');
	const areaId = resolveAreaId(areas, chosenAreaId);
	const {
		changeDraft,
		changeKind,
		changeTrigger,
		changeUnsubscribe,
		draft,
		kind,
		trigger,
		unsubscribe,
	} = useTriggerChoices(occasion);
	const [chosenTemplateId, setChosenTemplateId] = useState(occasion?.templateId ?? '');
	const [chosenSenderId, setChosenSenderId] = useState(occasion?.senderId ?? '');
	const areaTemplates = useMemo(
		() => templates.filter((template) => template.areaId === areaId),
		[areaId, templates],
	);
	const areaSenders = useMemo(
		() => senders.filter((sender) => sender.areaId === areaId),
		[areaId, senders],
	);
	const senderChoices = useMemo(
		() => areaSenders.map(({ id, label }) => ({ id, name: label })),
		[areaSenders],
	);
	const templateId = resolveAreaId(areaTemplates, chosenTemplateId);
	const senderId = resolveAreaId(areaSenders, chosenSenderId);
	const choices = useMemo(
		() => ({
			areaId,
			dateRule: trigger === 'dateRule' ? draft : null,
			kind,
			senderId,
			templateId,
			unsubscribe,
		}),
		[areaId, draft, kind, senderId, templateId, trigger, unsubscribe],
	);
	const [state, onSubmit] = useOccasionSave(occasion, choices, {
		announce,
		onCreated,
		onGone,
		onSaved,
	});
	const validationErrors = useMemo(() => serverErrors(state, t), [state, t]);
	useEffect(() => {
		if (nameMessage(state) !== null) nameRef.current?.focus();
		if (isFieldRefusal(state)) {
			dateFieldRef.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
		}
	}, [state]);
	const messageKey = formMessage(state);
	return (
		<PostForm
			className="flex max-w-xl flex-col gap-6"
			onSubmit={onSubmit}
			validationErrors={validationErrors}
		>
			{isNew ? (
				<AreaSelect
					areas={areas}
					label={t('occasions.areaLabel')}
					onChange={setChosenAreaId}
					value={areaId}
				/>
			) : null}
			<TextField
				className="flex flex-col gap-1"
				defaultValue={occasion?.name ?? ''}
				isRequired
				maxLength={MAX_OCCASION_NAME_LENGTH}
				name="name"
			>
				<Label className="font-semibold">{t('occasions.nameLabel')}</Label>
				<Input className={inputClass} ref={nameRef} />
				<FieldError className="text-sm text-red-700" />
			</TextField>
			<TriggerFields
				activeRules={activeRules}
				areaId={areaId}
				draft={draft}
				fieldRef={dateFieldRef}
				groups={groups}
				kind={kind}
				occasionId={occasion?.id ?? null}
				onDraft={changeDraft}
				onKind={changeKind}
				onTrigger={changeTrigger}
				trigger={trigger}
			/>
			<ChoiceField
				choices={areaTemplates}
				emptyKey="occasions.noTemplates"
				label={t('occasions.templateLabel')}
				onChange={setChosenTemplateId}
				value={templateId}
			/>
			<ChoiceField
				choices={senderChoices}
				emptyKey="occasions.noSenders"
				label={t('occasions.senderLabel')}
				onChange={setChosenSenderId}
				value={senderId}
			/>
			<UnsubscribeField isSelected={unsubscribe} onChange={changeUnsubscribe} />
			{isNew && trigger === 'dateRule' ? <p>{t('occasions.startsOff')}</p> : null}
			{messageKey === null ? null : (
				<p className="text-red-700" role="alert">
					{t(messageKey)}
				</p>
			)}
			{areaTemplates.length > 0 && areaSenders.length > 0 ? (
				<div>
					<SubmitButton>{t(isNew ? 'occasions.createSubmit' : 'occasions.save')}</SubmitButton>
				</div>
			) : null}
		</PostForm>
	);
}
