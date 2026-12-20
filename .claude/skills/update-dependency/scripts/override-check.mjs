// Re-checks every pnpm override except the "catalog:" guards. For each one it
// removes the override in a scratch copy, resolves the lockfile again, and
// prints the overridden package's versions and the `pnpm audit` advisories with
// and without it. Read-only for the repository; it works in a temp folder and
// deletes it at the end unless --keep is given.
//
// Usage: node override-check.mjs [<repo-dir>] [--keep]
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

import { mapLimit, pnpmConfig, run, runAsync } from './shared.mjs';

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const repo = resolve(args.find((arg) => !arg.startsWith('--')) ?? process.cwd());
const work = mkdtempSync(join(tmpdir(), 'override-check-'));
const PARALLEL = 4;

// Everything pnpm needs to resolve the lockfile without node_modules.
const projects = JSON.parse(run('pnpm', ['list', '-r', '--depth', '-1', '--json'], { cwd: repo }));
const patches = Object.values(pnpmConfig(repo, 'patchedDependencies') ?? {});
const files = [
	...projects.map((project) => join(relative(repo, project.path), 'package.json')),
	'pnpm-workspace.yaml',
	'pnpm-lock.yaml',
	'.npmrc',
	'.pnpmfile.cjs',
	'.pnpmfile.mjs',
	...patches,
].filter((file) => existsSync(join(repo, file)));

function copyTo(name, changes = {}) {
	const dir = join(work, name);
	for (const file of files) {
		mkdirSync(dirname(join(dir, file)), { recursive: true });
		copyFileSync(join(repo, file), join(dir, file));
	}
	for (const [file, content] of Object.entries(changes)) writeFileSync(join(dir, file), content);
	return dir;
}

/** Versions of `pkg` in the packages section of a lockfile. */
function versions(dir, pkg) {
	const lock = readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf8');
	// Newer pnpm puts its own packages into a first YAML document; the project's come last.
	const packages = lock.slice(lock.lastIndexOf('\npackages:'), lock.lastIndexOf('\nsnapshots:'));
	const escaped = pkg.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
	const found = [...packages.matchAll(new RegExp(`^  '?${escaped}@(\\d[^':(\\r\\n]*)`, 'gm'))].map(
		([, v]) => v,
	);
	return [...new Set(found)].join(' ') || '-';
}

/** The advisories `pnpm audit` reports for the lockfile in `dir`, as "severity id package". */
async function advisories(dir) {
	const output = await runAsync('pnpm', ['audit', '--json'], { cwd: dir, allowFailure: true });
	try {
		const { advisories: found = {} } = JSON.parse(output);
		return new Set(
			Object.values(found).map(
				(a) =>
					`${a.severity} ${a.github_advisory_id ?? a.id} ${a.module_name}@${a.vulnerable_versions}`,
			),
		);
	} catch {
		return new Set([`audit failed: ${output.trim().split(/\r?\n/)[0]}`]);
	}
}

// "parent>child@<1.2.3", "@scope/name@1", "name" -> the overridden package's name
const packageOf = (key) => {
	const last = key.split('>').at(-1);
	return last.startsWith('@') ? `@${last.slice(1).replace(/@.*$/, '')}` : last.replace(/@.*$/, '');
};

/** The project files without the override `key`, or undefined when it is not found. */
function withoutOverride(key) {
	const workspaceFile = join(repo, 'pnpm-workspace.yaml');
	if (existsSync(workspaceFile)) {
		const workspace = readFileSync(workspaceFile, 'utf8');
		const lines = workspace.split(/(?<=\n)/);
		const start = lines.findIndex((line) => /^overrides:\s*(#.*)?\r?\n?$/.test(line));
		if (start !== -1) {
			for (let index = start + 1; index < lines.length; index++) {
				if (/^\S/.test(lines[index])) break; // next top-level key
				const match = /^\s+(["']?)(.+?)\1:\s/.exec(lines[index]);
				if (match?.[2] === key)
					return {
						'pnpm-workspace.yaml': lines.filter((_, i) => i !== index).join(''),
					};
			}
		}
	}
	const packageJson = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
	if (packageJson.pnpm?.overrides && key in packageJson.pnpm.overrides) {
		delete packageJson.pnpm.overrides[key];
		return { 'package.json': `${JSON.stringify(packageJson, null, 2)}\n` };
	}
}

const overrides = Object.entries(pnpmConfig(repo, 'overrides') ?? {}).filter(
	([, value]) => !String(value).startsWith('catalog:'),
);
if (overrides.length === 0) {
	console.log('No overrides to check (catalog guards are skipped).');
	rmSync(work, { recursive: true, force: true });
	process.exit(0);
}

const current = copyTo('current');
const baseline = await advisories(current);
console.log(`== with all overrides: ${baseline.size} advisories`);
for (const line of [...baseline].sort()) console.log(`   ${line}`);

const results = await mapLimit(overrides, PARALLEL, async ([key, value]) => {
	const pkg = packageOf(key);
	const changes = withoutOverride(key);
	if (!changes) return `\n== ${key}: not found in pnpm-workspace.yaml or package.json, skipped`;
	const dir = copyTo(`without-${pkg.replaceAll(/[@/]/g, '_')}-${key.length}`, changes);
	try {
		await runAsync('pnpm', ['install', '--lockfile-only', '--ignore-scripts'], { cwd: dir });
	} catch (error) {
		return `\n== ${key}: pnpm install failed\n${error.stderr ?? error.message}`;
	}
	const found = await advisories(dir);
	const added = [...found].filter((line) => !baseline.has(line)).sort();
	return [
		`\n== ${key} -> ${value}`,
		`   with:    ${versions(current, pkg)}`,
		`   without: ${versions(dir, pkg)}`,
		added.length === 0
			? '   no new advisory without it'
			: `   NEW without it:\n${added.map((line) => `     ${line}`).join('\n')}`,
	].join('\n');
});
for (const result of results) console.log(result);

if (keep) console.log(`\nWork folder kept: ${work}`);
else rmSync(work, { recursive: true, force: true });
