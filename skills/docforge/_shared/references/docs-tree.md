# Documentation tree

This file owns paths, naming, tiers, and placement. The canonical selectable
path list is `.metadata/catalog/` (queried via `runtime/cli/python/query_catalog.py` / `runtime/cli/js/query_catalog.js`; see `runtime/catalog/README.md`).

## Naming and placement

- Reader documentation lives under `docs/`.
- Root files exist only where repository tooling expects them: `README.md`,
  `CHANGELOG.md`, `CONTRIBUTING.md`, and `SECURITY.md`.
- Portfolio documents live under `docs-portfolio/`.
- Collection folders use plural nouns; single-subject areas use singular nouns.
- Every selected folder index is a manifest document. Its child map is
  generated from selected manifest entries. One introductory sentence above it
  is authored from repository evidence. Nothing else surrounds it. Finalize a
  section README after its child documents, so it links only materialized
  documents.
- Actual flows, decisions, runbooks, datasets, concepts, migrations,
  portfolio decisions, and epics are dynamically discovered. Do not create
  example files.
- Select a collection index over those dynamic children only once one of them
  is seeded. The tree never grows a folder holding nothing but an index.
  Seeding the first record brings its index back automatically as an ancestor.
  `docs/flows/README.md` is the exception: it is a discovery report that also
  records deferred and skipped candidates, so it is always selected.
- A flow or concept stays a flat file until real deeper material is written in
  the same operation; see `document-composition.md`.

## Tiers

`spine`, `diligence`, and `portfolio` are the only tier identifiers, in that
order. Higher tiers include lower tiers.

### Spine

Spine supplies the universal front doors and operating baseline:

```text
README.md
CHANGELOG.md
docs/
  README.md
  product/README.md
  product/overview.md
  architecture/README.md
  architecture/high-level.md
  flows/README.md
  engineering/README.md
  engineering/setup.md
  engineering/testing.md
  reference/README.md
  reference/configuration.md
  reference/limitations.md
  reference/tech-stack.md
```

### Compact layout

Layout is a second axis beside tier. Not every combination exists:

| Layout | Spine | Diligence | Portfolio |
|---|---|---|---|
| `standard` | ✓ | ✓ | ✓ |
| `compact` | ✓ | ✓ | **✗** |

**A Portfolio root is always `standard`.** Why: [`portfolio.md`](portfolio.md)
"Layout". `init` and `reconcile` reject an explicit `--layout compact` at
that tier and force a *detected* compact layout to `standard`, recording
`decided_by: "tier-constraint"`.

Member repositories inside a collection are documented at Spine or Diligence,
each with its own manifest and layout. A member may be compact while
the collection root is standard. Docforge never propagates a layout across a
repository boundary.

Scale suggests a layout. It never changes the tier default. A compact tier
covers the **same subjects** as its standard counterpart. It stops giving each
subject its own file. Documents sharing a catalog `compact_group` collapse
into one merged file at the group's `compact_target`, one `##` section per
member in `compact_order`. The manifest entry records the members so
provenance and revise can trace them back.

**In compact layout the file count is a function of layout and tier alone.**
Confirming a shape adds sections, not files. Discovering ten flows adds
sections, not files. A user picking compact at intake knows the tree before
discovery runs.

#### Compact reference trees

A repository with no confirmed profiles and the default audiences:

```text
Compact Spine (8 files, down from 15)     Compact Diligence (15 files, down from 34)

README.md                                 README.md
CHANGELOG.md                              CHANGELOG.md
docs/                                     CONTRIBUTING.md
  README.md                               SECURITY.md
  product.md                              docs/
  architecture.md                           README.md
  flows.md                                  product.md
  engineering.md                            architecture.md
  reference.md                              concepts.md
                                            flows.md
                                            decisions.md
                                            engineering.md
                                            reference.md
                                            operations.md
                                            security.md
                                            contributing.md
```

Two groups appear only when their audience is confirmed. Each folds to its own
file; neither swells a neighbour: `docs/business-analyst.md`,
`docs/product-owner.md`. With three shapes, a platform, three concerns, and
all six audiences confirmed, Compact Diligence is 17 files against Standard's
60. The standard tree grew by 26, the compact one by 2.

#### What folds

| Member kind | Folds | Section it becomes |
|---|---|---|
| Tier-driven core (no selector, no condition) | Always | One `##` per member, in `compact_order` |
| Profile- and audience-driven | Always | One `##` per selected member, after the core |
| Dynamic instances (flows, decisions, concepts, runbooks, datasets, migrations) | Up to the section budget | One `##` per instance, plus a row in the file's candidate matrix |
| Fixed tooling paths (`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`) | Never | — |

