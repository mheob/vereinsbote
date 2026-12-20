import { createFileRoute, Link, useLoaderData, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { startTransition, useCallback, useMemo, useRef } from 'react';

import { Announcements, useAnnouncer } from '@/components/announcements';
import { ActiveSwitch } from '@/components/occasions/active-switch';
import { AutomaticPreview } from '@/components/occasions/automatic-preview';
import type { RemovedOccasion } from '@/components/occasions/delete-occasion-dialog';
import { OccasionActions } from '@/components/occasions/occasion-actions';
import { DateRuleOverview, OccasionDetails } from '@/components/occasions/occasion-details';
import { OccasionForm } from '@/components/occasions/occasion-form';
import { OccasionWaves } from '@/components/occasions/occasion-waves';
import { OccasionUpcoming } from '@/components/occasions/upcoming-list';
import { useWaveAnnouncement } from '@/components/occasions/use-wave-announcement';
import { linkClass } from '@/components/styles';
import { Notice } from '@/components/ui/notice';
import { Page, PageHeader } from '@/components/ui/page';
import { loadAutomaticSection } from '@/functions/date-rules';
import { loadOccasionPage } from '@/functions/occasions';
import { pageHead } from '@/i18n/page-title';
import { useT } from '@/i18n/use-t';
import { overlappingNames } from '@/server/occasions/overlaps';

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
		const { occasion } = page;
		const { name } = occasion;
		useWaveAnnouncement(announce, headingRef);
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
		const { canEdit, canSend, canSendInvoices } = page;
		const actions = useMemo(
			() => (
				<OccasionActions
					announce={announce}
					canDelete={canEdit}
					canSend={canSend}
					canSendInvoices={canSendInvoices}
					occasion={occasion}
					onRemoved={onRemoved}
				/>
			),
			[announce, canEdit, canSend, canSendInvoices, occasion, onRemoved],
		);
		return (
			<Page>
				<Link className={`self-start ${linkClass}`} to="/occasions">
					{t('occasions.back')}
				</Link>
				<PageHeader actions={actions} headingRef={headingRef} title={occasion.name} />
				<Announcements announcement={announcement} />
				{occasion.archivedAt === null ? null : (
					<Notice tone="info">{t('occasions.archivedNote')}</Notice>
				)}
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
						<OccasionWaves name={name} waves={page.automatic.waves} />
					</>
				)}
				{page.canEdit ? (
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
				) : (
					<>
						{page.needsSend ? <Notice tone="info">{t('occasions.activeEditNote')}</Notice> : null}
						<OccasionDetails page={page} />
					</>
				)}
			</Page>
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
