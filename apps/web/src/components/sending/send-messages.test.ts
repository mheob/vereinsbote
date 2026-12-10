import { describe, expect, it } from 'vite-plus/test';

import { de } from '@/i18n/de';
import { en } from '@/i18n/en';
import type { WaveSummary } from '@/server/waves/waves';

import {
	attachmentFailureMessage,
	blockOf,
	confirmRefusalMessage,
	estimateMessage,
	flowFailureOf,
	problemMessage,
	summaryRows,
	testMailMessage,
	waveFailureMessage,
} from './send-messages';

const SUMMARY: WaveSummary = {
	attachmentsBytes: 0,
	estimatedDays: 1,
	excluded: {
		exited: 0,
		invalidEmail: 2,
		noEmail: 1,
		optedOutArea: 0,
		optedOutOccasion: 3,
		suppressed: 0,
		unavailable: 0,
	},
	graphTooLarge: false,
	mails: 12,
	merged: 4,
	problem: null,
};

const ADDRESS = 'ich@example.org';
const names = (keys: readonly string[]): string => keys.join(' + ');

describe(summaryRows, () => {
	it('lists the mails, the shared addresses and every reason that excluded somebody', () => {
		expect(summaryRows(SUMMARY)).toStrictEqual([
			{ label: 'send.summary.mails', value: 12 },
			{ label: 'send.summary.merged', value: 4 },
			{ label: 'send.excluded.noEmail', value: 1 },
			{ label: 'send.excluded.invalidEmail', value: 2 },
			{ label: 'send.excluded.optedOutOccasion', value: 3 },
		]);
	});

	it('names an exit the user may not see as unavailable', () => {
		const rows = summaryRows({ ...SUMMARY, excluded: { ...SUMMARY.excluded, unavailable: 2 } });

		expect(rows).toContainEqual({ label: 'send.excluded.unavailable', value: 2 });
	});

	it('leaves out shared addresses when there are none', () => {
		const rows = summaryRows({ ...SUMMARY, merged: 0 });

		expect(rows.map(({ label }) => label)).not.toContain('send.summary.merged');
	});
});

describe(estimateMessage, () => {
	it('says about how many club days the wave takes, or that it is not foreseeable', () => {
		expect(estimateMessage(0)).toStrictEqual({ key: 'send.estimate.none', params: {} });
		expect(estimateMessage(1)).toStrictEqual({ key: 'send.estimate.today', params: {} });
		expect(estimateMessage(3)).toStrictEqual({ key: 'send.estimate.days', params: { days: 3 } });
		expect(estimateMessage(Number.POSITIVE_INFINITY)).toStrictEqual({
			key: 'send.estimate.unforeseeable',
			params: {},
		});
	});
});

describe(problemMessage, () => {
	it('has a text for every problem of a wave', () => {
		const problems = [
			'compile',
			'event',
			'eventMissing',
			'eventValues',
			'missingBrand',
			'noRecipients',
			'unsubscribe',
		] as const;
		for (const problem of problems) {
			const key = problemMessage(problem);

			expect(de[key].length).toBeGreaterThan(0);
			expect(en[key].length).toBeGreaterThan(0);
		}
	});
});

describe(confirmRefusalMessage, () => {
	it('names the size limit of Graph and the range of a planned start', () => {
		expect(confirmRefusalMessage('graphTooLarge')).toBe('send.graphTooLarge');
		expect(confirmRefusalMessage('scheduleOutOfRange')).toBe('send.scheduleOutOfRange');
		expect(confirmRefusalMessage('unsubscribe')).toBe('send.problem.unsubscribe');
	});

	it('names an invalid event apart from a missing one', () => {
		expect(confirmRefusalMessage('event')).toBe('send.eventInvalid');
		expect(confirmRefusalMessage('eventMissing')).toBe('send.problem.eventMissing');
	});
});

describe(waveFailureMessage, () => {
	it('has a text for every failure of the flow', () => {
		expect(waveFailureMessage('gone')).toBe('occasions.gone');
		expect(waveFailureMessage('archived')).toBe('send.archived');
		expect(waveFailureMessage('attachmentsGone')).toBe('send.attachmentsGone');
		expect(waveFailureMessage('changed')).toBe('send.changed');
	});
});

describe(attachmentFailureMessage, () => {
	it.each([
		[{ failure: 'invalid', ok: false, problem: 'type' }, 'send.attachment.type'],
		[{ failure: 'invalid', ok: false, problem: 'total' }, 'send.attachment.total'],
		[{ failure: 'storageMissing', ok: false }, 'send.attachment.storageMissing'],
		[{ failure: 'archived', ok: false }, 'send.archived'],
		[{ failure: 'gone', ok: false }, 'send.attachment.gone'],
		[{ failure: 'locked', ok: false }, 'send.attachment.locked'],
	] as const)('names why a file was refused or could not be removed (%o)', (failure, key) => {
		expect(attachmentFailureMessage(failure)).toBe(key);
	});
});

