/*
 * The texts of the list of coming mails (Design 9.1, 9.2): the state of a mail, the action its row
 * offers (stop a coming mail, release a stopped one) and what the page says after a stop or a
 * release. Pure: the components translate what these return. A message names the member by its
 * display name only (base fields).
 */
import type { MessageKey, MessageParams } from '@/i18n/translate';
import type {
	DateRuleFailure,
	ReleaseDateRuleMailResult,
	StopDateRuleMailResult,
} from '@/server/date-rules/failures';
import type { UpcomingState } from '@/server/date-rules/upcoming';

/** What the button of a row does. */
type MailAction = 'release' | 'stop';

/** A text with its parameters, and whether it is an alert. */
type ActionMessage = Readonly<{
	message: Readonly<{ key: MessageKey; params: MessageParams }>;
	tone: 'alert' | 'status';
}>;

const STATE_KEYS: Readonly<Record<UpcomingState, MessageKey>> = {
	coming: 'upcoming.state.coming',
	noAddress: 'upcoming.state.noAddress',
	notSent: 'upcoming.state.notSent',
	sent: 'upcoming.state.sent',
	stopped: 'upcoming.state.stopped',
};

/**
 * The text of a mail's state.
 *
 * @param state The state.
 * @returns Its key.
 */
function upcomingStateKey(state: UpcomingState): MessageKey {
	return STATE_KEYS[state];
}

/**
 * The action a row offers: a coming mail can be stopped, a stopped one released (also one whose
 * wave was stopped, ruling R12); any other has none.
 *
 * @param state The mail's state.
 * @returns The action, or null.
 */
function mailActionOf(state: UpcomingState): MailAction | null {
	if (state === 'coming') return 'stop';
	return state === 'stopped' ? 'release' : null;
}

/**
 * The accessible name of a row's button: the member and the day (`{name}`, `{day}`), and the
 * occasion (`{occasion}`) where the list spans several, so that two mails of one member and day
 * keep apart.
 *
 * @param action What the button does.
 * @param withOccasion Whether the list names the occasion of each mail.
 * @returns The key of the name.
 */
function mailActionAriaKey(action: MailAction, withOccasion: boolean): MessageKey {
	if (withOccasion) {
		return action === 'stop' ? 'upcoming.stopOccasionAria' : 'upcoming.releaseOccasionAria';
	}
	return action === 'stop' ? 'upcoming.stopAria' : 'upcoming.releaseAria';
}

/**
 * The text of a refused stop or release.
 *
 * @param action What was refused.
 * @param failure Why.
 * @returns Its key.
 */
function failureKey(action: MailAction, failure: DateRuleFailure['failure']): MessageKey {
	if (failure !== 'tooLate') return `upcoming.failure.${failure}`;
	return action === 'stop' ? 'upcoming.failure.stopTooLate' : 'upcoming.failure.releaseTooLate';
}

/**
 * What the page says after a stop or a release: what it did, or why it was refused (an alert).
 *
 * @param action The stop or the release.
 * @param result The result of the server function.
 * @param name The member's display name.
 * @returns The message and its tone.
 */
function mailActionMessage(
	action: MailAction,
	result: ReleaseDateRuleMailResult | StopDateRuleMailResult,
	name: string,
): ActionMessage {
	if (!result.ok) {
		return { message: { key: failureKey(action, result.failure), params: {} }, tone: 'alert' };
	}
	let key: MessageKey = 'upcoming.released';
	if (action === 'stop') {
		key =
			'result' in result && result.result === 'cancelled'
				? 'upcoming.cancelled'
				: 'upcoming.stopped';
	}
	return { message: { key, params: { name } }, tone: 'status' };
}

export { mailActionAriaKey, mailActionMessage, mailActionOf, upcomingStateKey };
export type { ActionMessage, MailAction };
