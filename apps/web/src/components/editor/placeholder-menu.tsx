import type { ReactNode, RefObject } from 'react';
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import type { Selection } from 'react-aria-components';
import {
	Button,
	Dialog,
	Heading,
	Input,
	Label,
	ListBox,
	ListBoxItem,
	Modal,
	ModalOverlay,
	RadioButton,
	RadioField,
	RadioGroup,
	Text,
	TextField,
} from 'react-aria-components';

import { PostForm } from '@/components/post-form';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui/button';
import { inputClass, optionClass } from '@/components/ui/field';
import type { SubmitHandler } from '@/components/use-form-submit';
import { useT } from '@/i18n/use-t';
import type { PlaceholderRef } from '@/mail/placeholders/syntax';
import type {
	EditorPlaceholder,
	EditorPlaceholderGroup,
} from '@/server/templates/editor-placeholders';
import { placeholderLabel } from '@/server/templates/editor-placeholders';

import type { MissingMode } from './missing-modes';
import { fallbackOf, isMode, MODE_LABELS, modeFor, modeOf, modesOf } from './missing-modes';

const GROUPS: readonly EditorPlaceholderGroup[] = [
	'contact',
	'salutation',
	'occasion',
	'invoice',
	'event',
	'brand',
];
/** The longest fallback the schema allows. */
const MAX_FALLBACK_LENGTH = 200;

const GROUP_LABELS = {
	brand: 'editor.placeholderGroup.brand',
	contact: 'editor.placeholderGroup.contact',
	event: 'editor.placeholderGroup.event',
	invoice: 'editor.placeholderGroup.invoice',
	occasion: 'editor.placeholderGroup.occasion',
	salutation: 'editor.placeholderGroup.salutation',
} as const;

const radioClass = 'flex items-center gap-2';

/**
 * One choice with a description below its label.
 *
 * @param props The props.
 * @param props.value The value.
 * @param props.label The label.
 * @param props.help The description.
 * @returns The radio.
 */
function ModeChoice({
	help,
	label,
	value,
}: Readonly<{ value: string; label: string; help: string }>): ReactNode {
	return (
		<RadioField className="flex flex-col gap-0.5" value={value}>
			<RadioButton className={radioClass}>
				{({ isFocusVisible, isSelected }) => (
					<>
						<span
							className={`size-5 rounded-full border-2 ${isSelected ? 'border-brand bg-brand shadow-[inset_0_0_0_3px_var(--vb-surface)]' : 'border-line-strong'} ${isFocusVisible ? 'outline-2 outline-offset-2 outline-focus' : ''}`}
						/>
						{label}
					</>
				)}
			</RadioButton>
			<Text className="ml-7 text-sm text-fg-muted" slot="description">
				{help}
			</Text>
		</RadioField>
	);
}

/**
 * One group of placeholders (contact, salutation, club) as a list of its own below a heading.
 * The groups share one choice: the list that does not hold the chosen key shows none.
 *
 * @param props The props.
 * @param props.items The placeholders of the group.
 * @param props.label The name of the group.
 * @param props.labelOf The name of a placeholder.
 * @param props.selectedKey The chosen key of all groups, or null.
 * @param props.onSelect Called with the key the user chose.
 * @param props.describedBy The id of the message that asks for a choice, or undefined.
 * @param props.listRef Receives the list, to focus it.
 * @returns The group.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the props hold a ref
function PlaceholderGroup({
	describedBy,
	items,
	label,
	labelOf,
	listRef,
	onSelect,
	selectedKey,
}: Readonly<{
	items: readonly EditorPlaceholder[];
	label: string;
	labelOf: (key: string) => string;
	selectedKey: string | null;
	onSelect: (key: string) => void;
	describedBy: string | undefined;
	listRef: RefObject<HTMLDivElement | null> | undefined;
}>): ReactNode {
	const headingId = useId();
	const selectedKeys = useMemo(
		() =>
			selectedKey !== null && items.some(({ key }) => key === selectedKey) ? [selectedKey] : [],
		[items, selectedKey],
	);
	const onSelectionChange = useCallback(
		(keys: Selection) => {
			const [first] = keys === 'all' ? [] : [...keys];
			if (typeof first === 'string') onSelect(first);
		},
		[onSelect],
	);
	return (
		<div className="flex flex-col gap-1">
			<h3 className="text-sm font-semibold text-fg-muted" id={headingId}>
				{label}
			</h3>
			<ListBox
				aria-describedby={describedBy}
				aria-labelledby={headingId}
				className="rounded-md border border-line-strong py-1 outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus"
				onSelectionChange={onSelectionChange}
				ref={listRef}
				selectedKeys={selectedKeys}
				selectionMode="single"
			>
				{items.map((entry) => (
					<ListBoxItem
						className={optionClass}
						id={entry.key}
						key={entry.key}
						textValue={labelOf(entry.key)}
					>
						{labelOf(entry.key)}
					</ListBoxItem>
				))}
			</ListBox>
		</div>
	);
}

/**
 * The form of the open dialog: the placeholder, grouped (contact, salutation, club), and what
 * happens when its value is missing.
 *
 * @param props The props.
 * @param props.initial The placeholder to change, or null to insert a new one.
 * @param props.onPick Called with the chosen placeholder.
 * @param props.placeholders The placeholders to offer.
 * @param props.submitLabel The label of the submit button.
 * @returns The form.
 */
