import type { ReactNode, RefObject } from 'react';
import { useMemo } from 'react';
import { FieldError, Input, Label, TextField } from 'react-aria-components';

import type { Announce, Announcement } from '@/components/announcements';
import { Announcements } from '@/components/announcements';
import { PostForm } from '@/components/post-form';
import { SubmitButton } from '@/components/submit-button';
import type { RemovedTemplate } from '@/components/templates/delete-template-dialog';
import { DeleteTemplateDialog } from '@/components/templates/delete-template-dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody } from '@/components/ui/card';
import { inputClass } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page';
import type { SubmitHandler } from '@/components/use-form-submit';
import { useLocale, useT } from '@/i18n/use-t';
import { formatClubDate } from '@/server/contacts/calendar';
import { MAX_TEMPLATE_NAME_LENGTH } from '@/server/templates/limits';

/** The template as the head shows it. */
interface HeadTemplate {
	readonly id: string;
	/** The name as last saved; the heading shows it. */
	readonly savedName: string;
	/** The name as edited. */
	readonly name: string;
	readonly version: number;
	readonly areaName: string;
	readonly dirty: boolean;
	/** Who changed it last and when; null after a save in this editor (the name would be stale). */
	readonly updated: Readonly<{ by: string; at: Date }> | null;
}

/**
 * The head of the editor (Design 13): the template's name as a heading, its area, and for who
 * edits the area the name field, „Speichern“ with the state „Ungespeicherte Änderungen“, and
 * „Löschen“. Saving goes through the form, so Enter in the name saves too.
 *
 * @param props The props.
 * @param props.template The template.
 * @param props.canEdit Whether the user may change the template.
 * @param props.readOnlyText Why the editor is read-only, or null.
 * @param props.problemsText That the template as loaded has problems to fix, or null.
 * @param props.headingRef The heading, which takes the focus after a copy.
 * @param props.announcement The page's last announcement.
 * @param props.announce Announces in the page's live region.
 * @param props.nameError The message of a refused name, or null.
 * @param props.isSaving Whether a save is under way.
 * @param props.onName Called with the edited name.
 * @param props.onSave Saves the template.
 * @param props.onRemoved Called after the template was deleted.
 * @returns The head.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the props hold a ref and handlers, which are mutable by design
export function EditorHead({
	announce,
	announcement,
	canEdit,
	headingRef,
	isSaving,
	nameError,
	onName,
	onRemoved,
	onSave,
	problemsText,
	readOnlyText,
	template,
}: Readonly<{
	template: HeadTemplate;
	canEdit: boolean;
	readOnlyText: string | null;
	problemsText: string | null;
	headingRef: RefObject<HTMLHeadingElement | null>;
	announcement: Announcement;
	announce: Announce;
	nameError: string | null;
	isSaving: boolean;
	onName: (name: string) => void;
	onSave: SubmitHandler;
	onRemoved: (result: RemovedTemplate) => void;
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const { areaName, dirty, id, name, savedName, updated, version } = template;
	const deletable = useMemo(() => ({ id, name: savedName, version }), [id, savedName, version]);
	const actions = useMemo(
		() =>
			canEdit ? (
				<DeleteTemplateDialog
					announce={announce}
					label={t('templates.delete')}
					onRemoved={onRemoved}
					template={deletable}
				/>
			) : undefined,
		[announce, canEdit, deletable, onRemoved, t],
	);
	return (
		<div className="flex flex-col gap-4">
			<PageHeader actions={actions} headingRef={headingRef} title={savedName} />
			<Announcements announcement={announcement} />
			<dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
				<div className="flex gap-2">
					<dt className="text-fg-muted">{t('templates.areaLabel')}</dt>
					<dd className="font-semibold">{areaName}</dd>
				</div>
				{updated === null ? null : (
					<div className="flex gap-2">
						<dt className="text-fg-muted">{t('templates.updatedBy')}</dt>
						<dd className="font-semibold">{`${updated.by}, ${formatClubDate(updated.at, locale)}`}</dd>
					</div>
				)}
			</dl>
			{readOnlyText === null ? (
				<Card as="div">
					<CardBody>
						<PostForm className="flex flex-wrap items-start gap-4" onSubmit={onSave}>
							<TextField
								autoComplete="off"
								className="flex min-w-64 flex-1 flex-col gap-1 sm:max-w-md"
								isInvalid={nameError !== null}
								maxLength={MAX_TEMPLATE_NAME_LENGTH}
								onChange={onName}
								validationBehavior="aria"
								value={name}
							>
								<Label className="font-semibold">{t('templates.nameLabel')}</Label>
								<Input className={inputClass} data-problem-focus="name" />
								<FieldError className="text-sm text-danger">{nameError}</FieldError>
							</TextField>
							<div className="flex flex-wrap items-center gap-3 sm:pt-7">
								<SubmitButton isPending={isSaving}>{t('editor.save')}</SubmitButton>
								{dirty ? <Badge tone="warning">{t('editor.unsaved')}</Badge> : null}
							</div>
						</PostForm>
					</CardBody>
				</Card>
			) : (
				<Notice tone="info">{readOnlyText}</Notice>
			)}
			{problemsText === null ? null : <Notice tone="danger">{problemsText}</Notice>}
		</div>
	);
}

export type { HeadTemplate };
