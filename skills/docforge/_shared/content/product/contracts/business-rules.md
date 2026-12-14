# `business-rules`

**Reader question** — "What's the exact rule here, and how do I know it's actually enforced?"

| Mode | Depth | Shape |
|---|---|---|
| Reference | deep-dive | entry-catalog |

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | One entry per rule: stable id, plain-language statement | per entry | a method, field, or branch name promoted into a rule with no proven condition |
| 2 | Trigger, outcome, exceptions, owning process | per entry | rules that share a code path but differ in trigger or outcome, merged into one entry |
| 3 | Source-enforced condition and executable verification, when one exists | per entry | precedence between conflicting rules left unstated |

## Keep out

| Not here | Lives in |
|---|---|
| A rule inferred only from a name | nowhere — prove the condition and effect |
| The process's ordered steps, duplicated | the canonical `flow` document |
| Test implementation, duplicated | the owning test suite, linked |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| Rule identity, statement, trigger, outcome, exceptions, enforcement evidence; the one place each rule is stated | `ba_process_flows` | the business framing that applies rules is owned there |
| — | the canonical `flow` document | the step applying a rule is owned there; that flow and its BA deep dive link here per rule |
| The chain from requirement to owning rule | `ba_requirements` | owned there; link, not rebuild here |
