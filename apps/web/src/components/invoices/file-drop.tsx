import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import type { FileDropItem, FileTriggerProps } from 'react-aria-components';
import {
	Button,
	Dialog,
	DialogTrigger,
	DropZone,
	FileTrigger,
	Heading,
	Modal,
	ModalOverlay,
	Text,
} from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { useHydrated } from '@/components/use-hydrated';
import { discardOwnInvoiceFiles } from '@/functions/invoices';
import { removeAttachment, uploadAttachment } from '@/functions/waves';
import { useT } from '@/i18n/use-t';
import { MAX_ATTACHMENT_BYTES } from '@/server/attachments/limits';
import type { InvoiceFlowFailure } from '@/server/invoices/failures';
import type { DocumentType } from '@/server/invoices/limits';
import { MAX_INVOICES_PER_RUN } from '@/server/invoices/limits';

import type { DroppedFile } from './invoice-draft';
import { uploadFailureMessage } from './invoice-messages';

/** A failure of the flow: the occasion is gone or changed. */
type OnFailure = (failure: InvoiceFlowFailure['failure']) => void;

/** The file chooser offers PDF and XML files; the server checks what arrives by its content. */
const ACCEPTED_FILE_TYPES = ['.pdf', '.xml', 'application/pdf', 'application/xml', 'text/xml'];

const dropZoneClass =
	'flex flex-col items-start gap-3 rounded-control border-2 border-dashed border-line-strong p-6 data-drop-target:border-brand data-drop-target:bg-brand-soft data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus';

/** The last refusal at the drop zone, numbered so that the same text is read again. */
type DropError = Readonly<{ id: number; text: string }> | null;

/** What a removal did: the files it removed, and the text of a refusal when a file stays. */
type Removal = Readonly<{ removed: ReadonlySet<string>; refusal: string | null }>;

/**
 * The type a file's name says; the server sniffs the real one.
 *
 * @param name The file name.
 * @returns PDF or XML, or null for another extension.
 */
function typeOfName(name: string): DroppedFile['type'] | null {
	const lower = name.toLowerCase();
	if (lower.endsWith('.pdf')) return 'application/pdf';
	if (lower.endsWith('.xml')) return 'application/xml';
	return null;
}

/**
 * The form an upload sends.
 *
 * @param file The file.
 * @param occasionId The occasion.
 * @returns The form data.
 */
function uploadForm(file: File, occasionId: string): FormData {
	const form = new FormData();
	form.set('file', file);
	form.set('occasionId', occasionId);
	return form;
}

/**
 * The bytes of a file, to read it in the browser.
 *
 * @param file The file.
 * @returns The bytes; null when the browser could not read the file.
 */
async function bytesOf(file: File): Promise<Uint8Array | null> {
	try {
		return new Uint8Array(await file.arrayBuffer());
	} catch {
		return null;
	}
}

/**
 * The file of a dropped item.
 *
 * @param item The item.
 * @returns The file; null when the browser could not give it.
 */
async function fileOfItem(item: Readonly<FileDropItem>): Promise<File | null> {
	try {
		return await item.getFile();
	} catch {
		return null;
	}
}

/**
 * The drop zone of the invoice flow (Design 8.1): PDF and XML files by dragging or by the file
 * chooser, both reachable by keyboard. Each file is checked by its name, its size and the room of
 * the run before anything is sent, then uploaded on its own, one after the other; a file the server
 * sniffs as neither PDF nor XML is removed again. A refusal shows below the zone.
 *
 * @param props The props.
 * @param props.admits Whether a file of this name and type would belong to an invoice of the run.
 * @param props.announce Announces in the page's live region.
 * @param props.documentType The occasion's document type, for the texts.
 * @param props.focusRequest Counts the requests to focus „Dateien auswählen“ (after the last
 *   invoice was removed); 0: none.
 * @param props.occasionId The occasion.
 * @param props.onUploaded Called with each stored file and its bytes.
 * @returns The drop zone.
 */
