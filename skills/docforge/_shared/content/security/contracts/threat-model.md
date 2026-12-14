# `threat-model`

**Reader question** — "What can go wrong in this system, and what actually stops it?"

| Mode | Depth | Shape |
|---|---|---|
| Explanation | deep-dive | answer-first |

The bounded DFD is the L1 map: assets, trust zones, external entities, processes, data stores, flows. Name it before analyzing any threat against it.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | A bounded DFD naming assets, trust zones, and every element type | L1 | a trust boundary drawn around a process node instead of a zone or crossing |
| 2 | A full element-by-STRIDE matrix, every applicable cell `N/A`, `examined-none-found`, or a threat ID | L2 | a cell silently left blank |
| 3 | Each concrete threat named by ID in its STRIDE cell and linked to its `threat_register` row, which owns its disposition, control, and owner | L2 | a threat's disposition or control restated here beside its register row |
| 4 | When the fact ledger makes this document the register's fallback (no `threat_register` is selected): each threat's single disposition (mitigate, eliminate, transfer, accept) tied to a testable control, and each accepted risk's decision link, rationale, review condition, and evidenced owner | L2 | a threat with more than one disposition; an exposure called "mitigated" with no decision behind it |
| 5 | Residual uncertainty and a top-threat summary | L3 | likelihood, owner, or control effectiveness inferred instead of evidenced |

## Keep out

| Not here | Lives in |
|---|---|
| Disclosure workflow (how to report a vulnerability) | `security_root` |
| Credentials | nowhere |
| Guessed scores or owners | nowhere — state unscored/unowned instead |
| Unremediated vulnerability detail | nowhere — not safe to publish |
| Scores, exhaustive interactions, and each threat's disposition, control, and owner | `threat_register` |
| Data classification and handling rules, restated | `data_handling` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| The bounded DFD, the STRIDE matrix, and the top-threat summary | `threat_register` | each threat's score, disposition, control, and owner are owned there; link by threat ID, never restate in this narrative |
| — | `data_handling` | data classifications are owned there; link, not restate |
| — | `security_root` | disclosure workflow is owned there; kept out of this document |
