import type { ReactNode } from 'react';

import { useT } from '@/i18n/use-t';

import { MARK_PATHS } from './app-icon';

/**
 * The mark of the app („Vereinsmarke“): a stamp in the brand colour with VB, in the theme's
 * colours, so it turns with the theme. Decoration only: the wordmark or a label next to it names
 * the app.
 *
 * @param props The props.
 * @param props.className The size, such as `size-8`.
 * @returns The mark.
 */
export function AppMark({ className }: Readonly<{ className: string }>): ReactNode {
	return (
		<svg
			aria-hidden="true"
			className={`shrink-0 ${className}`}
			focusable="false"
			viewBox="0 0 64 64"
		>
			<path className="fill-brand" d={MARK_PATHS.edge} />
			<rect
				className="stroke-on-brand"
				fill="none"
				height="44"
				opacity="0.55"
				rx="3.5"
				strokeWidth="1.2"
				width="44"
				x="10"
				y="10"
			/>
			<g
				className="stroke-on-brand"
				fill="none"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="4.8"
			>
				<path d={MARK_PATHS.v} />
				<path d={MARK_PATHS.b} />
			</g>
		</svg>
	);
}

/**
 * The wordmark „VereinsBote“, with „Bote“ in the brand colour. Screen readers read it as one word.
 *
 * @param props The props.
 * @param props.className Size, weight and visibility of the text.
 * @returns The wordmark.
 */
export function AppWordmark({ className }: Readonly<{ className: string }>): ReactNode {
	const t = useT();
	return (
		<span className={className}>
			{t('app.wordmarkLead')}
			<span className="text-brand">{t('app.wordmarkAccent')}</span>
		</span>
	);
}
