---
title: Releases
description: How a new version of Vereinsbote comes about – changesets, the release pull request, the approval, the tag and the branch release.
---

Only the app (`apps/web`, package `web`) has a version. It follows Semantic Versioning: `patch` for a fix, `minor` for a new feature, `major` for a change that asks something of the clubs when they update. The first released version is 1.0.0.

## From a change to a version

1. **Changeset:** a pull request with a change users notice brings a file in `.changeset/` that names the bump and the text for the changelog (`pnpm changeset`).
2. **Release pull request:** after every merge to `main` that changes `apps/`, `packages/`, `.changeset/` or `pnpm-lock.yaml`, the "Release" workflow opens or updates the pull request "chore(release): version packages". It raises the version in `apps/web/package.json` and writes `apps/web/CHANGELOG.md`. Nobody edits either by hand.
3. **Screenshots:** before the approval, the images of the [handbook](/en/handbook/sign-in/) are taken again (`vp run --filter web screenshots` with the dev services running). Changed images come in a pull request of their own, so the handbook shows the version that is released.
4. **Approval:** the GitHub App `mheob-helper` opens the release pull request. It needs the code owner's approval; that approval is the deliberate step to a new version. Kodiak merges it after that.
5. **Tag and release:** the workflow's next run creates the tag `web@<version>` and the [release on GitHub](https://github.com/mheob/vereinsbote/releases) with the changelog entry.
6. **Branch `release`:** right after that, the job `release-branch` fast-forwards the branch `release` to the new tag, never by force. Nobody pushes to `release` by hand.

## What the clubs notice

Clubs deploy their fork from the branch `release`. It holds only released versions. An update syncs it with the original, as described under [Updates](/en/install/updates/); the database migrations run on deploy. What a major update asks for is listed there under "Upgrade notes", and a new major version adds its section there.

From 1.0.0 on, this website shows the state of `release`, before that the state of `main`. A change to the docs is therefore visible with the next version.

The details of the workflow, the app token and the ruleset for `release` are in the [`CONTRIBUTING.md`](https://github.com/mheob/vereinsbote/blob/main/CONTRIBUTING.md#releases) and in [`docs/agents/supply-chain-releases.md`](https://github.com/mheob/vereinsbote/blob/main/docs/agents/supply-chain-releases.md).
