import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { securityTxt, writeSecurityTxt } from './security-txt';

const NOW = new Date('2026-12-16T10:30:45.123Z');

describe(securityTxt, () => {
	const lines = securityTxt(NOW).split('\n');

	it('names the private vulnerability reporting of the repository as the contact', () => {
		expect(lines).toContain(
			'Contact: https://github.com/mheob/vereinsbote/security/advisories/new',
		);
	});

	it('names no e-mail address', () => {
		expect(securityTxt(NOW)).not.toMatch(/mailto:|@/u);
	});

	it('points at the policy and at its own canonical address', () => {
		expect(lines).toContain('Policy: https://github.com/mheob/vereinsbote/blob/main/SECURITY.md');
		expect(lines).toContain('Canonical: https://vereinsbote.de/.well-known/security.txt');
	});

	it('expires 364 days after the build, in whole seconds', () => {
		expect(lines).toContain('Expires: 2027-12-15T10:30:45Z');
	});

	it('moves its expiry with the build', () => {
		expect(securityTxt(new Date('2027-01-01T00:00:00Z'))).toContain(
			'Expires: 2027-12-31T00:00:00Z',
		);
	});

	it('has exactly one Contact and one Expires field', () => {
		expect(lines.filter((line) => line.startsWith('Contact:'))).toHaveLength(1);
		expect(lines.filter((line) => line.startsWith('Expires:'))).toHaveLength(1);
	});

	it('ends with a line break', () => {
		expect(securityTxt(NOW).endsWith('\n')).toBe(true);
	});
});

describe(writeSecurityTxt, () => {
	let folder: string | undefined;

	afterEach(async () => {
		if (folder !== undefined) await rm(folder, { force: true, recursive: true });
		folder = undefined;
	});

	it('writes /.well-known/security.txt into the build output', async () => {
		folder = await mkdtemp(path.join(tmpdir(), 'security-txt-'));

		await writeSecurityTxt(pathToFileURL(`${folder}/`), NOW);

		await expect(readFile(path.join(folder, '.well-known', 'security.txt'), 'utf8')).resolves.toBe(
			securityTxt(NOW),
		);
	});
});
