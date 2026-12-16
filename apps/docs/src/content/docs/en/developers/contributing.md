---
title: Contributing
description: How to contribute to Vereinsbote – setup, checks, commits and pull requests.
---

Contributions are welcome: bug reports, translations, docs and code. The guide for contributors is in the repository, in English like every file for developers:

- [`CONTRIBUTING.md`](https://github.com/mheob/vereinsbote/blob/main/CONTRIBUTING.md): setup, workflow, tests, CI, commits, pull requests, releases, translations and accessibility.
- [`AGENTS.md`](https://github.com/mheob/vereinsbote/blob/main/AGENTS.md): the project's rules in brief, also for coding agents, with pointers to the areas under `docs/agents/`.
- [`SECURITY.md`](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md): report security vulnerabilities confidentially, never in a public issue.

## The workflow in brief

1. Find the issue for your work or open one, then a branch from `main`.
2. Set up the environment: Node 26, pnpm 12 and Vite+ (`vp`), plus Docker for PostgreSQL, Mailpit and the S3 storage. `pnpm install` also installs the Git hooks.
3. Write the failing test first, then the code. Test data is always invented (`example.org`).
4. `vp check` must report 0 errors and 0 warnings, and `vp test` must pass; pages and flows also run the end-to-end tests.
5. A change users notice gets a changeset (`pnpm changeset`). A change to behavior, settings or flows updates this website as well, in German and English.
6. Commit with `pnpm commit` following Conventional Commits and open a pull request with `Closes #<issue>`. Pull requests are squashed into one commit with their title and description.

## This website

The pages are in `apps/docs/src/content/docs/` (German) and `apps/docs/src/content/docs/en/` (English), under the same English slug. `vp run --filter docs dev` starts it locally at `http://localhost:4321`, and `vp run --filter web docs:check` checks the build with axe. At the bottom of every page, "Edit page" leads to the file on GitHub.
