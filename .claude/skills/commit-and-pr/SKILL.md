---
name: commit-and-pr
description: Commit the current changes, push the branch and open a pull request for the Vereinsbote repository. Use when asked to commit, push or open a PR.
---

# Commit and pull request

Follow `AGENTS.md` ("Commits") and `CONTRIBUTING.md`. Never skip the Git hooks.

## 1. Before committing

- `vp check` reports 0 errors and 0 warnings, and `vp test` passes.
- A user-facing change has a changeset (`pnpm changeset`; `pnpm changeset --empty` without a user-facing effect). Never edit `apps/web/package.json`'s `version` or `apps/web/CHANGELOG.md`.
- Docs, `README.md`, `AGENTS.md`, `CONTRIBUTING.md` and the docs website (both languages) are updated where the change needs it.

## 2. Pick the tool

- If `but` is installed (`command -v but`) or `.git/gitbutler` exists, commit and push with the `but` CLI. Do not mix it with `git add` or `git commit`.
- Otherwise use plain `git`.
- In a cloud session, develop on the branch the session names (for example `claude/...`) and push only there.

## 3. Commit

- Conventional Commits per `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, starting lowercase, no period, header at most 72 characters. Example: `feat(areas): rename an area`.
- One logical change per commit. Add the attribution lines your session instructions ask for.

## 4. Push

- Plain Git: `git push -u origin <branch>`; retry network errors up to 4 times with backoff.
- GitButler: `but push`.
- The `pre-push` hook runs `changeset status` and `pnpm run cve` (needs `api.osv.dev`). If the host is blocked, tell the user; do not work around it with `CI=1` unless they agree.

## 5. Pull request

- Pull requests are squash-merged with the PR title and description as the commit message. The title follows the commit rules above.
- Put `Closes #123` in the description. Keep any attribution lines your session instructions require at the top of the body.
- Open it with `gh api` (REST only in cloud sessions), then report the link.
