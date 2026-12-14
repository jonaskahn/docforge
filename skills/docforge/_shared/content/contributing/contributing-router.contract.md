# `contributing-router`

**Reader question** — "What do I need to do before my change is accepted?"

| Mode | Depth | Shape |
|---|---|---|
| Orientation | router | router |

A router hands the contributor to the document that owns each step. It never restates setup, testing, or convention detail its children own.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | The verified path from clone to an accepted change, as an ordered link list | L0 | a path that has not been run |
| 2 | Which checks are required before a change is accepted (build, tests, lint, review) | L1 | a check listed but not linked to where it is run |
| 3 | Links to the conventions and setup documents that own each step's detail | L1 | conventions or setup content restated here |
| 4 | Links to ownership: who reviews what, and the escalation path when a reviewer is unavailable | L2 | an invented reviewer or team not evidenced in the repository |
| 5 | Where to route a question no linked document answers | L3 | a contributor left with no next step |

## Keep out

| Not here | Lives in |
|---|---|
| The setup or testing procedure itself | `setup_guide`, `testing_guide` |
| Coding conventions | `conventions` |
| Named owners and their boundaries | `ownership` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| The ordered contribution path and which checks gate it | `setup_guide`, `testing_guide`, `conventions`, `ownership` | each linked document owns its step in full; this page only orders them |
