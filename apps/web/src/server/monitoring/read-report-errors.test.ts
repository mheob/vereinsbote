import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { readReportErrors } from './read-report-errors';

type Load = Parameters<typeof readReportErrors>[0];

describe(readReportErrors, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('is true with a DSN and false without', async () => {
		const withDsn = vi.fn<Load>().mockResolvedValue({ env: { sentry: { dsn: 'x' } } });
		const without = vi.fn<Load>().mockResolvedValue({ env: { sentry: null } });

		await expect(readReportErrors(withDsn)).resolves.toBe(true);
		await expect(readReportErrors(without)).resolves.toBe(false);
	});

	it('is false and logs only a code when the services cannot load', async () => {
		const log = vi.spyOn(console, 'error').mockReturnValue();
		const failing = vi.fn<Load>().mockRejectedValue(new Error('bucket alice@example.org missing'));

		await expect(readReportErrors(failing)).resolves.toBe(false);
		expect(log).toHaveBeenCalledOnce();
		expect(JSON.stringify(log.mock.calls)).not.toContain('alice@example.org');
	});
});
