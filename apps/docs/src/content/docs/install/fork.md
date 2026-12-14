---
title: Fork anlegen
description: Den Vereinsboten auf GitHub forken, mit dem Branch release als Standard.
---

Vercel und Cloudflare bauen den Vereinsboten aus einem Repository bei GitHub. Dein Verein bekommt dafür einen eigenen Fork von `mheob/vereinsbote`. Für Docker brauchst du keinen Fork.

## 1. Forken, mit allen Branches

1. Öffne <https://github.com/mheob/vereinsbote> und wähle **Fork**.
2. Wähle als Besitzer das Konto oder die Organisation deines Vereins.
3. **Wähle „Copy the `main` branch only“ ab.** Sonst kopiert GitHub nur `main`, und der Branch `release` fehlt.
4. Lege den Fork an.

## 2. Standard-Branch auf `release` stellen

Direkt danach, noch bevor du den Fork bei einer Plattform importierst:

1. Öffne im Fork **Settings**.
2. Unter **Default branch** wählst du über das Symbol zum Wechseln den Branch `release`, dann **Update**, und bestätigst die Warnung.

Dafür brauchst du Admin-Rechte am Fork. Cloudflares Workers Builds nimmt den Standard-Branch als Produktions-Branch, und `gh repo sync` gleicht ohne Angabe eines Branchs den Standard-Branch ab. In `release` liegt immer die neueste freigegebene Version; `main` enthält auch Änderungen, die noch nicht veröffentlicht sind, darunter Migrationen der Datenbank.

:::caution
Vercel richtet sich nicht nach dem Standard-Branch, sondern nimmt `main`, solange es ihn gibt. Die Anleitung für [Vercel](/install/vercel/) sagt, wie du das umstellst, bevor eine echte Datenbank im Spiel ist.
:::

## 3. Im Fork nichts ändern

Ändere im Fork keine Dateien. Alles, was deinen Verein betrifft, steht in den Umgebungsvariablen und in den Einstellungen der Plattform. So lässt sich der Fork bei jedem [Update](/install/updates/) ohne Konflikt abgleichen.

- Der Name des Workers `vereinsbote` und der Bucket `vereinsbote-media` aus `apps/web/wrangler.jsonc` gelten je Cloudflare-Konto. Sie stoßen nicht mit anderen Vereinen zusammen.
- GitHub Actions brauchst du im Fork nicht. Der Release-Workflow läuft ohnehin nur im Original (`if: github.repository == 'mheob/vereinsbote'`), und geplante Workflows sind in Forks öffentlicher Repositories von Haus aus abgeschaltet.

## Quellen

- [Fork a repository](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo) (GitHub Docs), gelesen am 2026-12-14
- [Changing the default branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-branches-in-your-repository/changing-the-default-branch) (GitHub Docs), gelesen am 2026-12-14
- [Disabling and enabling a workflow](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow) (GitHub Docs), gelesen am 2026-12-14
- [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) (Cloudflare Docs), gelesen am 2026-12-14
- [gh repo sync](https://cli.github.com/manual/gh_repo_sync) (GitHub CLI Manual), gelesen am 2026-12-14
