import { describe, expect, it } from 'vite-plus/test';

import { planDays } from './due-days';

const TODAY = '2026-11-29';

describe('planDays function', () => {
	it('plans only today for a rule switched on today', () => {
		expect(
			planDays({ activeSince: TODAY, finished: new Set(), latestFinished: null, today: TODAY }),
		).toStrictEqual({ due: [TODAY], missed: [] });
	});

	it('catches up the days since the last finished one', () => {
		const finished = new Set([
			'2026-11-20',
			'2026-11-21',
			'2026-11-22',
			'2026-11-23',
			'2026-11-24',
			'2026-11-25',
		]);

		expect(
			planDays({ activeSince: '2026-11-20', finished, latestFinished: '2026-11-25', today: TODAY }),
		).toStrictEqual({ due: ['2026-11-26', '2026-11-27', '2026-11-28', TODAY], missed: [] });
	});

	it('marks days older than the catch-up window as missed', () => {
		expect(
			planDays({
				activeSince: '2026-11-20',
				finished: new Set(['2026-11-20']),
				latestFinished: '2026-11-20',
				today: TODAY,
			}),
		).toStrictEqual({
			due: ['2026-11-26', '2026-11-27', '2026-11-28', TODAY],
			missed: ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'],
		});
	});

	it('keeps today due although it is finished, but not a past finished day', () => {
		expect(
			planDays({
				activeSince: '2026-11-20',
				finished: new Set(['2026-11-27', TODAY]),
				latestFinished: TODAY,
				today: TODAY,
			}).due,
		).toStrictEqual(['2026-11-26', '2026-11-28', TODAY]);
	});

	it('never plans a day before the activation', () => {
		expect(
			planDays({
				activeSince: '2026-11-28',
				finished: new Set(),
				latestFinished: null,
				today: TODAY,
			}),
		).toStrictEqual({ due: ['2026-11-28', TODAY], missed: [] });
	});

	it('crosses the turn of the year', () => {
		expect(
			planDays({
				activeSince: '2026-12-01',
				finished: new Set(['2026-12-29']),
				latestFinished: '2026-12-29',
				today: '2027-01-02',
			}),
		).toStrictEqual({ due: ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], missed: [] });
	});

	it('lists at most 366 missed days', () => {
		const plan = planDays({
			activeSince: '2020-01-01',
			finished: new Set(),
			latestFinished: null,
			today: TODAY,
		});

		expect(plan.missed).toHaveLength(366);
		expect(plan.missed.at(-1)).toBe('2026-11-25');
	});
});
