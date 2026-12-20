import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useActionState, useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { Button, FieldError, Input, Text, TextField } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { inputClass } from '@/components/styles';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useFormSubmit } from '@/components/use-form-submit';
import { useHydrated } from '@/components/use-hydrated';
import { submitAreaNoticeEmail, submitRenameArea } from '@/functions/areas';
import { useT } from '@/i18n/use-t';
import { MAX_AREA_NAME_LENGTH } from '@/server/areas/form';
import { MAX_EMAIL_LENGTH, isValidUserEmail } from '@/server/users/form';

import type { AreaFormState } from './area-name';
import { areaNameField, useAreaNameErrors, useAreaNameValidation } from './area-name';

type AreaRow = Readonly<{ id: string; name: string; noticeEmail: string }>;

const cellClass = 'px-5 py-3 align-top';
const headerCellClass = 'px-5 py-3 text-left align-top font-semibold';
const columnHeaderClass =
	'bg-surface-muted px-5 py-2.5 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-fg-muted uppercase';

/**
 * Renames one area. The field holds the current name and is labelled „Neuer Name für {area}“;
 * „Umbenennen“ names its area through the row header. The focus stays on the button, even when
 * the new name moves the row.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.area The area.
 * @param props.describedBy The id of the row header.
 * @returns The form.
 */
function RenameForm({
	announce,
	area,
	describedBy,
}: Readonly<{ announce: Announce; area: AreaRow; describedBy: string }>): ReactNode {
	const t = useT();
	const router = useRouter();
	const rename = useServerFn(submitRenameArea);
	const inputRef = useRef<HTMLInputElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const hydrated = useHydrated();
	const [state, submitForm] = useActionState(
		async (_previous: AreaFormState, formData: FormData): Promise<AreaFormState> => {
			const name = areaNameField(formData);
			try {
				const result = await rename({ data: { areaId: area.id, name } });
				if (!result.ok && result.failure === 'gone') {
					// The area was removed in another tab: the table loads anew without it.
					await router.invalidate();
					announce(t('areas.gone'), 'alert');
					return null;
				}
				if (!result.ok) return { failure: result.failure };
				await router.invalidate();
				if (name !== area.name) {
					announce(t('areas.renamed', { from: area.name, to: name }), 'status');
				}
				buttonRef.current?.focus();
			} catch {
				announce(t('auth.requestFailed'), 'alert');
			}
			return null;
		},
		null,
	);
	const onSubmit = useFormSubmit(submitForm);
	const validationErrors = useAreaNameErrors(state, t);
	const validateName = useAreaNameValidation(t);
	useEffect(() => {
		// A refused name gets the focus, so a screen reader reads it with its error.
		if (state !== null) inputRef.current?.focus();
	}, [state]);
	return (
		<PostForm
			className="flex flex-wrap items-start gap-2"
			onSubmit={onSubmit}
			validationErrors={validationErrors}
		>
			<TextField
				aria-label={t('areas.newNameLabel', { area: area.name })}
				className="flex flex-col gap-1"
				defaultValue={area.name}
				isRequired
				maxLength={MAX_AREA_NAME_LENGTH}
				name="name"
				validate={validateName}
			>
				<Input className={inputClass} ref={inputRef} />
				<FieldError className="text-sm text-danger" />
			</TextField>
			{/* Pending until hydrated, like `SubmitButton`: focusable, but a press does nothing yet. */}
			<Button
				aria-describedby={describedBy}
				className={buttonClass('secondary')}
				isPending={!hydrated}
				ref={buttonRef}
				type="submit"
			>
				{t('areas.renameSubmit')}
			</Button>
		</PostForm>
	);
}

/**
 * The notice address of one area: optional, an empty field clears it. A refused address shows at
 * its field; the focus stays on the button after a save.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.area The area.
 * @param props.describedBy The id of the row header.
 * @returns The form.
 */
