import handler from '@/server';
import { openDb } from '@/server/db/client';
import { parseEnv } from '@/server/env';
import { errorLabel } from '@/server/error-label';
import { configureMonitoring, flushMonitoring, reportError } from '@/server/monitoring/report';
import { openStorage } from '@/server/storage/open-storage';
import { tickSteps } from '@/server/tick/steps';
import { runTick } from '@/server/tick/tick';

import type { Bindings } from './bindings';
import { variablesOf } from './bindings';
import { runScheduledTicks } from './cloudflare-scheduled';
import { cloudflareBackgroundRunner } from './context';

/*
 * The Worker entry of the Cloudflare build (`main` in `wrangler.jsonc`). `fetch` is the app's
 * server entry (`src/server.ts`, Start's handler with the report of a failed render); `scheduled`
 * runs the ticks of the cron trigger.
 */

/** The longest wait for the error reports at the end of a cron run. */
const FLUSH_TIMEOUT_MS = 2000;

/** The part of the Workers `ExecutionContext` the entry uses. */
interface ExecutionContext {
	readonly waitUntil: (promise: Promise<unknown>) => void;
}

/**
 * Sets up the error monitoring and runs the ticks of a cron event.
 *
 * @param bindings The Worker's bindings.
 */
async function runCron(bindings: Bindings): Promise<void> {
	const env = parseEnv(variablesOf(bindings));
	// The isolate's runner, never the cron event's own `ctx.waitUntil`: the monitor outlives this run.
	configureMonitoring({ env, waitUntil: await cloudflareBackgroundRunner() });
	const storage = await openStorage(env, bindings);
	const { db, end } = await openDb(env.databaseUrl, 'neon', {
		devNeonWsProxy: env.devNeonWsProxy,
	});
	try {
		await runScheduledTicks(async (subrequests) =>
			runTick({ db, env, steps: tickSteps, storage, subrequests }),
		);
	} finally {
		await end();
	}
}

/**
 * Runs the ticks of a cron event (see `runScheduledTicks`) with a database of its own: a
 * scheduled event has no request, so the request scoped database of `getAppContext` does not
 * exist here. The pool is ended after the last tick. Failures are logged by name and rethrown
 * without their message, so the cron event shows as failed without exposing details.
 *
 * @param bindings The Worker's bindings.
 */
async function handleCronEvent(bindings: Bindings): Promise<void> {
	try {
		await runCron(bindings);
	} catch (error) {
		reportError('scheduled tick failed', error, errorLabel(error));
		// oxlint-disable-next-line preserve-caught-error -- the cause may carry connection details, it is logged by name above
		throw new Error('scheduled tick failed');
	} finally {
		// The report of a failed run must leave before the invocation ends.
		await flushMonitoring(FLUSH_TIMEOUT_MS);
	}
}

export default {
	async fetch(request: Request): Promise<Response> {
		return handler.fetch(request);
	},
	scheduled(_controller: unknown, bindings: Bindings, ctx: ExecutionContext): void {
		ctx.waitUntil(handleCronEvent(bindings));
	},
};
