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

Ohne GitHub CLI geht es auch auf GitHub: Öffne die Startseite deines Forks, wähle **Sync fork** und dann **Update branch**. Da `release` der Standard-Branch deines Forks ist (siehe [Fork anlegen](/install/fork/)), gleicht der Knopf ihn mit dem Branch `release` des Originals ab, nicht mit dessen `main`; unveröffentlichter Code kommt dabei nicht mit. Das ist an einem Test-Fork geprüft (siehe „Quellen“). Der Fork braucht dafür einen eigenen Branch `release`; den hat er, wenn du beim Forken „Copy the `main` branch only“ abgewählt hast.

Hat jemand im Fork etwas an `release` geändert, verwirf diese Änderungen nicht, ohne zu fragen, wer sie gemacht hat.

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
- Eigene Prüfung am 2026-12-16 in einem Test-Fork: „Sync fork“ auf dem Standard-Branch holte den gleichnamigen Branch des Originals, nicht dessen `main`