function NoticeEmailForm({
	announce,
	area,
	describedBy,
}: Readonly<{ announce: Announce; area: AreaRow; describedBy: string }>): ReactNode {
	const t = useT();
	const router = useRouter();
	const save = useServerFn(submitAreaNoticeEmail);
	const inputRef = useRef<HTMLInputElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const hydrated = useHydrated();
	const [refused, submitForm] = useActionState(
		async (_previous: boolean, formData: FormData): Promise<boolean> => {
			const value = formData.get('noticeEmail');
			const email = typeof value === 'string' ? value.trim() : '';
			try {
				const result = await save({ data: { areaId: area.id, email } });
				if (!result.ok) return true;
				await router.invalidate();
				announce(t('areas.noticeSaved', { area: area.name }), 'status');
				buttonRef.current?.focus();
			} catch {
				announce(t('auth.requestFailed'), 'alert');
			}
			return false;
		},
		false,
	);
	const onSubmit = useFormSubmit(submitForm);
	const validationErrors = useMemo(
		(): Readonly<Record<string, string>> =>
			refused ? { noticeEmail: t('areas.noticeEmailInvalid') } : {},
		[refused, t],
	);
	const validate = useCallback(
		(value: string) =>
			value === '' || isValidUserEmail(value) ? null : t('areas.noticeEmailInvalid'),
		[t],
	);
	useEffect(() => {
		if (refused) inputRef.current?.focus();
	}, [refused]);
	return (
		<PostForm
			className="flex flex-wrap items-start gap-2"
			onSubmit={onSubmit}
			validationErrors={validationErrors}
		>
			<TextField
				aria-label={t('areas.noticeEmailLabel', { area: area.name })}
				className="flex flex-col gap-1"
				defaultValue={area.noticeEmail}
				maxLength={MAX_EMAIL_LENGTH}
				name="noticeEmail"
				type="email"
				validate={validate}
			>
				<Input className={inputClass} ref={inputRef} />
				<Text className="text-sm text-fg-muted" slot="description">
					{t('areas.noticeEmailHint')}
				</Text>
				<FieldError className="text-sm text-danger" />
			</TextField>
			<Button
				aria-describedby={describedBy}
				className={buttonClass('secondary')}
				isPending={!hydrated}
				ref={buttonRef}
				type="submit"
			>
				{t('areas.noticeSubmit')}
			</Button>
		</PostForm>
	);
}

/**
 * One area: its name as row header, its rename form and its notice address.
 *
 * @param props The props.
 * @param props.announce Announces the result.
 * @param props.area The area.
 * @returns The row.
 */
function AreaTableRow({
	announce,
	area,
}: Readonly<{ announce: Announce; area: AreaRow }>): ReactNode {
	const headerId = useId();
	return (
		<tr className="border-t border-line">
			<th className={headerCellClass} id={headerId} scope="row">
				{area.name}
			</th>
			<td className={cellClass}>
				<RenameForm announce={announce} area={area} describedBy={headerId} />
			</td>
			<td className={cellClass}>
				<NoticeEmailForm announce={announce} area={area} describedBy={headerId} />
			</td>
		</tr>
	);
}

/**
 * All areas, each with a field for its new name.
 *
 * @param props The props.
 * @param props.announce Announces results.
 * @param props.areas The areas.
 * @returns The table.
 */
export function AreasTable({
	announce,
	areas,
}: Readonly<{ announce: Announce; areas: readonly AreaRow[] }>): ReactNode {
	const t = useT();
	return (
		<Card as="div">
			<div className="relative overflow-x-auto">
				<table className="w-full border-collapse">
					<caption className="border-b border-line px-5 py-4 text-left text-base font-semibold">
						{t('areas.tableCaption')}
					</caption>
					<thead>
						<tr>
							<th className={columnHeaderClass} scope="col">
								{t('areas.nameColumn')}
							</th>
							<th className={columnHeaderClass} scope="col">
								{t('areas.newNameColumn')}
							</th>
							<th className={columnHeaderClass} scope="col">
								{t('areas.noticeEmailColumn')}
							</th>
						</tr>
					</thead>
					<tbody>
						{areas.map((area) => (
							<AreaTableRow announce={announce} area={area} key={area.id} />
						))}
					</tbody>
				</table>
			</div>
		</Card>
	);
}
