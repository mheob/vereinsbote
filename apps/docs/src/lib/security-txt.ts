import { mkdir, writeFile } from 'node:fs/promises';

/** RFC 9116 asks for an `Expires` less than a year ahead, so a build sets it 364 days out. */
const VALIDITY_DAYS = 364;
const DAY_IN_MILLISECONDS = 86_400_000;

/**
 * The content of `/.well-known/security.txt` (RFC 9116). The contact is the repository's private
 * vulnerability reporting, the channel `SECURITY.md` names; no e-mail address is published.
 * @param now The time of the build; `Expires` follows from it, so the file never goes stale.
 * @returns The file's content.
 */
export function securityTxt(now: Date): string {
	const expires = new Date(now.getTime() + VALIDITY_DAYS * DAY_IN_MILLISECONDS)
		.toISOString()
		.replace(/\.\d{3}Z$/u, 'Z');
	return [
		'# Written by `astro build` (src/lib/security-txt.ts); do not edit.',
		'Contact: https://github.com/mheob/vereinsbote/security/advisories/new',
		`Expires: ${expires}`,
		'Preferred-Languages: en, de',
		'Canonical: https://vereinsbote.de/.well-known/security.txt',
		'Policy: https://github.com/mheob/vereinsbote/blob/main/SECURITY.md',
		'',
	].join('\n');
}

/**
 * Writes `/.well-known/security.txt` into the build output. Runs after the build
 * (`astro:build:done`).
 * @param dist The build output folder.
 * @param now The time of the build.
 */
export async function writeSecurityTxt(dist: URL, now = new Date()): Promise<void> {
	await mkdir(new URL('.well-known/', dist), { recursive: true });
	await writeFile(new URL('.well-known/security.txt', dist), securityTxt(now));
}
