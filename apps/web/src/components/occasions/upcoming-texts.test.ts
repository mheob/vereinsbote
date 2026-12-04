import { describe, expect, it } from 'vite-plus/test';

import { translate } from '@/i18n/translate';

import {
	mailActionAriaKey,
	mailActionMessage,
	mailActionOf,
	upcomingStateKey,
} from './upcoming-texts';

describe(upcomingStateKey, () => {
	it('names every state in both languages', () => {
		for (const state of ['coming', 'noAddress', 'notSent', 'sent', 'stopped'] as const) {
			const key = upcomingStateKey(state);

			expect(translate('de', key)).not.toBe(key);
			expect(translate('en', key)).not.toBe(key);
		}

		expect(translate('de', upcomingStateKey('noAddress'))).toBe('bitte anders gratulieren');
		expect(translate('en', upcomingStateKey('notSent'))).toBe(
			'not sent – see the sending overview',
		);
	});
});

describe(mailActionOf, () => {
	it('stops a coming mail, releases a stopped one and offers nothing else', () => {
		expect(mailActionOf('coming')).toBe('stop');
		expect(mailActionOf('stopped')).toBe('release');

		for (const state of ['noAddress', 'notSent', 'sent'] as const) {
			expect(mailActionOf(state)).toBeNull();
		}
	});
});

describe(mailActionAriaKey, () => {
	it('names the member and the day, and the occasion where the list spans several', () => {
		const params = { day: '12.03.2027', name: 'Erika Muster', occasion: 'Geburtstag' };

		expect(translate('de', mailActionAriaKey('stop', false), params)).toBe(
			'Mail an Erika Muster am 12.03.2027 stoppen',
		);
		expect(translate('de', mailActionAriaKey('release', false), params)).toBe(
			'Mail an Erika Muster am 12.03.2027 freigeben',
		);
		expect(translate('de', mailActionAriaKey('stop', true), params)).toBe(
			'Mail „Geburtstag“ an Erika Muster am 12.03.2027 stoppen',
		);
		expect(translate('en', mailActionAriaKey('release', true), params)).toBe(
			'Release the mail “Geburtstag” to Erika Muster on 12.03.2027',
		);
	});
});

describe(mailActionMessage, () => {
	it('says what a stop did', () => {
		expect(
			mailActionMessage('stop', { ok: true, result: 'stopped' }, 'Erika Muster'),
		).toStrictEqual({
			message: { key: 'upcoming.stopped', params: { name: 'Erika Muster' } },
			tone: 'status',
		});

		const cancelled = mailActionMessage('stop', { ok: true, result: 'cancelled' }, 'Erika Muster');

		expect(translate('de', cancelled.message.key, cancelled.message.params)).toBe(
			'Die geplante Mail an Erika Muster ist abgebrochen.',
		);
		expect(cancelled.tone).toBe('status');
	});

	it('says that a release went through', () => {
		expect(mailActionMessage('release', { ok: true }, 'Erika Muster')).toStrictEqual({
			message: { key: 'upcoming.released', params: { name: 'Erika Muster' } },
			tone: 'status',
		});
	});

	it('names each refusal as an alert, too late for the action that came too late', () => {
		const cases = [
			['stop', 'tooLate', 'upcoming.failure.stopTooLate'],
			['release', 'tooLate', 'upcoming.failure.releaseTooLate'],
			['stop', 'notDue', 'upcoming.failure.notDue'],
			['release', 'notStopped', 'upcoming.failure.notStopped'],
			['release', 'gone', 'upcoming.failure.gone'],
		] as const;
		for (const [action, failure, key] of cases) {
			expect(mailActionMessage(action, { failure, ok: false }, 'Erika Muster')).toStrictEqual({
				message: { key, params: {} },
				tone: 'alert',
			});
		}
	});
});