export function FileDrop({
	admits,
	announce,
	documentType,
	focusRequest,
	occasionId,
	onUploaded,
}: Readonly<{
	admits: (file: Omit<DroppedFile, 'id'>) => boolean;
	announce: Announce;
	documentType: DocumentType;
	focusRequest: number;
	occasionId: string;
	onUploaded: (file: DroppedFile, bytes: Uint8Array) => void;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const helpId = useId();
	const errorId = useId();
	const chooser = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (focusRequest > 0) chooser.current?.focus();
	}, [focusRequest]);
	const upload = useServerFn(uploadAttachment);
	const remove = useServerFn(removeAttachment);
	const [isPending, startPending] = useTransition();
	const [error, setError] = useState<DropError>(null);
	const refuse = useCallback((text: string) => {
		setError((previous) => ({ id: (previous?.id ?? 0) + 1, text }));
	}, []);
	// The checks before an upload: the name's type, the size, the room of the run.
	const refusalOf = useCallback(
		(file: File, type: DroppedFile['type'] | null): string | null => {
			if (type === null) return t('invoices.fileType', { name: file.name });
			if (file.size > MAX_ATTACHMENT_BYTES) return t('invoices.fileTooLarge', { name: file.name });
			if (!admits({ name: file.name, type })) {
				return t(`invoices.tooMany.${documentType}`, {
					max: MAX_INVOICES_PER_RUN,
					name: file.name,
				});
			}
			return null;
		},
		[admits, documentType, t],
	);
	// Uploads one file; the refusal's text, or null when it is stored (or the session ended).
	const storeFile = useCallback(
		async (file: File): Promise<string | null> => {
			const type = typeOfName(file.name);
			const refusal = refusalOf(file, type);
			if (refusal !== null) return refusal;
			const bytes = await bytesOf(file);
			if (bytes === null) return t('invoices.fileUnreadable', { name: file.name });
			announce(t('send.attachmentUploading', { name: file.name }), 'status');
			const result = await settle(upload({ data: uploadForm(file, occasionId) }));
			if (result === undefined) return null;
			if (result === FAILED) return t('invoices.uploadFailed', { name: file.name });
			if (!result.ok) {
				const reason = t(uploadFailureMessage(result));
				return t('invoices.uploadRefused', { name: file.name, reason });
			}
			const { attachment } = result;
			if (attachment.type !== 'application/pdf' && attachment.type !== 'application/xml') {
				// Stored, but no invoice file (an image named `.pdf`): it goes again at once.
				await settle(remove({ data: { id: attachment.id } }));
				return t('invoices.fileType', { name: file.name });
			}
			onUploaded({ id: attachment.id, name: attachment.name, type: attachment.type }, bytes);
			announce(t('send.attachmentUploaded', { name: attachment.name }), 'status');
			return null;
		},
		[announce, occasionId, onUploaded, refusalOf, remove, t, upload],
	);
	// Uploads the files one after the other: the server counts the room of the occasion.
	const storeAll = useCallback(
		async (files: readonly File[]) => {
			for (const file of files) {
				// oxlint-disable-next-line no-await-in-loop -- one upload at a time: the server counts the room
				const refusal = await storeFile(file);
				if (refusal !== null) refuse(refusal);
			}
		},
		[refuse, storeFile],
	);
	const onSelect = useCallback<NonNullable<FileTriggerProps['onSelect']>>(
		(selected) => {
			const files = [...(selected ?? [])];
			if (files.length === 0) return;
			setError(null);
			startPending(async () => storeAll(files));
		},
		[storeAll],
	);
	const onDrop = useCallback(
		(event: Readonly<{ items: readonly Readonly<{ kind: string }>[] }>) => {
			const items = event.items.filter((item): item is FileDropItem => item.kind === 'file');
			if (items.length === 0) return;
			setError(null);
			startPending(async () => {
				const dropped = await Promise.all(items.map(async (item) => fileOfItem(item)));
				const files: File[] = [];
				for (const [index, file] of dropped.entries()) {
					// A file the browser cannot give is refused by its name, never read or uploaded.
					if (file === null)
						refuse(t('invoices.fileUnreadable', { name: items[index]?.name ?? '' }));
					else files.push(file);
				}
				await storeAll(files);
			});
		},
		[refuse, storeAll, t],
	);
	const getDropOperation = useCallback(() => 'copy' as const, []);
	return (
		<Card as="div">
			<CardBody>
				<p className="max-w-2xl" id={helpId}>
					{t(`invoices.dropHelp.${documentType}`)}
				</p>
				<DropZone className={dropZoneClass} getDropOperation={getDropOperation} onDrop={onDrop}>
					<Text slot="label">{t('invoices.dropZone')}</Text>
					<FileTrigger acceptedFileTypes={ACCEPTED_FILE_TYPES} allowsMultiple onSelect={onSelect}>
						<Button
							aria-describedby={error === null ? helpId : `${helpId} ${errorId}`}
							className={buttonClass('primary')}
							isPending={!hydrated || isPending}
							ref={chooser}
						>
							{t('invoices.chooseFiles')}
						</Button>
					</FileTrigger>
				</DropZone>
				{error === null ? null : (
					<p className="max-w-2xl text-danger" id={errorId} key={error.id} role="alert">
						{error.text}
					</p>
				)}
			</CardBody>
		</Card>
	);
}

/**
 * Removes files of the run, one after the other (`removeAttachment`): „Alles verwerfen“ with every
 * file of the run, „… entfernen“ with the files of one invoice (Design 8.1). A file that is gone
 * already counts as removed; a refusal keeps the file in the run. The caller announces what the
 * removal did and moves the focus when the button goes. With `confirmation` the button first asks
 * in an alert dialog; „Abbrechen“ and Escape keep the files.
 *
 * @param props The props.
 * @param props.children The button's text.
 * @param props.confirmation The question before the files go; none removes them at once.
 * @param props.describedBy The id of what the button belongs to, e.g. the invoice's heading.
 * @param props.files The files to remove.
 * @param props.onRemoved Called with what the removal did; not after a redirect.
 * @returns The button.
 */
