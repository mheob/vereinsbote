import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

/** One step of the indicator. */
type IndicatorStep<Id extends string> = Readonly<{ id: Id; label: string }>;

/**
 * The classes of a step's number: filled for the current step, tinted for a done one.
 *
 * @param isCurrent Whether it is the current step.
 * @param isDone Whether it is done.
 * @returns The classes.
 */
function circleClass(isCurrent: boolean, isDone: boolean): string {
	if (isCurrent) return 'bg-brand text-on-brand';
	return isDone ? 'bg-brand-soft text-brand' : 'border border-line-strong text-fg-muted';
}

/**
 * The steps of a flow as a numbered row: done steps carry a tick and, for screen readers, the text
 * `doneLabel`; the current one is marked with `aria-current="step"`.
 *
 * @param props The props.
 * @param props.current The id of the current step.
 * @param props.doneLabel The text for a done step (visually hidden); none by default.
 * @param props.label The name of the list.
 * @param props.steps The steps in order.
 * @returns The indicator.
 */
export function StepIndicator<Id extends string>({
	current,
	doneLabel,
	label,
	steps,
}: Readonly<{
	current: Id;
	doneLabel?: string;
	label: string;
	steps: readonly IndicatorStep<Id>[];
}>): ReactNode {
	const currentIndex = steps.findIndex((step) => step.id === current);
	return (
		<ol aria-label={label} className="flex flex-wrap items-center gap-2">
			{steps.map((step, index) => {
				const isDone = index < currentIndex;
				const isCurrent = index === currentIndex;
				const circle = circleClass(isCurrent, isDone);
				return (
					<li
						aria-current={isCurrent ? 'step' : undefined}
						className="flex items-center gap-2"
						key={step.id}
					>
						<span
							aria-hidden="true"
							className={`${circle} flex size-6 items-center justify-center rounded-full text-xs font-semibold`}
						>
							{isDone ? <Check className="size-3.5" /> : index + 1}
						</span>
						<span className={isCurrent ? 'font-semibold' : 'text-fg-muted'}>{step.label}</span>
						{isDone && doneLabel !== undefined ? (
							<span className="sr-only">{doneLabel}</span>
						) : null}
						{index < steps.length - 1 ? (
							<span aria-hidden="true" className="mx-1 h-px w-6 bg-line-strong" />
						) : null}
					</li>
				);
			})}
		</ol>
	);
}
