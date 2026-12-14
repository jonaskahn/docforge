# `backlog-traceability`

**Reader question** — "Which ticket produced this feature, and what's its current status?"

| Mode | Depth | Shape |
|---|---|---|
| Reference | reference | coverage-matrix |

This dynamic document exists only when discovery finds ticket evidence. Full coverage: every evidenced item has a row. Omit the document entirely instead of leaving an empty seed table.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | Per evidenced item: immutable ticket identifier, feature, status, and a link to the `ba_requirements` row that carries its chain to flow and verification | the table | a guessed mapping inferred from a commit message; the requirement chain rebuilt here |
| 2 | Tracker wording preserved, with a source link where permitted | the table | invented backlog status |

## Keep out

| Not here | Lives in |
|---|---|
| A guessed ticket mapping | nowhere — omit the row, not guess |
| An empty seed table | nowhere — omit the whole document when evidence disappears |
| Flow-level verification detail | the relevant `flow` document |
| The requirement → rule/flow → implementation → verification chain | `ba_requirements` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| Ticket → feature → status mappings | `po_features` | the feature a ticket maps to is owned there |
| — | `ba_requirements` | the chain from a requirement or ticket to flow, implementation, and verification is owned there |
| Flow-level verification evidence | the relevant `flow` document | owned there; link, not duplicate per ticket |
