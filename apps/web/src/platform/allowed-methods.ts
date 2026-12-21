/*
 * A route that registers only some methods lets every other method fall through to the app, which
 * renders a page with 200. A route that must refuse them wraps its handler here and registers it
 * for every method (`ANY`).
 */

type RouteHandler = (context: Readonly<{ request: Request }>) => Promise<Response> | Response;

/**
 * Wraps a route handler so that another method than the allowed ones gets an empty 405 with an
 * `Allow` header, never a page.
 *
 * @param allowed The methods the handler serves, in the order of the `Allow` header.
 * @param handler The handler of the allowed methods.
 * @returns The handler to register for `ANY`.
 */
function withAllowedMethods(allowed: readonly string[], handler: RouteHandler): RouteHandler {
	return async (context) => {
		if (!allowed.includes(context.request.method.toUpperCase())) {
			return new Response(null, { headers: { allow: allowed.join(', ') }, status: 405 });
		}
		return handler(context);
	};
}

export { withAllowedMethods };
export type { RouteHandler };
