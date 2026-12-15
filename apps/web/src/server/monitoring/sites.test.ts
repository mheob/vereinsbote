import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { BROWSER_SOURCES } from '@/server/monitoring/browser-event';
import { sanitizeEvent } from '@/server/monitoring/event';

const SRC = path.join(import.meta.dirname, '../..');

/** The condition sources of plan decision 5 and the file that logs each one. */
const CONDITION_SITES: readonly (readonly [file: string, source: string])[] = [
	['platform/node-server.ts', 'migrations and tick interval not started'],
	['server/auth/auth.ts', 'better auth'],
	['server/auth/auth.ts', 'better auth HTTP'],
	['server/bounces/resend-webhook-handler.ts', 'resend webhook secret does not decrypt'],
	['server/bounces/resend-webhook-handler.ts', 'resend webhook refused'],
	['server/bounces/graph-step.ts', 'graph bounces skipped'],
	['server/sending/outbox-step.ts', 'outbox probe failed'],
	['server/sending/outbox-step.ts', 'outbox transport not opened'],
	['server/tick/tick.ts', 'tick heartbeat failed'],
	['server/tick/http.ts', 'tick chain failed'],
];

/**
 * The source files the door covers: no tests, no CLI scripts, not the door itself.
 *
 * @returns The paths below `apps/web/src`.
 */
async function sourceFiles(): Promise<string[]> {
	const entries = await readdir(SRC, { recursive: true });
	return entries.filter(
		(entry) =>
			/\.tsx?$/u.test(entry) &&
			!/\.test\./u.test(entry) &&
			!entry.endsWith('-cli.ts') &&
			entry !== path.join('server', 'monitoring', 'report.ts'),
	);
}

const read = async (file: string): Promise<string> => readFile(path.join(SRC, file), 'utf8');

/**
 * The files that still call `console.error` directly.
 *
 * @returns Their paths.
 */
async function directLoggers(): Promise<string[]> {
	const files = await sourceFiles();
	const texts = await Promise.all(files.map(async (file) => read(file)));
	return files.filter((_file, index) => texts[index]?.includes('console.error(') === true);
}

function sourceOf(match: Readonly<{ groups?: Readonly<Record<string, string>> }>): string {
	return match.groups?.source ?? '';
}

const LITERAL_SOURCE = /(?:reportError\(\s*|logLabel: )'(?<source>[^']+)'/gu;
const RUN_LABEL = /\blabel: '(?<source>[^']+)'/gu;

/**
 * The fixed texts the server reports by: the first argument of each `reportError`, and the labels
 * `notice-delivery.ts` hands it (`logLabel` of a notice, `label` of the notices of a run in
 * `deliverEach`).
 *
 * @returns The texts.
 */
async function reportedSources(): Promise<string[]> {
	const files = await sourceFiles();
	const texts = await Promise.all(files.map(async (file) => read(file)));
	const runs = texts.filter((text) => text.includes('deliverEach('));
	return [
		...texts.flatMap((text) => Array.from(text.matchAll(LITERAL_SOURCE), sourceOf)),
		...runs.flatMap((text) => Array.from(text.matchAll(RUN_LABEL), sourceOf)),
	];
}

describe('the door at every site', () => {
	it('leaves no console.error outside the door', async () => {
		await expect(directLoggers()).resolves.toStrictEqual([]);
	});

	it.each(CONDITION_SITES)('%s logs the condition %s', async (file, source) => {
		await expect(read(file)).resolves.toContain(`logCondition('${source}'`);
	});

	it('reports a failed outbox send', async () => {
		await expect(read('server/sending/outbox-step.ts')).resolves.toContain(
			"reportError('outbox send failed'",
		);
	});

	it('reports a failed heartbeat and logs a heartbeat that got an HTTP status', async () => {
		const tick = await read('server/tick/tick.ts');

		expect(tick).toContain("logCondition('tick heartbeat failed'");
		expect(tick).toContain("reportError('tick heartbeat failed'");
	});

	it('reports every source in the shape the event keeps as its tag', async () => {
		const sources = [...(await reportedSources()), ...Object.values(BROWSER_SOURCES)];

		expect(sources.length).toBeGreaterThan(40);
		expect(sources).toContain('sending warning failed');
		expect(sources).toContain('date rule missed warning failed');

		const redacted = sources.filter(
			(source) => sanitizeEvent({ tags: { source } }).tags?.source !== source,
		);

		expect(redacted).toStrictEqual([]);
	});

	it('installs the console guard for production builds only', async () => {
		await expect(read('server.ts')).resolves.toMatch(
			/if \(import\.meta\.env\.PROD\) \{\s*guardConsoleError\(\);\s*\}/u,
		);
	});

	it('installs the console guard when the Node plugin starts, before the first request loads the entry', async () => {
		await expect(read('platform/node-server.ts')).resolves.toMatch(
			/if \(import\.meta\.env\.PROD\) \{\s*guardConsoleError\(\);\s*\}/u,
		);
	});

	it('keeps the Node plugin out of platform/context, which would bundle the whole app into it', async () => {
		const plugin = await read('platform/node-server.ts');

		expect(plugin).not.toMatch(/from '(?:\.\/context|@\/platform\/context)'/u);
	});
});
