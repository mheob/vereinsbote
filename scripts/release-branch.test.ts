import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

/** The step `target` of the job `release-branch` (`.github/workflows/release.yml`). */
const SCRIPT = path.resolve(import.meta.dirname, '../.github/scripts/release-branch-target.sh');

/**
 * Git with a fixed identity and without the user's or the system's configuration (no signing, no
 * hooks), and without inherited `GIT_*` variables that could point at this repository.
 */
const GIT_ENV: NodeJS.ProcessEnv = {
	GIT_AUTHOR_EMAIL: 'release@example.org',
	GIT_AUTHOR_NAME: 'Release test',
	GIT_COMMITTER_EMAIL: 'release@example.org',
	GIT_COMMITTER_NAME: 'Release test',
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1',
	// oxlint-disable-next-line node/no-process-env -- git and bash are found through the shell's PATH; nothing else is inherited
	PATH: process.env.PATH,
};

type StepRun = Readonly<{
	outputs: Readonly<Record<string, string>>;
	output: string;
	status: number;
}>;

/** How a program ended: its exit status and what it wrote. */
type Exit = Readonly<{ status: number; stderr: string; stdout: string }>;

let root: string | undefined;

/**
 * Runs a program to its end, without a shell.
 *
 * @param command The program.
 * @param args The arguments.
 * @param options The folder and the environment.
 * @returns The exit status and the output; -1 when a signal ended it.
 */
async function exec(
	command: string,
	args: readonly string[],
	options: Readonly<{ cwd: string; env: Readonly<Record<string, string | undefined>> }>,
): Promise<Exit> {
	const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
	let stdout = '';
	let stderr = '';
	child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
		stdout += chunk;
	});
	child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
		stderr += chunk;
	});
	const closed: unknown[] = await once(child, 'close');
	const code = closed[0];
	return { status: typeof code === 'number' ? code : -1, stderr, stdout };
}

/**
 * Runs git in a folder.
 *
 * @param cwd The folder.
 * @param args The arguments.
 * @returns The trimmed output.
 * @throws {Error} When git fails.
 */
async function git(cwd: string, ...args: readonly string[]): Promise<string> {
	const { status, stderr, stdout } = await exec('git', args, { cwd, env: GIT_ENV });
	if (status !== 0) throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
	return stdout.trim();
}

/**
 * A bare `origin` and a clone of it to build the history in, in a fresh temporary folder.
 *
 * @returns The clone.
 */
async function newOrigin(): Promise<string> {
	root = await mkdtemp(path.join(tmpdir(), 'release-branch-'));
	await git(root, 'init', '--quiet', '--bare', '--initial-branch=main', 'origin.git');
	await git(root, 'clone', '--quiet', 'origin.git', 'seed');
	return path.join(root, 'seed');
}

/**
 * An empty commit followed by an annotated tag, when one is named.
 *
 * @param seed The clone.
 * @param message The commit message.
 * @param tag The tag to create on the commit.
 */
async function commit(seed: string, message: string, tag?: string): Promise<void> {
	await git(seed, 'commit', '--quiet', '--allow-empty', '--message', message);
	if (tag !== undefined) await git(seed, 'tag', '--annotate', tag, '--message', tag);
}

/**
 * Pushes `main` and every tag, and sets `release` on the remote when a commit is named.
 *
 * @param seed The clone.
 * @param release The commit `release` points at, if it exists.
 */
async function push(seed: string, release?: string): Promise<void> {
	await git(seed, 'push', '--quiet', 'origin', 'main', '--tags');
	if (release !== undefined) {
		await git(seed, 'push', '--quiet', 'origin', `${release}:refs/heads/release`);
	}
}

/**
 * The commit a tag points at.
 *
 * @param seed The clone.
 * @param tag The tag.
 * @returns The commit.
 */
async function commitOf(seed: string, tag: string): Promise<string> {
	return git(seed, 'rev-list', '--max-count=1', tag);
}

