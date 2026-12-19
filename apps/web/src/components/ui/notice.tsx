import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

type NoticeTone = 'danger' | 'info' | 'success' | 'warning';

const TONES: Readonly<Record<NoticeTone, string>> = {
	danger: 'border-danger bg-danger-soft',
	info: 'border-brand bg-brand-soft',
	success: 'border-success bg-success-soft',
	warning: 'border-warning bg-warning-soft',
};

const ICON_COLORS: Readonly<Record<NoticeTone, string>> = {
	danger: 'text-danger',
	info: 'text-brand',
	success: 'text-success',
	warning: 'text-warning',
};

const ICONS = { danger: CircleAlert, info: Info, success: CircleCheck, warning: TriangleAlert };

/**
 * A notice in the flow of a page: information, a warning, an error or a success. With a role it
 * is announced (`status` politely, `alert` at once); without one it is read in place.
 *
 * @param props The props.
 * @param props.tone The kind of notice.
 * @param props.title A short heading in bold.
 * @param props.children The text.
 * @param props.role `status` or `alert` for a notice that appears after an action.
 * @returns The notice.
 */
export function Notice({
	children,
	role,
	title,
	tone,
}: Readonly<{
	children: ReactNode;
	role?: 'alert' | 'status';
	title?: ReactNode;
	tone: NoticeTone;
}>): ReactNode {
	const Icon = ICONS[tone];
	return (
		<div className={`${TONES[tone]} flex gap-3 rounded-control border-l-4 px-4 py-3`} role={role}>
			<Icon aria-hidden="true" className={`${ICON_COLORS[tone]} mt-0.5 size-5 shrink-0`} />
			<div className="flex min-w-0 flex-col gap-1 text-fg">
				{title === undefined ? null : <p className="font-semibold">{title}</p>}
				<div>{children}</div>
			</div>
		</div>
	);
}

export type { NoticeTone };
