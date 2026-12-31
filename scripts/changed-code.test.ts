import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

/** The step `filter` of the job `changes` (`.github/workflows/ci.yml`). */
const SCRIPT = path.resolve(import.meta.dirname, '../.github/scripts/changed-code.sh');

/** Git with a fixed identity and without the user's or the system's configuration. */
const GIT_ENV: NodeJS.ProcessEnv = {
	GIT_AUTHOR_EMAIL: 'ci@example.org',
	GIT_AUTHOR_NAME: 'CI test',
	GIT_COMMITTER_EMAIL: 'ci@example.org',
	GIT_COMMITTER_NAME: 'CI test',
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1',
	// oxlint-disable-next-line node/no-process-env -- git and bash are found through the shell's PATH; nothing else is inherited
	PATH: process.env.PATH,
};

let root: string;

/**
 * Runs a program to its end, without a shell.
 *
 * @param command The program.
 * @param args The arguments.
 * @param env Variables beside the Git environment.
 * @returns The trimmed standard output.
 * @throws {Error} When the program fails.
 */
async function run(
	command: string,
	args: readonly string[],
	env: Readonly<Record<string, string>> = {},
): Promise<string> {
	const child = spawn(command, args, {
		cwd: root,
		env: { ...GIT_ENV, ...env },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	let stdout = '';
	let stderr = '';
	child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
		stdout += chunk;
	});
	child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
		stderr += chunk;
	});
	const closed: unknown[] = await once(child, 'close');
	if (closed[0] !== 0) throw new Error(`${command} ${args.join(' ')} failed: ${stderr}`);
	return stdout.trim();
}

/**
 * Writes files into the repository and commits everything.
 *
 * @param files The paths to write.
 * @returns The commit.
 */
async function commit(...files: readonly string[]): Promise<string> {
	await Promise.all(
		files.map(async (file) => {
			const target = path.join(root, file);
			await mkdir(path.dirname(target), { recursive: true });
			await writeFile(target, `content of ${file}\n`);
		}),
	);
	await run('git', ['add', '--all']);
	await run('git', ['commit', '--quiet', '--allow-empty', '--message', 'change']);
	return run('git', ['rev-parse', 'HEAD']);
}

/**
 * A fresh repository with one commit.
 *
 * @returns The commit.
 */
async function newRepository(): Promise<string> {
	root = await mkdtemp(path.join(tmpdir(), 'changed-code-'));
	await run('git', ['init', '--quiet', '--initial-branch=main']);
	return commit('README.md', 'apps/web/src/start.ts');
}

/**
 * Runs the script between two commits.
 *
 * @param base The commit the change starts from.
 * @param head The commit of the change.
 * @returns The line it wrote to `$GITHUB_OUTPUT`.
 */
async function filter(base: string, head: string): Promise<string> {
	const output = path.join(root, '.git', 'github-output');
	await writeFile(output, '');
	await run('bash', [SCRIPT], { BASE_SHA: base, GITHUB_OUTPUT: output, HEAD_SHA: head });
	const written = await readFile(output, 'utf8');
	return written.trim();
}

describe('changed-code.sh', () => {
	afterEach(async () => {
		await rm(root, { force: true, recursive: true });
	});

	it('finds no code in documentation', async () => {
		const base = await newRepository();
		const head = await commit(
			'AGENTS.md',
			'docs/agents/domain.md',
			'.changeset/quiet-owl.md',
			'.github/pull_request_template.md',
		);

		await expect(filter(base, head)).resolves.toBe('code=false');
	});

	it.each([
		'apps/web/src/next.ts',
		'apps/docs/src/content/docs/index.md',
		'packages/privacy/src/sources.md',
		'.github/workflows/ci.yml',
		'docs/diagram.svg',
		'notes/plan.md',
		'Lies mich ü.md.ts',
	])('counts %s as code, also beside documentation', async (file) => {
		const base = await newRepository();
		const head = await commit('CONTRIBUTING.md', file);

		await expect(filter(base, head)).resolves.toBe('code=true');
	});

	it('counts a code file renamed to documentation as code', async () => {
		const base = await newRepository();
		await mkdir(path.join(root, 'docs'));
		await rename(path.join(root, 'apps/web/src/start.ts'), path.join(root, 'docs/start.md'));
		const head = await commit();

		await expect(filter(base, head)).resolves.toBe('code=true');
	});

	it('looks only at what the branch changed since it left the base', async () => {
		const start = await newRepository();
		const base = await commit('apps/web/src/on-main.ts');
		await run('git', ['switch', '--quiet', '--create', 'topic', start]);
		const head = await commit('README.md', 'docs/topic.md');

		await expect(filter(base, head)).resolves.toBe('code=false');
	});

	it.each(['', '0'.repeat(40)])('runs everything without a usable base (%j)', async (base) => {
		const head = await newRepository();

		await expect(filter(base, head)).resolves.toBe('code=true');
	});
});
