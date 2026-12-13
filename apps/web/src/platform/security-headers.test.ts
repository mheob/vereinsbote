import { describe, expect, it } from 'vite-plus/test';

import { LOGIN_CONFIRM_PATH, TEST_UNSUBSCRIBE_PATH, UNSUBSCRIBE_PATH } from '@/paths';

import type { HeaderRoute } from './security-headers';
import { BASE_SECURITY_HEADERS, headerRouteOf, securityHeadersFor } from './security-headers';

describe(securityHeadersFor, () => {
	it('sends a nonce-based page policy without unsafe-eval', () => {
		const headers = securityHeadersFor('page', { https: true, nonce: 'abc' });
		const csp = headers['content-security-policy'];

		expect(csp).toContain("script-src 'nonce-abc' 'strict-dynamic'");

		expect(csp).toContain("style-src-attr 'unsafe-inline'");
		expect(csp).toContain("default-src 'self'");
		expect(csp).not.toMatch(/unsafe-eval/u);
	});

	it('forbids framing, workers and plugins on a page', () => {
		const headers = securityHeadersFor('page', { https: true, nonce: 'abc' });
		const csp = headers['content-security-policy'];

		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain("worker-src 'none'");
		expect(csp).toContain("object-src 'none'");
		expect(headers['x-frame-options']).toBe('DENY');
	});

	it('upgrades insecure requests only on https', () => {
		const csp = securityHeadersFor('page', { https: false, nonce: 'abc' })[
			'content-security-policy'
		];

		expect(csp).not.toContain('upgrade-insecure-requests');
	});

	it('lets only the app frame the preview', () => {
		const headers = securityHeadersFor('previewFrame', { https: true, nonce: 'abc' });
		const csp = headers['content-security-policy'];

		expect(csp).toContain("default-src 'none'");
		expect(csp).toContain("script-src 'nonce-abc'");
		expect(csp).toContain("style-src 'unsafe-inline'");
		expect(csp).toContain("img-src 'self' https:");
		expect(csp).toContain("frame-ancestors 'self'");
	});

	it('keeps the base headers on the preview frame, but allows framing by the app', () => {
		const headers = securityHeadersFor('previewFrame', { https: true, nonce: 'abc' });

		expect(headers['x-frame-options']).toBe('SAMEORIGIN');
		expect(headers['referrer-policy']).toBe(BASE_SECURITY_HEADERS['referrer-policy']);
	});

	it('keeps the token of a login link out of the referrers of the confirmation page', () => {
		const headers = securityHeadersFor('loginConfirm', { https: true, nonce: 'abc' });

		// Not `no-referrer`: a POST would then send `Origin: null`, and the CSRF check needs it.
		expect(headers).toStrictEqual({
			...securityHeadersFor('page', { https: true, nonce: 'abc' }),
			'referrer-policy': 'strict-origin',
		});
	});

	it('keeps the token of an unsubscribe link out of referrers and caches', () => {
		const headers = securityHeadersFor('unsubscribe', { https: true, nonce: 'abc' });

		expect(headers).toStrictEqual({
			...securityHeadersFor('page', { https: true, nonce: 'abc' }),
			'cache-control': 'no-store',
			'referrer-policy': 'strict-origin',
		});
	});

	it('lets no policy reach Sentry: the browser reports through the server only', () => {
		const routes: readonly HeaderRoute[] = [
			'page',
			'loginConfirm',
			'unsubscribe',
			'previewFrame',
			'media',
		];
		for (const route of routes) {
			const headers = securityHeadersFor(route, { https: true, nonce: 'abc' });

			expect(JSON.stringify(headers).toLowerCase()).not.toContain('sentry');
		}

		expect(
			securityHeadersFor('page', { https: true, nonce: 'abc' })['content-security-policy'],
		).toContain("connect-src 'self'");
	});

	it('sandboxes images', () => {
		const headers = securityHeadersFor('media', { https: true, nonce: 'abc' });

		expect(headers['content-security-policy']).toBe("default-src 'none'; sandbox");
		expect(headers['cross-origin-resource-policy']).toBe('cross-origin');
		expect(headers['x-content-type-options']).toBe('nosniff');
	});
});

describe(headerRouteOf, () => {
	it.each<[string, HeaderRoute]>([
		['/preview-frame', 'previewFrame'],
		['/media/abc.png', 'media'],
		['/', 'page'],
		['/mediathek', 'page'],
		['/preview-frame/x', 'page'],
		['/login/confirm', 'loginConfirm'],
		['/login', 'page'],
		['/login/confirmed', 'page'],
		['/unsubscribe/abc-_9', 'unsubscribe'],
		['/unsubscribe/test', 'unsubscribe'],
		['/unsubscribe', 'page'],
		['/unsubscribed/abc', 'page'],
	])('routes %s to %s', (pathname, route) => {
		expect(headerRouteOf(pathname)).toBe(route);
	});

	it('knows the path of the confirmation page that login links lead to', () => {
		expect(headerRouteOf(LOGIN_CONFIRM_PATH)).toBe('loginConfirm');
	});

	it('knows the path of the unsubscribe links', () => {
		expect(headerRouteOf(`${UNSUBSCRIBE_PATH}/abc`)).toBe('unsubscribe');
		expect(headerRouteOf(TEST_UNSUBSCRIBE_PATH)).toBe('unsubscribe');
	});
});
