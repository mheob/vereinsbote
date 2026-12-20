---
name: own-projects
description: Issues, Labels und Status in den Repos config, wegweiser, vereinsbote, itsb-web und kurze-url (Owner mheob). Verwenden, wenn ein Issue angelegt oder bearbeitet wird, ein Label gewählt, angelegt oder umbenannt wird, die Arbeit an einem Ticket beginnt, ein PR dafür geöffnet oder gemergt wird, oder das GitHub-Board „Own Projects“ gepflegt wird. Hält den Board-Status und den Issue-Status des Tickets und seines Parent-Issues synchron.
---

# Own Projects

Gilt für `mheob/config`, `mheob/wegweiser`, `mheob/vereinsbote`, `mheob/itsb-web` und `mheob/kurze-url`. Die Repo-Docs gehen vor, wenn sie etwas anderes sagen.

Mehr Stoff in zwei Dateien, nur bei Bedarf lesen:

- `references/board-commands.md`: `gh`-Befehle und IDs, um Status zu setzen.
- `references/labels.md`: Label-Vorlage, Bot-Labels, Regeln zum Anlegen, Umbenennen und Löschen.

## Issues

- Jeder PR braucht ein Issue, das vorher existiert. Gibt es keins, erst anlegen; bei Unsicherheit den Maintainer fragen.
- Ein Brainstorming, eine Design-Spec oder ein Plan, der eine sinnvolle Arbeitseinheit ergibt, bekommt ungefragt ein Issue.
- Wo es Pläne gibt (zum Beispiel in `wegweiser`): ein Issue und ein PR pro Plan. Die Aufgaben des Plans stehen als Checkliste im Issue, nie als eigene Issues. Wird ein Plan geteilt (etwa 6 in 6a und 6b), bekommt jeder Teil ein eigenes Issue und einen eigenen PR. Owner-Schritte und blockierende Entscheidungen sind eigene Issues (Labels `ops 🛠️`, `decision ⚖️`).
- Ein PR, der einen Plan anlegt oder ändert (auch zusammen mit einer Design-Spec), geht als Draft auf. Sonst mergt Kodiak ihn, sobald die Checks grün sind, und der Maintainer hat ihn nie gelesen. `commit-and-pr` ausdrücklich mit Draft aufrufen. Erst nach der Freigabe durch den Maintainer `gh pr ready <n>`. Issue- und Board-Status stehen schon ab dem Draft auf `In review`.
- Issues auf Englisch, mit passenden Labels (siehe `references/labels.md`).
- Den PR selbst erstellt der Skill `commit-and-pr`. Im PR-Body steht pro Issue eine Zeile `Closes #N`, nicht nur in den Commits: Kodiak squasht mit PR-Titel und PR-Body, die einzelnen Commit-Nachrichten fallen weg. Ein bloßes „(#N)“ schließt nichts.

## Status

Ein Ticket hat zwei Status, die zusammen gepflegt werden: den **Issue-Status** (in der Kopfzeile des Issues) und den **Board-Status** in „Own Projects“ (https://github.com/users/mheob/projects/4). Beide ohne Rückfrage setzen, in derselben Runde, in der das Ereignis eintritt. Befehle und IDs stehen in `references/board-commands.md`.

| Ereignis                      | Issue-Status | Board-Status |
| ----------------------------- | ------------ | ------------ |
| Issue angelegt                | Backlog      | Backlog      |
| Als Nächstes geplant          | Todo         | Todo         |
| Arbeit beginnt                | In progress  | In Progress  |
| PR geöffnet                   | In review    | In review    |
| PR gemergt, Issue geschlossen | Done         | Done         |

- `Done`, `Not planned` und `Duplicate` schließen das Issue. Sie ersetzen die GitHub-Labels `duplicate`, `invalid` und `wontfix`, die es nicht mehr gibt. Das Schließen durch einen PR mit `Closes #N` setzt beide Status in der Regel selbst; nach dem Merge prüfen und von Hand setzen, falls nicht.
- Nach dem Merge außerdem prüfen, dass der Squash-Commit auf `origin/main` liegt und der Branch gelöscht ist (remote und lokal).
- **Parent-Issue (Epic)**: Es folgt seinen Sub-Issues. Startet das erste Sub-Issue, geht das Parent auf `In progress` / `In Progress`, sofern es noch nicht dort ist. Sind alle Sub-Issues geschlossen (`subIssuesSummary.total == completed`), geht das Parent auf `Done` und wird damit geschlossen. Das gilt rekursiv, falls das Parent selbst ein Sub-Issue ist.
- Ein Epic bekommt Start- und Fälligkeitsdatum, ein Owner-Schritt oder eine Decision ein Fälligkeitsdatum (für die Roadmap-Ansicht).
- Ein neues Issue landet automatisch auf dem Board, aber mit Verzögerung. Fehlt es nach ein paar Sekunden noch: `gh project item-add 4 --owner mheob --url <issue-url>`. Steht es dort auf `Todo`, obwohl es noch nicht geplant ist, auf `Backlog` setzen (der Workflow „Item added to project“ setzt es nur dann selbst, wenn er in den Projekt-Einstellungen darauf eingestellt ist). Dasselbe gilt für `In review`: Setzt der Workflow „Pull request linked to issue“ es nicht selbst, von Hand setzen.
- Das Board hat dieselben Status wie der Issue-Status, nur ohne `Not planned` und `Duplicate`. Es schreibt `In Progress` mit großem P, der Issue-Status `In progress`; nicht umbenennen, gespeicherte Ansichten könnten auf den Namen zeigen. Die älteren offenen Items stehen noch auf `Todo`, obwohl sie `Backlog` meinen; nicht von selbst verschieben.
