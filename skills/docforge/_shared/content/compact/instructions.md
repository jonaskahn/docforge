# Compact writing craft

Writing craft for compact-layout documents. Routes:

- `architecture_compact` → [Writing `docs/architecture.md`](#writing-docsarchitecturemd)
- `ba_compact` → [Writing `docs/business-analyst.md`](#writing-docsbusiness-analystmd)
- `concepts_compact` → [Writing `docs/concepts.md`](#writing-docsconceptsmd)
- `contributing_compact` → [Writing `docs/contributing.md`](#writing-docscontributingmd)
- `decisions_compact` → [Writing `docs/decisions.md`](#writing-docsdecisionsmd)
- `engineering_compact` → [Writing `docs/engineering.md`](#writing-docsengineeringmd)
- `flows_compact` → [Writing `docs/flows.md`](#writing-docsflowsmd)
- `operations_compact` → [Writing `docs/operations.md`](#writing-docsoperationsmd)
- `po_compact` → [Writing `docs/product-owner.md`](#writing-docsproduct-ownermd)
- `product_compact` → [Writing `docs/product.md`](#writing-docsproductmd)
- `reference_compact` → [Writing `docs/reference.md`](#writing-docsreferencemd)
- `security_compact` → [Writing `docs/security.md`](#writing-docssecuritymd)

## Voice and linking craft

Each merged file keeps its members' own group voice ([`voice.md`](../../references/voice.md)) section by section. A compact file has no voice of its own; it hosts documents, not rewrites. When a section links a sibling, name what that sibling owns before the link ("the machine-readable matrix this table projects," never "see `flow-index.json`"). Each contract's `## Owns / links` table, not this section, says what each section owns and why the rest is linked, not restated.

## Shared rules

- **Open with one sentence.** Under the H1 and `_Last reviewed_`, one
  introductory sentence says which questions this file answers and for whom.
  There is no `## At a glance` or mental-model section and no reading path:
  the folded sections own every fact.
- Ground each section from the repository evidence cited in provenance — one
  provenance `sections[]` entry per `##` heading.
- **Condense, never drop.** A folded section carries **every field** of its
  member contract, collapsing each repeated block to **one line per instance**.
  It never nests below `##`. Fields do not change between layouts; only their
  line count does. A folded flow that loses its failure categories, or a
  folded concept that loses its invariants, is summarized, not condensed —
  a defect, not a layout.
- The architecture exemplar demonstrates ordinary condensation. Flows are
  excluded from exemplar-shaped writing: their v3 analysis card supplies an
  evidence-specific order and module set.
- **Condensing does not reorder.** Each folded section keeps its member's level
  order per
  [`../../references/progressive-disclosure.md`](../../references/progressive-disclosure.md):
  the guarantee or governing statement first, then the shape, then per-item
  detail, then the boundary.
- **Route to any spilled sibling.** A group that reached `COMPACT_SECTION_CAP`
  keeps its overflow at its own standard paths with no `README.md` above them.
  If this file does not link them, nothing does. In `## Scope and boundaries`,
  link every selected, materialized document in this section's folder that is
  not one of this file's `compact_members`. Routing links are not sections:
  they do not violate the rule above. `scaffold_docs --audit` fails the
  document when one is missing. Sections below name the folder where it is not
  "this section's folder".
- **Profile-driven sections follow the core** — applies to `docs/architecture.md`,
  `docs/contributing.md`, `docs/engineering.md`, `docs/operations.md`,
  `docs/product.md`, `docs/reference.md`, `docs/security.md`. Every document
  this project's confirmed profiles and audiences select for this section
  folds in here too, as its own `##` after the members listed above, in
  `compact_order`. Write each from its own member contract, at its own depth:
  a folded profile document is that document hosted in a shared file, not a
  summary. The manifest's `compact_members` is the authority on which ones
  this project has.

## Writing `docs/architecture.md`

The compact architecture file. Write one `##` section per member the
manifest selected, in this reading order. Ground each section in the evidence
its member contract requires. The first section exists at every tier; the
rest exist only when the project is compact **and** Diligence or higher.

1. `## High-level architecture` — `architecture-high-level` (structure,
   boundaries, integration surfaces).
2. `## Component design` — `architecture-low-level`, carrying every field of
   that contract at one line per instance: the layout fence, one line per
   selected whitebox with the dependency direction it permits, one line per
   material component (responsibility, public contract, what it talks to, its
   invariant, its failure boundary), the evidenced quality or change scenario,
   and one intra-block runtime scenario with its error path. Do not repeat the
   high-level map. Go one level deeper only where the decomposition changes a
   reader's judgment.
3. `## Subsystem deep dives` — one `##` section per selected subsystem the
   manifest recorded in `compact_members` (up to six), each carrying every
   field of the `architecture-subsystem` contract at one line per repeated
   instance: parent block, responsibility and non-responsibilities, boundary,
   component map, invariant, failure boundary, one runtime scenario with its
   error path, observability, and where it lives. Do not re-decompose a block
   the high-level section already names. Go one level deeper only where the
   decomposition changes a reader's judgment. Subsystem candidates beyond the
   six-section cap stay rows in the file's candidate matrix and route to their
   standard-layout paths.
4. `## Constraints` — `constraints` (hard bounds with source and design
   implication; deliberate non-goals). Keep temporary shortcuts and
   user-visible limitations out; other documents own them.
5. `## Dependencies` — `dependencies-inventory` (direct
   dependencies/integrations, purpose, criticality, failure behavior).
6. `## Technical debt` — `tech-debt-register` (shortcut, consequence,
   evidence, remediation direction). Keep hard constraints out; they belong
   in `## Constraints` above.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** prose sections; each member's own form (e.g. a Mermaid
  `flowchart` for high-level relationships) only when the folded section
  needs it.
- **Renders:** the structure, boundaries, constraints, dependencies, and
  debt each section covers, at compact depth.
- **Trigger:** only when a member section's relationships cannot be read as
  prose — orientation depth caps a diagram at five elements, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/business-analyst.md`

The compact business-analyst file. It replaces
`docs/product/business-analyst/README.md` and its three children.

Write one `##` section per member the manifest selected, in `compact_order`.
Ground each section in the evidence its member contract requires:

1. `## Process flows` — `process-flows` (actor, trigger, business purpose,
   recognisable decisions, outcomes, and a link to each owning flow, which
   keeps the steps; the steps appear here only when no flow is selected).
2. `## Business rules` — `business-rules` (stable rule id, plain-language
   statement, trigger, outcome, exceptions, enforcement evidence).
3. `## Requirements traceability` — `requirements-traceability` (requirement
   evidence, owning rule/flow, implementation, test, status).

Write in business language throughout. A reader who does not read code must
follow every section. Where code enforces a rule, cite the evidence; do not
reproduce the call chain.

State a rule once, in `## Business rules`, and link to it from the process
flow that applies it. Do not restate a rule inside a flow step.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Spilled siblings live in `docs/product/business-analyst/`.

## Illustration

- **Form:** prose in business language; a Markdown table for the rule
  register and traceability rows.
- **Renders:** per flow — actor, trigger, business steps, decisions,
  outcomes; one rule per row; one requirement per row.
- **Trigger:** a flowchart only when a business decision path cannot be read
  as steps; never for rules or traceability — those are tables, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/concepts.md`

The compact concepts file. It replaces both
`docs/architecture/concepts/README.md` and the per-concept
`docs/architecture/concepts/{slug}.md` files of a standard tree.

Write the sections in this order:

1. `## Concept register` — every discovered concept: its name, where it is
   defined in the repository, and which documents depend on it. Give each row
   with a section below an anchor link to it. Mark every other row
   `register only`.
2. One `##` section per concept the manifest recorded in `compact_members`, in
   `compact_order`. Write each from the `concept` contract, with every field
   at one line per repeated instance, in the contract's level order: what it
   models, the block it belongs to, its lifecycle, then its invariants,
   relationships, and failure boundary, then where it lives.

**The register is the vocabulary; the sections are the budget.** The manifest
carries at most six concept sections
(`query_catalog.COMPACT_DYNAMIC_CAP`). A register-only concept is still named
and located in the code. Never explain it as though its lifecycle and
invariants had been analyzed.

A concept belongs here only when the repository defines it. A term that needs
one sentence is a glossary entry in `docs/reference.md`, not a section here.

Spilled siblings live in `docs/architecture/concepts/`.

## Illustration

- **Form:** a Markdown table for the concept register; prose sections for
  budgeted concepts.
- **Renders:** register rows — name, definition location, dependent
  documents — with anchor links to each section.
- **Trigger:** never — the register is the vocabulary, the sections are the
  budget, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/contributing.md`

The compact contributing file. Exists only at Diligence or higher
(contributing content has no Spine members). Write one `##` section per member
the manifest selected, in this reading order. Ground each section in the
evidence its member contract requires. The introductory sentence links the
root `CONTRIBUTING.md`, which owns the verified contribution path and required
checks and is never folded in here:

1. `## Ownership` — `ownership` (owned areas, responsibility boundaries,
   escalation tokens). Never invent people or teams the repository does not
   evidence.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** prose, with a Markdown table for the ownership rows.
- **Renders:** the ownership table — area, responsibility boundary,
  escalation token.
- **Trigger:** never — orientation prose plus the table, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/decisions.md`

The compact decisions file. It replaces both
`docs/architecture/decisions/README.md` and the per-decision
`docs/architecture/decisions/{slug}.md` files of a standard tree.

Write the sections in this order:

1. `## Decision register` — every decision the repository evidences:
   identifier, title, status, date, and superseding record where one exists.
   Give each row with a section below an anchor link to it. Mark every other
   row `register only`.
2. One `##` section per decision the manifest recorded in `compact_members`,
   in `compact_order`. Write each from the `adr` contract at its normal depth:
   a folded decision is a decision record hosted in a shared file, not a
   summary.

**The register is the record; the sections are the budget.** The manifest
carries at most six decision sections
(`query_catalog.COMPACT_DYNAMIC_CAP`). A decision that stays a register row is
still named, dated, and status-tracked. Never write it up as though its
context and alternatives had been analyzed. Never drop a row to make room for
a section. Never add a section the manifest does not list.

Decision evidence is commit history, migration files, configuration changes,
and code structure; see
[`../../references/decision-records.md`](../../references/decision-records.md).

Spilled siblings live in `docs/architecture/decisions/`.

## Illustration

- **Form:** a Markdown table for the decision register; prose sections for
  budgeted decisions.
- **Renders:** register rows — identifier, title, status, date, superseding
  record — with anchor links to each section.
- **Trigger:** never — the register is the record, the sections are the
  budget.

## Writing `docs/engineering.md`

The compact engineering file. Write one `##` section per member the manifest
selected, in this reading order. Ground each section in the evidence its
member contract requires. The first three sections exist at every tier; the
rest exist only when the project is compact **and** Diligence or higher.
`## Conventions` also exists only when a conventions source was found (as for
the standard `conventions` document).

1. `## Setup` — `setup-guide` (getting a working checkout).
2. `## Testing` — `testing-guide` (how to run and extend the test suite).
3. `## Conventions` — `conventions` (evidenced style, structure, error
   handling, testing, and review conventions). Order dimensions by how often
   a contributor collides with them. Drop any dimension the repository
   doesn't evidence.
4. `## Release` — `release-guide` (prerequisites, versioning, build,
   verification, publication, rollback).

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** prose and command blocks per section; each member's own form
  only when the folded section needs it.
- **Renders:** setup path, test commands, evidenced conventions, release
  procedure — each at its member's depth.
- **Trigger:** a member's diagram form only when the folded section needs
  it — compact sections keep prose and commands by default, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/flows.md`

The compact flows file. It replaces both `docs/flows/README.md` and the
per-flow `docs/flows/{slug}.md` files of a standard tree.

Write the sections in this order:

1. `## Flow candidate matrix` — the complete matrix from
   `.docforge/flow-index.json`: every candidate, its normalized entry
   reference, area, confidence, reach, priority, and status. Give each row
   with a section below an anchor link to it (`[Checkout](#checkout)`). Mark
   every other row `matrix only` in its status column.
2. One `##` section per selected flow, merged deterministically from an
   independent summary payload. Read its ready v3 card. Condense the exact
   `document_design.section_order`, selected modules, diagram questions,
   terminal outcomes, recovery/residual state, and gaps. A folded flow is its
   evidence-specific deep dive condensed into a shared file, not a generic
   happy-path summary.

**The matrix is the coverage statement; the sections are the budget.** The
manifest carries at most six flow sections
(`query_catalog.COMPACT_DYNAMIC_CAP`). Deferred candidates stay matrix rows.
Never write them up as though they had been analyzed. Never drop a candidate
from the matrix to make room for a section. Never add a section the manifest
does not list. `manage_manifest add --type flow` decides which flows fold, and
it refuses past the budget.

Spilled siblings live in `docs/flows/`.

## Illustration

- **Form:** the complete candidate matrix as a Markdown table; each flow uses
  only the forms named in its `document_design.diagrams`.
- **Renders:** matrix rows with anchor links; each folded flow at full
  deep-dive depth.
- **Trigger:** a diagram appears only when its card records a distinct reader
  question for that form; there is no default sequence diagram.

## Writing `docs/operations.md`

The compact operations file. Exists only at Diligence or higher (operations
content has no Spine members). Write one `##` section per member the manifest
selected, in this reading order. Ground each section in the evidence its
member contract requires:

1. `## Deployment` — `deployment` (environments, artifact path, rollout,
   rollback, verification). Keep incident procedures out.
2. `## Observability` — `observability` (signals, ownership, correlation,
   alert intent, blind spots). Keep provider marketing out.
3. `## Runbook index` — the complete runbook register: every discovered
   runbook, what it recovers, and its trigger. Give each row with a section
   below an anchor link. Mark every other row `register only`.
4. One `##` section per runbook the manifest recorded in `compact_members`,
   written from the `runbook` contract at its normal depth. The manifest
   carries at most six (`query_catalog.COMPACT_DYNAMIC_CAP`). A runbook that
   stays a register row is named and evidenced, never written up as though
   its procedure had been verified.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** prose and command blocks for deployment; a signal table for
  observability; a Markdown register table for the runbook index;
  per-runbook sections follow the `runbook` contract's flowchart-when-
  branched rule.
- **Renders:** the artifact path and verification per environment; signal →
  source → alert intent; one register row per discovered runbook.
- **Trigger:** a flowchart only in a runbook section whose diagnosis has
  material branches — otherwise prose, commands, and tables, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/product-owner.md`

The compact product-owner file. It replaces
`docs/product/product-owner/README.md` and its children.

Write one `##` section per member the manifest selected, in `compact_order`.
Ground each section in the evidence its member contract requires:

1. `## Feature catalog` — `feature-catalog` (user outcome, audience,
   availability, owning flow). Describe outcomes, not the implementation
   inventory behind them.
2. `## Success metrics` — `success-metrics` (outcome, measure, instrumentation
   state, interpretation). State the instrumentation state honestly. A target
   the repository does not carry is an external token, never a number you
   supply.
3. `## Release notes` — `release-notes` (each release's user-facing framing:
   affected features, required action, affected versions), each entry linked
   to its `CHANGELOG.md` entry, which owns the version, date, and change
   list.
4. `## Backlog traceability` — `backlog-traceability`. **This section exists
   only when the repository carries ticket evidence.** Omit the heading
   entirely; never emit an empty seed table. Never map a ticket the evidence
   does not support.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Spilled siblings live in `docs/product/product-owner/`.

## Illustration

- **Form:** a feature table, a measure table, release entries, and a
  traceability table — each section in its member's form.
- **Renders:** outcomes per feature; signal, instrumentation state, and
  interpretation per measure; released user impact per version; ticket →
  feature → verification per item.
- **Trigger:** diagrams only for an evidenced collection pipeline that
  cannot be understood from the fields; the feature, release, and
  traceability sections never diagram.

## Writing `docs/product.md`

The compact product file. Write one `##` section per member, in this reading
order. Ground each section in the evidence its member contract requires:

1. `## Overview` — `product-overview` (users, problems, capabilities, non-goals).

Do not add sections beyond the composed contract, and do not route readers into
source files.

## Illustration

- **Form:** prose — the compressed PR/FAQ shape; a Markdown table only for
  enumerable facts.
- **Renders:** the overview section itself — users, problems, capabilities,
  non-goals.
- **Trigger:** rarely — orientation depth; a claim needing a diagram belongs
  in the linked document, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/reference.md`

The compact reference file. Write one `##` section per member the manifest
selected, in this reading order. Ground each section in the evidence its
member contract requires. The fifth section exists only when the project is
compact **and** Diligence or higher.

1. `## Configuration` — `configuration` (all configuration surfaces).
2. `## Limitations` — `limitations-register` (known limits with evidence).
3. `## Technology stack` — `tech-stack` (declared dependencies and tooling).
4. `## Glossary` — `glossary` (repository terms, precise definitions, and
   which document owns each). Link to the owning section; do not restate a
   term's definition there.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** Markdown tables for each section — one row per setting, limit,
  or stack row; term rows for the glossary.
- **Renders:** each lookup section itself; the glossary links to its owning
  section instead of restating definitions.
- **Trigger:** never — compact reference is lookup tables, per
  [`../../references/illustration.md`](../../references/illustration.md).

## Writing `docs/security.md`

The compact security file. Exists only at Diligence or higher (security
content has no Spine members). Write one `##` section per member the manifest
selected, in this reading order. Ground each section in the evidence its
member contract requires:

1. `## Threat model` — `threat-model` (bounded DFD with zones, the
   element-by-STRIDE matrix, concrete threats each with exactly one
   disposition, testable controls/evidence, residual uncertainty, and
   accepted residual risk). Keep the analysis proportionate; the accepted-risk
   subsection is the reviewer's signal that analysis was performed. Never
   include disclosure workflow or credentials here.
2. `## Data handling` — `data-handling` (data classes, lifecycle, access,
   retention, deletion). Link `data-handling` classifications from the
   threat model above; do not restate them.

Do not add sections beyond what the manifest's `compact_members` for this
document lists. Do not route readers into source files.

## Illustration

- **Form:** a bounded Mermaid data-flow diagram for the threat-model
  section; a Markdown table for data classes.
- **Renders:** zones, the element-by-STRIDE matrix, concrete threats each
  with exactly one disposition; one row per data class × lifecycle stage.
- **Trigger:** the DFD is the threat-model section's analysis frame — per
  the `threat-model` contract; the data-handling section stays tabular.
