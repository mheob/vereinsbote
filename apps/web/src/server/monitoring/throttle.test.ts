import { describe, expect, it } from 'vite-plus/test';

import { createThrottle } from '@/server/monitoring/throttle';

const HOUR = 3_600_000;

describe(createThrottle, () => {
	it('lets the same key through once per hour', () => {
		let now = 0;
		const throttle = createThrottle({ now: () => now });

		expect(throttle.allow('server', 'a')).toBe(true);

		now = HOUR - 1;

		expect(throttle.allow('server', 'a')).toBe(false);

		now = HOUR;

		expect(throttle.allow('server', 'a')).toBe(true);
	});

	it('allows at most 30 events per minute and lane, lanes apart', () => {
		let now = 0;
		const throttle = createThrottle({ now: () => now });
		for (let i = 0; i < 30; i += 1) expect(throttle.allow('server', `k${i}`)).toBe(true);

		expect(throttle.allow('server', 'k30')).toBe(false);
		expect(throttle.allow('browser', 'b')).toBe(true);

		now = 60_000;

		expect(throttle.allow('server', 'k30')).toBe(true);
	});

	it('keeps at most 500 keys and forgets the oldest', () => {
		let now = 0;
		const throttle = createThrottle({ now: () => now, perMinute: 10_000 });
		for (let i = 0; i < 600; i += 1) {
			now += 10;

			expect(throttle.allow('server', `k${i}`)).toBe(true);
		}
		now += 10;

		// k0 was evicted, so it is allowed again; k599 is still remembered.
		expect(throttle.allow('server', 'k0')).toBe(true);
		expect(throttle.allow('server', 'k599')).toBe(false);
	});

	it('keeps the keys of each lane apart, so browser reports never push out a server key', () => {
		let now = 0;
		const throttle = createThrottle({ now: () => now, perMinute: 10_000 });

		expect(throttle.allow('server', 's')).toBe(true);

		for (let i = 0; i < 600; i += 1) {
			now += 10;

			expect(throttle.allow('browser', `b${i}`)).toBe(true);
		}
		now += 10;

		expect(throttle.allow('server', 's')).toBe(false);
	});

	it('allows an expired key again and drops it', () => {
		let now = 0;
		const throttle = createThrottle({ now: () => now, windowMs: 1000 });

		expect(throttle.allow('browser', 'x')).toBe(true);

		now = 1000;

		expect(throttle.allow('browser', 'x')).toBe(true);
	});
});
