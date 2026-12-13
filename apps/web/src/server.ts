/*
 * The server entry of TanStack Start (its file by convention): Start's default entry with the
 * report of a page whose render fails (`platform/render-report.ts`). Nitro builds it for Node and
 * Vercel, `vp dev` serves it, and the Worker entry of Cloudflare (`platform/cloudflare-worker.ts`)
 * hands its requests to it.
 */
import type { Register } from '@tanstack/react-router';
import {
	createServerEntry,
	createStartHandler,
	defaultStreamHandler,
} from '@tanstack/react-start/server';

import { reportingRenderFailures } from '@/platform/render-report';

export default createServerEntry<Register>({
	fetch: createStartHandler(reportingRenderFailures(defaultStreamHandler)),
});
