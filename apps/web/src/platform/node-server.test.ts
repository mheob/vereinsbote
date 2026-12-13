import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const order = vi.hoisted((): string[] => []);

// The plugin function itself, so the test can run it.
vi.mock(import('nitro'), async (importOriginal) => ({
	...(await importOriginal()),
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the stand-in hands the plugin back
	definePlugin: ((plugin: unknown) => plugin) as never,
}));
vi.mock(import('@/server/env'), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		parseEnv: () =>
			original.parseEnv({
				APP_SECRET: Buffer.alloc(32, 7).toString('base64'),
				APP_URL: 'http://localhost:3000',
				CRON_SECRET: 'c'.repeat(32),
				DATABASE_URL: 'postgres://x@localhost/x',
			}),
	};
});
vi.mock(import('@/server/db/client'), async (importOriginal) => ({
	...(await importOriginal()),
	openDb: vi.fn<() => Promise<never>>().mockRejectedValue(new Error('connection refused')),
}));
vi.mock(import('@/server/monitoring/report'), async (importOriginal) => ({
	...(await importOriginal()),
	configureMonitoring: vi.fn<() => void>(),
	flushMonitoring: vi.fn<(timeoutMs: number) => Promise<void>>().mockImplementation(async (ms) => {
		await Promise.resolve();
		order.push(`flush ${ms}`);
	}),
	reportError: vi.fn<(source: string) => void>().mockImplementation((source) => {
		order.push(`report ${source}`);
	}),
}));

describe('the Node plugin', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		order.length = 0;
	});

	it('sends the event of failed migrations before the process exits', async () => {
		vi.spyOn(process, 'exit').mockImplementation((code) => {
			order.push(`exit ${String(code)}`);
			throw new Error('exit stopped the test');
		});
		const { default: plugin } = await import('./node-server');

		await expect(Reflect.apply(plugin, undefined, [{ hooks: {} }])).rejects.toThrow('exit stopped');
		expect(order).toStrictEqual(['report migrations failed, server stops', 'flush 2000', 'exit 1']);
	});
});
