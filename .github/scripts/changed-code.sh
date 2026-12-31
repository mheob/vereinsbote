#!/usr/bin/env bash
# The step `filter` of the job `changes` in `.github/workflows/ci.yml`: writes `code=false` to
# `$GITHUB_OUTPUT` when everything between `BASE_SHA` and `HEAD_SHA` is documentation, else
# `code=true`. Documentation is Markdown at the root and in `docs/`, `.changeset/` and `.github/`;
# Markdown below `apps/` and `packages/` is content that the docs website and tests read. In doubt
# (no base, an unknown commit, no changed file) it is code. `scripts/changed-code.test.ts` runs it
# against throwaway repositories.
set -euo pipefail

code=true
# Three dots: only what the head changed since it left the base. Without rename detection a code
# file renamed to Markdown also appears under its old name.
if files="$(git diff --name-only --no-renames "${BASE_SHA}...${HEAD_SHA}")" && [[ -n "$files" ]]; then
  if ! grep -qvE '^([^/]+|(docs|\.changeset|\.github)/.+)\.md$' <<<"$files"; then
    code=false
  fi
fi

echo "code=$code"
echo "code=$code" >>"$GITHUB_OUTPUT"
