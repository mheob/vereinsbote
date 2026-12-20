# Board- und Status-Befehle

Gilt für den Status-Abschnitt in `SKILL.md`. Die IDs wurden am 2026-12-10 gegen GitHub geprüft.

```bash
# Issue-ID, Parent und Sub-Issue-Stand
gh api graphql -f query='query($r:String!,$n:Int!){repository(owner:"mheob",name:$r){issue(number:$n){id parent{id number repository{name}} subIssuesSummary{total completed}}}}' -f r=<repo> -F n=<issue-number>

# Issue-Status setzen (Backlog IS_kgAC, Todo IS_kgAD, In progress IS_kgAE, In review IS_kgAI,
# Done IS_kgAF, Not planned IS_kgAG, Duplicate IS_kgAH; bei Duplicate zusätzlich duplicateIssueId)
gh api graphql -f query='mutation($i:ID!,$s:ID!){setIssueStatus(input:{issueId:$i,statusId:$s}){issue{number state status{name}}}}' -f i=<issue-id> -f s=IS_kgAE

# Item-ID auf dem Board finden
gh project item-list 4 --owner mheob --limit 300 --format json \
  | jq -r '.items[] | select(.content.number == <issue-number> and (.repository | endswith("/<repo>"))) | .id'

# Board-Status setzen (Backlog: f4741bbf, Todo: f75ad846, In Progress: 47fc9ee4,
# In review: e238c627, Done: 98236657)
gh project item-edit --project-id PVT_kwHOADzIs84BuuRk --id <item-id> \
  --field-id PVTSSF_lAHOADzIs84BuuRkzhsxXiY --single-select-option-id 47fc9ee4

# Schlägt eine ID fehl, neu holen
gh project field-list 4 --owner mheob --format json
gh api graphql -f query='{repository(owner:"mheob",name:"<repo>"){planningStatuses(first:20){nodes{id name}}}}'
```
