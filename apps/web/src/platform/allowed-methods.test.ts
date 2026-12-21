import { describe, expect, it, vi } from 'vite-plus/test';

import { withAllowedMethods } from '@/platform/allowed-methods';

function context(method: string): { request: Request } {
	return { request: new Request('https://example.org/x', { method }) };
}

describe(withAllowedMethods, () => {
	it('hands an allowed method to the handler', async () => {
		const handler = vi.fn(() => Response.json({ ok: true }));
		const wrapped = withAllowedMethods(['GET', 'HEAD'], handler);

		const response = await wrapped(context('GET'));

		expect(handler).toHaveBeenCalledOnce();
		expect(response.status).toBe(200);
	});

	it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
		'answers %s with an empty 405 naming the allowed methods',
		async (method) => {
			const handler = vi.fn(() => Response.json({ ok: true }));
			const wrapped = withAllowedMethods(['GET', 'HEAD'], handler);

			const response = await wrapped(context(method));

			expect(handler).not.toHaveBeenCalled();
			expect(response.status).toBe(405);
			expect(response.headers.get('allow')).toBe('GET, HEAD');
			await expect(response.text()).resolves.toBe('');
		},
	);

	it('lets a method pass whatever its case', async () => {
		const wrapped = withAllowedMethods(['POST'], () => new Response(null, { status: 204 }));

		const response = await wrapped(context('post'));

		expect(response.status).toBe(204);
	});
});
