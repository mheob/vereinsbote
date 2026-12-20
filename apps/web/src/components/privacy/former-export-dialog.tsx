import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import {
	Button,
	Dialog,
	DialogTrigger,
	FieldError,
	Heading,
	Input,
	Label,
	Modal,
	ModalOverlay,
	RadioGroup,
	Text,
	TextField,
} from 'react-aria-components';

import { Choice } from '@/components/admin/brand/choice';
import { PostForm } from '@/components/post-form';
import { FAILED, settle } from '@/components/settle';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import { linkClass } from '@/components/ui/link';
import type { SubmitHandler } from '@/components/use-form-submit';
import { useHydrated } from '@/components/use-hydrated';
import { downloadFormerContactExport } from '@/functions/privacy';
import type { Translate } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import type { ContactKind } from '@/server/contacts/fields';
import { MAX_LENGTH } from '@/server/contacts/import/values';
import type { FormerExportErrors } from '@/server/privacy/export-request';
import { checkFormerExport } from '@/server/privacy/export-request';

import { saveHtmlFile } from './save-file';

const fieldClass = 'flex flex-col gap-1';
const errorClass = 'text-sm text-danger';

/** What the dialog answered last: a saved file, no data, a contact of the stock, or a failure. */
type Answer =
	| Readonly<{ type: 'downloaded'; fileName: string }>
	| Readonly<{ type: 'nothing'; areaNames: readonly string[] }>
	| Readonly<{ type: 'current'; contactId: string }>
	| Readonly<{ type: 'failed'; forbidden: boolean }>
	| null;

/** The refused fields of the last check, a new object per refusal; null before the first. */
type ShownErrors = Readonly<{ errors: FormerExportErrors }> | null;

/**
 * Reads a text field of the submitted form; a field the form does not show is empty.
 *
 * @param formData The submitted form.
 * @param name The name of the field.
 * @returns The value as typed.
 */
function textField(formData: FormData, name: string): string {
	const value = formData.get(name);
	return typeof value === 'string' ? value : '';
}

/** The message of each refused field. */
type FieldMessages = Readonly<{ number?: string; email?: string }>;

/**
 * The messages of the refused fields.
 *
 * @param t The texts.
 * @param kind The kind, which names the number.
 * @param errors The refused fields.
 * @returns The messages.
 */
function errorMessages(t: Translate, kind: ContactKind, errors: FormerExportErrors): FieldMessages {
	const messages: { number?: string; email?: string } = {};
	if (errors.number === 'missing') messages.number = t(`contactExport.numberMissing.${kind}`);
	if (errors.number === 'tooLong') {
		messages.number = t('contactExport.numberTooLong', { max: MAX_LENGTH.number });
	}
	if (errors.email === 'both') messages.email = t('contactExport.emailBoth');
	if (errors.email === 'invalid') messages.email = t('contactExport.emailInvalid');
	return messages;
}

/**
 * The answer of the dialog in its own live region (the page's is hidden while the dialog is
 * open): the saved file, „Zu dieser Angabe liegen keine Daten vor.“ with the areas the user does
 * not read, which the answer does not cover, or the link to the contact of the stock.
 *
 * @param props The props.
 * @param props.answer The last answer.
 * @returns The region, and an alert for a failure.
 */
function AnswerRegion({ answer }: Readonly<{ answer: Answer }>): ReactNode {
	const t = useT();
	const params = useMemo(
		() => ({ contactId: answer?.type === 'current' ? answer.contactId : '' }),
		[answer],
	);
	return (
		<>
			<output aria-live="polite" className="flex flex-col gap-2">
				{answer?.type === 'downloaded' ? (
					<span>{t('contactExport.downloaded', { fileName: answer.fileName })}</span>
				) : null}
				{answer?.type === 'nothing' ? <span>{t('contactExport.nothing')}</span> : null}
				{answer?.type === 'nothing' && answer.areaNames.length > 0 ? (
					<span>{t('contactExport.nothingAreas', { areas: answer.areaNames.join(', ') })}</span>
				) : null}
				{answer?.type === 'current' ? (
					<span>
						{t('contactExport.current')}{' '}
						<Link className={linkClass} params={params} to="/contacts/$contactId">
							{t('contactExport.currentLink')}
						</Link>
					</span>
				) : null}
			</output>
			{answer?.type === 'failed' ? (
				<p className={errorClass} role="alert">
					{t(answer.forbidden ? 'contactExport.forbidden' : 'auth.requestFailed')}
				</p>
			) : null}
		</>
	);
}

