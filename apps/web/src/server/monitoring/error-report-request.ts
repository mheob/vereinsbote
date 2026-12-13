/*
 * The checks of `/api/errors` (design 8.3), in this order: without a DSN 404 for every method,
 * like an unknown address; another method than POST 405; a request from another origin 403; a
 * body that is no JSON 400, one that breaks off 400, one above 16 384 bytes 413 (counted on the
 * stream, not only by `Content-Length`); a report the schema refuses 400. Only a report that passed
 * every check reaches `report`. The route is public and reads no session; every answer is empty,
 * and nothing is logged, neither a refusal nor a report.
 */
import { checkBodySize } from '@/platform/body-limit';
import type { ErrorReport } from '@/server/monitoring/browser-event';
import { errorReportSchema } from '@/server/monitoring/browser-event';

/** What the checks need: the app's origin, whether a DSN is set and where a report goes. */
interface ErrorReportDeps {
	/** The origin of `APP_URL`. */
	readonly appOrigin: string;
	/** Whether the instance has a DSN; without one the route answers 404. */
	readonly enabled: boolean;
	/** Takes a checked report (`reportBrowserError`); never throws. */
	readonly report: (report: ErrorReport) => void;
}

const MAX_REPORT_BYTES = 16_384;
const JSON_MEDIA_TYPE = 'application/json';

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_PAYLOAD_TOO_LARGE = 413;

/**
 * An empty answer.
 *
 * @param status The status.
 * @param headers Headers of the answer.
 * @returns The response.
 */
function empty(status: number, headers: Readonly<Record<string, string>> = {}): Response {
	return new Response(null, { headers, status });
}

/**
 * The rule of the CSRF check of the server functions: `Sec-Fetch-Site` decides when the browser
 * sends it, and only `same-origin` passes; without it the `Origin` must be the app's.
 *
 * @param request The request.
 * @param appOrigin The origin of `APP_URL`.
 * @returns True for a request from the app's own pages.
 */
function isSameOrigin(request: Request, appOrigin: string): boolean {
	const site = request.headers.get('sec-fetch-site');
	if (site !== null) return site === 'same-origin';
	return request.headers.get('origin') === appOrigin;
}

/**
 * Whether the body is declared as JSON, parameters such as `charset` aside.
 *
 * @param request The request.
 * @returns True for `application/json`.
 */
function isJson(request: Request): boolean {
	const [mediaType = ''] = (request.headers.get('content-type') ?? '').split(';');
	return mediaType.trim().toLowerCase() === JSON_MEDIA_TYPE;
}

/**
 * Reads the body as a report.
 *
 * @param request A request whose body is within the limit.
 * @returns The report, or undefined for a body that breaks off, is no JSON or no report.
 */
async function readReport(request: Request): Promise<ErrorReport | undefined> {
	try {
		const parsed = errorReportSchema.safeParse(JSON.parse(await request.text()));
		return parsed.success ? parsed.data : undefined;
	} catch {
		// The body broke off or is no JSON; the request text stays out of every log.
		return undefined;
	}
}

/**
 * The checks that need no body: the DSN, the method, the origin and the content type.
 *
 * @param request The incoming request.
 * @param deps The app's origin and whether a DSN is set.
 * @returns The refusal, or null when the body is to be read.
 */
function refusalBeforeBody(request: Request, deps: ErrorReportDeps): Response | null {
	if (!deps.enabled) return empty(HTTP_NOT_FOUND);
	if (request.method !== 'POST') return empty(HTTP_METHOD_NOT_ALLOWED, { allow: 'POST' });
	if (!isSameOrigin(request, deps.appOrigin)) return empty(HTTP_FORBIDDEN);
	if (!isJson(request)) return empty(HTTP_BAD_REQUEST);
	return null;
}

/**
 * Answers a request to `/api/errors`, of any method: an empty 204 after a report passed every
 * check, otherwise an empty 404, 405 (with `Allow: POST`), 403, 400 or 413. Never throws for
 * anything the request holds.
 *
 * @param request The incoming request.
 * @param deps The app's origin, whether a DSN is set and where a checked report goes.
 * @returns The response.
 */
async function handleErrorReport(request: Request, deps: ErrorReportDeps): Promise<Response> {
	const refusal = refusalBeforeBody(request, deps);
	if (refusal !== null) return refusal;
	const size = await checkBodySize(request, MAX_REPORT_BYTES);
	if (size === 'tooLarge') return empty(HTTP_PAYLOAD_TOO_LARGE);
	if (size === 'unreadable') return empty(HTTP_BAD_REQUEST);
	const report = await readReport(request);
	if (report === undefined) return empty(HTTP_BAD_REQUEST);
	deps.report(report);
	return empty(HTTP_NO_CONTENT);
}

export { handleErrorReport };
export type { ErrorReportDeps };
