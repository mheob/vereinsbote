import type { Platform } from '@/platform/platform';
import { platformName } from '@/platform/platform';
import type { Env } from '@/server/env';
import { errorLabelWithCause } from '@/server/error-label';
import type { ErrorReport } from '@/server/monitoring/browser-event';
import type { Monitor } from '@/server/monitoring/monitor';
import { createMonitor } from '@/server/monitoring/monitor';
import { release } from '@/server/monitoring/release';

/** A value of a log line: a label, a step name, an ID. It goes to the log only, never to Sentry. */
type LogValue = number | string;

/**
 * The known operating conditions (plan decision 5): the start page or a warning mail already
 * shows them, so they are logged and never sent.
 */
const CONDITION_SOURCES = [
	'migrations and tick interval not started',
	'better auth',
	'better auth HTTP',
	'resend webhook secret does not decrypt',
	'resend webhook refused',
	'graph bounces skipped',
	'outbox probe failed',
	'outbox transport not opened',
	'tick heartbeat failed',
	'tick chain failed',
] as const;

type ConditionSource = (typeof CONDITION_SOURCES)[number];

interface MonitoringSetup {
	readonly env: Env;
	/** Valid without a request context: it serves every later request of the isolate. */
	readonly waitUntil: Platform['waitUntil'];
}

/*
 * One monitor per isolate (plan decision 2): the first configuration wins. The state lives in a
 * slot on `globalThis`, so every bundle copy of this module in one process (on Node the Nitro
 * plugin and the server render each carry their own) shares one monitor and its limits.
 */
interface MonitoringState {
	configured: boolean;
	monitor: Monitor | null;
	/** The errors `reportError` took, so an outer catch does not report them again. */
	readonly reported: WeakSet<object>;
}

const SLOT = Symbol.for('vereinsbote.monitoring');

function isState(value: unknown): value is MonitoringState {
	return (
		typeof value === 'object' &&
		value !== null &&
		'configured' in value &&
		'monitor' in value &&
		'reported' in value
	);
}

function state(): MonitoringState {
	const existing: unknown = Reflect.get(globalThis, SLOT);
	if (isState(existing)) return existing;
	const created: MonitoringState = { configured: false, monitor: null, reported: new WeakSet() };
	Reflect.set(globalThis, SLOT, created);
	return created;
}

function log(source: string, logValues: readonly LogValue[]): void {
	// oxlint-disable-next-line no-console -- the door is the one place that logs errors
	console.error(source, ...logValues);
}

// The label of a failed setup, never its message; `unknown` when even reading it throws.
function setupFailureLabel(error: unknown): string {
	try {
		return errorLabelWithCause(error);
	} catch {
		return 'unknown';
	}
}

/**
 * Sets up the error monitoring of the isolate on the first call; later calls change nothing.
 * Without `env.sentry` there is no monitor, and the door only logs. Never throws: it runs while a
 * request or a cron run sets up its context. A failed setup is logged once by its label
 * (`monitoring setup failed`) and leaves monitoring off for the isolate.
 *
 * @param setup The checked environment and the platform's `waitUntil`.
 */
function configureMonitoring(setup: MonitoringSetup): void {
	const current = state();
	if (current.configured) return;
	current.configured = true;
	if (setup.env.sentry === null) return;
	try {
		current.monitor = createMonitor({
			onSendFailure: (label) => {
				log('monitoring send failed', [label]);
			},
			release: release(),
			runtime: platformName(),
			sentry: setup.env.sentry,
			waitUntil: setup.waitUntil,
		});
	} catch (error) {
		log('monitoring setup failed', [setupFailureLabel(error)]);
	}
}

/**
 * The door for a caught error (design 7.1): logs `source` with the log values, exactly the line
 * of before, and with a monitor sends an event built from `error` alone. Never throws, never
 * waits.
 *
 * @param source The fixed text of the log line, the event's `source` tag.
 * @param error What was thrown, or a code as a string.
 * @param logValues The rest of the log line (the label, a step name, an ID); log only.
 */
function reportError(source: string, error: unknown, ...logValues: readonly LogValue[]): void {
	log(source, logValues);
	const current = state();
	if (typeof error === 'object' && error !== null) current.reported.add(error);
	current.monitor?.report(source, error);
}

/**
 * Whether `reportError` took this error already: an error that a page render reported and then
 * rethrew reaches the request middleware, which must not report it a second time. Shared by every
 * module copy of the door in the process, like the monitor.
 *
 * @param error What was thrown.
 * @returns True for an object the door reported; false for anything else, a string included.
 */
function wasReported(error: unknown): boolean {
	return typeof error === 'object' && error !== null && state().reported.has(error);
}

/**
 * The door for a checked error report of the browser (design 8.3): with a monitor it sends an
 * event built from the report, throttled on the `browser` lane. It never logs: anyone can send a
 * report, and the log stays the server's. Without a monitor it does nothing.
 *
 * @param report A report that passed `errorReportSchema`.
 */
function reportBrowserError(report: ErrorReport): void {
	state().monitor?.reportBrowser(report);
}

/**
 * The door for a known operating condition: logs the line and never sends.
 *
 * @param source One of `CONDITION_SOURCES`.
 * @param logValues The rest of the log line.
 */
function logCondition(source: ConditionSource, ...logValues: readonly LogValue[]): void {
	log(source, logValues);
}

/**
 * Waits for the sends under way, at most `timeoutMs`; at once without a monitor.
 *
 * @param timeoutMs The longest wait.
 */
async function flushMonitoring(timeoutMs: number): Promise<void> {
	await state().monitor?.flush(timeoutMs);
}

export {
	CONDITION_SOURCES,
	configureMonitoring,
	flushMonitoring,
	logCondition,
	reportBrowserError,
	reportError,
	wasReported,
};
export type { ConditionSource, LogValue, MonitoringSetup };
