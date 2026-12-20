---
name: update-dependency
description: Use when updating the dependencies of a pnpm project by hand - the npm dependencies alone, or together with pnpm, Node and the Docker images pinned by digest - or when the user invokes /update-dependency.
argument-hint: all | deps-only
allowed-tools: Bash
---

# Update dependencies

A manual dependency run for a pnpm project, in one of two modes:

- `all`: the npm dependencies, pnpm, Node and the Docker images pinned by digest.
- `deps-only`: the npm dependencies. pnpm, Node and the Docker images stay as they are.

Without an argument, ask which mode to run. Steps marked "`all` only" are skipped in `deps-only`.

The project must use pnpm (`pnpm-lock.yaml` in the repository root). If it uses another package manager, say so and stop.

**The project's policy wins.** Every target is stable, at least as old as pnpm's `minimumReleaseAge` together with the dependencies it needs, and outside every hold. Without a project setting, pnpm 11 and later default to 1440 minutes (1 day); the inventory prints which value applies. Never loosen `minimumReleaseAge`, `minimumReleaseAgeExclude`, `allowBuilds`, `onlyBuiltDependencies` or `overrides` to make an update pass.

**Scripts:** the helper scripts sit in the `scripts/` folder next to this file. Call them by that absolute path (written `<skill>/scripts/…` below) and run them from the repository root. They need `pnpm install` to have run once, because they load `semver` from the project.

**Shell:** if `pnpm` or `node` is missing in the shell, look for them in `~/.local/share/vite-plus/bin` and prefix the commands with that `PATH`. Commands like `diff` or `ls` may be aliased; use `command diff` and `command ls`.

## 0. Learn the project

Read before changing anything:

- `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md` and any docs they point to on dependencies, tooling and checks.
- `package.json`: the `scripts` (quality checks, code generation, build, test), `packageManager` or `devEngines`, `engines`.
- `pnpm-workspace.yaml`: workspace packages, catalogs, overrides, build permissions, and the comments that explain holds.
- How the project pins pnpm and Node: `packageManager`, `.node-version` or `.nvmrc`, Docker base images, CI files (`.github/workflows/*`), toolchains such as Vite+, Volta or mise.
- The git workflow: whether GitButler manages the repository (a `gitbutler/workspace` branch, or a `but` setup) and whether a commit or PR skill is available.

## 1. Branch

Create `chore/update-dependencies-YYYY-MM-DD` from the default branch (`gh repo view --json defaultBranchRef`).

- GitButler manages the repository: use the `gitbutler` skill and no git writes.
- Otherwise: use git.

The working tree may carry other branches and unrelated changes; change and commit only the files this run touches.

## 2. Inventory (read-only)

Run `node <skill>/scripts/inventory.mjs` and add `--all` in mode `all` (needs Docker with buildx). For every direct dependency of every workspace project with a newer stable release it prints:

- the locked version, which is the starting point
- the `latest` tag
- the newest release that is old enough, within the current major and on the next major line
- the younger releases with the time each matures (UTC)
- `DEPS TOO YOUNG` when a dependency range of a target has no mature version yet; `pnpm install` would then fail with `ERR_PNPM_NO_MATURE_MATCHING_VERSION`
- the packages it skipped, because they are locked to a prerelease

It ignores versions above `latest` (for example on a `next-*` tag). When `latest` is a prerelease, the newest stable release of the current major is the target. `pnpm outdated -r` is no substitute: it already filters by age and hides the young releases.

With `--all` it adds:

- **pnpm:** the release `latest` publishes, against `packageManager` or `devEngines.packageManager`.
- **Node:** the newest release of the major in `.node-version` or `.nvmrc`, with its age.
- **Docker images:** every digest pinned in a Dockerfile or compose file, against the current one, with the creation time and the version label. A Node digest can move without a new Node version (base-image rebuilds); take it only when the tag of the exact Node version has the same digest.

Then collect:

- **Holds, derived fresh on every run:**
  - Renovate (`renovate.json`, `.github/renovate.json`, `.renovaterc*`): disabled updates, `allowedVersions`, groups.
  - Dependabot (`.github/dependabot.yml`): `ignore` entries and groups.
  - Comments next to versions and overrides in `pnpm-workspace.yaml` and `package.json`.
  - Peer pins: for the project's own packages (its scopes, often listed in `minimumReleaseAgeExclude`), `pnpm view <pkg>@<version> peerDependencies dependencies`. A pinned peer holds back that package.
  - `@types/node` follows the Node major the project runs on.
- **Groups move together:** packages from one monorepo or release train (for example `vitest` with `@vitest/*`, `prisma` with `@prisma/*`, a toolchain and the exact versions it names in its `dependencies`), plus the groups of the Renovate or Dependabot config.
- **Open update PRs:** `gh pr list --state open --base <default-branch> --json number,title,author,headRefName`, then look for Renovate or Dependabot PRs and `chore(deps)` titles.
- **Breaking changes:** read the release notes between current and target for every major and every notable minor. Search the source, test, script and config folders for affected APIs.

### Checkpoint: stop and ask

