# Document composition

This file owns topic ownership, promotion, durability, and no-duplication.
Depth per reader is owned by [`depth-and-audience.md`](depth-and-audience.md);
audience-specific packs by
[Business Analysts](profiles/audience-business-analysts.md),
[Product Owners](profiles/audience-product-owners.md),
[operators](profiles/audience-operators.md), and
[security reviewers](profiles/audience-security-reviewers.md).

## Three document classes

Every document is one of these. One question sets the class: does more than
one audience need this exact fact?

| Class | Serves | Structure | Examples |
|---|---|---|---|
| **Aligned** — write once, many read | 2+ audiences need the same subject | Flat file by default; promote to a topic folder (shared `README.md` + audience deep-dive subfiles) only in the pass that writes real subfile content | flow documents, architecture concepts, `product/overview.md`, `reference/limitations.md` |
| **Audience-specific** — one reader | exactly one audience | A plain document in that audience's folder | PO `success-metrics.md`, `release-notes.md`; BA `requirements-traceability.md`; `engineering/setup.md`; `operations/runbooks/`; `security/threat-model.md` |
| **Shared-fact spine** — single source | everyone, as lookup not narrative | One document, stated once, linked everywhere | `reference/glossary.md`, `architecture/dependencies.md`, `reference/configuration.md` |

**Decision rule (per document and per section):**
- More than one audience needs this exact fact? **No**: audience-specific. **Yes**: continue.
- Is it a lookup fact (term, value, code)? **Yes**: shared-fact spine. **No**: aligned.
- Is it a warning or critical constraint? Put it in the topic `README.md` regardless.

A document's *class* (above) says who needs a fact. It decides flat,
promoted, or shared spine. A document's *shape*
([`document-shapes.md`](document-shapes.md)) says how the holding document is
built: its spine and travel order. The two vary independently. A
`shared-fact spine` document can be `lookup`-shaped (`glossary`) or
`entry-catalog`-shaped (`tech_debt`). An `aligned` document can be
`answer-first` (`concept`) or `ordered-narrative` (`flow`).

BA and PO stay distinct audience-specific packs. BA owns precise business-rule
logic and requirement traceability. PO owns feature value, sequencing, and
release notes. Do not average them into one "business" folder. Build BA depth
when the codebase encodes non-trivial business logic. Build PO depth when the
repo ships user-facing features with an independent release lifecycle. Skip
either (and say so) for pure infrastructure or libraries.

## One owner per fact

Choose the document whose reader question naturally owns a fact. Write it
there once. Link from every other view. The one ownership table is
[`../content/fact-map.md`](../content/fact-map.md): it names the owner of each
contested fact class and the fallback when the owner is not selected. This
file keeps no table of its own. Routers (section READMEs, the documentation
index, the BA and PO indexes) own only one introductory sentence and a table
of children, one line each. They never restate a child-owned fact. Human
audience views do not restate architecture, flow steps, configuration,
limitations, or glossary definitions.

## Atomic promotion

A flow or concept begins as one flat file, scaffolded from
[`topic-readme.md`](../content/shared/topic-readme.template.md). Promote it to
`<topic>/README.md` only in the same operation that writes at least one real
deep-dive sibling, scaffolded from
[`audience-deepdive.md`](../content/shared/audience-deepdive.template.md) (its
comment block shapes the file per audience: business-analyst.md,
engineering.md, or product-owner.md). Move the shared content into the
README, update links, and materialize the deep dive atomically. A folder
containing only README is a defect. Write the deep dive and promote in the
same pass. Never add the link first and the file later.

Inside a promoted topic, ownership splits by file, not by fact-map row:

- The topic `README.md` owns the shared overview and every warning or critical
  constraint. A subfile may expand one, never restate it.
- `engineering.md` owns the mechanism. The README keeps a one-line gist plus a
  link.
- `business-analyst.md` names where each rule applies and links to its
  `ba_business_rules` entry.
- `product-owner.md` links feature value, metrics, and release framing to
  their owners.

## Compact demotion

Compact layout demotes a group in the mirror direction. The same
**One owner per fact** rule and the same **Depth brake** govern it. Documents
sharing one catalog `compact_group` become `##` sections of one merged file at
the group's `compact_target`, ordered by `compact_order`. Every member keeps
owning its facts. The merged file presents them as named sections with
per-section provenance, never as a merged narrative. A compact section is a
member document hosted in a shared file, not a rewrite. Reversing the demotion
(compact → standard) is atomic promotion run backwards: scaffold the
component files, migrate each section's prose to its component, retire the
merged file. No content is lost in either direction (see `revision.md`).

A group with dynamic children demotes too. Its index becomes the merged
file's candidate matrix, not a child map: `docs/flows.md` carries the
complete flow matrix plus a section per folded flow. The matrix is the
coverage statement. Every discovered instance keeps a row, whether or not it
earned a section.

A group's membership grows with tier. The same `compact_group` can list a
Spine-only core plus Diligence-only additions. A project's manifest folds
whichever subset its selected tier applies.

### Depth brakes

Three caps bound a merged file. They differ in what they measure and where
they are enforced. Only the first is knowable from the catalog alone:

| Cap | Value | Bounds | Enforced by |
|---|---|---|---|
| `COMPACT_CORE_CAP` | 8 | Tier-driven members a group may *declare* — no selector, no condition | `query_catalog --validate` |
| `COMPACT_SECTION_CAP` | 14 | Sections a project actually *materializes*, profile-driven members included | `manage_manifest` when it folds |
| `COMPACT_DYNAMIC_CAP` | 6 | Sections one dynamic type gets in one file | `manage_manifest add --type <t>` |

Past `COMPACT_CORE_CAP` the group is too broad for one file, even in compact
layout. Fix it by authoring a second group with its own `compact_target`; do
not raise the cap. Past `COMPACT_SECTION_CAP` the group spills: the overflow
keeps its own standard paths, linked from the merged file. Past
`COMPACT_DYNAMIC_CAP` the instance stays a row in the file's candidate matrix,
named and evidenced but not expanded. See
[`docs-tree.md`](docs-tree.md) "Compact layout".

## Durability

Write at the slowest-changing useful layer:

- behavior and boundaries instead of private symbols;
- file/module paths instead of line numbers;
- source mentions as a readable noun phrase. It is the link text of a
  commit-pinned permalink when the reader must open, edit, run, or inspect the
  file. Otherwise it stays unlinked backticked prose. Never a bare
  `file:line`, never a path as the visible text (see
  `evidence-presentation.md`);
- observable contracts instead of implementation trivia;
- decision rationale in append-only records;
- volatile values in reference documents.

A behavior-preserving refactor should not falsify prose.

## Depth brake

Add depth when it changes a reader decision, implementation, diagnosis,
review, or risk judgment. Do not create another file merely because a taxonomy
slot could exist. Prefer the fewest documents, each holding a complete
subject in a single primary mode.
