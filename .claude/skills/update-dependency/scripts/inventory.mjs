// Inventory for a manual dependency update in a pnpm project. Read-only.
//
// For every direct dependency of every workspace project with a newer stable
// release it prints the newest release that is old enough (pnpm's
// minimumReleaseAge; minimumReleaseAgeExclude is exempt), within the current
// major and on the major line that `latest` publishes, the younger releases with
// the time each matures, and whether every dependency range of a target has a
// mature version too. With --all it also checks pnpm (packageManager), Node
// (.node-version or .nvmrc) and the Docker images pinned by digest in any
// Dockerfile or compose file of the repository (needs Docker with buildx).
//
// Usage: node inventory.mjs [<repo-dir>] [--all]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { formatTime, loadSemver, mapLimit, releaseAgePolicy, run, runAsync } from './shared.mjs';

const args = process.argv.slice(2);
const all = args.includes('--all');
const repo = args.find((arg) => !arg.startsWith('--')) ?? process.cwd();
const semver = loadSemver(repo);
const policy = releaseAgePolicy(repo, semver);
const PARALLEL = 8;

const pnpmJson = async (pnpmArgs) =>
	JSON.parse((await runAsync('pnpm', [...pnpmArgs, '--json'], { cwd: repo })) || '{}');
const viewCache = new Map();
const view = (name) => {
	if (!viewCache.has(name)) viewCache.set(name, pnpmJson(['view', name, 'time', 'dist-tags']));
	return viewCache.get(name);
};
const isMature = (name, version, time) =>
	policy.isExempt(name, version) || new Date(time).getTime() <= policy.cutoff;
const isStable = (version) => semver.valid(version) !== null && semver.prerelease(version) === null;

/** Dependency ranges of `name@version` that no mature release satisfies yet. */
async function youngDependencies(name, version) {
	const deps = await pnpmJson(['view', `${name}@${version}`, 'dependencies']);
	const problems = await Promise.all(
		Object.entries(deps).map(async ([dep, range]) => {
			if (policy.isExempt(dep) || !semver.validRange(range)) return;
			const { time = {} } = await view(dep);
			const matching = Object.keys(time).filter(
				(v) => semver.valid(v) && semver.satisfies(v, range),
			);
			if (matching.some((v) => isMature(dep, v, time[v]))) return;
			const newest = matching.sort(semver.compare).at(-1);
			return `${dep}@${range} (mature from ${newest ? formatTime(policy.matureAt(time[newest])) : '?'})`;
		}),
	);
	return problems.filter(Boolean);
}

/** One line for a package with a newer stable release, or undefined. */
async function report(name, current) {
	const { time = {}, 'dist-tags': tags = {} } = await view(name);
	const latest = tags.latest;
	const newer = Object.keys(time)
		.filter(
			(v) => isStable(v) && semver.gt(v, current) && (!isStable(latest) || semver.lte(v, latest)),
		)
		.sort(semver.compare);
	if (newer.length === 0) return;

	const newest = (predicate) =>
		newer.filter((v) => predicate(v) && isMature(name, v, time[v])).at(-1);
	const sameMajor = newest((v) => semver.major(v) === semver.major(current));
	const nextMajor =
		isStable(latest) && semver.major(latest) > semver.major(current)
			? newest((v) => semver.major(v) === semver.major(latest))
			: undefined;
	const young = newer.filter((v) => !isMature(name, v, time[v]));
	const target = async (version) => {
		if (!version) return '-';
		const problems = await youngDependencies(name, version);
		return `${version} (${formatTime(time[version])})${problems.length > 0 ? ` DEPS TOO YOUNG: ${problems.join(', ')}` : ''}`;
	};
	const youngText =
		young.map((v) => `${v} from ${formatTime(policy.matureAt(time[v]))}`).join(', ') || '-';
	const [sameText, nextText] = await Promise.all([target(sameMajor), target(nextMajor)]);
	return `${name} | ${current} | latest=${latest} | same major=${sameText} | next major=${nextText} | too young=${youngText}`;
}

console.log(
	`Now ${formatTime(Date.now())} UTC; minimumReleaseAge ${policy.minutes} min (${policy.source}); old enough if published before ${formatTime(policy.cutoff)} UTC.`,
);

// Direct dependencies of every workspace project, once per name and version.
const projects = await pnpmJson(['list', '-r', '--depth', '0']);
const direct = new Map();
for (const project of projects) {
	const deps = {
		...project.dependencies,
		...project.devDependencies,
		...project.optionalDependencies,
	};
	for (const [alias, info] of Object.entries(deps)) {
		if (String(info.version).startsWith('link:') || String(info.version).startsWith('file:'))
			continue;
		const name = info.from ?? alias;
		const current = String(info.version).replace(/^npm:.*@/, '');
		direct.set(`${name}@${current}`, { name, current });
	}
}

