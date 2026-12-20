/*
 * The live preview of a mail: subject and preview text, the mail in a sandboxed frame at desktop
 * or phone width, or its plain text. The mail's HTML goes to `/preview-frame` over the message
 * port the frame hands over (`preview-protocol.ts`), never into the page: its inline styles work
 * in the frame, and nothing in the mail can run or reach the app.
 */

import type { Key, ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';

import { segmentedButtonClass } from '@/components/ui/field';
import { paperClass } from '@/components/ui/paper';
import { useHydrated } from '@/components/use-hydrated';
import { useT } from '@/i18n/use-t';
import type { EditorPlaceholder } from '@/server/templates/editor-placeholders';
import { placeholderNames } from '@/server/templates/editor-placeholders';

import { PREVIEW_MESSAGE, previewReadyListener } from './preview-protocol';
import type { PreviewState } from './use-compiled-preview';

type PreviewMode = 'desktop' | 'mobile' | 'text';

const MODES: readonly PreviewMode[] = ['desktop', 'mobile', 'text'];

const MODE_LABELS = {
	desktop: 'preview.mode.desktop',
	mobile: 'preview.mode.mobile',
	text: 'preview.mode.text',
} as const;

const SELECTED = { desktop: ['desktop'], mobile: ['mobile'], text: ['text'] } as const;

const NO_PLACEHOLDERS: readonly EditorPlaceholder[] = [];

const FRAME_WIDTH_CLASS = { desktop: 'w-[600px]', mobile: 'w-[375px]' } as const;

function modeOf(keys: ReadonlySet<Key>): PreviewMode | null {
	return MODES.find((mode) => keys.has(mode)) ?? null;
}

/**
 * The mail in the sandboxed frame. When the frame says it is ready, it keeps the port the frame
 * handed over and sends the HTML on it, then again on every change. A new ready message (the frame
 * loaded again) replaces the port and closes the old one; unmounting closes it too. Messages of any
 * other window or origin are ignored.
 *
 * @param props The component's props.
 * @param props.html The mail's HTML.
 * @param props.width The class that gives the frame its width.
 * @param props.title The accessible name of the frame.
 * @returns The frame.
 */
function PreviewFrame({
	html,
	title,
	width,
}: Readonly<{ html: string; title: string; width: string }>): ReactNode {
	const frame = useRef<HTMLIFrameElement>(null);
	const [port, setPort] = useState<MessagePort | null>(null);
	useEffect(() => {
		let current: MessagePort | null = null;
		const onMessage = previewReadyListener(
			() => frame.current?.contentWindow ?? null,
			(next) => {
				current?.close();
				current = next;
				setPort(next);
			},
		);
		window.addEventListener('message', onMessage);
		return () => {
			window.removeEventListener('message', onMessage);
			current?.close();
		};
	}, []);
	useEffect(() => {
		port?.postMessage({ html, type: PREVIEW_MESSAGE });
	}, [port, html]);
	return (
		<iframe
			className={`${paperClass} h-144 max-w-full ${width}`}
			ref={frame}
			sandbox="allow-scripts"
			src="/preview-frame"
			title={title}
		/>
	);
}

/**
 * The words that stand in place of the mail.
 *
 * @param state A state that is not `ready`.
 * @param offered The placeholders the editor offers, for the names of custom fields.
 * @param t The translation function.
 * @returns The text.
 */
function statusMessage(
	state: Exclude<PreviewState, { kind: 'ready' }>,
	offered: readonly EditorPlaceholder[],
	t: ReturnType<typeof useT>,
): string {
	if (state.kind === 'pending') return t('preview.pending');
	if (state.kind === 'invalid') return t('preview.invalid');
	const list = placeholderNames(state.keys, offered, t);
	return t(state.brand ? 'preview.missingBrand' : 'preview.missingContact', { list });
}

/**
 * The preview of a mail.
 *
 * @param props The component's props.
 * @param props.state What `useCompiledPreview` gives.
 * @param props.title The accessible name of the frame.
 * @param props.placeholders The placeholders the editor offers: a missing custom field is named by its name; none for the built-in names only.
 * @returns The preview.
 */
export function MailPreview({
	placeholders = NO_PLACEHOLDERS,
	state,
	title,
}: Readonly<{
	state: PreviewState;
	title: string;
	placeholders?: readonly EditorPlaceholder[];
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	const [mode, setMode] = useState<PreviewMode>('desktop');
	const changeMode = useCallback((keys: ReadonlySet<Key>) => {
		setMode(modeOf(keys) ?? 'desktop');
	}, []);
	if (state.kind !== 'ready') {
		return <output className="block">{statusMessage(state, placeholders, t)}</output>;
	}
	const { mail } = state;
	return (
		<div className="flex flex-col gap-3">
			<output className="sr-only">{t('preview.ready')}</output>
			<dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
				<dt className="font-semibold">{t('preview.subject')}</dt>
				<dd>{mail.subject}</dd>
				<dt className="font-semibold">{t('preview.preheader')}</dt>
				<dd>{mail.preheader === '' ? t('preview.empty') : mail.preheader}</dd>
			</dl>
			<ToggleButtonGroup
				aria-label={t('preview.mode.label')}
				className="flex"
				disallowEmptySelection
				onSelectionChange={changeMode}
				selectedKeys={SELECTED[mode]}
				selectionMode="single"
			>
				{MODES.map((key) => (
					<ToggleButton className={segmentedButtonClass} id={key} key={key}>
						{t(MODE_LABELS[key])}
					</ToggleButton>
				))}
			</ToggleButtonGroup>
			{mode === 'text' ? (
				<pre className={`${paperClass} rounded-control p-3 whitespace-pre-wrap`}>{mail.text}</pre>
			) : (
				<div className="overflow-x-auto">
					{hydrated ? (
						<PreviewFrame html={mail.html} title={title} width={FRAME_WIDTH_CLASS[mode]} />
					) : null}
				</div>
			)}
		</div>
	);
}
