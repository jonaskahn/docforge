# Validation

Owns: manifest/provenance migration, the whole-tree audit, the
cross-document quality gate, **run** completion, and every dashboard
exemption ("Completion criteria", "Dashboard auto-serve"). Staleness
semantics:
[`../references/provenance-tracking.md`](../references/provenance-tracking.md).
Per-document completion:
[`../references/document-audit.md`](../references/document-audit.md).

## Whole-tree gate

After all selected documents pass individually:

```sh
python3 runtime/cli/python/scaffold_docs.py \
node runtime/cli/js/scaffold_docs.js \
# bun  runtime/cli/js/scaffold_docs.js \
# deno run -A runtime/cli/js/scaffold_docs.js \
  --repo <repo> --manifest <repo>/.docforge/manifest.json --audit
```

The command exits nonzero for any defect. Apply the cold cross-document
checks inline. The checks owned by
[`../references/quality-bar.md`](../references/quality-bar.md) cover
reachability, onboarding, location, reviewer, stranger, duplication, and
host neutrality. README checks: every section README links
each selected and materialized direct child (the `readme child coverage`
finding), and no section README routes readers into source files. Four
structural findings are mechanical too:
`illustration coverage` (a written document is missing a view its
`illustration_views` declares, matched by form — a declared
`sequenceDiagram` is not satisfied by a layout tree), `section cohesion` (a
section with two or more non-router documents has an island document that
neither links a sibling nor is linked by one), `duplicate-content` (two
written, non-router documents under `docs/` or `docs-portfolio/` carry a
near-identical paragraph, list item, or table row — 8-word shingle Jaccard
≥ 0.8, after skipping headings, code blocks, HTML comments, link-only lines,
and units under 12 words; routers are the `INDEX_TYPES` the child-coverage
check uses — so a fact the [fact map](../content/fact-map.md) gives one
owner was restated instead of linked), and `folder-only promotion`
(a collection folder — concepts, decisions, runbooks, contracts, migrations,
epics — holding nothing but its index; this means a stale manifest, since
such an index is not selected until a child exists). A whole-tree discovery
that changes one artifact sends that artifact through its independent audit
again ([`writing.md`](writing.md)).

Unmanaged docs (`project.unmanaged_docs`) and everything under
`docs/_archive/` (or `docs-portfolio/_archive/`) are known, never findings.
The audit's `unexpected` check skips them. Existing agent files (AGENTS.md,
CLAUDE.md, shims, `docs/agents/`) are left on disk untouched and ignored:
never tracked, reported, archived or audited. The gate neither requires
nor offers anything for them. The gate's exit code reflects real defects
only.

## Manifest and provenance

`.docforge/manifest.json` is the sole plan, state, provenance, and audit
record. Its schema version is `3.11`. There is no second manifest or shadow
state file. `.docforge/flow-index.json` (the flow ledger), the provenance
sidecars, `.docforge/architecture-plan.json` (the architecture ledger,
schema 1.0), and `.docforge/fact-ledger.json` (the fact ledger, schema 1.0,
derived from the manifest and the fact map) are the only other persistent
records.

**Migration is unconditional.** Every invocation that touches an existing
manifest begins with a `migrate_metadata.{py,js}` run covering both manifest
schema and provenance storage. That covers every `/docforge-revise` path
regardless of scope argument, single-document update included, and
`/docforge` planning when a manifest already exists. Migration is
idempotent, so an already-current manifest reports a clean no-op. Run it
unconditionally, never "when needed".

