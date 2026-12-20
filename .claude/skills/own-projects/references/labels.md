# Labels

Name `<Wort> <Emoji>` (Emoji hinter dem Wort), mit Farbe und englischer Beschreibung. Ausnahmen ohne Emoji: `good first issue` und `help wanted` (GitHub-Contribute-Seite). Aktuelle Liste eines Repos: `gh label list`.

Jedes Issue bekommt genau ein **Typ**-Label und, wenn es passt, ein **Planungs**- oder **Thema**-Label. Die Tabelle ist die Vorlage für alle fünf Repos, angelegt sind die Labels aber nur dort, wo sie schon gebraucht wurden (`security 🔒` fehlt zum Beispiel in `kurze-url`). **Area**-Labels gibt es nur, wo sie nützen (`config` hat welche, die anderen vier keine).

| Achse | Label | Farbe | Beschreibung |
| --- | --- | --- | --- |
| Typ | `bug 🐛` | `d73a4a` | Something isn't working |
| Typ | `enhancement ✨` | `a2eeef` | New feature or request |
| Typ | `documentation 📝` | `0075ca` | Improvements or additions to documentation |
| Typ | `refactoring ♻️` | `88bb7c` | Code or structure changes without changes to the result |
| Planung | `epic 🎯` | `5319e7` | Parent issue that groups the work of one stage or theme |
| Planung | `decision ⚖️` | `fbca04` | Open decision the owner has to make |
| Planung | `ops 🛠️` | `0e8a16` | Owner step outside the code (accounts, DNS, settings) |
| Thema | `accessibility ♿` | `f143ab` | Barrier affecting people with disabilities |
| Thema | `security 🔒` | `b60205` | Fixes a vulnerability or hardens security |
| Bot | `bot 🤖` | `ededed` | Opened or managed by a bot |
| Bot | `deps 📦` | `0366d6` | Dependency updates (the label Renovate sets) |
| Bot | `major ⚠️` | `ededed` | Major version update, Kodiak waits for a manual merge |

`refactoring ♻️` gibt es in `config`, `kurze-url` und `wegweiser`; in `vereinsbote` und `itsb-web` anlegen, wenn dort ein Refactoring-Issue ansteht. `gh label create "<Name>" --color <hex> --description "<Text>" --force` legt ein Label nach der Tabelle an oder gleicht ein vorhandenes an.

Die Bot-Labels setzt kein Mensch von Hand:

- **Renovate** setzt `deps 📦` und `bot 🤖`, bei Major-Updates zusätzlich `major ⚠️` (Preset `mheob/renovate-config:labels`).
- **Dependabot** macht nur Sicherheits-Updates. Seine Labels kommen aus `.github/dependabot.yml` des Repos (`labels: ["deps 📦", "bot 🤖"]`, `open-pull-requests-limit: 0`). Ohne diese Datei vergibt es `dependencies` und `javascript` (und `go`, `docker` …), die es hier nicht mehr gibt. Tauchen sie wieder auf, fehlt die Datei oder sie nennt ein Label falsch. Ein Label, das im Repo fehlt, überspringt Dependabot.
- Renovate legt ein fehlendes Label ohne Farbe und Beschreibung an. In einem neuen Repo `deps 📦` und `bot 🤖` vorher anlegen.
- Nie umbenennen oder löschen: `bot 🤖`, `deps 📦`, `major ⚠️`. Kodiak in `mheob/.github` blockt den Merge genau auf `major ⚠️` mit U+FE0F; Renovate und `dependabot.yml` nennen die Namen. Ebenso `good first issue` und `help wanted`.

Vor dem Umbenennen oder Löschen eines Labels prüfen: Issue-Templates in `mheob/.github`, Roadmap-View des Boards (Filter `label:"epic 🎯"`), die Regel zu Plänen in `SKILL.md` (nennt `ops 🛠️`, `decision ⚖️`), Renovate-Presets, `.kodiak.toml` und die `dependabot.yml` der Repos. Wer es zuletzt gesetzt hat, zeigt `gh pr list --label "<Name>" --json author`. Beim Löschen verliert jedes Issue und jeder PR das Label; vorher zählen (`gh issue list --label "<Name>" --state all`).

Neues Label nur, wenn keins passt und der Bedarf wiederkommt, nicht für ein einzelnes Issue:

1. Prüfen, dass keine Automation den Namen matcht (siehe oben).
2. Mit Emoji, Farbe und Beschreibung anlegen, in diese Tabelle aufnehmen.
3. In den anderen Repos mit gleichem Namen, gleicher Farbe und Beschreibung anlegen, falls es dort auch gehört.
4. In der Doku des Repos ergänzen, im selben PR wie die erste Nutzung.
