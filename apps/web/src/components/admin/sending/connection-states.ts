import type { BadgeTone } from '@/components/ui/badge';
import type { OverviewConnection } from '@/functions/sending';
import type { Locale } from '@/i18n/locale';
import type { Translate } from '@/i18n/translate';
import { formatClubDate } from '@/server/contacts/calendar';
import { disturbanceReason } from '@/server/sending/disturbance';

/** From how many days before the expiry of a secret the overview warns. */
const SECRET_WARNING_DAYS = 30;

/** What the overview says about a disturbance, by its reason. */
const DISTURBANCE_STATES = {
	credentials: 'sending.stateDisturbed',
	domain: 'sending.stateDomainRefused',
	mailbox: 'sending.stateMailboxRefused',
} as const;

/** What the states of a connection are read from. */
type StateInput = Pick<
	OverviewConnection,
	'disturbedCode' | 'disturbedSince' | 'restriction' | 'secretDaysLeft' | 'webhookSecretBroken'
>;

/**
 * One thing that is wrong with, or worth knowing about, a connection, with the colour of its
 * badge: an error stops the sending (or will), a warning needs a look, neutral is a remark.
 */
interface ConnectionState {
	readonly text: string;
	readonly tone: BadgeTone;
}

/**
 * The text of a secret that expires within the warning period.
 *
 * @param days Whole days until it expires, negative when it has.
 * @param t The translation function.
 * @returns The text.
 */
function secretText(days: number, t: Translate): string {
	if (days < 0) return t('sending.secretExpired');
	if (days === 0) return t('sending.secretExpiresToday');
	if (days === 1) return t('sending.secretExpiresTomorrow');
	return t('sending.secretExpiresIn', { count: days });
}

/**
 * The disturbance of a connection, if it has one.
 *
 * @param connection The connection.
 * @param t The translation function.
 * @param locale The language, for the date.
 * @returns The state, or null.
 */
function disturbanceState(
	connection: StateInput,
	t: Translate,
	locale: Locale,
): ConnectionState | null {
	if (connection.disturbedSince === null) return null;
	const date = formatClubDate(new Date(connection.disturbedSince), locale);
	const key = DISTURBANCE_STATES[disturbanceReason(connection.disturbedCode)];
	return { text: t(key, { date }), tone: 'danger' };
}

/**
 * A secret that expires within the warning period or has expired.
 *
 * @param days Whole days until it expires, or null without a date.
 * @param t The translation function.
 * @returns The state, or null.
 */
function secretState(days: number | null, t: Translate): ConnectionState | null {
	if (days === null || days > SECRET_WARNING_DAYS) return null;
	return { text: secretText(days, t), tone: days < 0 ? 'danger' : 'warning' };
}

/**
 * What the restriction test found, if it is worth saying.
 *
 * @param restriction The stored result.
 * @param t The translation function.
 * @returns The state, or null.
 */
function restrictionState(
	restriction: StateInput['restriction'],
	t: Translate,
): ConnectionState | null {
	if (restriction === 'readable')
		return { text: t('sending.restrictionReadable'), tone: 'warning' };
	if (restriction === 'unknown') return { text: t('sending.restrictionUnknown'), tone: 'neutral' };
	return null;
}

/**
 * What the overview says about a connection: disturbed (credentials refused, or the mailbox or
 * the domain), secret about to expire or expired, a webhook secret that does not decrypt,
 * restriction missing or not checkable; „In Ordnung“ when there is nothing to say.
 *
 * @param connection The connection.
 * @param t The translation function.
 * @param locale The language, for the date.
 * @returns The states, at least one.
 */
function connectionStates(connection: StateInput, t: Translate, locale: Locale): ConnectionState[] {
	const webhook: ConnectionState | null = connection.webhookSecretBroken
		? { text: t('sending.webhookSecretBroken'), tone: 'danger' }
		: null;
	const states = [
		disturbanceState(connection, t, locale),
		secretState(connection.secretDaysLeft, t),
		webhook,
		restrictionState(connection.restriction, t),
	].filter((state) => state !== null);
	return states.length === 0 ? [{ text: t('sending.stateOk'), tone: 'success' }] : states;
}

export { connectionStates };
export type { ConnectionState, StateInput };
