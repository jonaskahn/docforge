# `folder-index`

**Reader question** — "Which document in this section answers my question?"

Aliased with: `docs-index`, `ba-index`, `po-index`, `portfolio-index`, `portfolio-decisions-index` (same content contract).

| Mode | Depth | Shape |
|---|---|---|
| Orientation | orientation | router |

A router is one intro sentence and one table: every selected, materialized child, each with one line naming the reader question it answers. It carries no fact a child owns. It lists each child once.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | One sentence: what this section holds and who reads it; a nested index also links its parent here | L0 | a second paragraph; repository purpose or a child's content restated |
| 2 | One table of every selected, materialized child, one line each naming its reader question, most-orienting first | L1 | alphabetical order; a title restated as a purpose; same children listed twice |
| 3 | For a folded child, the merged anchor (`<compact_target>#<slug or section anchor>`), never the unmaterialized standard path | L1 | linking `product/overview.md` when compact wrote `product.md#overview` |
| 4 | An honest empty state in place of the table when no child is evidenced | L1 | a placeholder row naming a document that does not exist |

## Keep out

| Not here | Lives in |
|---|---|
| An at-a-glance or mental-model section, a "Start here" reading path, a scope section, or any section beyond sentence and table | nowhere — the table is the route |
| Commands, flow steps, rules, configuration, ADR rationale, failure analysis | the child that owns each |
| A link to an unselected or unwritten child | nowhere — omit until it is written |
| An illustration of its own | the child that needs it |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| One intro sentence and the child table, one line per child | every selected, materialized child | children own their facts; this file owns only the route |
| Nothing else | its parent index, if nested | keeps router chain traceable from repository root down |