/**
 * The form of the dialog: the kind (only when the user keeps both), the member or customer number
 * and, for partners without number, the address. The browser checks the fields by the server's
 * rules; a refused field shows its message at the field and gets the focus. The message stays
 * until the field changes (or the next check), not until it loses the focus: React Aria's own
 * server errors vanish on blur, which would move the submit button away under a click. The input
 * goes by POST only.
 *
 * @param props The props.
 * @param props.initialKind The kind the dialog starts with.
 * @param props.kinds The kinds the user keeps.
 * @returns The form with its answer.
 */
function FormerExportForm({
	initialKind,
	kinds,
}: Readonly<{ initialKind: ContactKind; kinds: readonly ContactKind[] }>): ReactNode {
	const t = useT();
	const download = useServerFn(downloadFormerContactExport);
	const [kind, setKind] = useState(initialKind);
	const [shown, setShown] = useState<ShownErrors>(null);
	// The fields changed since the last refusal: their message is stale and goes.
	const [changed, setChanged] = useState<Readonly<{ number?: true; email?: true }>>({});
	const [answer, setAnswer] = useState<Answer>(null);
	const [isPending, startPending] = useTransition();
	const numberRef = useRef<HTMLInputElement>(null);
	const emailRef = useRef<HTMLInputElement>(null);
	const changeKind = useCallback(
		(value: string) => {
			const next = kinds.find((choice) => choice === value);
			if (next === undefined) return;
			setKind(next);
			setShown(null);
			setAnswer(null);
		},
		[kinds],
	);
	const onSubmit = useCallback<SubmitHandler>(
		(event) => {
			event.preventDefault();
			const formData = new FormData(event.currentTarget);
			const check = checkFormerExport({
				email: textField(formData, 'email'),
				kind,
				number: textField(formData, 'number'),
			});
			// A new answer replaces the last one, also when its text is the same.
			setAnswer(null);
			if (!check.ok) {
				setChanged({});
				setShown({ errors: check.errors });
				return;
			}
			setShown(null);
			startPending(async () => {
				const result = await settle(download({ data: check.request }));
				if (result === undefined) return;
				if (result === FAILED) setAnswer({ forbidden: false, type: 'failed' });
				else if (result.ok) {
					saveHtmlFile(result.fileName, result.html);
					setAnswer({ fileName: result.fileName, type: 'downloaded' });
				} else if (result.failure === 'nothing') {
					setAnswer({ areaNames: result.areaNames, type: 'nothing' });
				} else if (result.failure === 'current') {
					setAnswer({ contactId: result.contactId, type: 'current' });
				} else if (result.failure === 'invalid') {
					// The browser checks the same rules; a refusal is shown like its own.
					setChanged({});
					setShown({ errors: { number: 'missing' } });
				} else setAnswer({ forbidden: result.failure === 'forbidden', type: 'failed' });
			});
		},
		[download, kind],
	);
	const messages = useMemo((): FieldMessages => {
		if (shown === null) return {};
		const { number, email } = errorMessages(t, kind, shown.errors);
		return {
			...(number === undefined || changed.number ? {} : { number }),
			...(email === undefined || changed.email ? {} : { email }),
		};
	}, [changed, kind, shown, t]);
	const numberChanged = useCallback(() => {
		setChanged((before) => ({ ...before, number: true }));
	}, []);
	const emailChanged = useCallback(() => {
		setChanged((before) => ({ ...before, email: true }));
	}, []);
	useEffect(() => {
		// The refused field gets the focus, so a screen reader reads it with its message.
		if (shown === null) return;
		(shown.errors.number === undefined ? emailRef : numberRef).current?.focus();
	}, [shown]);
	return (
		<>
			{/* The form checks itself on submit; the messages are the form's own state. */}
			<PostForm onSubmit={onSubmit} validationBehavior="aria">
				<div className="flex flex-col gap-4">
					{kinds.length > 1 ? (
						<RadioGroup className="flex flex-col gap-2" onChange={changeKind} value={kind}>
							<Label className="font-semibold">{t('contactExport.kindLabel')}</Label>
							{kinds.map((choice) => (
								<Choice key={choice} label={t(`contactExport.kind.${choice}`)} value={choice} />
							))}
						</RadioGroup>
					) : null}
					{/* A member number is no customer number: the field starts empty per kind. */}
					<TextField
						autoComplete="off"
						className={fieldClass}
						isInvalid={messages.number !== undefined}
						key={kind}
						maxLength={MAX_LENGTH.number}
						name="number"
						onChange={numberChanged}
					>
						<Label className="font-semibold">
							{t(kind === 'member' ? 'contactExport.memberNumber' : 'contactExport.customerNumber')}
						</Label>
						<Input className={inputClass} ref={numberRef} />
						<FieldError className={errorClass}>{messages.number}</FieldError>
					</TextField>
					{kind === 'partner' ? (
						<TextField
							autoComplete="off"
							className={fieldClass}
							isInvalid={messages.email !== undefined}
							maxLength={MAX_LENGTH.email}
							name="email"
							onChange={emailChanged}
						>
							<Label className="font-semibold">{t('contactExport.email')}</Label>
							<Input className={inputClass} ref={emailRef} />
							<Text className="text-sm text-fg-muted" slot="description">
								{t('contactExport.emailHelp')}
							</Text>
							<FieldError className={errorClass}>{messages.email}</FieldError>
						</TextField>
					) : null}
					<div className="flex justify-end gap-3">
						<Button className={buttonClass('secondary')} slot="close">
							{t('contactExport.close')}
						</Button>
						<SubmitButton isPending={isPending}>{t('contactExport.download')}</SubmitButton>
					</div>
				</div>
			</PostForm>
			<AnswerRegion answer={answer} />
		</>
	);
}

