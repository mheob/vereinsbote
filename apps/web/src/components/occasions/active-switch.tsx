import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import type { ReactNode } from 'react';
import { useCallback, useOptimistic, useTransition } from 'react';
import { SwitchButton, SwitchField, Text } from 'react-aria-components';

import type { Announce } from '@/components/announcements';
import { FAILED, settle } from '@/components/settle';
import { useHydrated } from '@/components/use-hydrated';
import { submitSetOccasionActive } from '@/functions/occasions';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/use-t';
import { CATCH_UP_DAYS } from '@/server/date-rules/limits';
import type { OccasionFailure } from '@/server/occasions/failures';

const trackClass =
	'flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-line-strong bg-surface p-0.5 transition-colors group-data-disabled:opacity-60 group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-focus group-data-selected:border-brand group-data-selected:bg-brand motion-reduce:transition-none';
const knobClass =
	'size-4 rounded-full bg-line-strong transition-transform group-data-selected:translate-x-5 group-data-selected:bg-on-brand motion-reduce:transition-none';

/**
 * The message for a refused switch.
 *
 * @param failure The refusal.
 * @returns The message key.
 */
function refusalMessage(failure: OccasionFailure): MessageKey {
	if (failure.failure === 'changed') return 'occasions.switchChanged';
	if (failure.failure === 'gone') return 'occasions.gone';
	if (failure.failure === 'invalid' && failure.problem === 'field') return 'occasions.fieldInvalid';
	if (failure.failure === 'invalid' && failure.problem === 'archived') {
		return 'occasions.archivedInvalid';
	}
	return 'auth.requestFailed';
}

/**
 * The switch of an occasion with a date rule (Design 6.1, 6.4), for whoever may send in its area:
 * on, the tick sends its mails on the due days. It shows the new state at once and announces the
 * result in the page's live region; the page then loads the occasion anew (its version, since
 * when it is on, who may change it). A refusal sets it back and says why.
 *
 * @param props The props.
 * @param props.activeSince The club day it was switched on; null while it is off.
 * @param props.announce Announces results in the page's live region.
 * @param props.id The occasion.
 * @param props.version The version the page loaded.
 * @returns The switch.
 */
export function ActiveSwitch({
	activeSince,
	announce,
	id,
	version,
}: Readonly<{
	activeSince: string | null;
	announce: Announce;
	id: string;
	version: number;
}>): ReactNode {
	const t = useT();
	const router = useRouter();
	const hydrated = useHydrated();
	const setActive = useServerFn(submitSetOccasionActive);
	const [isPending, startPending] = useTransition();
	const [shownOn, showOn] = useOptimistic(activeSince !== null);
	const change = useCallback(
		(active: boolean) => {
			startPending(async () => {
				showOn(active);
				const result = await settle(setActive({ data: { active, id, version } }));
				if (result === undefined) return;
				if (result === FAILED) {
					announce(t('auth.requestFailed'), 'alert');
					return;
				}
				if (result.ok) {
					announce(t(active ? 'occasions.activated' : 'occasions.deactivated'), 'status');
				} else {
					announce(t(refusalMessage(result)), 'alert');
				}
				await router.invalidate();
			});
		},
		[announce, id, router, setActive, showOn, t, version],
	);
	return (
		<SwitchField
			className="flex flex-col gap-1"
			// Disabled until hydrated, so the browser cannot flip it without its handler.
			isDisabled={!hydrated}
			// Read-only while a switch is on its way: the focus stays, a second press waits.
			isReadOnly={isPending}
			isSelected={shownOn}
			onChange={change}
		>
			<SwitchButton className="group flex items-center gap-3 self-start font-semibold">
				<span className={trackClass}>
					<span className={knobClass} />
				</span>
				{t('occasions.activeLabel')}
			</SwitchButton>
			<Text className="text-sm text-fg-muted" slot="description">
				{t('occasions.activeHelp', { days: CATCH_UP_DAYS })}
			</Text>
		</SwitchField>
	);
}
