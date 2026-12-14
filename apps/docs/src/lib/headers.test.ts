import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { contentSecurityPolicy, headersFile, inlineHashes, writeHeaders } from './headers';

const ALERT = "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='";
const LOG = "'sha256-8q5r0Gb3oV+3DObfp/Z4GOXgHcQVy/ejxH8MgPcPxTI='";
const RED = "'sha256-p0bF+un5yUb9MBO6xRb8kPHlY2BdpHVtLiFkDrZPF64='";

describe(inlineHashes, () => {
	it('hashes an inline script and an inline style', () => {
		expect(
			inlineHashes('<script type="module">alert(1)</script><style>p{color:red}</style>'),
		).toStrictEqual({ scripts: [ALERT], styles: [RED] });
	});

	it('leaves out a script loaded from a file', () => {
		expect(inlineHashes('<script type="module" src="/_astro/page.js"></script>')).toStrictEqual({
			scripts: [],
			styles: [],
		});
	});

	it('hashes every inline script once', () => {
		expect(
			inlineHashes(
				'<script>alert(1)</script><script>console.log(2)</script><script>alert(1)</script>',
			).scripts,
		).toStrictEqual([ALERT, LOG]);
	});
});

describe(contentSecurityPolicy, () => {
	const policy = contentSecurityPolicy({ scripts: [ALERT], styles: [RED] });

	it('allows scripts from the site, its hashed inline scripts and WebAssembly', () => {
		expect(policy).toContain(`script-src 'self' 'wasm-unsafe-eval' ${ALERT};`);
	});

	it('allows styles from the site and its hashed inline styles', () => {
		expect(policy).toContain(`style-src 'self' ${RED};`);
	});

	it('never allows eval or inline scripts without a hash', () => {
		expect(policy).not.toMatch(/'unsafe-eval'|script-src[^;]*'unsafe-inline'/u);
	});

	it('forbids framing, plugins, base URLs and forms', () => {
		expect(policy).toContain("frame-ancestors 'none'");
		expect(policy).toContain("object-src 'none'");
		expect(policy).toContain("base-uri 'none'");
		expect(policy).toContain("form-action 'none'");
	});
});

describe(headersFile, () => {
	const file = headersFile('default-src https://example.org');

	it('sets the headers for every path', () => {
		expect(file).toMatch(/^\/\*\n/mu);
		expect(file).toContain('  Content-Security-Policy: default-src https://example.org\n');
	});

	it('sets HSTS without preload', () => {
		expect(file).toContain('  Strict-Transport-Security: max-age=63072000; includeSubDomains\n');
	});

	it('sets the other security headers', () => {
		expect(file).toContain('  X-Content-Type-Options: nosniff\n');
		expect(file).toContain('  Referrer-Policy: strict-origin-when-cross-origin\n');
		expect(file).toContain('  X-Frame-Options: DENY\n');
		expect(file).toContain('  Cross-Origin-Opener-Policy: same-origin\n');
		expect(file).toContain('  Permissions-Policy: camera=(), microphone=(), geolocation=()\n');
	});

	it('takes a line of exactly 2,000 characters, the most Cloudflare allows', () => {
		const prefix = '  Content-Security-Policy: ';
		const policy = 'x'.repeat(2000 - prefix.length);

		expect(headersFile(policy)).toContain(`${prefix}${policy}\n`);
	});

	it('refuses a line longer than Cloudflare allows', () => {
		const prefix = '  Content-Security-Policy: ';
		const policy = 'x'.repeat(2001 - prefix.length);

		expect(() => headersFile(policy)).toThrow(
			'_headers: the line of Content-Security-Policy has 2001 characters; Cloudflare allows 2000.',
		);
	});
});

describe(writeHeaders, () => {
	let dist: string | undefined;

	afterEach(async () => {
		if (dist !== undefined) await rm(dist, { force: true, recursive: true });
	});

	it('writes _headers with the hashes of every page, sorted', async () => {
		dist = await mkdtemp(path.join(tmpdir(), 'docs-dist-'));
		await mkdir(path.join(dist, 'en'));
		await writeFile(path.join(dist, 'index.html'), '<script>alert(1)</script>');
		await writeFile(path.join(dist, 'en', 'index.html'), '<script>console.log(2)</script>');
		await writeFile(path.join(dist, 'notes.txt'), '<script>ignored()</script>');

		await writeHeaders(pathToFileURL(`${dist}/`));

		const written = await readFile(path.join(dist, '_headers'), 'utf8');

		expect(written).toContain(`script-src 'self' 'wasm-unsafe-eval' ${LOG} ${ALERT};`);
		expect(written).not.toContain('ignored');
	});
});