describe(blockOf, () => {
	it('names a problem, attachments too large for graph, or nothing', () => {
		expect(blockOf(null, false)).toBeNull();
		expect(blockOf(SUMMARY, false)).toBeNull();
		expect(blockOf({ ...SUMMARY, problem: 'noRecipients' }, false)).toBe(
			'send.problem.noRecipients',
		);
		expect(blockOf({ ...SUMMARY, problem: 'event' }, true)).toBe('send.eventInvalid');
		expect(blockOf({ ...SUMMARY, graphTooLarge: true }, false)).toBe('send.graphTooLarge');
	});

	it('names a wrong event once, and a missing one as missing', () => {
		// Not counted yet, or counted before the event went wrong: the flow knows it itself.
		expect(blockOf(null, true)).toBe('send.eventInvalid');
		expect(blockOf(SUMMARY, true)).toBe('send.eventInvalid');
		expect(blockOf({ ...SUMMARY, graphTooLarge: true }, true)).toBe('send.eventInvalid');
		// A used section left empty: the template's event is missing, no second reason.
		expect(blockOf({ ...SUMMARY, problem: 'eventMissing' }, true)).toBe(
			'send.problem.eventMissing',
		);
	});
});

describe(testMailMessage, () => {
	it('tells where a sent test mail went', () => {
		expect(testMailMessage({ ok: true }, ADDRESS, names)).toStrictEqual({
			message: { key: 'send.testMailSent', params: { address: ADDRESS } },
			tone: 'status',
		});
	});

	it('names the missing values by their labels and the limit of the hour', () => {
		expect(
			testMailMessage(
				{
					failure: 'refused',
					keys: ['contact.firstName', 'contact.city'],
					ok: false,
					reason: 'missing',
				},
				ADDRESS,
				names,
			),
		).toStrictEqual({
			message: {
				key: 'send.testMail.missing',
				params: { list: 'contact.firstName + contact.city' },
			},
			tone: 'alert',
		});
		expect(
			testMailMessage({ failure: 'refused', keys: [], ok: false, reason: 'rate' }, ADDRESS, names),
		).toStrictEqual({
			message: { key: 'send.testMail.rate', params: { count: 20 } },
			tone: 'alert',
		});
	});

	it('names the files an invoice does not take', () => {
		expect(
			testMailMessage(
				{ failure: 'refused', keys: [], ok: false, reason: 'invoiceFiles' },
				ADDRESS,
				names,
			),
		).toStrictEqual({ message: { key: 'send.testMail.invoiceFiles', params: {} }, tone: 'alert' });
		expect(de['send.testMail.invoiceFiles']).toBe(
			'Eine Rechnung nimmt nur deine eigenen Dateien, höchstens ein PDF und ein XML; die Testmail ist nicht gesendet.',
		);
	});

	it('names the invalid values of an invoice or a credit note in neutral words', () => {
		const result = testMailMessage(
			{ failure: 'refused', keys: ['invoice.amount'], ok: false, reason: 'values' },
			ADDRESS,
			names,
		);

		expect(result).toStrictEqual({
			message: { key: 'send.testMail.values', params: { list: 'invoice.amount' } },
			tone: 'alert',
		});
		expect(de['send.testMail.values']).toBe(
			'Die Belegwerte sind ungültig: {list}. Die Testmail ist nicht gesendet.',
		);
		expect(en['send.testMail.values']).toBe(
			'The document values are invalid: {list}. The test mail was not sent.',
		);
	});

	it('names the gone values of an invoice entry in neutral words', () => {
		expect(de['outbox.code.invoiceGone']).toBe('Die Belegwerte fehlen.');
		expect(en['outbox.code.invoiceGone']).toBe('The document values are missing.');
	});

	it('has an alert for every other outcome', () => {
		const outcomes = [
			[
				{ failure: 'refused', keys: [], ok: false, reason: 'graphTooLarge' },
				'send.testMail.graphTooLarge',
			],
			[{ failure: 'refused', keys: [], ok: false, reason: 'compile' }, 'send.testMail.compile'],
			[{ failure: 'refused', keys: [], ok: false, reason: 'event' }, 'send.testMail.event'],
			[
				{ failure: 'refused', keys: [], ok: false, reason: 'eventMissing' },
				'send.testMail.eventMissing',
			],
			[{ failure: 'contactGone', ok: false }, 'send.previewContactGone'],
			[{ failure: 'notSent', ok: false }, 'send.testMail.notSent'],
			[{ failure: 'uncertain', ok: false }, 'send.testMail.uncertain'],
			[{ failure: 'archived', ok: false }, 'send.archived'],
			[{ failure: 'attachmentsGone', ok: false }, 'send.attachmentsGone'],
		] as const;
		for (const [result, key] of outcomes) {
			expect(testMailMessage(result, ADDRESS, names)).toStrictEqual({
				message: { key, params: {} },
				tone: 'alert',
			});
		}
	});
});

describe(flowFailureOf, () => {
	it('picks the failures of the flow out of a result', () => {
		expect(flowFailureOf({ ok: true })).toBeNull();
		expect(flowFailureOf({ failure: 'notSent', ok: false })).toBeNull();
		expect(flowFailureOf({ failure: 'refused', ok: false })).toBeNull();

		for (const failure of ['archived', 'attachmentsGone', 'changed', 'gone'] as const) {
			expect(flowFailureOf({ failure, ok: false })).toBe(failure);
		}
	});
});
