import { describe, expect, it } from 'vite-plus/test';

import { kickSteps, tickSteps } from './steps';

describe('the steps of a tick', () => {
	it('runs the steps in the order of the plan (date rules, sending, bounces, deletions, warnings, notices)', () => {
		expect(tickSteps.map((step) => step.name)).toStrictEqual([
			'prune-auth-records',
			'date-rules',
			'outbox',
			'graph-bounces',
			'attachment-cleanup',
			'retention',
			'stale-import-warning',
			'sending-warnings',
			'date-rule-notices',
		]);
	});

	it('runs only the outbox step of the ticks right after a confirmation', () => {
		expect(kickSteps).toStrictEqual([tickSteps[2]]);
	});
});
