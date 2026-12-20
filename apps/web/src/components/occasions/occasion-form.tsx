import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { FieldError, Input, Label, TextField } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { FAILED, settle } from '@/components/settle';
import { SubmitButton } from '@/components/submit-button';
import { AreaSelect } from '@/components/templates/area-select';
import { resolveAreaId } from '@/components/templates/resolve-area';
import { Card, CardBody, CardFooter } from '@/components/ui/card';
import { inputClass } from '@/components/ui/field';
import { useFormSubmit } from '@/components/use-form-submit';
import type {
	CreateOccasionResult,
	NewOccasionPage,
	OccasionArea,
	SaveOccasionResult,
	SenderChoice,
	TemplateChoice,
} from '@/functions/occasions';
import { submitCreateOccasion, submitUpdateOccasion } from '@/functions/occasions';
import { useT } from '@/i18n/use-t';
import type { OccasionKind } from '@/server/occasions/limits';
import { MAX_OCCASION_NAME_LENGTH } from '@/server/occasions/limits';
import type { OccasionRecord } from '@/server/occasions/occasions';

import { ChoiceField, TriggerFields, UnsubscribeField } from './occasion-fields';
import type { FormState } from './occasion-refusals';
import { formMessage, isFieldRefusal, nameMessage, serverErrors } from './occasion-refusals';
import type { DateRuleDraft, DateRuleRequest } from './rule-input';
import { inputOf } from './rule-input';
import { useTriggerChoices } from './use-trigger-choices';

/** What a save sends besides the name. */
interface Choices {
	readonly areaId: string;
	/** The document type of an invoice occasion; null for the other triggers. */
	readonly documentType: OccasionRecord['documentType'];
	readonly kind: OccasionKind;
	readonly senderId: string;
	readonly templateId: string;
	readonly unsubscribe: boolean;
	/** The date rule as the form holds it; null for a manual occasion. */
	readonly dateRule: DateRuleDraft | null;
}

/** What a save needs to tell its page. */
interface SaveCallbacks {
	readonly announce: Announce;
	readonly onCreated?: (id: string) => void;
	readonly onGone: () => void;
	readonly onSaved?: (version: number) => void;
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
		documentType,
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
			documentType,
			kind,
			senderId,
			templateId,
			unsubscribe,
		}),
		[areaId, documentType, draft, kind, senderId, templateId, trigger, unsubscribe],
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
		<PostForm className="max-w-3xl" onSubmit={onSubmit} validationErrors={validationErrors}>
			<Card as="div">
				<CardBody>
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
						<FieldError className="text-sm text-danger" />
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
					<UnsubscribeField
						isHidden={documentType !== null}
						isSelected={unsubscribe}
						onChange={changeUnsubscribe}
					/>
					{isNew && trigger === 'dateRule' ? <p>{t('occasions.startsOff')}</p> : null}
					{messageKey === null ? null : (
						<p className="text-danger" role="alert">
							{t(messageKey)}
						</p>
					)}
				</CardBody>
				{areaTemplates.length > 0 && areaSenders.length > 0 ? (
					<CardFooter>
						<SubmitButton>{t(isNew ? 'occasions.createSubmit' : 'occasions.save')}</SubmitButton>
					</CardFooter>
				) : null}
			</Card>
		</PostForm>
	);
}
