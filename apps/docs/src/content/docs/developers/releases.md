---
title: Release-Ablauf
description: Wie eine neue Version des Vereinsboten entsteht – Changesets, Release-PR, Freigabe, Tag und der Branch release.
---

Nur die App (`apps/web`, Paket `web`) hat eine Version. Sie folgt Semantic Versioning: `patch` für eine Korrektur, `minor` für eine neue Funktion, `major` für eine Änderung, die beim Update etwas von den Vereinen verlangt. Die erste freigegebene Version ist 1.0.0.

## Von der Änderung zur Version

1. **Changeset:** Ein Pull Request mit einer Änderung, die Benutzer merken, bringt eine Datei in `.changeset/` mit, die die Stufe und den Text fürs Änderungsprotokoll nennt (`pnpm changeset`).
2. **Release-PR:** Nach jedem Merge nach `main`, der `apps/`, `packages/`, `.changeset/` oder `pnpm-lock.yaml` ändert, öffnet oder aktualisiert der Workflow „Release“ den Pull Request „chore(release): version packages“. Er hebt die Version in `apps/web/package.json` und schreibt `apps/web/CHANGELOG.md`. Beides ändert niemand von Hand.
3. **Screenshots:** Vor der Freigabe entstehen die Bilder des [Handbuchs](/handbook/sign-in/) neu (`vp run --filter web screenshots` mit laufenden Entwicklungsdiensten). Geänderte Bilder kommen mit einem eigenen Pull Request, damit das Handbuch die Version zeigt, die erscheint.
4. **Freigabe:** Den Release-PR öffnet die GitHub-App `mheob-helper`. Er braucht die Freigabe des Codeowners; diese Freigabe ist der bewusste Schritt zur neuen Version. Danach führt Kodiak ihn zusammen.
5. **Tag und Release:** Der nächste Lauf des Workflows legt den Tag `web@<version>` an und erstellt das [Release auf GitHub](https://github.com/mheob/vereinsbote/releases) mit dem Eintrag aus dem Änderungsprotokoll.
6. **Branch `release`:** Gleich danach schiebt der Job `release-branch` den Branch `release` per Fast-Forward auf den neuen Tag, nie mit Gewalt. Niemand pusht selbst auf `release`.

## Was die Vereine davon merken

Vereine deployen ihren Fork aus dem Branch `release`. Er trägt nur veröffentlichte Versionen. Ein Update gleicht ihn mit dem Original ab, wie unter [Updates](/install/updates/) beschrieben; die Migrationen der Datenbank laufen beim Deployment. Was ein Major-Update verlangt, steht dort unter „Upgrade-Hinweise“, und eine neue Major-Version bringt dort ihren Abschnitt mit.

Diese Website zeigt ab 1.0.0 den Stand von `release`, vorher den von `main`. Eine Änderung an der Doku ist also mit der nächsten Version zu sehen.

Die Einzelheiten zu Workflow, App-Token und Regelsatz für `release` stehen in der [`CONTRIBUTING.md`](https://github.com/mheob/vereinsbote/blob/main/CONTRIBUTING.md#releases) und in [`docs/agents/supply-chain-releases.md`](https://github.com/mheob/vereinsbote/blob/main/docs/agents/supply-chain-releases.md).
