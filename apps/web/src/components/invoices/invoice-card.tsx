import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import type { Key } from 'react-aria-components';
import {
	Button,
	Label,
	ListBox,
	ListBoxItem,
	Popover,
	Select,
	SelectValue,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { optionClass, popoverClass, selectButtonClass } from '@/components/ui/field';
import { useLocale, useT } from '@/i18n/use-t';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType, InvoiceValuesInput } from '@/server/invoices/limits';
import type { PartnerChoice } from '@/server/invoices/suggest';

import { formatAmountInput } from './amount-input';
import type { Removal } from './file-drop';
import { RemoveFiles } from './file-drop';
import type { DraftBlock, DraftWarning, DroppedFile, InvoiceDraft } from './invoice-draft';
import { amountNotTaken, buyerOf, filesOf } from './invoice-draft';
import type { Names } from './invoice-messages';
import { blockMessage, cardHeading, readingMessage, warningMessage } from './invoice-messages';
import { InvoiceValuesFields } from './invoice-values-fields';
import { PartnerPicker } from './partner-picker';

/** Changes one invoice of the run. */
type UpdateDraft = (key: string, update: (draft: InvoiceDraft) => InvoiceDraft) => void;

/**
 * „XML zuordnen“ or „PDF zuordnen“ (Design 8.1): the single file of another invoice joins this
 * one, which lacks a file of its type; the other invoice ends.
 *
 * @param props The props.
 * @param props.files The files it can take.
 * @param props.lacking The type the invoice lacks.
 * @param props.onAssign Called with the chosen file's id.
 * @returns The select.
 */
function AssignFile({
	files,
	lacking,
	onAssign,
}: Readonly<{
	files: readonly DroppedFile[];
	lacking: 'pdf' | 'xml';
	onAssign: (fileId: string) => void;
}>): ReactNode {
	const t = useT();
	const choose = useCallback(
		(key: Key | null) => {
			if (typeof key === 'string') onAssign(key);
		},
		[onAssign],
	);
	return (
		<Select
			className="flex max-w-md flex-col gap-1"
			onChange={choose}
			placeholder={t('invoices.assignChoose')}
			value={null}
		>
			<Label className="font-semibold">
				{t(lacking === 'xml' ? 'invoices.assignXml' : 'invoices.assignPdf')}
			</Label>
			<Button className={selectButtonClass}>
				<SelectValue />
				<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
			</Button>
			<Popover className={popoverClass}>
				<ListBox className="outline-none" items={files}>
					{(file: DroppedFile) => (
						<ListBoxItem className={optionClass} id={file.id} textValue={file.name}>
							{file.name}
						</ListBoxItem>
					)}
				</ListBox>
			</Popover>
		</Select>
	);
}

/**
 * The warnings or the blocks of an invoice as a list with its label.
 *
 * @param props The props.
 * @param props.className The class of the list.
 * @param props.items The texts.
 * @param props.label The label.
 * @returns The list, or nothing without items.
 */
function TextList({
	className,
	items,
	label,
}: Readonly<{ className: string; items: readonly string[]; label: string }>): ReactNode {
	const labelId = useId();
	if (items.length === 0) return null;
	return (
		<div className={className}>
			<p className="font-semibold" id={labelId}>
				{label}
			</p>
			<ul aria-labelledby={labelId} className="list-disc pl-6">
				{items.map((item) => (
					<li key={item}>{item}</li>
				))}
			</ul>
		</div>
	);
}

/**
 * One invoice of the run (Design 8.1–8.4): its files, what reading them gave, the partner, the
 * values and the personal note, then what it warns about and what keeps it from going out, for an
 * invoice of one file the choice of the other invoices' files of the missing type, and „… entfernen“,
 * which removes its files, so that one invoice that cannot go out does not hold up the others.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.assignable The files it can take from other invoices.
 * @param props.blocks What keeps it from going out.
 * @param props.documentType The occasion's document type.
 * @param props.draft The invoice.
 * @param props.focusRequest Counts the requests to focus its heading; 0: none.
 * @param props.index Its position in the run.
 * @param props.mayCreatePartner Whether the user may create and edit partners.
 * @param props.names Names values by their labels.
 * @param props.occasionId The occasion.
 * @param props.onAssign Called with the invoice and the file it takes.
 * @param props.onFailure Called with a failure of the flow.
 * @param props.onRemoved Called with what the removal of its files did, and the invoice.
 * @param props.onUpdate Changes the invoice.
 * @param props.required The keys the template needs, the number always among them.
 * @param props.warnings What it warns about.
 * @returns The invoice's section.
 */