/**
 * The `name=value` lines the step wrote to `$GITHUB_OUTPUT`.
 *
 * @param text The file's content.
 * @returns The values by name.
 */
function parseOutputs(text: string): Record<string, string> {
	const outputs: Record<string, string> = {};
	for (const line of text.split('\n')) {
		const separator = line.indexOf('=');
		if (separator > 0) outputs[line.slice(0, separator)] = line.slice(separator + 1);
	}
	return outputs;
}

/**
 * Runs the step in a fresh clone of `origin`, as the job's checkout with the whole history does.
 *
 * @returns The exit status, the output and what the step wrote to `$GITHUB_OUTPUT`.
 */
async function runStep(): Promise<StepRun> {
	if (root === undefined) throw new Error('No origin yet.');
	await git(root, 'clone', '--quiet', 'origin.git', 'runner');
	const outputFile = path.join(root, 'github-output');
	await writeFile(outputFile, '');
	const { status, stderr, stdout } = await exec('bash', [SCRIPT], {
		cwd: path.join(root, 'runner'),
		env: { ...GIT_ENV, GITHUB_OUTPUT: outputFile },
	});
	const outputs = parseOutputs(await readFile(outputFile, 'utf8'));
	return { output: stdout + stderr, outputs, status };
}

describe.skipIf(process.platform === 'win32')('the step that moves the branch release', () => {
	afterEach(async () => {
		if (root !== undefined) await rm(root, { force: true, recursive: true });
		root = undefined;
	});

	it('does nothing before the first release', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a');
		await push(seed);

		const step = await runStep();

		expect(step.status).toBe(0);
		expect(step.outputs).toStrictEqual({});
		expect(step.output).toContain('No release yet');
	});

	it('creates release at the first release tag', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a', 'web@1.0.0');
		await push(seed);

		const step = await runStep();

		expect(step.status).toBe(0);
		expect(step.outputs).toStrictEqual({ create: 'true', sha: await commitOf(seed, 'web@1.0.0') });
	});

	it('fast-forwards release to a newer tag', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a', 'web@1.0.0');
		await commit(seed, 'b', 'web@1.1.0');
		await push(seed, await commitOf(seed, 'web@1.0.0'));

		const step = await runStep();

		expect(step.status).toBe(0);
		expect(step.outputs).toStrictEqual({ create: 'false', sha: await commitOf(seed, 'web@1.1.0') });
	});

	it('takes the newest tag by version, not by text', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a', 'web@1.9.0');
		await commit(seed, 'b', 'web@1.10.0');
		await push(seed, await commitOf(seed, 'web@1.9.0'));

		const step = await runStep();

		expect(step.outputs).toStrictEqual({
			create: 'false',
			sha: await commitOf(seed, 'web@1.10.0'),
		});
	});

	it('does nothing when release is at the newest tag', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a', 'web@1.0.0');
		await push(seed, await commitOf(seed, 'web@1.0.0'));

		const step = await runStep();

		expect(step.status).toBe(0);
		expect(step.outputs).toStrictEqual({});
		expect(step.output).toContain('up to date');
	});

	it('refuses a release that was moved ahead of the newest tag', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a', 'web@1.0.0');
		await commit(seed, 'b');
		await push(seed, 'main');

		const step = await runStep();

		expect(step.status).toBe(1);
		expect(step.outputs).toStrictEqual({});
		expect(step.output).toContain('::error::The branch release is ahead of web@1.0.0');
	});

	it('refuses a release that has diverged from the newest tag', async () => {
		const seed = await newOrigin();
		await commit(seed, 'a');
		await commit(seed, 'b', 'web@1.0.0');
		await push(seed);
		await git(seed, 'switch', '--quiet', '--create', 'side', 'HEAD~1');
		await commit(seed, 'stray');
		await push(seed, 'side');

		const step = await runStep();

		expect(step.status).toBe(1);
		expect(step.outputs).toStrictEqual({});
		expect(step.output).toContain('::error::The branch release has diverged from web@1.0.0');
	});
});
