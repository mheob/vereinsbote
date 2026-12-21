import { createFileRoute } from '@tanstack/react-router';
import { sql } from 'drizzle-orm';

import { withAllowedMethods } from '@/platform/allowed-methods';
import { getAppContext } from '@/platform/context';

async function checkHealth(): Promise<Response> {
	try {
		const { db } = await getAppContext();
		await db.execute(sql`select 1`);
		return Response.json({ ok: true });
	} catch {
		// Never expose the reason, it may contain connection details.
		return Response.json({ ok: false }, { status: 503 });
	}
}

export const Route = createFileRoute('/api/health')({
	// `ANY`, so another method than GET (and HEAD) gets a 405 instead of a rendered page.
	server: { handlers: { ANY: withAllowedMethods(['GET', 'HEAD'], checkHealth) } },
});
