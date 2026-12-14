# Independent document audit

This file owns **per-document** completion. A document reaches `complete`
only when its mechanical lint passes (the per-document checks in
[`quality-bar.md`](quality-bar.md)) **and** an independent, artifact-only
`cold-pass` audit records `PASS` (below). A writer never marks its own
artifact complete. Run completion is owned by
[`../workflows/validation.md`](../workflows/validation.md) "Completion
criteria".

## Independence

Start a separate cold artifact-only pass after writing. Review only:

- the finished artifact;
- its catalog content contract and audit profile;
- target depth;
- its group's voice ([`voice.md`](voice.md)), checked like depth and mode,
  never as a heading checklist;
- its level discipline
  ([`progressive-disclosure.md`](progressive-disclosure.md)), checked like
  voice: outcome stated before mechanism, every item named before any item is
  explained, and an L1 section carrying L2 detail for one item only;
- its declared shape ([`document-shapes.md`](document-shapes.md)): the
  shape's travel order, its completeness rule, and its own stop test, judged,
  not heading-matched;
- applicable quality checks;
- sources cited by validated current provenance, after the mechanical gate has
  confirmed concrete metadata, source blobs, and heading-matched sections;
- for a template rewrite or revision only, the document's prior committed
  version, solely to check illustration continuity (see Verdict).

Do not include writer reasoning or draft conversation. Record
`mode: cold-pass`.

## Verdict

The audit report records document id/path, mode, verdict, evidence checked,
defects, and disposition, shaped by
[`audit-report.md`](../content/shared/audit-report.template.md).

- `PASS`: every must-present element is supported, the keep-out boundary holds,
  depth and mode fit, and mechanical checks pass.
- `FAIL`: at least one derivable gap, unsupported claim, structural defect, or
  unresolved non-external placeholder remains. This includes a template rewrite
  or revision that dropped an illustration from its prior committed version,
  when its facts survive nowhere else in the document as prose or table, and
  are not superseded or incorrect.

Atomic external values may remain as typed `<UPPER_SNAKE_CASE>` tokens. A
derivable gap may not be waived to a human.

The contract in force is the stable route returned by
`query_catalog.{py,js} --route`.

Record the result with `manage_manifest.{py,js} audit` (see
[`../runtime/manifest/README.md`](../runtime/manifest/README.md)). A failure
puts the document in `needs_review`. `manage_manifest.{py,js} set --status
complete` rejects a document without a passing `cold-pass` audit record.
Mechanical lint alone cannot produce PASS.