Two caps bound a merged file, both owned by
[`document-composition.md`](document-composition.md) "Depth brakes":
`COMPACT_CORE_CAP` limits the tier-driven members a group may *declare*;
`query_catalog --validate` enforces it. `COMPACT_SECTION_CAP` limits the
sections a project *materializes*; `manage_manifest` enforces it when it
folds.

`COMPACT_DYNAMIC_CAP` is the section budget for one dynamic type in one file
(value and enforcement: Depth brakes). Every discovered instance still appears
in the merged file's candidate matrix, so coverage is stated in full. Only
the budgeted count expands into sections. The rest stay matrix rows, the
same main/deferred split the flow index uses. `manage_manifest add
--type <t>` refuses past the budget; it does not silently drop the
instance.

**A group that exceeds `COMPACT_SECTION_CAP` spills.** The merged file keeps
its core members plus profile sections in `compact_order` until the cap.
The overflow stays at its own standard path, linked from the merged file.
Spill is the pre-fold behavior as a safety valve. Five simultaneous shapes
degrade to the standard tree for the excess, never one unreadable file.
`manage_manifest preview` names any group that spilled.

Two routing rules follow. `scaffold_docs --audit` checks both mechanically:

- A merged file links every selected, materialized document in the
  folders it stands for that is not one of its own `compact_members`. A merged
  file can stand for a folder its path does not name (`docs/decisions.md`
  stands for `docs/architecture/decisions/`), and for more than one. Take the
  folders from the members it merged, not from its path.
- An index links a folded member at `<compact_target>#<member-anchor>`, never
  at the standard path compact never materialized. In a compact tree,
  `docs/README.md` linking `reference/configuration.md` is a broken link;
  `reference.md#configuration` is the correct target.

`project.scale.layout` records which tree was generated. Switching layouts is
an ordinary selection change. It flows through the revise preview and
retirement (see `revision.md`).

### Diligence

Diligence adds detailed architecture, discovered flows and decisions, risk and
dependency records, security, operations/runbook indexes, release/contribution
guidance, and a glossary. Conditional conventions documents appear only when a
conventions source exists.

`docs/flows/README.md` exists at Spine as the rendered complete candidate
matrix backed by `.docforge/flow-index.json`. Diligence adds full deep-dive
flow documents only for user-selected main-priority rows. The selection
is a **mandatory gate at write start** (harvest → organize → analyze →
prompt → apply). It is never auto-accepted and never decided at intake. See the
write-start flow gate in [`../workflows/planning.md`](../workflows/planning.md)
and the selection/write-back mechanics in
[`graph/flow-derivation.md`](graph/flow-derivation.md). Revise flow creates
stub `docs/flows/{slug}.md` files for main-priority standalone placeholders.
Deferred-priority candidates stay discoverable as matrix rows until
promoted. Written flow documents carry a `summary` in the index (schema
1.4). The matrix renders only its first sentence, beside the row's link. The
index stays a router; the flow document keeps its own content.

In compact layout the matrix and the deep dives share one file, `docs/flows.md`.
The matrix is its `## Flow candidate matrix` section. Each deep dive is a
`##` section below it, up to `COMPACT_DYNAMIC_CAP`. Compact writes no stub
files: a candidate is either a section or a matrix row.

### Portfolio

Portfolio includes all Diligence documents plus:

```text
docs-portfolio/
  README.md
  repo-inventory.md
  system-context.md
  decisions/README.md
  epics/README.md
  security-posture.md
  operations.md
  diligence-index.md
  glossary.md
```

Actual cross-repository decisions and epics are dynamic entries under
`docs-portfolio/decisions/` and `docs-portfolio/epics/`. Both collection
indexes are catalog records (`portfolio_decisions_index`,
`epics_index`). Collection procedure and cross-repository writing
specifics live in [`portfolio.md`](portfolio.md).

## Typed profiles

The catalog owns five independent dimensions:

- **shapes** describe what the repository delivers and select durable document
  packs;
- **platforms** describe where artifacts run and add platform constraints;
- **frameworks** supply detection, terminology, evidence queries, and verified
  commands; they do not add a parallel framework tree;
- **concerns** add evidenced cross-cutting documents or sections;
- **audiences** add reader-specific views.

All dimensions are multi-select. Shared paths are defined once with multiple
selectors, keep every matching origin, and never duplicate. Selecting any
child also selects each cataloged ancestor `README.md`. There are no manual
folder-index trigger lists.

