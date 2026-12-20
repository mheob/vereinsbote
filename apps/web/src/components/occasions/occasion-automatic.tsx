import type { ReactNode } from 'react';

import type { Announce } from '@/components/announcements';
import type { AutomaticSection } from '@/functions/date-rules';
import type { OccasionRecord } from '@/server/occasions/occasions';

import { AutomaticPreview } from './automatic-preview';
import { OccasionWaves } from './occasion-waves';
import { OccasionUpcoming } from './upcoming-list';

/**
 * The automatic parts of an occasion with a date rule (Design 6.5): the coming mails, the preview
 * with the test mail and the last waves. Stopping, releasing and the test mail need `send` in the
 * area, the level that switches the rule (Design 11): `canSwitch` decides them.
 *
 * @param props The props.
 * @param props.announce Announces results in the page's live region.
 * @param props.canSwitch Whether the user may switch the rule, stop and release mails.
 * @param props.occasion The occasion.
 * @param props.onGone Called when the occasion is gone, archived or changed: the page loads anew.
 * @param props.section What the page loaded for the automatic parts.
 * @returns The cards.
 */
export function OccasionAutomatic({
	announce,
	canSwitch,
	occasion,
	onGone,
	section,
}: Readonly<{
	announce: Announce;
	canSwitch: boolean;
	occasion: Readonly<OccasionRecord>;
	onGone: () => void;
	section: AutomaticSection;
}>): ReactNode {
	return (
		<>
			<OccasionUpcoming
				// A new version (a save, a switch) loads the list anew with the page.
				key={`upcoming-${occasion.version}`}
				active={occasion.activeSince !== null}
				announce={announce}
				areaId={occasion.areaId}
				canSend={canSwitch}
				initial={section.upcoming}
				name={occasion.name}
				occasionId={occasion.id}
			/>
			<AutomaticPreview
				announce={announce}
				occasionId={occasion.id}
				onGone={onGone}
				section={section}
				unsubscribe={occasion.unsubscribe}
			/>
			<OccasionWaves name={occasion.name} waves={section.waves} />
		</>
	);
}
