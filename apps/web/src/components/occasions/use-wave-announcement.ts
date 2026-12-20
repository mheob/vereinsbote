import { useLocation } from '@tanstack/react-router';
import type { RefObject } from 'react';
import { useEffect } from 'react';

import type { Announce } from '@/components/announcements';
import { clearHistoryNotice } from '@/components/contacts/history-notice';
import { formatClubDateTime } from '@/components/sending/schedule';
import { useLocale, useT } from '@/i18n/use-t';

/**
 * The text that announces a wave just confirmed in the send flow.
 *
 * @param existing Whether an earlier confirmation of the flow had made the wave already.
 * @param immediate Whether the wave was sent at once, without a planned start.
 * @returns The key of the text.
 */
function waveNoticeKey(
	existing: boolean,
	immediate: boolean,
):
	| 'occasions.waveCreated'
	| 'occasions.waveExisted'
	| 'occasions.waveExistedScheduled'
	| 'occasions.waveScheduled' {
	if (existing) return immediate ? 'occasions.waveExisted' : 'occasions.waveExistedScheduled';
	return immediate ? 'occasions.waveCreated' : 'occasions.waveScheduled';
}

/**
 * Announces, once, a wave just confirmed in the send flow or the invoice flow: the occasion's page
 * reads it from the history state, never from the URL, and the focus starts at the page's heading.
 *
 * @param announce Announces results in the page's live region.
 * @param headingRef The page's heading.
 */
export function useWaveAnnouncement(
	announce: Announce,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a ref is mutable by design
	headingRef: RefObject<HTMLElement | null>,
): void {
	const t = useT();
	const locale = useLocale();
	const waveNotice = useLocation({ select: (location) => location.state.waveNotice });
	useEffect(() => {
		if (waveNotice === undefined) return;
		headingRef.current?.focus();
		const { existing, mails, notBefore } = waveNotice;
		const at = notBefore === null ? '' : formatClubDateTime(new Date(notBefore), locale);
		const text = t(waveNoticeKey(existing, notBefore === null), { at, mails });
		announce(text, 'status');
		clearHistoryNotice(globalThis.history, 'waveNotice');
	}, [announce, headingRef, locale, t, waveNotice]);
}
