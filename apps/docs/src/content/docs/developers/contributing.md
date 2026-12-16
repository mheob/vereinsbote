---
title: Mitwirken
description: Wie du zum Vereinsboten beiträgst – Einrichtung, Prüfungen, Commits und Pull Requests.
---

Beiträge sind willkommen: Fehlerberichte, Übersetzungen, Doku und Code. Die Anleitung für Mitwirkende steht im Repository und ist englisch, wie alle Dateien für Entwickler:

- [`CONTRIBUTING.md`](https://github.com/mheob/vereinsbote/blob/main/CONTRIBUTING.md): Einrichtung, Arbeitsablauf, Tests, CI, Commits, Pull Requests, Releases, Übersetzungen und Barrierefreiheit.
- [`AGENTS.md`](https://github.com/mheob/vereinsbote/blob/main/AGENTS.md): die Regeln des Projekts in Kürze, auch für Coding-Agents, mit Verweisen auf die Bereiche unter `docs/agents/`.
- [`SECURITY.md`](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md): Sicherheitslücken meldest du vertraulich, nie in einem öffentlichen Issue.

## Der Ablauf in Kürze

1. Such das Issue zu deiner Arbeit oder leg eins an, dann einen Branch von `main`.
2. Richte die Umgebung ein: Node 26, pnpm 12 und Vite+ (`vp`), dazu Docker für PostgreSQL, Mailpit und den S3-Speicher. `pnpm install` installiert auch die Git-Hooks.
3. Schreib zuerst den Test, der scheitert, dann den Code. Testdaten sind immer erfunden (`example.org`).
4. `vp check` muss 0 Fehler und 0 Warnungen melden, `vp test` muss bestehen; für Seiten und Abläufe laufen auch die End-to-End-Tests.
5. Eine Änderung, die Benutzer merken, bekommt einen Changeset (`pnpm changeset`). Eine Änderung an Verhalten, Einstellungen oder Abläufen ändert diese Website mit, auf Deutsch und Englisch.
6. Committe mit `pnpm commit` nach Conventional Commits und öffne einen Pull Request mit `Closes #<Issue>`. Pull Requests werden mit ihrem Titel und ihrer Beschreibung zu einem Commit zusammengefasst.

## Diese Website

Die Seiten liegen unter `apps/docs/src/content/docs/` (Deutsch) und `apps/docs/src/content/docs/en/` (Englisch), mit demselben englischen Slug. `vp run --filter docs dev` startet sie lokal unter `http://localhost:4321`, `vp run --filter web docs:check` prüft den Build mit axe. Unten auf jeder Seite führt „Seite bearbeiten“ zur Datei auf GitHub.
