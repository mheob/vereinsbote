// Helpers shared by the update-dependency scripts. Plain Node, no shell
// features, so the scripts run the same on macOS, Linux and Windows.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

const isWindows = process.platform === 'win32';
const execFileAsync = promisify(execFile);

// On Windows, pnpm is a .cmd shim, which Node starts only through a shell.
const quoteForCmd = (arg) => (/[\s"&|<>^()]/.test(arg) ? `"${arg.replaceAll('"', '""')}"` : arg);
const options = (command, args, cwd) => {
	const shell = isWindows && command === 'pnpm';
	return [
		shell ? args.map(quoteForCmd) : args,
		{ cwd, encoding: 'utf8', maxBuffer: 64 << 20, shell },
	];
};

/**
 * Runs a command and returns its stdout. With `allowFailure`, a non-zero exit
 * still returns what the command printed.
 */
export function run(command, args, { cwd, allowFailure = false } = {}) {
	const [finalArgs, opts] = options(command, args, cwd);
	try {
		return execFileSync(command, finalArgs, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
	} catch (error) {
		if (allowFailure && typeof error.stdout === 'string')
			return `${error.stdout}${error.stderr ?? ''}`;
		throw error;
	}
}

/** Async variant of `run`, for calls that may run in parallel. */
export async function runAsync(command, args, { cwd, allowFailure = false } = {}) {
	const [finalArgs, opts] = options(command, args, cwd);
	try {
		return (await execFileAsync(command, finalArgs, opts)).stdout;
	} catch (error) {
		if (allowFailure && typeof error.stdout === 'string')
			return `${error.stdout}${error.stderr ?? ''}`;
		throw error;
	}
}

/** Runs `task` for every item, at most `limit` at a time, keeping the order. */
export async function mapLimit(items, limit, task) {
	const results = Array.from({ length: items.length });
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await task(items[index], index);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return results;
}

/** Reads one pnpm setting as JSON, or undefined when it is not set. */
export function pnpmConfig(repo, key) {
	const output = run('pnpm', ['config', 'get', key, '--json'], {
		cwd: repo,
		allowFailure: true,
	}).trim();
	if (output === '' || output === 'undefined') return undefined;
	try {
		// An unset key prints null with --json.
		return JSON.parse(output) ?? undefined;
	} catch {
		return output;
	}
}

// pnpm 11 and later default minimumReleaseAge to 1440 minutes (1 day).
const PNPM_DEFAULT_RELEASE_AGE = 1440;

const globToRegExp = (glob) =>
	new RegExp(`^${glob.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll('*', '.*')}$`);

/**
 * The release-age policy pnpm applies in `repo`: minimumReleaseAge and the
 * minimumReleaseAgeExclude entries (names, globs, or name@version lists).
 */
export function releaseAgePolicy(repo, semver) {
	const configured = pnpmConfig(repo, 'minimumReleaseAge');
	const pnpmMajor = Number(run('pnpm', ['--version'], { cwd: repo }).split('.')[0]);
	let minutes = Number(configured);
	let source = 'set by the project';
	if (configured === undefined) {
		minutes = pnpmMajor >= 11 ? PNPM_DEFAULT_RELEASE_AGE : 0;
		source = `default of pnpm ${pnpmMajor}`;
	}
	const exclude = [pnpmConfig(repo, 'minimumReleaseAgeExclude') ?? []].flat().map((entry) => {
		// "@scope/name@1.2.3 || 1.2.4" exempts versions; "name" or "@scope/*" the whole package.
		const at = entry.indexOf('@', 1);
		return at === -1
			? { name: globToRegExp(entry) }
			: { name: globToRegExp(entry.slice(0, at)), versions: entry.slice(at + 1) };
	});
	const cutoff = Date.now() - minutes * 60_000;
	return {
		cutoff,
		isExempt: (name, version) =>
			exclude.some(
				(entry) =>
					entry.name.test(name) &&
					(!entry.versions || (version !== undefined && semver.satisfies(version, entry.versions))),
			),
		matureAt: (time) => new Date(new Date(time).getTime() + minutes * 60_000),
		minutes,
		source,
	};
}

/** The semver package, from the repository's own dependencies. */
export function loadSemver(repo) {
	const require = createRequire(join(repo, 'package.json'));
	const candidates = ['semver', join(repo, 'node_modules', '.pnpm', 'node_modules', 'semver')];
	for (const candidate of candidates) {
		try {
			return require(candidate);
		} catch {
			// try the next place
		}
	}
	const hint = existsSync(join(repo, 'node_modules'))
		? 'semver is not among its dependencies'
		: 'run pnpm install first';
	throw new Error(`Cannot load semver from ${repo}: ${hint}.`);
}

/** "2026-11-10 08:29" in UTC. */
export const formatTime = (time) => new Date(time).toISOString().slice(0, 16).replace('T', ' ');
