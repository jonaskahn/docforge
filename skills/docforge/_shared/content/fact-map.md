# Fact ownership map

This file is the only fact-ownership table in the skill. Every fact class two
or more catalog document types could plausibly claim has exactly one row: one
**Owner** that writes the fact, one **Fallback** that writes it when the owner
is not selected, and the types that must link to it, not restate it. Each
contract's `## Keep out` and `## Owns / links` tables follow this map. When
they disagree, the map wins and the contract is the drift defect.

[`document-composition.md`](../references/document-composition.md) owns the
general policy (one owner per fact, link don't restate) and the class-level
rules for every document regardless of type. It links here; it keeps no table
of its own.

## Ownership

| Fact class | Owner | Fallback | Contested with | How the non-owner refers to it |
|---|---|---|---|---|
| The product's main capabilities, stated as outcomes | `product_overview` | `arch_high_level` | `root_readme`, `po_features`, `system_overview`, `arch_high_level` | `root_readme` keeps one pitch sentence and links; `po_features` carries per-feature rows only; `system_overview` and `arch_high_level` name a capability by link, never re-describe its outcome |
| What the product deliberately does not do (non-goals) | `product_overview` | `limitations` | `root_readme`, `architecture_constraints`, `limitations` | each links to the non-goals in `product_overview`; `limitations` registers only gaps users hit, `architecture_constraints` only imposed bounds |
| The shortest verified path to one first result (the quick-start command block) | `quickstart` | `setup_guide` | `root_readme`, `setup_guide` | `root_readme` carries no command block; `setup_guide` links to `quickstart` rather than offering a second shortcut |
| The one-time steps to reach a first verified run | `setup_guide` | `quickstart` | `configuration` | `configuration` is not a walkthrough; `setup_guide` sequences the settings a first run needs |
| The complete reader-question routing table | `docs_index` | `root_readme` | `root_readme` | `root_readme` links to `docs/README.md` once and keeps no routing table of its own; it carries the table only when the fact ledger makes it the fallback |
| That a feature exists and what it is for | `po_features` | `product_overview` | `flow` | `flow` does not restate feature value or status; `po_features` links back for mechanism |
| Ordered steps, branches, and technical failure modes of one flow | `flow` | `ba_process_flows` | `ba_process_flows`, `po_features`, `flows_index`, `system_overview` | `ba_process_flows` frames each flow in business vocabulary and links to it; `flows_index` lists link, title, and one line; `system_overview` names the flow and links |
| The business-recognizable narrative of the same work | `ba_process_flows` | `flow` | `flow` | `flow` does not restate the business narrative, only the technical steps |
| A business rule's statement, trigger, outcome, exceptions, and enforcement | `ba_business_rules` | `flow` | `flow`, `ba_process_flows`, `flows_index`, `ba_requirements` | each names the rule and links to its `ba_business_rules` entry; a flow's BA deep dive links per rule rather than restating it |
| The chain from an evidenced requirement or ticket to rule/flow, implementation, and verification | `ba_requirements` | `backlog_traceability` | `backlog_traceability` | `backlog_traceability` keeps only ticket identity, feature, and status, and links to the `ba_requirements` row for the chain |
| Each released version, its date, and its user-visible changes | `changelog` | `po_release_notes` | `po_release_notes` | `po_release_notes` frames a release's impact for users and links to its `changelog` entry; it never re-lists the changes |
| What the repository is built with | `tech_stack` | `arch_high_level` | `dependencies` | links to `tech_stack` for language/framework identity; states only what breaks operationally |
| A runtime library's declared version and role | `tech_stack` | `dependencies` | `dependencies` | `dependencies` uses the library name as its row key and links to `tech_stack`; it adds only criticality, licence, and failure behavior |
| What it depends on operationally and what breaks | `dependencies` | `tech_stack` | `tech_stack` | `tech_stack` omits failure framing and links to `dependencies` |
| A shortcut we could fix later | `tech_debt` | `limitations` | `limitations`, `architecture_constraints` | both link to `tech_debt` rather than restate the remediation direction |
| A bound imposed from outside, immovable | `architecture_constraints` | `arch_high_level` | `tech_debt`, `limitations` | neither describes an immovable external bound as a fixable shortcut |
| A deliberate or accepted user-visible gap | `limitations` | `product_overview` | `tech_debt`, `architecture_constraints` | both link to `limitations` for the user-visible framing |
| The bounded DFD, the STRIDE matrix, and the top-threat summary | `threat_model` | `threat_register` | `threat_register` | `threat_register` carries only the per-threat register and links back for the DFD and narrative analysis |
| Each threat's register row: score, disposition, control, owner, accepted-risk decision, and evidence | `threat_register` | `threat_model` | `threat_model` | `threat_model` names each threat by ID in its STRIDE cells and links to its register row; it does not restate the row |
| Data classification and handling rules | `data_handling` | `threat_model` | `threat_model` | `threat_model` links to `data_handling` classifications rather than restating them |
| The vulnerability disclosure workflow | `security_root` | `threat_model` | `threat_model` | `threat_model` links to `SECURITY.md` and never describes how to report |
| The operation surface: methods, request/response shapes | `api_reference` | `arch_high_level` | `api_errors`, `api_authentication`, `api_rate_limits` | each of the three is linked per operation, never inlined |
| The shared error envelope and per-code catalog | `api_errors` | `api_reference` | `api_reference` | `api_reference` links per endpoint rather than restating the envelope |
| Auth contract per operation | `api_authentication` | `api_reference` | `api_reference` | `api_reference` carries only the auth class as a column |
| Rate or quota limits per operation | `api_rate_limits` | `api_reference` | `api_reference` | `api_reference` carries only the limit class as a column |
| Every read setting: default, scope, sensitivity, validation | `configuration` | `setup_guide` | `infra_environments`, `setup_guide` | both link to `configuration` rather than re-listing settings |
| Per-environment values and promotion path | `infra_environments` | `configuration` | `configuration` | `configuration` owns the setting; `infra_environments` owns which environment sets it to what |
| A domain term's precise definition | `glossary` | `product_overview` | every document that names the term | every document links to the term's entry rather than defining it inline |
| A domain concept's meaning, invariants, lifecycle | `concept` | `glossary` | `arch_low_level` | `arch_low_level` references a concept by name, never redefines it |
| System context and container boundaries | `arch_high_level` | `system_overview` | `arch_low_level` | `arch_low_level` does not restate the high-level map |
| Component decomposition and intra-block runtime scenario | `arch_low_level` | `architecture_subsystem` | `arch_high_level` | `arch_high_level` keeps component detail out entirely |
| One significant subsystem's boundary, mechanisms, runtime behavior, failure/recovery, observability | `architecture_subsystem` | `arch_low_level` | `arch_low_level`, `arch_high_level` | the subsystem deep dive owns its internals; `arch_low_level` traces the cross-whitebox edge and links, never restates; `arch_high_level` names the block and routes to it |
| Which subsystem documents exist and one reader question each | `architecture_subsystems_index` | `arch_high_level` | `architecture_subsystem` | the index routes; each subsystem document owns its own content |
| Signals, correlation path, alert intent | `observability` | `runbook` | `runbook` | `runbook` links to `observability` rather than re-describing signals |
| Symptom-to-resolution diagnosis for an incident | `runbook` | `observability` | `observability` | `observability` does not walk a diagnosis path |
| Retry, backoff, and job-specific reliability guarantees | `worker_reliability` | `runbook` | `runbook` | a worker's own retry contract lives there, not duplicated per runbook |
| Component inventory | `web_components` | `web_styling` | `browser_support` | `browser_support` carries only the compatibility matrix and links back |
| Styling approach and tokens | `web_styling` | `web_components` | `browser_support` | `browser_support` carries only the compatibility matrix and links back |
| Per-browser or per-version compatibility matrix | `browser_support` | `web_components` | `web_components`, `web_styling` | neither carries a compatibility matrix of its own |

The table has no row cap. Admit a row when two or more named types could
each claim the fact class. A dispute that seems to need two owners for one
fact needs a sharper fact-class boundary, not a second owner. A
`Contested with` cell that names no id ("every document that names the term")
applies to every selected document.

## Fallback owner

The owner is not always selected: its tier may be higher than the run's, its
shape or audience may be absent, or the user may have narrowed the run to
other groups. When the owner is not selected, the row's **Fallback** writes
the fact instead: in one section of its own, at its own depth, following the
owner's contract for that fact, adding nothing else the owner would own.
Every other selected document links to the fallback's section and never
inlines the fact. When neither the owner nor the fallback is selected, the
fact is not documented in this run. No document inlines it, and no document
links to an unwritten owner.

A router (`answer_shape: router`) is never a fallback, because a router owns
no fact. A compact host is never named here either: a folded member keeps
owning its rows, and a link to it resolves to `<compact_target>#<section
anchor>`.

The fact ledger is the per-run resolution: which document writes each fact
class and which documents link to it. It is built before writing fans out
(see [`../workflows/writing.md`](../workflows/writing.md) "Fact ledger").

## Compact hosts

A compact host (`*_compact`) owns only its one-sentence introduction, the
routing links to unmerged siblings, and a dynamic group's candidate matrix.
Every fact a folded member owns stays that member's fact. The merged file
hosts it in the member's section and never restates it elsewhere in the
file.

## Agreement

`query_catalog --validate-fact-map` checks this table against the contracts
it describes. Every row names one known owner and one known, non-router
fallback that differs from the owner. Every id in `Contested with` carries a
`## Keep out` row whose `Lives in` cell names the `Owner`. A failing row is a
drift defect: fix whichever side is stale, the map or the contract.
