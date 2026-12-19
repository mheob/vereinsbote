import type { ReactNode } from 'react';

type BadgeTone = 'brand' | 'danger' | 'neutral' | 'success' | 'warning';

const TONES: Readonly<Record<BadgeTone, string>> = {
	brand: 'bg-brand-soft text-brand',
	danger: 'bg-danger-soft text-danger',
	neutral: 'bg-surface-muted text-fg-muted',
	success: 'bg-success-soft text-success',
	warning: 'bg-warning-soft text-warning',
};

/**
 * A short state as a pill, e.g. „Aktiv“ or „Gesperrt“. The text says the state; the colour only
 * repeats it.
 *
 * @param props The props.
 * @param props.tone The colour of the state.
 * @param props.children The state.
 * @returns The badge.
 */
export function Badge({
	children,
	tone,
}: Readonly<{ children: ReactNode; tone: BadgeTone }>): ReactNode {
	return (
		<span
			className={`${TONES[tone]} inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap`}
		>
			{children}
		</span>
	);
}

export type { BadgeTone };
