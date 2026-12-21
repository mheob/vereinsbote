import { createFileRoute } from '@tanstack/react-router';

import { withAllowedMethods } from '@/platform/allowed-methods';
import { getAppContext } from '@/platform/context';
import { handleAuthRequest } from '@/server/auth/auth';

/**
 * Hands every request under `/api/auth/` to Better Auth (login link, Microsoft, session).
 *
 * @param context The route handler context.
 * @param context.request The incoming request.
 * @returns Better Auth's response.
 */
async function handleAuth({ request }: Readonly<{ request: Request }>): Promise<Response> {
	const { auth } = await getAppContext();
	return handleAuthRequest(auth, request);
}

export const Route = createFileRoute('/api/auth/$')({
	// `ANY`, so another method than GET and POST gets a 405 instead of a rendered page.
	server: { handlers: { ANY: withAllowedMethods(['GET', 'POST'], handleAuth) } },
});
