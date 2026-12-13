import type {
	BaseTransportOptions,
	Envelope,
	ErrorEvent,
	Transport,
	TransportMakeRequestResponse,
	TransportRequest,
} from '@sentry/core';
import { createTransport, Scope } from '@sentry/core';
import { ServerRuntimeClient } from '@sentry/core/server';

import type { PlatformName } from '@/platform/platform';
import type { SentrySettings } from '@/server/env';
import { errorLabelWithCause } from '@/server/error-label';
import type { ErrorReport } from '@/server/monitoring/browser-event';
import { browserEvent } from '@/server/monitoring/browser-event';
import { sanitizeEvent, serverEvent, throttleKey } from '@/server/monitoring/event';
import type { Lane } from '@/server/monitoring/throttle';
import { createThrottle } from '@/server/monitoring/throttle';

interface MonitorSetup {
	readonly sentry: SentrySettings;
	readonly runtime: PlatformName;
	readonly release: string;
	/** Keeps a send alive; it only ever gets promises that never reject. */
	readonly waitUntil: (promise: Promise<unknown>) => void;
	/** Default: `globalThis.fetch`. */
	readonly fetch?: typeof fetch;
	/** Default: `Date.now`. */
	readonly now?: () => number;
	/** Once per isolate, when building or sending an event fails: the label of the failure. */
	readonly onSendFailure: (label: string) => void;
}

interface Monitor {
	/**
	 * Builds the event of an error and sends it in the background, throttled on the `server`
	 * lane. Never throws and never waits.
	 */
	readonly report: (source: string, error: unknown) => void;
	/**
	 * Builds the event of a checked browser report and sends it in the background, throttled on
	 * the `browser` lane, apart from the server's limits. Never throws and never waits.
	 */
	readonly reportBrowser: (report: ErrorReport) => void;
	/** Waits for the sends under way, at most `timeoutMs`; never rejects. */
	readonly flush: (timeoutMs: number) => Promise<void>;
}

type Post = (
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's transport options are a mutable interface
	options: BaseTransportOptions,
	request: Readonly<TransportRequest>,
) => Promise<TransportMakeRequestResponse>;

const RATE_LIMITED = 429;
const FIRST_ERROR_STATUS = 400;
/** The longest a send may take, like the heartbeat and the chained tick. */
const SEND_TIMEOUT_MS = 10_000;

// A failed `fetch` keeps its telling code in `cause` (`ECONNREFUSED`, `ENOTFOUND`).
function labelOf(error: unknown): string {
	try {
		return errorLabelWithCause(error);
	} catch {
		return 'unknown';
	}
}

/**
 * Cancels the body of a response that nobody reads, so the connection is free again at once (on
 * Workers an unread body holds one of the six connections, on Node the socket until the garbage
 * collector runs). Never rejects: the send itself is done.
 *
 * @param response The response.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Response is a mutable built-in
async function discardBody(response: Response): Promise<void> {
	try {
		await response.body?.cancel();
	} catch {
		// The status is read; a body that cannot be cancelled changes nothing about the send.
	}
}

function once(tell: (label: string) => void): (label: string) => void {
	let told = false;
	return (label) => {
		if (told) return;
		told = true;
		tell(label);
	};
}

/**
 * Sends one envelope with `fetch`, at most 10 seconds, and cancels the body of the answer. Never
 * rejects: a failure (a timeout too) is told and answered like a lost request; an error status
 * other than Sentry's 429 counts as a failure too.
 *
 * @param send The `fetch` to use.
 * @param fail Tells a failure by its label.
 * @returns The request executor of the transport.
 */