Show one table: component | current → target | dist-tag | published (age) | group | status | breaking changes. The status is one of: update, held (reason), too young (mature from <UTC time>), prerelease only, or PR <number> open. Change nothing until the developer approves rows or strikes them.

## 3. Update the approved rows

1. If the project generates code, save that output for comparison: run its codegen scripts, then `node <skill>/scripts/generated.mjs save <path>…` with the output folders or files (usually gitignored). It prints the folder it saved to; keep it for step 5.
2. npm within the range: `pnpm update <pkg> …` with an explicit list, a group in one call. With catalogs it raises the catalog range in `pnpm-workspace.yaml` itself. Exact pins and approved majors: edit the version in the catalog or `package.json`, then `pnpm install`. Never use `--latest` or `!<pkg>`, and never edit `pnpm-lock.yaml` by hand.
3. pnpm (`all` only): update the pin the way the project manages pnpm (for example `pnpm self-update <version>`, Corepack, or a toolchain command such as `vp env pin pnpm@<version>`), then `pnpm install`. Keep every place that names the version in step (`packageManager`, CI, Dockerfile).
4. Node (`all` only): `.node-version` or `.nvmrc`, plus every Node base image and its digest, and CI files that name the version.
5. Docker images (`all` only): the new digests in the Dockerfiles and compose files.
6. If a tool's migration command rewrites the project's configuration (for example adds entries to `minimumReleaseAgeExclude`), revert what loosens the policy.

## 4. Re-check the overrides

After `pnpm install`, run `node <skill>/scripts/override-check.mjs` (add `--keep` to keep its work folder). It skips the `catalog:` guards. For every other override it removes the override in a scratch copy, resolves the lockfile again and prints the package's versions with and without it, plus the `pnpm audit` advisories that only appear without it.

- **Same resolution, or no new advisory:** drop the override and its comment. Record the evidence for the report.
- **Still needed:** keep the override and refresh its comment when the reason has changed.
- **New high or critical advisory without an upstream fix:** propose an override and ask first.

If the project uses its own vulnerability scanner, run it too.

## 5. Checks

1. If step 3.1 saved generated code: run the codegen scripts again, then `node <skill>/scripts/generated.mjs compare <saved-folder>`. Explain every difference, then `node <skill>/scripts/generated.mjs clean <saved-folder>`.
2. Run every check the project defines in `package.json` and its docs, for example format, lint, typecheck, test, dead-code search, audit and build. Use what the project names, not a fixed list.
3. If a snapshot test fails on output that clients see (an API schema, for example), ask before re-recording the snapshot.
4. Tests that need services (a database in Docker, cloud access): run them when the updated packages touch that area. If they fail on missing access, ask the developer to provide it; do not treat it as a code failure.
5. Delete any scan or report file a check leaves in the repository.

When something fails:

- **In-scope cause:** make the minimal code change.
- **Otherwise:** report the blocker.
- **`ERR_PNPM_NO_MATURE_MATCHING_VERSION`:** drop the package from the list and report the time it matures.
- **`ERR_PNPM_IGNORED_BUILDS`:** ask, because each build script needs an explicit allow or deny.

## 6. Commits

Commit with a commit skill if one is available, otherwise with git (or the `gitbutler` skill when GitButler manages the repository). Follow the project's commit convention (commitlint config, `CONTRIBUTING.md`, recent history). When commits bypass the Git hooks (GitButler runs none), check each message by hand, for example `pnpm exec commitlint < <message-file>`. Never commit generated changelogs or files the project builds in CI, and leave unrelated changes out.

1. `chore(deps): update dependencies` covers `package.json`, the catalog, the lockfile, the pnpm pin, dropped overrides and the compatibility changes.
2. `chore(deps): update Node to <version>`, only when the Node version changes; it takes the matching image digests too.
3. `chore(docker): update the image digests` covers digests without a version change.
4. `fix(deps): lift pins with high advisories` covers new or changed overrides for advisories.

Adapt the types to the project's convention and leave out a commit that would be empty.

## 7. Report, then stop

Report:

- every row, current → target
- what stays held or too young, with the time each matures
- the breaking changes handled and the code changed for them
- the overrides dropped or kept, with evidence
- the codegen differences
- the result of every check, and what stayed untested

Do not push and do not open a PR. After the developer's review, push with `--force-with-lease` (through `gitbutler` when it manages the repository) and open the PR with `gh pr create` against the default branch, filling the repository's PR template if it has one.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Taking `latest` as the target | Check dist-tags: `latest` can be a prerelease, and a newer version can sit on `next-*` |
| Checking only the package's own age | The inventory also checks the dependencies of every target (`DEPS TOO YOUNG`) |
| Assuming no age rule without a setting | pnpm 11+ defaults to 1 day; the inventory prints the value that applies |
| Keeping overrides "without evidence" | Run the override check; dead overrides go |
| Treating every major as a hold | Holds come from Renovate/Dependabot rules, comments and peer pins; other majors go to the table with their breaking changes |
| Running a fixed list of checks | Run the checks the project defines |
| Committing per package group | Use the commits above |
