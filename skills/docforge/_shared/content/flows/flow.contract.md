# `flow`

<!-- contract_revision: 3.1.0 -->

**Reader question** — "What happens, in order, when this trigger fires, and what am I guaranteed?"

| Mode | Depth | Shape |
|---|---|---|
| Explanation | deep-dive | ordered-narrative |

Sequence is the spine. The reader arrives mid-question and moves forward through what the system does, trigger to outcome.

## Must present

| # | Element | At | Done wrong |
|---|---|---|---|
| 0 | The per-flow analysis card is `ready`; consume its exact section order, modules, and diagram questions before writing | L0 | a previous flow or the scaffold decides this flow's shape |
| 1 | The guarantee, stated before any mechanism | L0 | mechanism explained before the guarantee is stated |
| 2 | Trigger and actors, split by what the initiator can see | L1 | actors listed flat, initiator visibility not distinguished |
| 3 | Ordered happy-path steps, each one hop with a `file:line` grounding | L1 | a subsystem paraphrase standing in for a step |
| 4 | Branches, each beside the step that creates it, with its condition and rejoin point | L2 | branches gathered in a section away from their triggering step |
| 5 | Failures, each assigned one of the evidenced categories (rejected decision, awaited event, timeout, interruption, cancellation) | L2 | a technical retry the caller never observes written up as a failure mode |
| 6 | Data in play, timing/limits, and the observability signal, each only where evidenced | L2 | an estimated timeout or invented signal in place of an honest omission |
| 7 | The boundary: what this flow hands off and which document owns it next; the force that shaped the flow when a decision record exists | L3 | the L0 guarantee restated as a closing summary; speculative rationale with no decision record and no visible constraint |
| 8 | The flow-index row still has `analysis_state: ready` when writing begins | L0 | prose starts from a legacy, incomplete, or still-adjudicating analysis card |

## Keep out

| Not here | Lives in |
|---|---|
| Hand-inferred flow inventory or discovery status | `flow-index` |
| A business rule's statement, trigger, outcome, exceptions, or enforcement | `ba_business_rules` — name the rule at the step that applies it and link |
| A step that crosses a system boundary named in `architecture-high-level` | the relevant architecture block |
| Implementation mechanism beyond a one-line gist, once promoted | the flow's `engineering.md` subfile |
| Requirement traceability | `ba_requirements` |
| The business-recognizable narrative of the same work | `ba_process_flows` |
| Feature value, status, or audience framing | `po_features` |
| Fixed section names copied from the scaffold or another flow | the per-flow `document_design.section_order` |

## Owns / links

| Owns | Links to | Because |
|---|---|---|
| Trigger, actors, ordered steps, branches, failures, outcome | its `flow-index` row in `docs/flows/README.md` | the index tracks discovery status, priority, confidence, never the steps |
| — (once promoted) | its own `business-analyst.md` and `engineering.md` subfiles | each subfile links back to this flow instead of restating its steps |
| — | `ba_business_rules` | name and link a rule at the step that applies it; its statement, exceptions, enforcement are owned there |
| — | `po_features` | the feature this flow implements is described there; link instead of restating its value or status |