Manifest 3.10 (and 3.9 / 3.8 / 3.7 / 3.6 / 3.5 / 3.4 / 3.3 / 3.2 / 3.1 / 3.0 / provenance 1.0) are migrated by
`migrate_metadata.{py,js}`
(see [`../runtime/manifest/README.md`](../runtime/manifest/README.md)) before
resume, revision, or provenance synchronization: every run,
version-agnostic and idempotent. It also seeds each document's
catalog-owned `description` from the catalog `summary` and its
catalog-owned `dominant_form` (added in 3.10), strips the agent outputs
removed in Docforge 2.28 (3.11: the `coding-agents` audience,
`profiles.vendors`, the `agent-context` group and every agent document row;
a manifest scoped
only to `agent-context` stops with an error rather than widening to every
group), normalizes
`provenance_storage` to `json` (moving any surviving inline frontmatter
into the sidecars), the project's `unmanaged_docs` list (empty by default),
and the project's `scale` record. A legacy manifest with **no** scale
record is backfilled with the detected `class`, `layout: standard`, and
`decided_by: "migration"` (plus `detected_layout` when detection would have
said `compact`). A legacy tree written at standard paths is never
silently folded to compact. A present record is never overwritten: its
measurement `signals` are refreshed on upgrade with the 3.7 dependency and
flow fields, while `class`, `layout`, and `decided_by` stand. The same run
upgrades a 1.1–1.3 `.docforge/flow-index.json` to 1.4 (additive: version,
`parent_flow`, `analysis_state`, `surface_ref` / `evidence_refs`, plus
the `summary.written` count), so one bare revise leaves every persistent
record — manifest, provenance sidecars, and the flow ledger — at the
newest schema. A legacy
manifest of any pre-3.0 version (1.1 `project_context` / `document_groups`,
2.0 flat `documents` with overlays, or another shape) is re-registered by
the same command: written documents are adopted as `generated` with
provenance 2.2, bodies and source hashes preserved, and plan entries kept;
adopted documents are never `complete` (no independent audit survived) and
still need the revision path to re-ground, lint, and audit them. Older or
malformed metadata requires re-grounding, not a silent rewrite. When
migration reports `FAILED` for a document, you must regenerate that
document's provenance (status is already `in_progress`): re-ground claims,
stamp concrete provenance 2.2, lint, and audit before completion. See
[`../references/provenance-tracking.md`](../references/provenance-tracking.md).

Check staleness with:

```sh
python3 runtime/cli/python/check_staleness.py \
node runtime/cli/js/check_staleness.js \
# bun  runtime/cli/js/check_staleness.js \
# deno run -A runtime/cli/js/check_staleness.js \
  --manifest <repo>/.docforge/manifest.json

python3 runtime/cli/python/check_staleness.py \
node runtime/cli/js/check_staleness.js \
# bun  runtime/cli/js/check_staleness.js \
# deno run -A runtime/cli/js/check_staleness.js \
  --manifest <repo>/.docforge/manifest.json \
  --document docs/architecture/constraints.md --sync-provenance --json

python3 runtime/cli/python/check_staleness.py \
node runtime/cli/js/check_staleness.js \
# bun  runtime/cli/js/check_staleness.js \
# deno run -A runtime/cli/js/check_staleness.js \
  --manifest <repo>/.docforge/manifest.json \
  --section configuration --sync-provenance
```

`--document` accepts a manifest document `id` or `path`. It limits both
sync and the staleness report to that entry (used by single-document update
in [`revision.md`](revision.md)).

Verdict meanings (`FRESH`, `PARTIAL` with `STALE` / `MISSING` / `NO_BLOB` /
`COSMETIC`, `EXTERNAL_UNCHECKED`, `UNPARSEABLE`, `UNTRACKED`):
[`../references/provenance-tracking.md`](../references/provenance-tracking.md)
"Staleness results".

On revise, re-fetch external sources only when research remains
authorized. If research is declined or unavailable, preserve unchanged
references but do not update claims that require revalidation; mark those
sections `needs_review`. If approved research is unavailable, notify the
user and continue repository-only where the contract permits. Required
external facts remain explicit gaps.

Synchronization reads every matching manifest path, including root
documents. It changes only each document's provenance section: the folder
sidecar entry. Inline frontmatter left from before the sidecar store is
moved there automatically.

## Completion criteria

This section owns **run** completion. Per-document completion (lint plus a
passing `cold-pass` audit):
[`../references/document-audit.md`](../references/document-audit.md).

A **structural** run (a fresh start, or a revise with no task clause) is
complete only when all of these hold:

1. every selected document is `complete`, explicitly `skipped`, or `retired`
   (out of scope — the entry is preserved, the file moved or deleted by the
   approved retirement step; a `retired` document carries no
   whole-tree-gate coverage expectations, exactly like `skipped`);
2. the whole-tree gate above (`scaffold_docs --audit` plus the cold
   cross-document checks) exits zero;
3. when the architecture group has selected documents, the
   architecture-pack audit recorded `PASS` (`architecture_plan status --repo
   <repo>` reports `Pack audit: passed`; see [`writing.md`](writing.md)
   "Architecture-pack audit"). A failed or pending pack audit blocks the
   architecture group's completion;
4. the dashboard step below has ended in one of its stated outcomes.

**A targeted revise** (a revise invocation carrying a stated task clause;
see [`revision.md`](revision.md) "Revise objective") is complete under a
narrower rule. The gate above has no scope filter and would
otherwise never exit zero on a tree with any pre-existing, out-of-task
finding. Rule: every document the task wrote is `complete`, explicitly
`skipped`, or `retired`, **and** the whole-tree gate's post-run findings
introduce nothing absent from a baseline run of the same gate taken
before writing. Pre-existing findings are reported, never blocking;
a finding this run introduced always blocks it. `scaffold_docs --audit`
prints findings grouped by category with each group sorted, so a plain
text diff of the baseline and post-run output is the introduced-findings
set. An untriaged foreign doc lands in the `unexpected` finding, a
baseline finding, so it is reported, never blocking. Items 3 and 4 above
apply unchanged. A structural revise (no task clause) keeps the exit-zero
requirement above unchanged.