/**
 * „Auskunft zu einem früheren Kontakt“ (design 9.4): a button on the contact list and its dialog,
 * which asks for the number or address of a member who left or a deleted partner and saves the
 * file of what is still stored under it. React Aria's modal keeps the focus inside and returns it
 * to the button; each opening starts with an empty form.
 *
 * @param props The props.
 * @param props.initialKind The kind the dialog starts with: the list's.
 * @param props.kinds The kinds the user keeps (`canManage`); the dialog asks only with two.
 * @returns The button with its dialog.
 */
export function FormerExportDialog({
	initialKind,
	kinds,
}: Readonly<{ initialKind: ContactKind; kinds: readonly ContactKind[] }>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const headingId = useId();
	return (
		<DialogTrigger>
			{/* Pending until hydrated: focusable, but a press does nothing yet. */}
			<Button className={buttonClass('secondary')} isPending={!hydrated}>
				{t('contactExport.former')}
			</Button>
			<ModalOverlay
				className="fixed inset-0 z-10 flex items-center justify-center overflow-y-auto bg-overlay p-4"
				isDismissable
			>
				<Modal className="max-h-full w-full max-w-lg overflow-y-auto rounded-md bg-surface p-6 shadow-lg">
					<Dialog aria-labelledby={headingId} className="flex flex-col gap-4 outline-none">
						<Heading className="text-xl font-bold" id={headingId} slot="title">
							{t('contactExport.former')}
						</Heading>
						<p>{t('contactExport.formerText')}</p>
						<FormerExportForm initialKind={initialKind} kinds={kinds} />
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}
