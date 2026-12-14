# Product writing craft

Writing craft for `product` group documents. Routes:

- `accessibility` → [Accessibility](#accessibility-writing-craft)
- `api_versioning` → [Api-versioning](#api-versioning-writing-craft)
- `backlog_traceability` → [Backlog-traceability](#backlog-traceability-writing-craft)
- `ba_business_rules` → [Business-rules](#business-rules-writing-craft)
- `content_model` → [Content-model](#content-model-writing-craft)
- `po_features` → [Feature-catalog](#feature-catalog-writing-craft)
- `localization` → [Localization](#localization-writing-craft)
- `migration` → [Migration](#migration-writing-craft)
- `ba_process_flows` → [Process-flows](#process-flows-writing-craft)
- `product_overview` → [Product-overview](#product-overview-writing-craft)
- `quickstart` → [Quickstart](#quickstart-writing-craft)
- `po_release_notes` → [Release-notes](#release-notes-writing-craft)
- `ba_requirements` → [Requirements-traceability](#requirements-traceability-writing-craft)
- `po_metrics` → [Success-metrics](#success-metrics-writing-craft)

## Voice and linking craft

[`voice.md`](../../references/voice.md) owns voice for this group: plain,
outcome-first; a non-specialist finishes the first paragraph. Name what a
linked document owns before the link ("capability detail is owned per feature
there," never "see `feature-catalog`"). Each contract's `## Owns / links`
table, not this section, says what each side of a link owns and why it is
linked, not restated.

## Accessibility writing craft

For each supported interaction, state implemented semantic or resource
behavior and its fallback or degraded experience. Treat targets and
verification results as evidence-backed claims with dates. List unverified
areas as limits. Link unresolved gaps to their feature or limitation owner.

State the WCAG conformance level actually targeted (A, AA, or AAA) and for
which success criteria area (perceivable, operable, understandable, robust).
State the verification method per area: automated scan, manual audit, or
assistive-technology testing. Name which; they catch different defects.

Close with known gaps, stated as plainly as the covered areas. Say whether the
document is complete or unaudited; never leave a nontrivial UI with no gaps
section. Never claim a compliance certification the repository hasn't
evidenced.

## Illustration

- **Form:** a Markdown table for the conformance checklist; prose for
  verification method and known gaps.
- **Renders:** the checklist table — area × target level × verification result
  — plus the verification method and gaps as prose.
- **Trigger:** never — the checklist is enumerable and the rest is prose, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Api-versioning writing craft

For every public deprecation, link the evidenced migration path or state
that none is published. Ground compatibility and removal claims in current
public contracts and history. Never promise an unverified future version or
date.

State the versioning scheme first, in one actionable sentence: what changes
without a version bump (additive fields, new optional parameters) and what
forces one (removed fields, changed types, changed error semantics). Name how
a caller pins a version (header, path segment, or account default) before
describing what changes between versions.

Give every deprecation the same three facts, in this order: the version it was
deprecated in, the version (or date) it will stop working, and the replacement
to migrate to. State "not yet scheduled" plainly; never omit the removal date.
Order deprecations by how soon they bite, not alphabetically. Link
operation-level detail to `api-reference`; do not repeat request/response
shapes here. This document owns the compatibility promise, not the surface.

## Illustration

- **Form:** a compact Markdown table for the version/date/status facts; prose
  for the versioning scheme and the compatibility promise itself.
- **Renders:** one row per deprecation — deprecated in, stops working,
  replacement.
- **Trigger:** never — the promise is prose, the facts are a table, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Backlog-traceability writing craft

This dynamic document exists only when discovery finds ticket or connected
tracker evidence. For each evidenced item, map the immutable ticket identifier
to its feature and its released or current status. Link to the
requirements-traceability row that carries the chain to flow, implementation,
and verification. That chain is owned there and never rebuilt here. When the
fact ledger makes this document its fallback, carry the chain in this row
instead. Preserve the tracker wording and link to the source when permitted,
so a reader can tell repository evidence from external planning state.

Do not create a seed table, guess mappings from commit messages, or invent
backlog status. When ticket evidence disappears or is insufficient, omit the
document; do not leave an empty artifact.

## Illustration

- **Form:** a Markdown traceability table.
- **Renders:** one row per evidenced item — ticket identifier → feature →
  status, plus a link to its traceability chain.
- **Trigger:** never — no diagram is needed.

## Business-rules writing craft

Make every rule independently reviewable. Give it a stable identifier and
plain-language statement. Then state its trigger, outcome, exceptions, owning
process, source-enforced condition, and executable verification when one
exists. Separate rules that share a code path when their triggers or outcomes
differ. Surface precedence when rules conflict or one overrides another.

Do not promote a method, field, or branch name into a rule without proving its
condition and effect. Link to the process and tests; do not duplicate their
ordered steps or test implementation.

## Illustration

- **Form:** a repeatable rule block or Markdown table.
- **Renders:** one entry per rule — stable id, plain-language statement,
  trigger, outcome, exceptions, enforcement evidence.
- **Trigger:** never — this is a rule lookup, not a diagram.

## Content-model writing craft

Derive every field, transition, validation, visibility boundary, and
authority from schema, route, publishing configuration, or access evidence.
Record unsupported transitions as gaps. Link data representation to its
reference owner.

Write one section per content type: its fields (name, type,
required/optional), its lifecycle states (draft, review, published, archived —
whatever the system implements), and the validation at each transition. State
the publishing boundary plainly: what makes content visible to an end reader,
and what stays staged.

State ownership per content type — who can create, edit, or publish it — as a
fact, not editorial guidance. Keep editorial strategy (tone, voice, content
calendar) out entirely. Repository evidence does not support it; it belongs,
if anywhere, outside this document set.

## Illustration

- **Form:** a Markdown table per content type; prose for lifecycle and the
  publishing boundary.
- **Renders:** each type's fields — name, type, required/optional — and, as
  prose, the transitions and what makes content visible.
- **Trigger:** never — field tables plus lifecycle prose carry the model, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Feature-catalog writing craft

Describe each externally reachable capability through the outcome it
enables, its intended audience, availability or delivery state, material
constraints, and links to its owning flow. Treat "shipped" as a claim that
requires both a reachable behavior and release or deployment evidence.
Distinguish implemented, enabled, preview, and planned only when evidence
supports the distinction.

Do not make this a module inventory. Do not infer product intent from names
alone. Link to the product overview for shared positioning and to the flow for
behavior; do not duplicate either.

## Illustration

- **Form:** a Markdown feature table ordered by reader value or journey.
- **Renders:** one row per capability — outcome, audience, availability,
  constraints, owning flow.
- **Trigger:** never — a feature table, explicitly not an implementation
  diagram.

## Localization writing craft

For every locale or fallback behavior, state the resource-inventory source
and how coverage was verified. Add known limits for unsupported content,
partial coverage, formatting, or fallback behavior. File presence alone does
not prove support.

Write one row per supported locale: coverage (fully translated, partial,
machine-translated — name which), and the fallback behavior when a string or
locale isn't available. State the resource format (the file type and where
translated strings live), so a contributor knows where to add a locale. Never
claim a locale is "supported" if it's only partially translated; state the
actual coverage.

## Illustration

- **Form:** a Markdown supported-locale table.
- **Renders:** one row per locale — coverage and fallback behavior — the
  table is the whole document.
- **Trigger:** never — the table is the whole document, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Migration writing craft

Create a migration guide only for an evidenced source-to-target transition,
with breaking changes grounded in public-surface comparison and history.
Distinguish verified mechanical steps from manual or unresolved work. Link
rollback only where an evidenced recovery path exists.

State source and target versions in the opening line. Then list breaking
changes in the order a reader must apply them, not internal changelog
sequence. For each breaking change, give the exact before/after and, where
mechanical, the search-and-replace or codemod that handles it.

End with a verification step that proves the migration succeeded, and a
rollback path if one exists; state plainly if it doesn't. Keep the full
version-support matrix out; that's `compatibility`. This document is the path
between two specific versions.

## Illustration

- **Form:** ordered prose steps with code fences — exact before/after pairs
  and, where mechanical, the search-and-replace or codemod.
- **Renders:** the ordered breaking-change list from source to target
  version, with the closing verification step.
- **Trigger:** a diagram only when the step order cannot be read as prose —
  this is a how-to, not a compatibility matrix, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Process-flows writing craft

Write one business-vocabulary framing per canonical flow: the actor and
trigger, what the process achieves in words a stakeholder recognises, the
decisions they would recognise (each rule named and linked to the rule
catalog), and both successful and unsuccessful outcomes with their business
consequence — what is rejected, deferred, or escalated. Link each entry to its
canonical flow document. The ordered steps, branches, and failure modes live
there and are never restated here. When the fact ledger makes this document
the fallback for flow steps (no flow document is selected in this run), write
the ordered business steps in the entry instead, at this document's depth.

Do not paste call chains. Do not expose internal component names without
reader value. Do not restate a business rule's full definition here. A flow
title or branch name is a lead; confirm actors and outcomes against source and
flow evidence.

## Illustration

- **Form:** prose business framing; a Mermaid `flowchart` only when the
  business decision path cannot be read in prose.
- **Renders:** actor, trigger, recognisable decisions, and both successful and
  unsuccessful outcomes — never the flow document's step sequence.
- **Trigger:** only when the business decision path cannot be read in prose,
  per [`../../references/illustration.md`](../../references/illustration.md).

## Product-overview writing craft

State users, problems, capabilities, and non-goals only where source,
manifest, or linked owning documentation supports them. Expose unresolved
scope as a limit. Link behavior to its flow or feature-catalog owner, not to
implementation detail.

Shape the page like a compressed PR/FAQ (Amazon's "Working Backwards" frame),
not a feature list: a press-release-style opening, then FAQ-depth answers.
Keep this order:

1. Who the product is for and the problem it changes, stated as a job the reader hires the
   product to do (Jobs-to-be-Done phrasing: "when X happens, this lets you Y") rather than a
   persona bio.
2. The main capabilities as outcomes the reader gets, not modules the team built.
3. Boundaries and explicit non-goals, stated as plainly as the capabilities.
4. Links out: flows for behavior depth, capability and reference material for detail.

Avoid implementation vocabulary unless it is part of the product's contract
with its users. Keep the page short enough to orient in one read. A claim that
needs a table or diagram belongs in the linked document, not here.

## Illustration

- **Form:** prose, with a Markdown table only for enumerable facts.
- **Renders:** the compressed PR/FAQ shape itself — users, capabilities,
  boundaries, links out.
- **Trigger:** rarely — this orientation page normally uses prose; a claim
  needing a diagram belongs in the linked document, not here (see the body
  prose above), per
  [`../../references/illustration.md`](../../references/illustration.md).

## Quickstart writing craft

Derive prerequisites and commands from manifests and the reachable entry
path. Verify the stated first result where possible. When verification cannot
run, state the blocker; do not present a plausible command or output as
verified. Link full setup and troubleshooting to their owners.

This is the smallest useful slice of `setup-guide`'s how-to discipline
(Diataxis): the shortest verified path to one first useful result, not a
second copy of full setup. State prerequisites in one line, then one command
block, then the expected output. A reader deciding whether the project is
worth a deeper look should reach that result in under a minute of reading.

Do not duplicate `setup-guide`'s configuration, troubleshooting, or
alternate-path content; link to it for anything beyond the first result. End
with one or two "what next" links (`setup-guide` for full install,
`product-overview` for what this does). Never end on a command with no stated
outcome.

## Illustration

- **Form:** commands and prose only.
- **Renders:** prerequisites in one line, one command block, the expected
  output.
- **Trigger:** never — no diagram at this depth, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Release-notes writing craft

Write one entry per release that frames its impact for users: which
features changed, whether a user must act, and which versions or clients are
affected. Link the entry to its changelog entry, which owns the version, the
date, and the list of user-visible changes. Never re-list those changes here.
Link the owner document when a reader needs more than the framing (a migration
guide, a feature's catalog row).

Include only released impact; do not claim a commit is delivered without
release evidence.

## Illustration

- **Form:** prose entries grouped by consistent categories.
- **Renders:** the framing itself — affected features, required action, and
  affected versions, each entry linked to its changelog entry.
- **Trigger:** never — a release lookup; no illustration.

## Requirements-traceability writing craft

Keep the chain inspectable from evidenced requirement to owning rule or
flow, implementation area, verification, and current status. Keep stakeholder
wording and identifiers when supplied. Label whether each link is direct
source, test, history, or external evidence. Explain an incomplete chain as a
gap, not as proof that the requirement is satisfied.

Do not invent ticket identifiers, stakeholder intent, acceptance criteria, or
delivery status. Where an external requirement is known to exist but its
wording or identifier is unavailable, use a typed external token once and name
the evidence needed to resolve it.

## Illustration

- **Form:** a Markdown traceability table.
- **Renders:** one row per evidenced requirement → rule/flow → implementation
  → verification → status.
- **Trigger:** never — no diagram is needed.

## Success-metrics writing craft

For each outcome, separate the desired change from the measurable signal,
its instrumentation source and coverage, interpretation, cadence, and
accountable owner. State data quality or attribution limits that change how
the measure reads. A recorded event proves collection exists, not that a
target, baseline, or product outcome has been achieved.

Never infer targets, owners, thresholds, or business intent from telemetry.
Use the typed external target token, or state that no target is documented.
Link implementation detail to the owning analytics or configuration source.

## Illustration

- **Form:** a Markdown measure table; reserve diagrams for an evidenced
  collection pipeline that cannot be understood from the fields.
- **Renders:** one row per measure — signal, instrumentation source, coverage,
  interpretation.
- **Trigger:** only when an evidenced collection pipeline cannot be understood
  from the fields.
