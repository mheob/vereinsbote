import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';

import { buttonClass } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useT } from '@/i18n/use-t';

import type { Step } from './flow-steps';

/**
 * The buttons of a step of the send flow: „Zurück“ from the second step on, and „Weiter“, which
 * the confirmation (the last step's button, given as children) replaces on the preview.
 *
 * @param props The props.
 * @param props.children The confirmation, on the last step.
 * @param props.onBack Called by „Zurück“.
 * @param props.onForward Called by „Weiter“.
 * @param props.step The step shown.
 * @returns The buttons.
 */
export function FlowButtons({
	children,
	onBack,
	onForward,
	step,
}: Readonly<{
	children: ReactNode;
	onBack: () => void;
	onForward: () => void;
	step: Step;
}>): ReactNode {
	const t = useT();
	const hydrated = useHydrated();
	return (
		<>
			{step === 'recipients' ? null : (
				<Button className={buttonClass('secondary')} isPending={!hydrated} onPress={onBack}>
					{t('send.previous')}
				</Button>
			)}
			{step === 'preview' ? (
				children
			) : (
				<Button className={buttonClass('primary')} isPending={!hydrated} onPress={onForward}>
					{t('send.next')}
				</Button>
			)}
		</>
	);
}
