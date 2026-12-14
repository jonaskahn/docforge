# Quality bar

This file owns the definitions of the mechanical and whole-tree checks.
Completion is not owned here: per-document completion is
[`document-audit.md`](document-audit.md), run completion is
[`../workflows/validation.md`](../workflows/validation.md) "Completion
criteria".

## Per-document mechanical checks

- no `{{...}}` scaffold marker or retired TODO punt;
- complete current-schema provenance in the document's folder sidecar, with
  concrete write metadata, valid source blobs, and heading-matched sections;
- valid, accessible illustrations that satisfy `illustration.md`: a document
  carries a diagram of **each** view its type declares, checked by form
  (mechanical `illustration coverage` defect in `scaffold_docs --audit`; a view
  marked `required: false` is evidence-conditional and never demanded);
- no illustration that answers no question of its own: a diagram with fewer
  than three meaningful elements is a `decorative illustration` defect. One
  with no explanatory sentence beside its fence is an `undescribed
  illustration` defect; the prose is the only content a screen reader gets;
- no visible source-path `:line` or `#L<n>` citations in prose outside
  fences (mechanical `visible-source-line` defect). A source link is a
  commit-pinned permalink built from the declared `project.repository` base.
  It is never the unexpanded authoring form (mechanical `unpinned-source-link`
  defect) and never has a path as its visible text;
- no dead relative links;
- no invented claims or untyped external unknowns;
- no links into Docforge's internal `references/` directory;
- one primary mode, the shape its record declares
  ([`document-shapes.md`](document-shapes.md)), and every numbered row of its
  contract's `Must present` and `Keep out` tables;
- section READMEs additionally: one introductory sentence and one table that
  links every selected and materialized direct child, with one line on the
  question it answers. Or an honest empty state when no child is evidenced.
  Never a placeholder row. No at-a-glance, mental-model, scope, or
  start-here section. They never navigate readers into source files;
- required review date uses `_Last reviewed: YYYY-MM-DD_`;
- provider and forge neutrality outside their explicit integration references
  (vocabulary and confinement craft: [`host-neutrality.md`](host-neutrality.md)).

Mechanical success does not complete a document;
[`document-audit.md`](document-audit.md) owns per-document completion. Voice,
level discipline ([`progressive-disclosure.md`](progressive-disclosure.md)),
and shape discipline ([`document-shapes.md`](document-shapes.md)) are judged
there, not here. No script can tell an L1 section that sprouted L2 detail from
one at the right altitude, or spot a document that abandoned its shape's
travel order partway.

## Whole-tree checks

1. **Manifest agreement:** active manifest paths exactly equal the planned
   scaffold paths; every expected file exists and no fake dynamic seed exists.
2. **Reachability:** every human-facing reader document is reachable from
   `docs/README.md` within two links; portfolio content is reachable from
   `docs-portfolio/README.md`.
3. **Onboarding:** a competent new contributor can reach a verified local run
   without asking a human.
4. **Location:** each fact is in the document whose reader question owns it.
5. **Reviewer:** risk, security, dependency, and diligence claims expose both
   evidence and uncertainty.
6. **Stranger:** terms, boundaries, and failure behavior make sense without
   prior team lore; human-facing documents also provide useful next links.
7. **No duplication:** shared facts have one owner and other views link
   ([`../content/fact-map.md`](../content/fact-map.md); writers get their
   slice from the fact ledger). The `duplicate-content` audit finding is the
   mechanical floor: no two written non-router documents may carry a
   near-identical passage (8-word shingle Jaccard ≥ 0.8 on units of 12 or
   more words).
8. **Promotion integrity:** no collection folder contains only a README. This
   covers the collection root itself, not just its family subfolders:
   `docs/architecture/concepts/`, `docs/architecture/decisions/`,
   `docs/architecture/contracts/`, `docs/operations/runbooks/`,
   `docs/product/migrations/`, `docs-portfolio/epics/`, and
   `docs-portfolio/decisions/`. In standard layout such an index is not
   selected until one of its dynamic children is seeded. An index-only
   collection folder means a stale or hand-edited manifest. `docs/flows/` is
   the one exception: its index is a discovery report that also records
   deferred, placeholder, and skipped candidates, so it earns its place with
   no promoted flow. Its family subfolders are still covered.
9. **Section cohesion:** in any section folder holding two or more
   non-router documents, no document is an island. Each either links a
   sibling or is linked by one. The section README alone does not satisfy
   it.
10. **Declared illustration coverage:** every written document
    carries a diagram of each view its manifest entry declares in
    `illustration_views`, matched by form. A type declaring no views falls
    back to `dominant_form`: anything other than `table` or `null` requires
    at least one `mermaid` or structural `text` fence. Count follows declared
    obligations, never document length.
11. **Fact-map agreement:** for every row of
    [`../content/fact-map.md`](../content/fact-map.md), the owner and a
    different, non-router fallback exist with contracts, and every contested
    type's `Keep out` table routes that fact to the owner
    (`query_catalog --validate-fact-map`).

`scaffold_docs.{py,js} --audit` must exit nonzero on any mechanical defect and
zero on a clean tree. If a whole-tree correction changes one document, audit
that document again independently.