**A bare `/docforge-revise`** is complete when the metadata migration
finishes ([`revision.md`](revision.md) "Bare `/docforge-revise` —
metadata-only migration"); it has
no whole-tree gate and no dashboard step.

## Dashboard auto-serve

Starting the dashboard is a **required** part of run completion. When the
run's gate above passes, run the dashboard so the written documentation is
visible. This applies to every completed
`/docforge` (fresh start) and `/docforge-revise` run. Report the dashboard URL
in the final response. The dashboard step ends in exactly one of
these outcomes, and the final response always states which — an unstated
dashboard is never silently skipped, in any layout:

- **Started** — the URL is reported in the final response.
- **Exempt** — one of the exemptions below applies, and the final response
  says which one.

This is the single list of dashboard exemptions.

1. **Never under `--plan-only`** — a dry run builds nothing and serves
   nothing.
2. **Skip when the invocation included `--no-dashboard`** — the run still
   completes; the user renders later with `/docforge-dashboard` or the
   internal `dashboard.{py,js} start`.
3. **A bare `/docforge-revise` never starts the dashboard** — it is a
   metadata-only path with no dashboard step at all.
4. **A manifest with no active documents has nothing to render** — say so
   once. `dashboard scan` reports `no_human_docs`, which is a scope fact,
   not a defect to revise. The run still completes.
5. **Node.js 22+ / npm unavailable, or preflight fails** — state the
   dashboard requirement and continue; a missing dashboard never blocks
   completion.
6. **Blocked by findings** — `dashboard start` stops before any build on a
   blocking finding (the one list of blocking findings is owned by
   [`dashboard.md`](dashboard.md) "Scan: you should revise again"). Present
   the full findings list, tell the user they should revise again,
   recommend the scoped revise, and ask whether to run it now. Then the run
   is complete. A targeted run blocked by a **baseline**
   finding completes the same way.
7. **Compact layout offers instead of serves** — when
   `project.scale.layout == "compact"` and no exemption above applies, do not
   start the dashboard; end the final response with one offer line
   ("Compact layout — start the local dashboard? Reply yes, or run
   `/docforge-dashboard` later."). The run is complete once the offer is
   shown. The user's answer arrives on their **next turn** and is recorded
   there, never inside this run: a yes runs the lifecycle below unchanged;
   anything else starts nothing.

The lifecycle, when the dashboard does start:

- Run preflight, metadata reconcile, signature, build (when changed),
  serve, open — via [`./dashboard.md`](dashboard.md) (internal to this
  cartridge; the optional `/docforge-dashboard` skill is only a thin
  entrypoint into it): `python3 runtime/cli/python/dashboard.py start
  --repo <repo>` (or the locked JS peer). A successful start prints the
  `dashboard: <url>` line. Name that URL in the final summary.
- The first run takes longer: it scaffolds `.docforge/dashboard/`, runs
  `npm install`, and starts the detached dev server. Later runs reuse the
  healthy recorded server when the signature is unchanged.
- The dev server runs detached. `dashboard.{py,js} stop` shuts it down
  without affecting the written documentation or manifest state (see
  [`../runtime/dashboard/README.md`](../runtime/dashboard/README.md)).

## Process completion & git state

Persistent records and ephemeral run state under `.docforge/`:

- **Tracked / Pushed to Git**: `.docforge/manifest.json`,
  `.docforge/flow-index.json`, `.docforge/fact-ledger.json`,
  `.docforge/provenance/`, `.docforge/.gitignore`.
- **Ignored by Git**: `.docforge/tmp/`, `.docforge/audits/`,
  `.docforge/scratch/`, `.docforge/backups/`, `.docforge/cache/`,
  `.docforge/obsolete/`, `.docforge/dashboard/`, `*.tmp`, `*.log`.

On fresh start or revision, `.docforge/.gitignore` is created and maintained
in `.docforge/` automatically. On process completion, run:

```sh
python3 runtime/cli/python/manage_manifest.py finish --repo <repo>
node runtime/cli/js/manage_manifest.js finish --repo <repo>
```

It updates `.docforge/.gitignore` and cleans ephemeral scratch directories
(`tmp/`, `scratch/`), leaving only the persistent tracked files.
