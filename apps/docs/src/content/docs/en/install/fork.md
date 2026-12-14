---
title: Create the fork
description: Fork Vereinsbote on GitHub, with the release branch as the default.
---

Vercel and Cloudflare build Vereinsbote from a repository on GitHub. Your club gets its own fork of `mheob/vereinsbote` for this. For Docker, you do not need a fork.

## 1. Fork, with all branches

1. Open <https://github.com/mheob/vereinsbote> and choose **Fork**.
2. As the owner, choose your club's account or organization.
3. **Clear "Copy the `main` branch only".** Otherwise GitHub copies only `main`, and the `release` branch is missing.
4. Create the fork.

## 2. Set the default branch to `release`

Right after that, before you import the fork into a platform:

1. In the fork, open **Settings**.
2. Under **Default branch**, use the switch icon to choose the `release` branch, then **Update**, and confirm the warning.

You need admin rights on the fork for this. Cloudflare's Workers Builds takes the default branch as the production branch, and `gh repo sync` syncs the default branch if you give no branch. `release` always holds the newest released version; `main` also contains changes that are not yet published, including database migrations.

:::caution
Vercel does not follow the default branch. It takes `main` as long as that exists. The guide for [Vercel](/en/install/vercel/) tells you how to change this before a real database is involved.
:::

## 3. Change nothing in the fork

Do not change any files in the fork. Everything that concerns your club lives in the environment variables and in the platform's settings. This way you can sync the fork at every [update](/en/install/updates/) without conflicts.

- The name of the worker `vereinsbote` and the bucket `vereinsbote-media` from `apps/web/wrangler.jsonc` apply per Cloudflare account. They do not clash with other clubs.
- You do not need GitHub Actions in the fork. The release workflow runs only in the original anyway (`if: github.repository == 'mheob/vereinsbote'`), and scheduled workflows are switched off by default in forks of public repositories.

## Sources

- [Fork a repository](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo) (GitHub Docs), read on 2026-12-14
- [Changing the default branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-branches-in-your-repository/changing-the-default-branch) (GitHub Docs), read on 2026-12-14
- [Disabling and enabling a workflow](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow) (GitHub Docs), read on 2026-12-14
- [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) (Cloudflare Docs), read on 2026-12-14
- [gh repo sync](https://cli.github.com/manual/gh_repo_sync) (GitHub CLI Manual), read on 2026-12-14
