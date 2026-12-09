/* oxlint-disable typescript/prefer-readonly-parameter-types -- a date of @internationalized/date is an immutable value whose class the rule cannot see into */
/*
 * The event of the send flow (Design 11.1): the draft of the section „Termin“, whether the template
 * needs an event (it uses an event placeholder, as the compiled template says), and the event the
 * wave gets. The draft is checked as the server checks it, on the club's today as of when the flow
 * appeared; the event goes with the preview, the test mail and the confirmation only when it
 * passes. The count gets the event as typed once a field is filled, so a wrong event is named as
 * such, not as a missing one. Every value keeps its identity while its inputs do not change, so the
 * count asks again only after a real change.
 */
import { useMemo, useState } from 'react';

import { useCompiledMail } from '@/components/preview/use-compiled-preview';
import type { MailSource } from '@/mail/render/compile';
import { mailSourceOf } from '@/mail/templates/mail-source';
import { todayInClubZone } from '@/server/contacts/calendar';
import type { WaveEvent } from '@/server/events/event';
import { startsBefore } from '@/server/events/event';
import type { SendFlowPage } from '@/server/waves/send-flow-page';

import type { EventDraft, EventFieldErrors } from './event-input';
import {
	countedEventOf,
	EMPTY_EVENT_DRAFT,
	eventFieldErrors,
	eventOf,
	eventRequired,
	withRequirement,
} from './event-input';

/** What the flow reads of its page for the event. */
type FlowEventPage = Pick<SendFlowPage, 'appOrigin' | 'brand' | 'template'> &
	Readonly<{ occasion: Pick<SendFlowPage['occasion'], 'unsubscribe'> }>;

/** What the section „Termin“ shows and changes. */
interface EventSectionState {
	/** The draft, used when the template needs an event. */
	readonly draft: Readonly<EventDraft>;
	readonly errors: EventFieldErrors;
	readonly onChange: (draft: Readonly<EventDraft>) => void;
	/** Whether the checked event starts in the past: the section warns, the flow still sends it. */
	readonly past: boolean;
	/** Whether the template needs an event. */
	readonly required: boolean;
}

/** The event of the flow. */
interface FlowEvent {
	/** The template as the flow compiles it. */
	readonly source: MailSource;
	readonly section: EventSectionState;
	/** The event the wave gets: null for none and while it does not pass the checks. */
	readonly event: WaveEvent | null;
	/**
	 * The event the count asks with: the checked one, or the one typed while it does not pass (the
	 * server then names the event problem); null for none and for a used section left empty.
	 */
	readonly counted: WaveEvent | null;
	/** Whether the event is used but does not pass the checks: the flow refuses to send it. */
	readonly invalid: boolean;
}

/**
 * The event of the send flow.
 *
 * @param page The page of the flow: its template, brand, origin and whether the occasion sends the
 *   unsubscribe link.
 * @returns The event, its section and the template's source.
 */
function useFlowEvent(page: FlowEventPage): FlowEvent {
	const [draft, setDraft] = useState<Readonly<EventDraft>>(EMPTY_EVENT_DRAFT);
	// oxlint-disable-next-line react/hook-use-state -- kept from the first render, never set: the club's today as of when the flow appeared
	const [today] = useState(() => todayInClubZone(new Date()));
	const { appOrigin, brand, occasion, template } = page;
	const source = useMemo(
		() => mailSourceOf(template.input, template.layouts, new Map(Object.entries(template.media))),
		[template],
	);
	const mail = useCompiledMail(source, brand, appOrigin, occasion.unsubscribe ? 'with' : 'without');
	const required = eventRequired(mail);
	const shown = useMemo(() => withRequirement(draft, required), [draft, required]);
	const checked = useMemo(() => eventOf(shown, today), [shown, today]);
	const section = useMemo(() => {
		const event = 'event' in checked ? checked.event : null;
		// Judged when the draft changes: the draft is empty in the server render.
		const past = event !== null && startsBefore(event, new Date());
		const errors = eventFieldErrors(shown, today);
		return { draft: shown, errors, onChange: setDraft, past, required };
	}, [checked, required, shown, today]);
	return useMemo(() => {
		const counted = countedEventOf(shown, today);
		return 'event' in checked
			? { counted, event: checked.event, invalid: false, section, source }
			: { counted, event: null, invalid: true, section, source };
	}, [checked, section, shown, source, today]);
}

export { useFlowEvent };
export type { EventSectionState, FlowEvent, FlowEventPage };
