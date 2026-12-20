import { describe, expect, it } from 'vite-plus/test';

import type { MessageKey, MessageParams } from '@/i18n/translate';
import { translate } from '@/i18n/translate';

import type { StateInput } from './connection-states';
import { connectionStates } from './connection-states';

/** A connection with nothing to say about it. */
const HEALTHY: StateInput = {
	disturbedCode: null,
	disturbedSince: null,
	restriction: 'restricted',
	secretDaysLeft: null,
	webhookSecretBroken: false,
};

/**
 * The German texts, as the page shows them.
 *
 * @param key The key.
 * @param params The parameters.
 * @returns The text.
 */
function t(key: MessageKey, params?: MessageParams): string {
	return translate('de', key, params);
}

describe(connectionStates, () => {
	it('calls a connection without findings in order, as a success', () => {
		expect(connectionStates(HEALTHY, t, 'de')).toStrictEqual([
			{ text: 'In Ordnung', tone: 'success' },
		]);
	});

	it('marks a disturbance, an expired secret and a broken webhook secret as errors', () => {
		const states = connectionStates(
			{
				...HEALTHY,
				disturbedCode: null,
				disturbedSince: new Date('2026-03-02T09:00:00Z'),
				secretDaysLeft: -1,
				webhookSecretBroken: true,
			},
			t,
			'de',
		);

		expect(states.map(({ tone }) => tone)).toStrictEqual(['danger', 'danger', 'danger']);
		expect(states[1]?.text).toBe(t('sending.secretExpired'));
	});

	it('warns about a secret that expires soon and readable mailboxes', () => {
		const states = connectionStates(
			{ ...HEALTHY, restriction: 'readable', secretDaysLeft: 1 },
			t,
			'de',
		);

		expect(states).toStrictEqual([
			{ text: t('sending.secretExpiresTomorrow'), tone: 'warning' },
			{ text: t('sending.restrictionReadable'), tone: 'warning' },
		]);
	});

	it('says neutrally that the restriction could not be checked', () => {
		expect(connectionStates({ ...HEALTHY, restriction: 'unknown' }, t, 'de')).toStrictEqual([
			{ text: t('sending.restrictionUnknown'), tone: 'neutral' },
		]);
	});

	it('says nothing about a secret that expires in more than 30 days', () => {
		expect(connectionStates({ ...HEALTHY, secretDaysLeft: 31 }, t, 'de')).toStrictEqual([
			{ text: 'In Ordnung', tone: 'success' },
		]);
	});
});
