# Documents runtime

Mechanical document linting and scaffolding. Every script is a paired
Python/JS public command with a launcher in
[`runtime/cli/`](../cli/README.md).

## Load this when

- One document needs a mechanical pre-audit → `lint_document`.
- Previewing the exact manifest tree, materializing one document, or auditing
  the whole tree → `scaffold_docs`.
- Finding which decisions and concepts a repository has evidence for, before
  the write-start selection gate → `harvest_candidates`.
- Turning the readable authoring form of a source link into a pinned
  permalink → `link_sources`.

## Scripts

| Script | js/py | Kind | Purpose |
|---|---|---|---|
| `lint_document` | both | CLI | Mechanical lint of one ordinary Docforge document |
| `scaffold_docs` | both | CLI | Dry-run plan, single-document materialization, or tree audit |
| `duplicate_content` | both | library | The audit's `duplicate-content` finding: paragraphs, list items, and table rows of written non-router documents under `docs/` and `docs-portfolio/`, 8-word shingles, Jaccard >= 0.8, units under 12 words ignored; imported by `scaffold_docs` |
| `harvest_candidates` | both | CLI | Decision and concept candidates from git history and module structure |
| `link_sources` | both | CLI | Expand repo-relative source links into commit-pinned permalinks |

## Details

### `lint_document`

```sh
python3 runtime/cli/python/lint_document.py --file <path> [--require-heading <text> ...] [--json]
```

Checks provenance, source blobs, evidence locators, illustration budgets,
Markdown presentation, scaffold markers, headings, links, unlinked mentions,
and forge leakage. Read-only. Exit `0` clean, `1` defects, `2` usage error.
Typed `<UPPER_SNAKE>` tokens are reported but are not defects. This is a
mechanical pre-audit, never a substitute for the independent semantic audit.

### `scaffold_docs`

Materializes templates per `project.provenance_storage`: `json` (default)
writes clean markdown plus a `.docforge/provenance/<folder>.json` sidecar
entry; `markdown` emits inline frontmatter.

```sh
python3 runtime/cli/python/scaffold_docs.py --repo <repo> --manifest <manifest> \
  (--dry-run [--revise] | --document <id> | --audit)
```

- `--dry-run` — read-only; prints the exact manifest-backed plan.
- `--document <id>` — **writes**: ensures `.docforge/.gitignore`, creates
  ancestor indexes and the target scaffold. Existing documents are never
  overwritten.
- `--audit` — read-only; reports missing/unexpected files, placeholders,
  provenance defects, links, README child coverage, illustration coverage,
  section cohesion, folder-only indexes, and forge leakage.

### `harvest_candidates`

```sh
python3 runtime/cli/python/harvest_candidates.py --repo <repo> \
  [--decision-limit N] [--concept-limit N] [--json]
```

Read-only over the repository; writes `.docforge/candidates.json` unless
`--json` prints instead. Decision signals are the ones
[`references/decision-records.md`](../../references/decision-records.md)
prescribes for backfilling — existing ADR/RFC/design files, dependency-manifest
history, `--diff-filter=A` on substantial module directories, and reverts —
capped at its five-to-ten ceiling. Concept signals are module clusters by
source-file count, with container, template, and bag-of-code directory names
filtered out.

Every row is a **candidate**: nothing is selected, nothing is written, and no
rationale is invented. The user decides at the write-start selection gate, and
a candidate that survives becomes a document through
`manage_manifest add --type adr|concept`. Docforge's own `docs/` output is never
read back as evidence.

### `link_sources`

```sh
python3 runtime/cli/python/link_sources.py --repo <repo> \
  (--manifest <manifest> | --file <path> ...) [--commit <sha>] [--write] [--json]
```

Rewrites `[readable label](src/worker.py#L97-L104)` into an absolute permalink
at the pinned commit, using the base declared in `project.repository`. Every
target is validated first: a path that does not exist, a range past end of file,
or link text that is itself a path is reported and left untouched. Fences are
never rewritten.

Read-only without `--write`. Exit `0` clean, `1` unresolved references, `2`
usage error or an undeclared `project.repository`.

## Where invoked

| Script | Documented callers |
|---|---|
| `lint_document` | [`workflows/writing.md`](../../workflows/writing.md), [`workflows/revision.md`](../../workflows/revision.md), [`references/document-audit.md`](../../references/document-audit.md) |
| `scaffold_docs` | [`workflows/planning.md`](../../workflows/planning.md), [`workflows/writing.md`](../../workflows/writing.md), [`workflows/validation.md`](../../workflows/validation.md), [`content/shared/topic-readme.template.md`](../../content/shared/topic-readme.template.md) |
| `harvest_candidates` | [`workflows/planning.md`](../../workflows/planning.md), [`references/decision-records.md`](../../references/decision-records.md) |
| `link_sources` | [`workflows/writing.md`](../../workflows/writing.md), [`workflows/revision.md`](../../workflows/revision.md), [`references/evidence-presentation.md`](../../references/evidence-presentation.md) |

## Boundaries

Consumes `common/` libraries (plan, provenance, special files, locators,
metrics, fences). Owns no manifest mutation; the launchers are thin re-exports
of these implementations.
