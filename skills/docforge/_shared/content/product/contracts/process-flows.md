# `process-flows`

**Reader question** — "In business terms, what happens when this process runs, and what if something goes wrong?"

| Mode | Depth | Shape |
|---|---|---|
| Explanation | deep-dive | entry-catalog |

One business-vocabulary framing per canonical flow. Each entry links to the flow document that owns the steps and keeps the business consequence of every outcome. The fact ledger may name this document the fallback for flow steps (no `flow` document selected in this run). Then each entry carries the ordered business steps itself, at this document's depth.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 1 | One entry per canonical flow: actor, trigger, and a link to its `flow` document | per entry | internal component names exposed with no reader value; an entry with no link while its flow document exists |
| 2 | What the process achieves, in business vocabulary, and the decision points a stakeholder recognises, each rule named and linked | per entry | the flow's ordered steps or a call chain restated in place of a link |
| 3 | Both successful and unsuccessful outcomes, keeping what is rejected, deferred, or escalated | per entry | an outcome's business consequence flattened into "handled" |

## Keep out

| Not here | Lives in |
|---|---|
| The flow's ordered steps, branches, and failure modes | the canonical `flow` document, linked per entry |
| A raw call chain | the canonical `flow` document |
| A business rule's full definition, restated | `ba_business_rules` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| The business framing: actor, trigger, business purpose, recognisable decisions, outcomes | the canonical `flow` document | the ordered steps are owned there; link, not paste |
| Formal logic of a referenced rule | `ba_business_rules` | the rule catalog owns definitions; only name the rule here |