export function InvoiceCard({
	announce,
	assignable,
	blocks,
	documentType,
	draft,
	focusRequest,
	index,
	mayCreatePartner,
	names,
	occasionId,
	onAssign,
	onFailure,
	onRemoved,
	onUpdate,
	required,
	warnings,
}: Readonly<{
	announce: Announce;
	assignable: readonly DroppedFile[];
	blocks: readonly DraftBlock[];
	documentType: DocumentType;
	draft: InvoiceDraft;
	focusRequest: number;
	index: number;
	mayCreatePartner: boolean;
	names: Names;
	occasionId: string;
	onAssign: (key: string, fileId: string) => void;
	onFailure: (failure: InvoiceFlowFailure['failure']) => void;
	onRemoved: (removal: Removal, key: string) => void;
	onUpdate: UpdateDraft;
	required: ReadonlySet<string>;
	warnings: readonly DraftWarning[];
}>): ReactNode {
	const t = useT();
	const locale = useLocale();
	const headingId = useId();
	const headingRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (focusRequest > 0) headingRef.current?.focus();
	}, [focusRequest]);
	const { key } = draft;
	const files = useMemo(() => filesOf(draft.files), [draft.files]);
	const heading = cardHeading(documentType, index);
	const { fromFile, reading: fileReading } = draft;
	const reading = readingMessage(fileReading);
	// The buyer changes only with the reading: the partner form keeps its prefill while it is open.
	const buyer = useMemo(() => buyerOf({ reading: fileReading }), [fileReading]);
	const changeValues = useCallback(
		(changes: Partial<InvoiceValuesInput>) => {
			onUpdate(key, (current) => ({ ...current, values: { ...current.values, ...changes } }));
		},
		[key, onUpdate],
	);
	const changePartner = useCallback(
		(partner: PartnerChoice | null) => {
			onUpdate(key, (current) => ({ ...current, partner }));
		},
		[key, onUpdate],
	);
	const assign = useCallback(
		(fileId: string) => {
			onAssign(key, fileId);
		},
		[key, onAssign],
	);
	const removed = useCallback(
		(removal: Removal) => {
			onRemoved(removal, key);
		},
		[key, onRemoved],
	);
	const notTaken =
		amountNotTaken(draft) && typeof fromFile.amount === 'string'
			? formatAmountInput(fromFile.amount, locale)
			: null;
	const warningTexts = useMemo(
		() =>
			warnings.map((warning) => {
				const message = warningMessage(warning, names, locale);
				return t(message.key, message.params);
			}),
		[locale, names, t, warnings],
	);
	const blockTexts = useMemo(
		() =>
			blocks.map((block) => {
				const message = blockMessage(block, documentType, names);
				return t(message.key, message.params);
			}),
		[blocks, documentType, names, t],
	);
	return (
		<Card labelledBy={headingId}>
			<CardHeader
				headingId={headingId}
				headingLevel={3}
				headingRef={headingRef}
				title={t(heading.key, heading.params)}
			/>
			<CardBody>
				<p>{t('invoices.files', { names: files.map(({ name }) => name).join(', ') })}</p>
				{reading === null ? null : <p>{t(reading.key, reading.params)}</p>}
				<PartnerPicker
					announce={announce}
					buyer={buyer}
					isRead={fileReading !== 'pending'}
					mayCreatePartner={mayCreatePartner}
					occasionId={occasionId}
					onFailure={onFailure}
					onPartner={changePartner}
					partner={draft.partner}
					suggestions={draft.suggestions}
				/>
				<InvoiceValuesFields
					notTaken={notTaken}
					onChange={changeValues}
					required={required}
					values={draft.values}
				/>
				<TextList
					className="flex flex-col gap-1"
					items={warningTexts}
					label={t('invoices.warningsLabel')}
				/>
				<TextList
					className="flex flex-col gap-1 text-danger"
					items={blockTexts}
					label={t('invoices.blocksLabel')}
				/>
				{assignable.length > 0 ? (
					<AssignFile
						files={assignable}
						lacking={draft.files.pdf === null ? 'pdf' : 'xml'}
						onAssign={assign}
					/>
				) : null}
				<RemoveFiles describedBy={headingId} files={files} onRemoved={removed}>
					{t(`invoices.remove.${documentType}`)}
				</RemoveFiles>
			</CardBody>
		</Card>
	);
}