function PlaceholderForm({
	initial,
	onPick,
	placeholders,
	submitLabel,
}: Readonly<{
	initial: Readonly<PlaceholderRef> | null;
	onPick: (ref: Readonly<PlaceholderRef>) => void;
	placeholders: readonly EditorPlaceholder[];
	submitLabel: string;
}>): ReactNode {
	const t = useT();
	const firstListRef = useRef<HTMLDivElement>(null);
	const missingId = useId();
	const [key, setKey] = useState<string | null>(initial?.key ?? null);
	const [mode, setMode] = useState<MissingMode>(
		modeOf(initial?.key ?? null, initial?.fallback ?? null),
	);
	const [text, setText] = useState(initial?.fallback ?? '');
	const [missingKey, setMissingKey] = useState(false);
	const groups = useMemo(
		() =>
			GROUPS.map((group) => ({
				group,
				items: placeholders.filter((entry) => entry.group === group),
			})).filter(({ items }) => items.length > 0),
		[placeholders],
	);
	const labelOf = useCallback(
		(entry: string) => placeholderLabel(entry, placeholders, t),
		[placeholders, t],
	);
	const onSelect = useCallback((next: string) => {
		setKey(next);
		setMissingKey(false);
	}, []);
	const onModeChange = useCallback((value: string) => {
		if (isMode(value)) setMode(value);
	}, []);
	const submit = useCallback<SubmitHandler>(
		(event) => {
			event.preventDefault();
			if (key === null) {
				setMissingKey(true);
				firstListRef.current?.focus();
				return;
			}
			onPick({ fallback: fallbackOf(modeFor(key, mode), text), key });
		},
		[key, mode, onPick, text],
	);
	const describedBy = missingKey ? missingId : undefined;
	const shownMode = modeFor(key, mode);
	return (
		<PostForm className="flex flex-col gap-4" onSubmit={submit}>
			{groups.map(({ group, items }) => (
				<PlaceholderGroup
					items={items}
					key={group}
					describedBy={describedBy}
					label={t(GROUP_LABELS[group])}
					labelOf={labelOf}
					listRef={group === groups[0]?.group ? firstListRef : undefined}
					onSelect={onSelect}
					selectedKey={key}
				/>
			))}
			{missingKey ? (
				<p className="text-sm text-danger" id={missingId} role="alert">
					{t('editor.placeholderChoose')}
				</p>
			) : null}
			<RadioGroup className="flex flex-col gap-2" onChange={onModeChange} value={shownMode}>
				<Label className="font-semibold">{t('editor.missing')}</Label>
				{modesOf(key).map((value) => (
					<ModeChoice
						help={t(MODE_LABELS[value][1])}
						key={value}
						label={t(MODE_LABELS[value][0])}
						value={value}
					/>
				))}
			</RadioGroup>
			{shownMode === 'text' ? (
				<TextField
					autoComplete="off"
					className="flex flex-col gap-1"
					isRequired
					maxLength={MAX_FALLBACK_LENGTH}
					onChange={setText}
					value={text}
				>
					<Label className="font-semibold">{t('editor.fallback')}</Label>
					<Input className={inputClass} />
				</TextField>
			) : null}
			<div className="flex justify-end gap-3">
				<Button className={buttonClass('secondary')} slot="close">
					{t('templates.cancel')}
				</Button>
				<SubmitButton>{submitLabel}</SubmitButton>
			</div>
		</PostForm>
	);
}

/**
 * The dialog that chooses a placeholder and what happens when its value is missing (Design 10):
 * „Pflicht“ (no fallback), „Leer lassen“ (empty fallback) or „Text“ (a fallback text); the
 * personal note offers „Weglassen“ and „Text“ only (`missing-modes.ts`). Only the placeholders
 * the area allows are offered. React Aria keeps the focus inside and gives it back to the button
 * that opened the dialog.
 *
 * @param props The props.
 * @param props.initial The placeholder to change, or null to insert one.
 * @param props.isOpen Whether the dialog is open.
 * @param props.onOpenChange Called when the dialog wants to open or close.
 * @param props.onPick Called with the chosen placeholder; the dialog closes then.
 * @param props.placeholders The placeholders to offer.
 * @returns The dialog.
 */
export function PlaceholderDialog({
	initial,
	isOpen,
	onOpenChange,
	onPick,
	placeholders,
}: Readonly<{
	initial: Readonly<PlaceholderRef> | null;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	onPick: (ref: Readonly<PlaceholderRef>) => void;
	placeholders: readonly EditorPlaceholder[];
}>): ReactNode {
	const t = useT();
	const pick = useCallback(
		(ref: Readonly<PlaceholderRef>) => {
			onPick(ref);
			onOpenChange(false);
		},
		[onOpenChange, onPick],
	);
	const title = t(initial === null ? 'editor.insertPlaceholder' : 'editor.changePlaceholder');
	return (
		<ModalOverlay
			className="fixed inset-0 z-10 flex items-center justify-center bg-overlay p-4"
			isDismissable
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<Modal className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
				<Dialog className="flex max-h-[85vh] flex-col gap-4 overflow-y-auto outline-none">
					<Heading className="text-xl font-bold" slot="title">
						{title}
					</Heading>
					<PlaceholderForm
						initial={initial}
						onPick={pick}
						placeholders={placeholders}
						submitLabel={t(
							initial === null ? 'editor.placeholderInsert' : 'editor.placeholderApply',
						)}
					/>
				</Dialog>
			</Modal>
		</ModalOverlay>
	);
}
