# `root-readme`

**Reader question** — "What is this repository, and where is its documentation?"

| Mode | Depth | Shape |
|---|---|---|
| Orientation | orientation | answer-first |

A pitch and a pointer: one sentence on what this delivers and for whom, then one link into the documentation index. A document the index routes to owns every other fact a newcomer wants.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | What this repository delivers and who it's for, in one pitch sentence a prospective reader can act on | L0 | a feature list with no stated audience |
| 2 | One link to the documentation index, `docs/README.md` (the routing table itself only when the fact ledger makes this file its fallback) | L1 | a second routing table, or links that bypass the index |
| 3 | The licence, linked to the licence file, when one exists | L3 | a licence named with no licence file in the repository |

## Keep out

| Not here | Lives in |
|---|---|
| The product's capabilities, listed or described | `product_overview` |
| Non-goals and boundaries | `product_overview` |
| A quick-start command block | `quickstart` |
| Full setup procedure (environment choices, prerequisites, recovery) | `setup_guide` |
| Deep architecture | `arch_high_level` |
| The complete reader-question routing table | `docs_index` |
| An unverified status, owner, support channel, command, or link | nowhere — omit unknown operational metadata instead of presenting a placeholder as fact |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| The one-sentence pitch: what this delivers and for whom | `docs_index` | the documentation index owns routing to every reader question, including capabilities, quick start, and setup |
