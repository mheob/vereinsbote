// Saves generated files (codegen output, usually gitignored) before an update
// and later compares the regenerated files with the saved copy.
//
// Usage: node generated.mjs save <path>... [--repo <dir>]   -> prints the saved folder
//        node generated.mjs compare <saved-folder> [--keep]
//        node generated.mjs clean <saved-folder>
//
// <path> is a file or folder relative to the repository. `compare` deletes the
// saved folder when nothing changed; with changes it keeps it, so each diff can
// be read with the printed `git diff --no-index` command; `clean` deletes it.
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const [mode, ...rest] = process.argv.slice(2);
const option = (name) => {
	const index = rest.indexOf(name);
	return index === -1 ? undefined : rest.splice(index, 2)[1];
};
const keep = rest.includes('--keep');
const positional = () => rest.filter((arg) => !arg.startsWith('--'));

/** Every file below `path` (or `path` itself), relative to `base`. */
function filesBelow(path, base) {
	if (!existsSync(path)) return [];
	if (!statSync(path).isDirectory()) return [relative(base, path)];
	return readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
		filesBelow(join(path, entry.name), base),
	);
}

if (mode === 'save') {
	const repo = resolve(option('--repo') ?? process.cwd());
	const paths = positional();
	if (paths.length === 0) {
		console.log('Name at least one generated file or folder.');
		process.exit(1);
	}
	const target = mkdtempSync(join(tmpdir(), 'generated-'));
	for (const path of paths)
		if (existsSync(join(repo, path)))
			cpSync(join(repo, path), join(target, 'files', path), { recursive: true });
	writeFileSync(join(target, 'manifest.json'), JSON.stringify({ repo, paths }, null, 2));
	console.log(target);
} else if (mode === 'compare' && positional()[0]) {
	const saved = resolve(positional()[0]);
	const { repo, paths } = JSON.parse(readFileSync(join(saved, 'manifest.json'), 'utf8'));
	const savedRoot = join(saved, 'files');
	const before = new Set(paths.flatMap((path) => filesBelow(join(savedRoot, path), savedRoot)));
	const after = new Set(paths.flatMap((path) => filesBelow(join(repo, path), repo)));
	const changes = [];
	for (const file of new Set([...before, ...after])) {
		if (!before.has(file)) changes.push(`added    ${file}`);
		else if (!after.has(file)) changes.push(`removed  ${file}`);
		else if (!readFileSync(join(savedRoot, file)).equals(readFileSync(join(repo, file))))
			changes.push(`changed  ${file}`);
	}
	if (changes.length === 0) {
		console.log(`identical (${after.size} files)`);
		if (!keep) rmSync(saved, { recursive: true, force: true });
	} else {
		console.log(changes.sort().join('\n'));
		console.log(
			`\nShow one file's changes with: git diff --no-index ${savedRoot}/<file> ${repo}/<file>`,
		);
		console.log(`Delete the saved copy afterwards with: node generated.mjs clean ${saved}`);
	}
} else if (mode === 'clean' && positional()[0]) {
	const saved = resolve(positional()[0]);
	if (!existsSync(join(saved, 'manifest.json'))) {
		console.log(`${saved} is not a folder saved by this script.`);
		process.exit(1);
	}
	rmSync(saved, { recursive: true, force: true });
	console.log(`deleted ${saved}`);
} else {
	console.log(
		'Usage: node generated.mjs save <path>... [--repo <dir>] | compare <saved-folder> [--keep] | clean <saved-folder>',
	);
	process.exitCode = 1;
}
