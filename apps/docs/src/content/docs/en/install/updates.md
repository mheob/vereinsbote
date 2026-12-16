---
title: Updates
description: Bring your Vereinsbote to the newest version, and what to do before a major update.
---

Every new version appears in the `release` branch of the original. An update pulls it into your fork; the platform then builds by itself, and the database migrations run during the deployment.

## Vercel and Cloudflare

Sync the `release` branch of your fork with the original, using the GitHub CLI:

```sh
gh repo sync <owner>/<fork> -b release
```

`<owner>/<fork>` is your fork, for example `my-club/vereinsbote`. The command only fast-forwards `release`. If someone changed something on `release` in the fork, it stops; then never use `--force`, but ask who changed what.

After that, Vercel or Cloudflare builds the new state of `release` and deploys it.

Without the GitHub CLI you can also do it on GitHub: open the start page of your fork, choose **Sync fork** and then **Update branch**. Because `release` is the default branch of your fork (see [Create the fork](/en/install/fork/)), the button syncs it with the `release` branch of the original, not with its `main`; unreleased code does not come along. This was checked in a test fork (see "Sources"). The fork needs its own `release` branch for this; it has one if you cleared "Copy the `main` branch only" when you forked.

If someone changed something on `release` in the fork, do not discard those changes without asking who made them.

## Docker

```sh
git checkout release
git pull
docker compose -f docker/compose.yml up -d --build
```

At startup, the server applies the new migrations before it answers requests.

## Upgrade notes

For each major version, this lists what you have to do before or after the update, for example set a new required variable. For 1.0.0 there is nothing to do: it is the first released version.

What changed in each version is listed in the [releases on GitHub](https://github.com/mheob/vereinsbote/releases).

## Sources

- [gh repo sync](https://cli.github.com/manual/gh_repo_sync) (GitHub CLI Manual), read on 2026-12-14
- [Syncing a fork](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/syncing-a-fork) (GitHub Docs), read on 2026-12-14
- Own check on 2026-12-16 in a test fork: "Sync fork" on the default branch pulled the same-named branch of the original, not its `main`
