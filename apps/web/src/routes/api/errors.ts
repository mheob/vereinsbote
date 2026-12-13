import { createFileRoute } from '@tanstack/react-router';

/*
 * The error reports of the browser (design 8.3), a public route without a session: errors on the
 * login and logout pages count too. `handleErrorReport` checks the request (404 without a DSN,
 * then 405 for another method than POST, the origin, the content type and size, the schema); only
 * a checked report reaches the door. Every method lands here (`ANY`), so none renders a page. The
 * server modules are imported inside the handler, so they stay out of the client bundle.
 */

/**
 * Answers a request of any method; only a POST can carry an error report of the browser.
 *
 * @param context The route handler context.
 * @param context.request The incoming request.
 * @returns The empty response of `handleErrorReport`.
 */
async function handleErrors({ request }: Readonly<{ request: Request }>): Promise<Response> {
	const [{ getAppServices }, { handleErrorReport }, { reportBrowserError }] = await Promise.all([
		import('@/platform/context'),
		import('@/server/monitoring/error-report-request'),
		import('@/server/monitoring/report'),
	]);
	const { env } = await getAppServices();
	return handleErrorReport(request, {
		appOrigin: env.appUrl.origin,
		enabled: env.sentry !== null,
		report: reportBrowserError,
	});
}

export const Route = createFileRoute('/api/errors')({
	server: { handlers: { ANY: handleErrors } },
});
