import {
	createFileRoute,
	Link,
	useLoaderData,
	useLocation,
	useRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useEffect, useMemo, useRef } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { clearHistoryNotice } from '@/components/contacts/history-notice';
import { ActiveSwitch } from '@/components/occasions/active-switch';
import { AutomaticPreview } from '@/components/occasions/automatic-preview';
import type { RemovedOccasion } from '@/components/occasions/delete-occasion-dialog';
import { DeleteOccasionDialog } from '@/components/occasions/delete-occasion-dialog';
import { DateRuleOverview, OccasionDetails } from '@/components/occasions/occasion-details';
import { OccasionForm } from '@/components/occasions/occasion-form';
import { OccasionUpcoming } from '@/components/occasions/upcoming-list';
import { formatClubDateTime } from '@/components/sending/schedule';
import { WaveTable } from '@/components/sending/wave-table';
import { linkClass } from '@/components/styles';
import { loadAutomaticSection } from '@/functions/date-rules';
import { loadOccasionPage } from '@/functions/occasions';
import { pageHead } from '@/i18n/page-title';
import { useLocale, useT } from '@/i18n/use-t';
import { overlappingNames } from '@/server/occasions/overlaps';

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
 * One occasion. Whoever edits its area changes it in a form and may delete it (archive it when it
 * has waves); a switched-on occasion with a date rule needs `send` for both (Design 6.4).
 * Everybody else, and everybody for an archived occasion, reads it. Whoever may send in its area
 * finds the send flow of a manual occasion here, the button into the invoice flow of an invoice
 * occasion, and the switch of a date rule; the rule itself
 * is shown in words, with a note on overlapping occasions, and under it the coming mails, the
 * preview with the test mail and the last waves. An occasion that does not exist, or that the user
 * may not read, is "not found". After a removal the list announces it once, from the history
 * state; a wave just confirmed in the send flow is announced here once, the same way.
 */
