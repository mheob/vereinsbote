#!/usr/bin/env bash
# The step `target` of the job `release-branch` in `.github/workflows/release.yml`: finds the
# newest release tag `web@<version>` and decides whether the branch `release` needs nothing, is
# created, or is fast-forwarded. It writes `sha` and `create` to `$GITHUB_OUTPUT` when there is
# something to move, and it refuses a `release` that is no ancestor of the tag; fix that by hand,
# never by force. `scripts/release-branch.test.ts` runs it against throwaway repositories.
set -euo pipefail

tag="$(git tag --list 'web@*' --sort=-version:refname | head -n 1)"
if [[ -z "$tag" ]]; then
  echo "No release yet, nothing to do."
  exit 0
fi
sha="$(git rev-list -n 1 "$tag")"
current="$(git rev-parse -q --verify refs/remotes/origin/release || true)"
if [[ "$current" == "$sha" ]]; then
  echo "The branch release is up to date ($tag)."
  exit 0
fi
if [[ -n "$current" ]] && ! git merge-base --is-ancestor "$current" "$sha"; then
  if git merge-base --is-ancestor "$sha" "$current"; then
    echo "::error::The branch release is ahead of $tag, the newest release tag: it was moved by hand, or the tag points at an older commit. Fix it by hand, never by force, then run this workflow again."
  else
    echo "::error::The branch release has diverged from $tag: it was moved by hand. Move it back to a release tag by hand, never by force, then run this workflow again."
  fi
  exit 1
fi
if [[ -z "$current" ]]; then create=true; else create=false; fi
echo "Moving release -> $tag ($sha)."
{
  echo "sha=$sha"
  echo "create=$create"
} >> "$GITHUB_OUTPUT"