function createPost(send: typeof fetch, fail: (label: string) => void): Post {
	return async ({ headers, url }, { body }) => {
		try {
			const response = await send(url, {
				// Sentry hands over bytes only for attachments, which these events never carry.
				body: typeof body === 'string' ? body : new Uint8Array(body),
				headers,
				method: 'POST',
				signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
			});
			if (response.status >= FIRST_ERROR_STATUS && response.status !== RATE_LIMITED) {
				fail(`HTTP ${response.status}`);
			}
			const answer: TransportMakeRequestResponse = {
				headers: {
					'retry-after': response.headers.get('Retry-After'),
					'x-sentry-rate-limits': response.headers.get('X-Sentry-Rate-Limits'),
				},
				statusCode: response.status,
			};
			await discardBody(response);
			return answer;
		} catch (error) {
			fail(labelOf(error));
			return {};
		}
	};
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's Envelope holds mutable interfaces
function onlyEventsOf(envelope: Envelope, sanitized: WeakSet<object>): boolean {
	const items: readonly (readonly [{ readonly type: string }, unknown])[] = envelope[1];
	return (
		items.length > 0 &&
		items.every(
			([header, payload]) =>
				header.type === 'event' &&
				typeof payload === 'object' &&
				payload !== null &&
				sanitized.has(payload),
		)
	);
}

/**
 * The transport: Sentry's own (rate limits, `Retry-After`) around `post`, each request handed
 * to `waitUntil`. It sends only events that `beforeSend` returned: Sentry skips `beforeSend` for
 * its own internal errors, and sessions or client reports never pass it.
 *
 * @param post Sends one envelope; never rejects.
 * @param waitUntil Keeps a request alive.
 * @param sanitized The events `beforeSend` returned.
 * @returns The transport factory of the client.
 */
function createGuardedTransport(
	post: Post,
	waitUntil: MonitorSetup['waitUntil'],
	sanitized: WeakSet<object>,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's transport options are a mutable interface
): (options: BaseTransportOptions) => Transport {
	return (options) => {
		const inner = createTransport(options, async (request) => {
			const sending = post(options, request);
			waitUntil(sending);
			return sending;
		});
		return {
			flush: async (timeout) => inner.flush(timeout),
			send: async (envelope) => (onlyEventsOf(envelope, sanitized) ? inner.send(envelope) : {}),
		};
	};
}

/**
 * The client: no integrations, no tracing, no personal data; `beforeSend` is the positive list.
 *
 * @param setup The settings of the monitor.
 * @param fail Tells a failed send once.
 * @returns The initialized client.
 */
function createClient(setup: MonitorSetup, fail: (label: string) => void): ServerRuntimeClient {
	const sanitized = new WeakSet<object>();
	// Called on `globalThis`: Workers refuse a `fetch` detached from it.
	const send = setup.fetch ?? (async (input, init) => globalThis.fetch(input, init));
	const client = new ServerRuntimeClient({
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Sentry's ErrorEvent is a mutable interface
		beforeSend: (event: ErrorEvent) => {
			const clean = sanitizeEvent(event);
			sanitized.add(clean);
			return clean;
		},
		// oxlint-disable-next-line typescript/no-deprecated -- it applies with `traceLifecycle: 'static'`, set below
		beforeSendTransaction: () => null,
		defaultIntegrations: false,
		dsn: setup.sentry.dsn,
		environment: setup.sentry.environment,
		integrations: [],
		maxBreadcrumbs: 0,
		platform: 'node',
		release: setup.release,
		runtime: { name: setup.runtime },
		sendClientReports: false,
		sendDefaultPii: false,
		// The frames come from `serverEvent`; the client parses nothing itself.
		stackParser: () => [],
		// Keeps the client from adding its span streaming integration: no tracing at all.
		traceLifecycle: 'static',
		transport: createGuardedTransport(createPost(send, fail), setup.waitUntil, sanitized),
	});
	client.init();
	return client;
}

/**
 * Waits for a promise, at most `timeoutMs`. Never rejects.
 *
 * @param promise What to wait for.
 * @param timeoutMs The longest wait.
 */
async function waitAtMost(promise: PromiseLike<unknown>, timeoutMs: number): Promise<void> {
	const deadline = Promise.withResolvers<undefined>();
	const timer = setTimeout(deadline.resolve, timeoutMs);
	try {
		await Promise.race([promise, deadline.promise]);
	} catch {
		// A send that failed has already been told.
	} finally {
		clearTimeout(timer);
	}
}

/**
 * The monitor of the isolate (design 7.3): one Sentry client without integrations and tracing,
 * and the throttle with its `server` and `browser` lanes. It holds no I/O object: each send is
 * its own `fetch`, handed to `waitUntil`.
 *
 * @param setup The settings, the runtime and how a send stays alive.
 * @returns The monitor.
 */
function createMonitor(setup: MonitorSetup): Monitor {
	const fail = once(setup.onSendFailure);
	const client = createClient(setup, fail);
	const throttle = createThrottle({ now: setup.now ?? Date.now });

	function send(lane: Lane, build: () => ErrorEvent): void {
		try {
			const event = build();
			if (!throttle.allow(lane, throttleKey(event))) return;
			client.captureEvent(event, {}, new Scope());
		} catch (error) {
			fail(labelOf(error));
		}
	}

	return {
		flush: async (timeoutMs) => waitAtMost(client.flush(timeoutMs), timeoutMs),
		report: (source, error) => {
			send('server', () => serverEvent(source, error, setup.runtime));
		},
		reportBrowser: (report) => {
			send('browser', () => browserEvent(report));
		},
	};
}

export { createMonitor };
export type { Monitor, MonitorSetup };
