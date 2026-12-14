---
title: Updates
description: Deinen Vereinsboten auf die neueste Version bringen, und was vor einem Major-Update zu tun ist.
---

Jede neue Version erscheint im Branch `release` des Originals. Ein Update holt sie in deinen Fork; die Plattform baut danach von selbst, und die Migrationen der Datenbank laufen beim Deployment.

## Vercel und Cloudflare

Gleiche den Branch `release` deines Forks mit dem Original ab, mit der GitHub CLI:

```sh
gh repo sync <besitzer>/<fork> -b release
```

`<besitzer>/<fork>` ist dein Fork, etwa `mein-verein/vereinsbote`. Der Befehl spult `release` nur vor (Fast-Forward). Hat jemand im Fork etwas an `release` geändert, bricht er ab; nimm dann nie `--force`, sondern frag nach, wer was geändert hat.

Danach baut Vercel oder Cloudflare den neuen Stand von `release` und liefert ihn aus.

:::note
Auf der Startseite des Forks bietet GitHub auch den Knopf „Sync fork“. GitHubs Doku sagt nicht, ob er `release` mit dem `release` des Originals abgleicht oder mit dessen `main`. Bis das geprüft ist, nimm den Befehl oben.
:::

## Docker

```sh
git checkout release
git pull
docker compose -f docker/compose.yml up -d --build
```

Beim Start spielt der Server die neuen Migrationen ein, bevor er Anfragen beantwortet.

## Upgrade-Hinweise

Hier steht je Major-Version, was du vor oder nach dem Update tun musst, etwa eine neue Pflicht-Variable setzen. Für 1.0.0 gibt es nichts zu tun: Es ist die erste freigegebene Version.

Was sich in jeder Version geändert hat, steht in den [Releases auf GitHub](https://github.com/mheob/vereinsbote/releases).

## Quellen

- [gh repo sync](https://cli.github.com/manual/gh_repo_sync) (GitHub CLI Manual), gelesen am 2026-12-14
- [Syncing a fork](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/syncing-a-fork) (GitHub Docs), gelesen am 2026-12-14