console.log('\n== npm (package | locked | latest | same major | next major | too young)');
const skipped = [];
const lines = await mapLimit([...direct.values()], PARALLEL, ({ name, current }) => {
	if (isStable(current)) return report(name, current);
	skipped.push(`${name} ${current}`);
});
for (const line of lines.filter(Boolean)) console.log(line);
if (skipped.length > 0)
	console.log(`\nSkipped, locked to a prerelease or no semver version: ${skipped.join(', ')}`);

if (all) {
	const packageJson = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));

	console.log('\n== pnpm');
	const packageManager =
		packageJson.packageManager ??
		(packageJson.devEngines?.packageManager?.name === 'pnpm'
			? `pnpm@${packageJson.devEngines.packageManager.version}`
			: '');
	const pnpmVersion = packageManager.replace(/^pnpm@/, '').replace(/\+.*$/, '');
	if (isStable(pnpmVersion)) {
		const line = await report('pnpm', pnpmVersion);
		console.log(line ?? `pnpm ${pnpmVersion} is what the latest tag publishes`);
	} else console.log('No exact pnpm version pinned in packageManager or devEngines.');

	console.log('\n== Node');
	const versionFile = ['.node-version', '.nvmrc'].find((file) => existsSync(join(repo, file)));
	const nodeVersion = versionFile
		? readFileSync(join(repo, versionFile), 'utf8').trim().replace(/^v/, '')
		: undefined;
	if (nodeVersion && semver.valid(semver.coerce(nodeVersion))) {
		const releases = await (await fetch('https://nodejs.org/dist/index.json')).json();
		const major = semver.major(semver.coerce(nodeVersion));
		const newestNode = releases.find((r) => semver.major(r.version) === major);
		// The index only has a date; count from the end of that day.
		const nodeMature = new Date(`${newestNode.date}T23:59:59Z`).getTime() <= policy.cutoff;
		console.log(
			`${versionFile} ${nodeVersion}; newest ${newestNode.version} (${newestNode.date}, ${nodeMature ? 'old enough' : 'too young'})`,
		);
	} else
		console.log(
			`No exact Node version in .node-version or .nvmrc${nodeVersion ? ` (found "${nodeVersion}")` : ''}.`,
		);

	console.log('\n== Docker images (file | image | pinned digest | current digest | created)');
	const dockerFiles = [];
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (['node_modules', '.git', 'dist', 'build', 'coverage'].includes(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (/(^|\.)Dockerfile$|^Dockerfile\.|^(docker-)?compose[\w.-]*\.ya?ml$/.test(entry.name))
				dockerFiles.push(path);
		}
	};
	walk(repo);
	const pinned = dockerFiles.flatMap((file) =>
		[
			...readFileSync(file, 'utf8').matchAll(
				/^\s*(?:FROM\s+(?:--platform=\S+\s+)?|image:\s*"?)([^"@\s]+)@(sha256:[0-9a-f]+)/gm,
			),
		].map(([, image, digest]) => ({ file: relative(repo, file), image, digest })),
	);
	if (pinned.length === 0) console.log('No image pinned by digest.');
	const inspect = (ref) =>
		JSON.parse(run('docker', ['buildx', 'imagetools', 'inspect', ref, '--format', '{{json .}}']));
	const platformImage = (info) => info.image?.['linux/amd64'] ?? info.image ?? {};
	for (const { file, image, digest } of pinned) {
		const ref = image.includes(':') ? image : `${image}:latest`;
		let info;
		try {
			info = inspect(ref);
		} catch (error) {
			console.log(`${file} | ${ref} | inspect failed: ${error.stderr?.trim() || error.message}`);
			continue;
		}
		const created = platformImage(info).created;
		const labels = platformImage(info).config?.Labels ?? {};
		// A vendor label (com.microsoft.version) names the product; the OCI label often the base OS.
		const vendorVersion = Object.entries(labels).find(
			([key]) => /version$/i.test(key) && key !== 'org.opencontainers.image.version',
		)?.[1];
		const version = vendorVersion ?? labels['org.opencontainers.image.version'];
		const state = info.manifest.digest === digest ? 'unchanged' : `NEW ${info.manifest.digest}`;
		const age = isMature(ref, undefined, created)
			? 'old enough'
			: `too young, from ${formatTime(policy.matureAt(created))}`;
		console.log(
			`${file} | ${ref} | ${digest.slice(0, 19)}… | ${state} | ${formatTime(created)} (${age})${version ? ` | version ${version}` : ''}`,
		);
		// A floating Node tag can move without a new Node version (base-image rebuilds).
		if (ref.startsWith('node:') && state !== 'unchanged' && nodeVersion) {
			const variant = ref.split(':')[1].replace(/^[\d.]+-?/, '');
			const versionRef = `node:${nodeVersion}${variant ? `-${variant}` : ''}`;
			const versionDigest = inspect(versionRef).manifest.digest;
			console.log(
				`  ${versionRef} ${versionDigest === info.manifest.digest ? 'has the same digest' : 'has ANOTHER digest'}`,
			);
		}
	}
}
