import { errorLabelWithCause } from '@/server/error-label';
import { reportError } from '@/server/monitoring/report';

/**
 * Tells whether the browser should report errors (the instance has a DSN). A failing read, such
 * as a misconfigured environment or storage, must not take the page frame down: it counts as
 * "no" and is logged by code.
 *
 * @param load Loads the app's services (`getAppServices`).
 * @returns Whether the instance has error monitoring; false when the read fails.
 */
async function readReportErrors(
	load: () => Promise<Readonly<{ env: Readonly<{ sentry: unknown }> }>>,
): Promise<boolean> {
	try {
		const { env } = await load();
		return env.sentry !== null;
	} catch (error) {
		reportError('frame settings failed', error, errorLabelWithCause(error));
		return false;
	}
}

export { readReportErrors };