export function RemoveFiles({
	children,
	confirmation,
	describedBy,
	files,
	onRemoved,
}: Readonly<{
	children: string;
	confirmation?: Readonly<{ cancel: string; text: string; title: string }>;
	describedBy?: string;
	files: readonly DroppedFile[];
	onRemoved: (removal: Removal) => void;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const remove = useServerFn(removeAttachment);
	const [isPending, startPending] = useTransition();
	const [isAsking, setIsAsking] = useState(false);
	const textId = useId();
	const ask = useCallback(() => {
		setIsAsking(true);
	}, []);
	const discard = useCallback(() => {
		setIsAsking(false);
		startPending(async () => {
			const removed = new Set<string>();
			let refusal: string | null = null;
			for (const file of files) {
				// oxlint-disable-next-line no-await-in-loop -- one removal at a time, as the uploads
				const result = await settle(remove({ data: { id: file.id } }));
				if (result === undefined) return;
				if (result !== FAILED && (result.ok || result.failure === 'gone')) removed.add(file.id);
				else
					refusal = result === FAILED ? t('auth.requestFailed') : t(uploadFailureMessage(result));
			}
			onRemoved({ refusal, removed });
		});
	}, [files, onRemoved, remove, t]);
	const button = (
		<Button
			aria-describedby={describedBy}
			className={`self-start ${buttonClass('secondary')}`}
			isPending={!hydrated || isPending}
			onPress={confirmation === undefined ? discard : ask}
		>
			{children}
		</Button>
	);
	if (confirmation === undefined) return button;
	return (
		<DialogTrigger isOpen={isAsking} onOpenChange={setIsAsking}>
			{button}
			<ModalOverlay
				className="fixed inset-0 z-10 flex items-center justify-center bg-overlay p-4"
				isDismissable={false}
			>
				<Modal className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
					<Dialog
						aria-describedby={textId}
						className="flex flex-col gap-4 outline-none"
						role="alertdialog"
					>
						<Heading className="text-lg font-semibold" slot="title">
							{confirmation.title}
						</Heading>
						<p id={textId}>{confirmation.text}</p>
						<div className="flex flex-wrap justify-end gap-3">
							<Button className={buttonClass('secondary')} slot="close">
								{confirmation.cancel}
							</Button>
							<Button className={buttonClass('danger')} onPress={discard}>
								{children}
							</Button>
						</div>
					</Dialog>
				</Modal>
			</ModalOverlay>
		</DialogTrigger>
	);
}

/**
 * The notice about the user's free files of the occasion from an earlier run (Design 8.1): after a
 * reload the files are no longer in the browser. „Verwerfen“ removes them, but not the files of
 * this run; else the tick removes them after a day.
 *
 * @param props The props.
 * @param props.announce Announces in the page's live region.
 * @param props.count How many such files the page found.
 * @param props.keep The ids of this run's files.
 * @param props.occasionId The occasion.
 * @param props.onDiscarded Called once they are removed, when the notice and its button go.
 * @param props.onFailure Called with a failure of the flow.
 * @returns The notice, or nothing once they are removed.
 */
export function OldFilesNotice({
	announce,
	count,
	keep,
	occasionId,
	onDiscarded,
	onFailure,
}: Readonly<{
	announce: Announce;
	count: number;
	keep: readonly string[];
	occasionId: string;
	onDiscarded: () => void;
	onFailure: OnFailure;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const discardFn = useServerFn(discardOwnInvoiceFiles);
	const [isPending, startPending] = useTransition();
	const [removed, setRemoved] = useState(false);
	const discard = useCallback(() => {
		startPending(async () => {
			const result = await settle(discardFn({ data: { keep: [...keep], occasionId } }));
			if (result === undefined) return;
			if (result === FAILED) announce(t('auth.requestFailed'), 'alert');
			else if (result.ok) {
				setRemoved(true);
				announce(t('invoices.oldFilesDiscarded', { count: result.removed }), 'status');
				onDiscarded();
			} else if (result.failure === 'storageMissing') {
				announce(t('send.attachment.storageMissing'), 'alert');
			} else onFailure(result.failure);
		});
	}, [announce, discardFn, keep, occasionId, onDiscarded, onFailure, t]);
	if (count === 0 || removed) return null;
	return (
		<Notice tone="warning">
			<div className="flex flex-col items-start gap-3">
				<p>{t('invoices.oldFiles', { count })}</p>
				<Button
					className={buttonClass('secondary', 'sm')}
					isPending={!hydrated || isPending}
					onPress={discard}
				>
					{t('invoices.oldFilesDiscard')}
				</Button>
			</div>
		</Notice>
	);
}

export type { Removal };