export const Route = createFileRoute('/occasions/$occasionId')({
	// The name gives React a component (hooks rules, DevTools); TanStack Router names the property.
	// oxlint-disable-next-line func-name-matching -- see above
	component: function OccasionPage(): ReactNode {
		const t = useT();
		const router = useRouter();
		const page = useLoaderData({ from: '/occasions/$occasionId' });
		const headingRef = useRef<HTMLHeadingElement>(null);
		const [announcement, announce] = useAnnouncer();
		const locale = useLocale();
		const waveNotice = useLocation({ select: (location) => location.state.waveNotice });
		const { occasion } = page;
		const { name } = occasion;
		useEffect(() => {
			if (waveNotice === undefined) return;
			headingRef.current?.focus();
			const { existing, mails, notBefore } = waveNotice;
			const at = notBefore === null ? '' : formatClubDateTime(new Date(notBefore), locale);
			const text = t(waveNoticeKey(existing, notBefore === null), { at, mails });
			announce(text, 'status');
			clearHistoryNotice(globalThis.history, 'waveNotice');
		}, [announce, locale, t, waveNotice]);
		const onRemoved = useCallback(
			(result: RemovedOccasion) => {
				startTransition(async () => {
					await router.navigate({
						state: result === 'gone' ? {} : { occasionNotice: { kind: result, name } },
						to: '/occasions',
					});
				});
			},
			[name, router],
		);
		const sendParams = useMemo(() => ({ occasionId: occasion.id }), [occasion.id]);
		const ownArea = useMemo(
			() => page.areas.filter(({ id }) => id === occasion.areaId),
			[occasion.areaId, page.areas],
		);
		const reload = useCallback(() => {
			startTransition(async () => router.invalidate());
		}, [router]);
		// The form shows the note for the rule as it is being edited; without the form, the page
		// shows it for the stored rule.
		const storedOverlaps = useMemo(() => {
			const rule = occasion.dateRule;
			if (rule === null || page.canEdit) return [];
			const scope = { areaId: occasion.areaId, field: rule.field, group: rule.group };
			return overlappingNames({ ...scope, id: occasion.id }, page.activeRules);
		}, [occasion.areaId, occasion.dateRule, occasion.id, page.activeRules, page.canEdit]);
		return (
			<>
				<Link className={`self-start ${linkClass}`} to="/occasions">
					{t('occasions.back')}
				</Link>
				<h1 className="text-2xl font-bold outline-none" ref={headingRef} tabIndex={-1}>
					{occasion.name}
				</h1>
				<Announcements announcement={announcement} />
				{occasion.archivedAt === null ? null : <p>{t('occasions.archivedNote')}</p>}
				{occasion.dateRule === null ? null : (
					<DateRuleOverview
						activeSince={occasion.activeSince}
						overlaps={storedOverlaps}
						rule={occasion.dateRule}
					>
						{page.canSwitch ? (
							<ActiveSwitch
								activeSince={occasion.activeSince}
								announce={announce}
								id={occasion.id}
								version={occasion.version}
							/>
						) : null}
					</DateRuleOverview>
				)}
				{/*
				 * The automatic parts (Design 6.5). Stopping, releasing and the test mail need `send` in
				 * the area, the level that switches the rule (Design 11): `canSwitch` decides them.
				 */}
				{page.automatic === null ? null : (
					<>
						<OccasionUpcoming
							// A new version (a save, a switch) loads the list anew with the page.
							key={`upcoming-${occasion.version}`}
							active={occasion.activeSince !== null}
							announce={announce}
							areaId={occasion.areaId}
							canSend={page.canSwitch}
							initial={page.automatic.upcoming}
							name={name}
							occasionId={occasion.id}
						/>
						<AutomaticPreview
							announce={announce}
							occasionId={occasion.id}
							onGone={reload}
							section={page.automatic}
							unsubscribe={occasion.unsubscribe}
						/>
						<section aria-labelledby="occasion-waves" className="flex flex-col gap-3">
							<h2 className="text-xl font-bold" id="occasion-waves">
								{t('occasions.wavesHeading')}
							</h2>
							<WaveTable
								emptyText={t('occasions.wavesEmpty')}
								label={t('occasions.wavesCaption', { name })}
								waves={page.automatic.waves}
							/>
							<Link className={`self-start ${linkClass}`} to="/sending">
								{t('occasions.wavesLink')}
							</Link>
						</section>
					</>
				)}
				{page.canSend ? (
					<Link
						aria-label={t('occasions.sendAria', { name })}
						className={`self-start ${linkClass}`}
						params={sendParams}
						to="/occasions/$occasionId/send"
					>
						{t('occasions.send')}
					</Link>
				) : null}
				{page.canSendInvoices ? (
					<Link
						aria-label={t(
							occasion.documentType === 'creditNote'
								? 'occasions.sendCreditNotesAria'
								: 'occasions.sendInvoicesAria',
							{ name },
						)}
						className={`self-start ${linkClass}`}
						params={sendParams}
						to="/occasions/$occasionId/invoices"
					>
						{t(
							occasion.documentType === 'creditNote'
								? 'occasions.sendCreditNotes'
								: 'occasions.sendInvoices',
						)}
					</Link>
				) : null}
				{page.canEdit ? (
					<>
						<OccasionForm
							key={`form-${occasion.version}`}
							activeRules={page.activeRules}
							announce={announce}
							areas={ownArea}
							groups={page.groups}
							occasion={occasion}
							onGone={reload}
							onSaved={reload}
							senders={page.senders}
							templates={page.templates}
						/>
						<div>
							<DeleteOccasionDialog
								announce={announce}
								label={t(occasion.waves > 0 ? 'occasions.archiveAria' : 'occasions.deleteAria', {
									name,
								})}
								occasion={occasion}
								onRemoved={onRemoved}
							/>
						</div>
					</>
				) : (
					<>
						{page.needsSend ? <p className="max-w-xl">{t('occasions.activeEditNote')}</p> : null}
						<OccasionDetails page={page} />
					</>
				)}
			</>
		);
	},
	// A fresh load on every visit: a cached copy would show the occasion as it was before a save.
	gcTime: 0,
	// The context is annotated: the loader reads `params`, and an unannotated `head` would keep
	// TypeScript from inferring the loader's data (like the template and admin pages).
	head: (context: Parameters<typeof pageHead>[0]) => pageHead(context, 'occasions.pageTitle'),
	loader: async ({ params }) => {
		const data = { id: params.occasionId };
		const page = await loadOccasionPage({ data });
		const automatic = page.occasion.dateRule === null ? null : await loadAutomaticSection({ data });
		return { ...page, automatic };
	},
});