### Shape-owned paths

The catalog is authoritative. Detailed composition notes, each with its own
exact path additions, exist for 11 repository shapes:
[API-service](profiles/shape-api-service.md), [web-app](profiles/shape-web-app.md),
[library/SDK](profiles/shape-library-sdk.md), [data-pipeline](profiles/shape-data-pipeline.md),
[infrastructure-platform](profiles/shape-infrastructure-platform.md),
[mobile-app](profiles/shape-mobile-app.md), [desktop-app](profiles/shape-desktop-app.md),
[cli-tui](profiles/shape-cli-tui.md), [game](profiles/shape-game.md),
[embedded-iot](profiles/shape-embedded-iot.md), and [smart-contract](profiles/shape-smart-contract.md).

Three catalog layout groups select their document packs directly from the
catalog, with no separate profile guide:

```text
worker-serverless
  docs/architecture/triggers-and-jobs.md
  docs/operations/job-reliability.md

plugin-extension
  docs/architecture/host-integration.md
  docs/reference/extension-points.md
  docs/operations/distribution.md

ml-system
  docs/architecture/model-lifecycle.md
  docs/reference/model-card.md
```

Platform-specific packaging, signing, permissions, lifecycle, compatibility,
and distribution details are sections inside their owning documents, not one
file per framework.

### Audience-profile roots

Audience-profile roots are visible in the plan, not hidden as generic
conditionals. Only the BA process/rule/traceability set requires a flow graph.
Product Owner documents use code, manifests, history, and ticket/stakeholder
evidence as applicable. They do not globally hard-gate on flow data. Each
profile's own composition notes list its exact generated paths:
[Business Analysts](profiles/audience-business-analysts.md),
[Product Owners](profiles/audience-product-owners.md),
[operators](profiles/audience-operators.md), and
[security reviewers](profiles/audience-security-reviewers.md).

## Existing documentation

Before moving existing documents, inventory them and propose one action per
file: keep, migrate, merge, archive, or delete. Moving, merging, archiving,
and deleting require explicit user approval. Archive approved obsolete
material under `docs/_archive/<year>/` (or `docs-portfolio/_archive/<year>/`).
Audits exclude that directory.

## Unmanaged documents

An **unmanaged document** is a `.md` / `.mdx` file under `docs/` or
`docs-portfolio/` that has no manifest entry. Docforge did not generate it
and does not own it (user-written notes, other tools' output, hand-maintained
guides). When a run first sees one, ask once per file, as a Turn 2
question ([`../workflows/intake.md`](../workflows/intake.md) "Turn
structure"):

- **Keep self-managed** (recommended): leave the file in place. Record it
  in `project.unmanaged_docs` (`[{path, decided_at}]`) with
  `manage_manifest.{py,js} unmanaged add`. Self-managed docs are **never
  tracked, never re-asked**. Scans and audits skip them. No scaffold or
  template touches them. No future run offers to track or overwrite them.
- **Archive**: move the file into `docs/_archive/<year>/` (or
  `docs-portfolio/_archive/<year>/`) with
  `manage_manifest.{py,js} unmanaged archive`. This is a file move and always
  requires explicit user approval (never under `--auto-accept`).

If the user later asks to **update** an unmanaged doc, update its content
with normal grounding and writing quality. Never add a manifest entry. Never
stamp Docforge provenance. Keep it in `unmanaged_docs`; the file still belongs
to the user. `unmanaged remove` forgets the record without touching the file.
The doc is then foreign again, and the next run asks about it.

Legacy agent files (`docs/agents.md`, `docs/agents/`, and root `AGENTS.md`,
`CLAUDE.md`, shims) are not unmanaged documents: they are left on disk
untouched and ignored, never triaged, tracked, archived or audited.

**Root `README.md` special case.** Catalog `root_readme` targets the
repo-root `README.md`. When that file exists and is non-trivial /
valuable (substantial user-facing content, not an empty stub), do not silently
overwrite it with the Docforge template. Present exactly **migrate** / **skip**
/ **rewrite**. Wait for confirmation before any write:

- **migrate** — reshape into the `root_readme` contract/template; preserve
  purpose, audience, install/quickstart, and other key facts;
- **skip** — leave the file untouched; mark `root_readme` skipped for this run;
- **rewrite** — replace with the Docforge `root_readme` template from fresh
  evidence.

`--auto-accept` does not waive this choice. A stub or placeholder README may
default to rewrite after you state that assessment. Detail:
[`../workflows/planning.md`](../workflows/planning.md).
