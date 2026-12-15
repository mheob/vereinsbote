/*
 * The server entry of TanStack Start (its file by convention): Start's default entry with the
 * report of a page whose server render fails (`platform/render-report.ts`) and the console guard
 * that keeps the messages of such errors out of the log. Nitro builds it for Node and Vercel,
 * `vp dev` serves it, and the Worker entry of Cloudflare (`platform/cloudflare-worker.ts`) hands
 * its requests to it.
 */
import type { Register } from '@tanstack/react-router';
import {
	createServerEntry,
	createStartHandler,
	defaultStreamHandler,
} from '@tanstack/react-start/server';

import { reportingRenderFailures } from '@/platform/render-report';
import { guardConsoleError } from '@/server/monitoring/console-guard';

// TanStack logs a failed render itself, with the message of the error and its stack. Production
// builds only: `vp dev` keeps them, a developer needs them and there is no real data.
if (import.meta.env.PROD) {
	guardConsoleError();
}

export default createServerEntry<Register>({
	fetch: createStartHandler(reportingRenderFailures(defaultStreamHandler)),
});
