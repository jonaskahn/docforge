# Revision

Owns: `/docforge-revise` (`flow` | `<area>` | `all`), the revise side of the
flow pipeline, document retirement, current-template conformance, and
single-document update / refresh. Every flag, including its revise-specific
effect, is owned by [`flags.md`](../flags.md).

## What revise means

**Revise** is a structural refresh of the plan and tree, not a blob-only
touch-up. A revise run (all, area, or flow) applies every step the
invocation opens. With no stated task clause, that is every in-scope step
below. A stated task clause narrows
this — see [Revise objective](#revise-objective) below:

1. **Update obsolete documents** — sync provenance and re-ground every
   blocking section; `COSMETIC` never blocks. Verdicts:
   [`../references/provenance-tracking.md`](../references/provenance-tracking.md)
   "Staleness results". Per-document mechanics: Update one document below.
1a. **Upgrade contract-drifted documents** — a document whose catalog
    `contract_revision` changed is set `in_progress` with its audit cleared
    by reconcile, even when its source provenance is `FRESH`. Re-ground the
    affected sections (section READMEs: the introductory sentence and the
    child table, or the empty state), preserve valid prose, lint, audit,
    complete it. A second revise is idempotent once the current revision is
    complete.
1b. **Enforce current template conformance** — for every in-scope written
    document, the **newest template is the authority**. Fetch the document's
    current contract, instruction, and template via
    `query_catalog.{py,js} --route` (`contract`, `instruction`,
    `template_file`; see
    [`../runtime/catalog/README.md`](../runtime/catalog/README.md)), then
    compare the written document against the newest template's structure,
    format, and content requirements: required headings and their order,
    section granularity, tables and code blocks, typed-token vs
    concrete-value discipline, and the contract's keep-out boundaries.
    Document is old — structure deviates from the newest template, the
    template itself changed (with or without a `contract_revision` bump), or
    a required section is missing — the document is planned `rewrite` to the current
    template, even when its source blobs are `FRESH`. Never preserve an old
    structure and only patch stale content: the current template is the
    structure the document must have. Apply before source rework so a
    rewritten document is re-grounded once, not twice.
1c. **Apply layout switches** — a compact↔standard switch is a selection
    change. It flows through the selection-change preview and Retirement,
    never its own mechanism.
    - **standard → compact**: the group's component documents are `merge`d
      into the target file — scaffold the merged entry, migrate valid prose
      from each member using the Template rewrite mechanics, then `retire`
      the now-empty component files.
    - **compact → standard**: the merged file is `split` — scaffold the
      component entries, migrate each section's prose to its component,
      then `retire` the merged file.
    - Step 1b resolves templates by the manifest's own document id, so a
      compact project routes to composed compact contracts and a standard
      project to standard ones. Only the transition above is extra work.

    Dynamic instances move with the same two verbs:
    - **standard → compact**: each `docs/flows/<slug>.md`, ADR, concept,
      runbook becomes a `##` section on its group's merged entry, in
      `compact_order`, and its file is retired; instances past
      `COMPACT_DYNAMIC_CAP` become rows in the merged file's candidate
      matrix. Their prose is retired with the file, never discarded
      silently; report them in the preview.
    - **compact → standard**: each section descriptor on `compact_members`
      (`{id, slug, title}`) is re-added with
      `manage_manifest add --type <id> --id <slug>` and its prose migrated
      to the new file. A matrix row has no prose to migrate; it becomes a
      stub, exactly as a deferred candidate does on a fresh standard run.

2. **Add documents from detect / catalog** — re-run profile detection and
   condition evidence when needed. Select newly evidenced static and
   dynamic types. Add them to the manifest in `write_order`. The same
   detect run re-derives project scale from the gate pack's `scale` field
   (see step 2a).
2a. **Re-derive scale / layout** — compare the gate pack's detected class
    and suggested layout with `project.scale` per
    [`intake.md`](intake.md) "Revise selection changes". A `detected`
    decision that drifted → surface as a recommended change in the
    confirmation summary. A `user` or `migration` decision → report the
    drift as a fact, change nothing unless the user asks
    (`migration` marks a legacy backfill to `layout: standard`;
    `detected_layout` records what detection would have said).
    Confirmed change → `manage_manifest.{py,js} reconcile
    --scale-class` / `--layout`. Class-only changes are a plain record
    update. Layout changes flow through the annotated tree and
    Retirement as in step 1c.
3. **Fill missing documents** — any selected catalog type, new
   instruction, or contract that now requires a file and has no manifest
   entry is planned and written via [`writing.md`](writing.md). New craft
   instructions that demand more files are in scope.
3a. **Suitable missing audiences** — when step 2 or 3 finds newly
    **selected** documents, collect their catalog `selection.audiences` and
    prompt via [`intake.md`](intake.md) "Turn 2 — Scope" (item 5, Output
    audience) before writing;
    never silent-add audiences. A targeted revise that only updates
    already-selected documents (Revise objective) does not fire this
    step — G5 only opens for newly selected types.
4. **Update the big picture** — refresh owning indexes and overview docs
   affected by adds or rewires (e.g. `docs/README.md`, area READMEs,
   `docs/flows/README.md`, `system-overview` when selected) so tree and
   navigation stay coherent.
5. **Add connections** — wire cross-links, flow-index composition /
   families, and related-document pointers so new or reorganized flows and
   docs are never left as orphans. Per-document wiring:
   [`writing.md`](writing.md) "Write one document" (step 10).
6. **Do not treat `FRESH` as a hard skip when structure changed** — if new
   flows, new documents, or new connections touch a document's role in the
   tree, re-ground the affected connection / overview sections even when
   recorded source blobs still match. Blob freshness proves cited source
   files are unchanged; it does not prove the document's place in the
   documentation graph is still correct. Same for illustration
   coverage: a `FRESH` document missing any view its `illustration_views`
   declares must gain that view on this revise. Blob freshness does not
   prove the document answers every reader question its type owes.
7. **Triage unmanaged documents** — detect foreign docs and run the triage
   exactly as owned in
   [`../references/docs-tree.md`](../references/docs-tree.md) "Unmanaged
   documents". On a structural revise the per-file keep/archive choice is a
   Turn 2 question ([`intake.md`](intake.md) "Turn structure"). The archive
   move itself is a file operation that keeps its own separate approval and
   never runs under `--auto-accept`. Already-recorded paths
   are baseline facts: never re-asked, never added to the plan, scaffold,
   or manifest. **A targeted revise (Revise objective) reports only the
   count** of untriaged foreign files (G6 in that section's gate table)
   and does not open the per-file triage. The count is a baseline
   finding, never blocking (see Completion below).

**Ordering for `/docforge-revise all`, with no task clause:** steps 1–7
run first (migration, staleness sync, template enforcement,
detect/catalog, missing docs, suitable-missing-audiences, big picture,
connections, unmanaged triage), then the flow pipeline with its mandatory
gate (below), then the annotated plan tree and writing. The flow gate
still precedes the first document write, as on a fresh run. A task clause
narrows which of steps 1–7 run — see [Revise objective](#revise-objective).

The flow pipeline and the revise steps overlap at three points. On `all`
each is performed **once**, by the step that owns it:

- the **annotated plan tree / execution-mode checkpoint** — shown once,
  after the flow gate has settled which flows are in, so a single tree
  covers both the catalog delta and the flow delta;
- the **big-picture refresh** (`docs/flows/README.md` render, overview and
  index docs whose flow counts or links changed) — folded into step 4;
- **missing flow-related dynamic documents** — folded into step 3.

The flow pipeline contributes its precheck, harvest, organize, analyze,
gate, and writes; it does not open a second tree or a second big-picture
pass.

**Update / refresh of one named document** is the minimal exception:
blob-first, no rediscovery, unless that document is untracked or deviates
from the current template (step 1b).

### Template rewrite mechanics

A template rewrite runs in one pass per document:

1. Scaffold the **newest** template for the document
   (`scaffold_docs.{py,js} --document <id>`; see
   [`../runtime/documents/README.md`](../runtime/documents/README.md)) —
   never the old one.
2. Migrate still-valid prose into the matching new sections; drop obsolete
   sections and outdated formats; adopt every new required section. When a
   dropped section held an illustration that no longer fits the new
   template's illustration budget, check
   [`../references/illustration.md`](../references/illustration.md)'s
   table-vs-diagram guidance before treating its information as obsolete.
   Recasting the same facts as a table in the matching new section is a
   valid migration outcome, not only verbatim-move-or-drop.
3. Re-ground the rewritten document from evidence (one section per claim
   heading), replace scaffold markers and typed tokens, then run the
   mechanical gate (`lint_document.{py,js}` with the contract's
   required-heading set), the independent audit, and complete it.

The newest template decides the result. A rewritten document that still
carries the old structure, format, or content has not been rewritten. Fix
it before moving on.

## Revise objective

Scope (below) answers *where* a revise works. A revise invocation may
also carry a **task clause** — a stated purpose that answers *what work*
— and **a task clause closes every gate it does not name.** This section
defines task clauses, the gates they close or leave open, and the
invariants no task clause waives.

### Recognizing a task clause

A revise request carries a task clause when it names an operation on
**document content** and does not also name a change to the project's
**documented scope**.

| Names… | Reads as | Examples |
|---|---|---|
| An operation on document content | **Task clause** → targeted revise | "add more diagrams", "fix the broken links", "bring the docs to the current template", "re-ground the stale sections", "tighten the wording in architecture" |
| A change to documented scope | **No task clause** → structural revise | A tier, a technology, layout, audiences, which flows are documented, whole document types, "re-scan", "re-detect", "revise everything" |

- **Both present** → structural revise (the superset); the named task
  runs inside it.
- **Neither** (a bare scope argument, e.g. `/docforge-revise all`) →
  structural.
- **Ambiguous** → ask **one** single-select in Turn 1 — *"Just `<task>`,
  or a full structural refresh?"* — never the full question pack.

Scope and a task clause **compose**; neither overrides the other:
`/docforge-revise flow "fix the links"` is link work on flow documents
only; `/docforge-revise architecture "add diagrams"` is illustration
work in the architecture group only. Of the tools a selector below uses,
only `scaffold_docs --dry-run` takes `--group`; `check_staleness` and
`link_sources` do not. Apply the area filter **agent-side**,
after the selector runs tree-wide. State that filtering step
when narrating a scoped targeted revise; unstated agent-side filtering
breeds scope bugs.

### The six gates a task clause can close

| Gate | Cost to the user | Opens when |
|---|---|---|
| **G1 Profile discovery** — `--emit-gate-pack`, the discovery gate, the Delivers / Runs on / Built with / Behaviors controls | 4 controls + a reasoning pass | No task clause, **or** the task names project identity, **or** the user asks to re-detect |
| **G2 Scale / layout** — re-derivation + the Layout control | 1 control | Same as G1 |
| **G3 Tier** — the Tier control | 1 control | The invocation names a tier, **or** the task asks for more/less coverage, **or** G1 opened and found a tier-unlocking profile |
| **G4 Flow pipeline** — flow-mode question, harvest, selection gate | 1 control + the mandatory gate | Scope is `flow`/`all` with no task clause, **or** the task changes **which** flows are documented |
| **G5 Output audience** — the suitable-missing-audience control | 1 control | Newly **selected** documents require audiences the manifest lacks |
| **G6 Unmanaged-document triage** — keep/archive, once per foreign `.md` | 1 control **per file** | No task clause. A targeted run reports the count only |

**G4's sub-rule.** The gate opens when the task changes *which* flows are
documented ("we have new flows", "re-analyze flows"). It stays closed
when the task changes *how existing flow documents read* (diagrams,
wording, template); that is a writing change, not a selection change.
G4 closed is not a waiver of the mandatory flow selection gate ("Flow
selection is a mandatory gate" above). That gate is mandatory *whenever
the pipeline runs*. A targeted revise never runs the pipeline, so it
changes no flow selection and there is nothing to gate away. G4 closed
also suppresses flow rows from the plan tree. A targeted revise never
reaches the point where the flow index and its stubs are (re)written, so
the tree states *"flow index not re-derived on this run"* instead of
silently showing counts from the stored index. A targeted illustration
revise that does touch `docs/flows/*.md` (flow types declare
sequence-diagram views) still runs the ordinary flow-index write-back
after that document passes its audit
([`../references/graph/flow-derivation.md`](../references/graph/flow-derivation.md)
"Combined selection/research gate and write-back"). That write-back belongs to *writing a
flow document*, not to the pipeline, so it still runs with G4 closed.

A finding that is **not** material by the re-opening table further below
is reported, and the task finishes; widening is offered as a next step,
never applied. Never stay quiet about either case.

### Detection still runs — as an advisory, never a control

Targeted mode runs `detect_profiles --json` **plain** — no
`--emit-gate-pack`, no discovery gate (its promote/demote judgment has no
control to feed without the gate pack). The plain `--json` branch still
emits `detections[]` carrying `confidence` and `match_strength`. Detection
is never skipped; only its consumer changes:

- The gate pack's `scale` field (what [`intake.md`](intake.md)
  "Discovery brief" reads for layout re-derivation) exists only on the
  `--emit-gate-pack` branch. Skipping the gate pack closes G2
  automatically, not by a separate rule. The discovery brief's
  scale line falls back to reporting the manifest's own `project.scale`
  as a baseline fact.
- The weak-cue peer amplification (offering `persistence` / `ai-ml` as
  peers for a shared path noun) lives only in `--emit-gate-pack` and
  never fires in targeted mode either.

The output becomes one advisory line in the discovery brief, owned by
[`intake.md`](intake.md) "Discovery brief":

```
Detection notes (not applied): react, kubernetes-helm show strong evidence but
are unselected. Ask for a structural revise to act on these.
```

Use **strong evidence** (`match_strength`), never "confirmed": detection
and the gate only ever propose profiles. Drop "gate-promoted"
wording in targeted mode; that branch is unreachable without the
gate pack.

### How the document set is decided

Two kinds of task clause decide the written set differently:

**Computed-set tasks** — a runtime finding names the documents:

| Task | Selector | Verified basis |
|---|---|---|
| staleness | blocking `check_staleness` verdicts (`STALE`/`MISSING`/`NO_BLOB`/`UNTRACKED`) | [`../references/provenance-tracking.md`](../references/provenance-tracking.md) "Staleness results" |
| illustration *(gap-filling)* | documents missing a declared view, matched by form | `scaffold_docs --audit`'s `illustration coverage` finding |
| internal links | `scaffold_docs --audit`'s `broken links` finding + `dashboard scan`'s `broken_link` | [`dashboard.md`](dashboard.md) |
| connections | `section cohesion`, `readme child coverage`, `duplicate-content` | [`validation.md`](validation.md) "Whole-tree gate" |

**Named-set tasks** — no runtime finding can express the request, so the
user's words name the set (an area, or specific documents). If neither a
selector nor a name resolves it, ask the "which documents?" question in
"What a targeted revise asks" below.

| Task | Why it cannot be computed |
|---|---|
| illustration *(beyond declared views)* | Coverage is **binary**: a document satisfying every declared view is not selectable, and [`../references/illustration.md`](../references/illustration.md) states there is deliberately **no cap** on illustration count — so "more" has no runtime meaning |
| prose / wording / tone | No finding exists |
| template conformance | Partly computable — see below |

**The illustration task has two branches, and the run picks by what it
finds:**

1. **Gap-filling (mechanical).** `scaffold_docs --audit` reports missing
   declared views → those documents, those views. Almost certainly the
   reported case.
2. **Beyond-declared (judgment).** The set comes from the named scope;
   apply [`illustration.md`](../references/illustration.md)'s relevance
   test per document — *which reader question does this answer that no
   other view here answers?* The plan tree names the proposed view and
   its reader question per document before writing, so the user approves
   actual diagrams, not a vague promise.

**Template conformance is a bounded agent pass, not a selector.**
Mechanical pre-filter = `contract_revision` drift (step 1a) +
`lint_document --require-heading` failures against `query_catalog
--route`. Everything else step 1b demands (section granularity,
tables/code blocks, typed-token discipline, keep-out boundaries) is
judgment. No stored template hash exists to detect "the template
itself changed" (the manifest keeps `scaffold_template`, a path). Apply
the mechanical pre-filter, then read only the pre-filtered set. That
bounds the expensive pass; it does not eliminate it.

### Reconcile still runs, with no dimension flags

`illustration_views` is hydrated onto manifest entries only by
`reconcile`'s `sync_dominant_forms`
([`../runtime/manifest/README.md`](../runtime/manifest/README.md)), so
the illustration selector needs a `reconcile` to have run first:
**targeted mode runs a no-flag `reconcile`.** Every omitted dimension
flag keeps its stored value ("Applying the answers to the manifest"
above). First-time hydration of `illustration_views` never demotes a
document. Any demotion that does occur reflects real catalog drift the
document owes: a document written when it owed one diagram is
not complete once it owes three.

Two consequences:

- Reconcile may add newly-applicable documents as `planned`. Those are
  **reported, never written**. A targeted plan tree contains only
  selector-picked or user-named documents. Nothing outside the tree is
  written.
- `reconcile` has **no `--dry-run`** (only `unmanaged` and `retire` do),
  so this is a real manifest write. Say so in the confirmation, before
  running it.

### What a targeted revise asks

Only two questions are standing — the only ones that can fire on every
targeted revise:

1. **Execution mode** — skipped when `--plan-only` / `--auto-accept` was
   given.
2. **Confirmation of the annotated plan tree** — see "Annotated plan
   tree" below, with the objective echoed back (next section).
   `update (illustration)`, `update (sources)`, `update (links)`, and
   `update (connections)` are agent-side reason overlays on that tree's
   base `update` action for a targeted run, the same way
   `rewrite (template)` is.

Every other question fires only on its stated condition, and each is one
scoped question, never a pack:

3. **"Just `<task>`, or a full structural refresh?"** — one single-select
   in Turn 1, only when the task clause is ambiguous ("Recognizing a task
   clause" above).
4. **The baseline choice** — structural revise first, or targeted anyway —
   only when the tree was never completed ("Precondition: a targeted revise
   needs a completed baseline" below).
5. **"Which documents?"** — only when neither a selector nor the user's
   words resolve the set (Named-set tasks above).
6. **One re-opened-gate question per gate** (G1–G6) — only when the
   evidence makes that gate material ("When a closed gate re-opens" below).

Side-effect approvals (an archive or retirement move, research, an index
build) are not questions of the targeted revise; they are the gates in the
[flag → gate matrix](../flags.md#flag--gate-matrix) and fire wherever that
step runs.

### The objective is echoed back and contestable

A targeted revise must not become a *new* silent default. The discovery
brief opens with the classification as a fact the user can overturn at
the confirmation point:

```
Objective: add illustrations (targeted). Profiles, tier, layout, audiences, and
the flow index are baseline facts on this run — ask for a full structural
refresh to reopen them.
```

The run still stops, shows one confirmation, and waits. Only the set of
controls narrows, and that narrowing is stated, not hidden.

### When a closed gate re-opens

A closed gate is not permanent. It **re-opens when the evidence makes it
material to the task at hand**, and then it asks in line, not in a
footnote after the work is done.

1. **It re-opens as ONE scoped question, never the full pack.** Reopening
   G1 asks about the one profile that matters — not all four dimensions.
2. **It states why.** *"`kafka-streams` shows strong evidence and would
   add two document types that declare their own diagrams — the
   illustration work would be done against a stale document set. Include
   it?"*
3. **It asks; it never acts.** Declining is a valid answer that lets the
   task proceed on the original, narrower set.

| Gate | Re-opens when |
|---|---|
| **G1** | A strong-evidence unselected profile would **change the task's document set** — add types, or change the views/contracts of types the task touches |
| **G2** | Layout drift would change the **target paths the task writes to** (compact↔standard moves `docs/x/README.md` ↔ `docs/x.md`) |
| **G3** | The task asks for coverage the current tier does not include |
| **G4** | The task names flow documents **and** the flow index has missing candidates — the task would otherwise write against a stale flow set |
| **G5** | The task's document set includes a type whose catalog audiences the manifest lacks |
| **G6** | A foreign file collides with the task's document set (same path, or the same topic the task is about to write) |

A finding that is not material by this table is **reported, and the task
finishes** — no silent escalation, and no silent narrowing either.
Widening is always offered as a next step, never applied.

### Precondition: a targeted revise needs a completed baseline

[`validation.md`](validation.md) "Completion criteria" requires every
selected document to be `complete` / `skipped` / `retired` before a run
is complete. Adopted legacy documents are never `complete` until the
revision path re-grounds, lints, and audits them. A targeted revise on a
never-completed tree touches only the documents the task
names and leaves the rest incomplete. The base plan tree
(`plan.document_action`) annotates every one of those `rewrite`, so
documents the task never asked to touch would dominate the confirmed tree.

When the baseline shows the tree was never completed (any document still
`planned` / `in_progress` / `generated`), say so and offer the choice:
(a) run the structural revise first (recommended), or (b) proceed
targeted anyway, accepting that the run ends with the tree still
incomplete. The user decides; never decide for them.

### Invariants a task clause never closes

1. `migrate_metadata` (unconditional, every path).
2. Provenance stamping / re-stamping for every section touched.
3. Lint + the independent audit for every document written.
4. The whole-tree gate is **run**, baseline and post-run (see Completion
   below).
5. The dashboard step at run completion, with exactly the exemptions owned
   by [`validation.md`](validation.md) "Dashboard auto-serve".
6. The untrusted-repository-data boundary.
7. Plan-tree display before writing. The tree is always shown; the pause
   on it follows the execution mode ([`planning.md`](planning.md) "Pre-write
   structure checkpoint"). The architecture pack confirmed at that same
   checkpoint is never waived.
8. Separately-approved retirement / unmanaged-archive **moves** — never
   under `--auto-accept`.
9. Flow-index write-back for any flow document written.

## Questions revise asks

Revise always **stops and asks first** — never proceed on silent defaults.
A **bare** `/docforge-revise` is the one exception: metadata-only
migration, asks nothing (see Commands below). Every other revise invocation
presents a discovery brief and a **delta-aware** question set before any
scope decision, detection, or writing — never a reflexive full re-ask.

`migrate_metadata.{py,js}` is the one thing that runs before the brief:
a mechanical, idempotent schema prerequisite, not a decision
([`validation.md`](validation.md) "Manifest and provenance"). The brief
reports the manifest's own tier and profiles, so the record must be at the
current schema first. Nothing else — no detection, no
reconcile, no scaffold, no write — precedes the question set.

Revise uses the same two-turn split as a fresh start
([`intake.md`](intake.md) "Turn structure" owns the exact per-turn
contents and pack rules). **A task clause changes which questions each
turn actually contains** — see [Revise objective](#revise-objective)
above — never the two-turn shape itself.

**Scope** (Turn 1) — `flow`, `<area>`, or `all` (pre-checked from
invocation; asked only for natural-language revise requests, never for a bare `/docforge-revise`).

**Flow mode** (Turn 1, single-select, only when the scope is `flow` or
`all` — or a natural-language revise that touches flows; `<area>` revise
never re-harvests and never asks):

- **Re-analyze flows** — full re-harvest from the provider plus a fresh
  deep analysis of every candidate. Recommended when the repository moved
  materially since the last flow pass.
- **Reuse existing flow analysis** — re-harvest only to catch **missing**
  candidates. Reuse stored summaries, organization, and analyses for
  everything already indexed. Analyze missing candidates
  before the selection prompt.

The answer governs steps 2–4 of `/docforge-revise flow` below. A reply
that leaves it unanswered → one flow-mode-only follow-up. **Never**
proceed with a silently assumed mode.

**Flow selection is a mandatory gate — `--auto-accept` never waives
it.** The add/remove/update selection prompt is always
shown and always awaited, exactly like the intake confirmation. Which
flows become documents is a scope decision, and the user must choose to
go ([`../references/graph/flow-derivation.md`](../references/graph/flow-derivation.md)
"Combined selection/research gate and write-back"). Only the execution-mode
pauses around the gate honor the flag.

[`intake.md`](intake.md) "Scope intake" owns the exact per-dimension rule —
which of Scope, Tier, Profiles, Output audience, and Execution mode get
asked versus reported as an unchanged baseline fact. Two exceptions live
there and apply here unchanged:

- **Tier-naming.** `/docforge-revise all`, or any invocation that names a
  tier, always shows the tier control and the selection-change preview
  below, even with no delta — unless a task clause is present and does
  not itself ask for more/less coverage, in which case G3 stays closed
  (see [Revise objective](#revise-objective)).
- **Execution mode.** Skipped only when the invocation already supplies
  `--plan-only` or `--auto-accept`.

After Turn 2, display one confirmation summary ([`intake.md`](intake.md))
covering every dimension, changed or unchanged. Wait for explicit
confirmation before continuing, even when every dimension
resolves unchanged. The summary answers only what is in question.

Ask the **unmanaged-document triage** (step 7) in Turn 2 when this
revise finds foreign docs ([`intake.md`](intake.md) "Turn structure").
The summary reports each answer as a fact. The archive move keeps its own
separate approval; `--auto-accept` never authorizes it.

### Applying the answers to the manifest

First-time answers are stored in manifest metadata (`project.tier`,
`project.profiles`). Revise displays those current values separately and
lets the user request only changes: change tier, add selections, remove
selections. Anything missing or newly applicable is generated as a
recommended add action. Apply the confirmed result mechanically with
`manage_manifest.{py,js} reconcile` (see
[`../runtime/manifest/README.md`](../runtime/manifest/README.md)):

```sh
python3 runtime/cli/python/manage_manifest.py reconcile --repo <repo> \
  [--tier <spine|diligence|portfolio>] \
  [--scale-class <small|medium|large>] [--layout <compact|standard>] \
  [--shape <id> ...] [--platform <id> ...] [--framework <id> ...] \
  [--concern <id> ...] [--audience <id> ...]
```

Rules:

- Omitted dimension flags keep the manifest's current values, including the
  scale record. Reconcile only rewrites `project.scale` when
  `--scale-class` or `--layout` is passed.
- Pass `--audience none` (or the matching dimension flag with `none`) to
  clear that dimension entirely.
- A scale flag records `decided_by: "user"` with fresh `signals` and the
  detected class preserved as `detected_class`.
- Changing the tier **to** `portfolio` on a compact manifest also changes
  the layout to `standard`; compact covers Spine and Diligence only
  ([`../references/docs-tree.md`](../references/docs-tree.md) "Compact
  layout"). Reconcile records `decided_by: "tier-constraint"`, re-plans the
  folded members, and reports the merged entries as removed or retire
  candidates. Show both the tier change and the layout change in the
  selection-change preview; never apply the layout change silently. An
  explicit `--layout compact` with `--tier portfolio` is rejected outright.
- Newly applicable documents are added as `planned` in write order.
- Planned documents that are no longer applicable are removed from the
  plan (`removed-planned` in the report).
- Written, skipped, and dynamic documents are always preserved. Reconcile
  never deletes content or dynamic instances. **Written** static documents
  that fall out of the selection are reported as `retire` candidates (never
  touched by reconcile itself). Retirement is a separate, explicitly
  approved step after the delta is confirmed — see Retirement below.
- Ancestor indexes are recomputed with the new selection.
- Kept documents have their catalog-owned metadata refreshed (title,
  template, instruction, depth, write order, audit profile, requires);
  written documents whose `contract_revision` drifted are demoted to
  `in_progress` with cleared audits and reported under `contract-updated`.
  Re-ground them as in step 1a even when source blobs are `FRESH`.
- `--group` behaves like every other dimension flag: omitted keeps the
  manifest's stored scope, `--group none` clears it back to every group.
  **`/docforge-revise <area>` never passes `--group`** — see "Area scope
  is not group scope" below.
- The command prints the delta: a counts summary first (`3 add, 2
  retire`), then the detail lines
  (tier, profiles, added, removed-planned, retire, contract-updated, kept)
  and the annotated plan tree. Then continue with `scaffold_docs.{py,js}
  --dry-run --revise` and the writing workflow.

### Area scope is not group scope

`project.groups` is a **persistent scope**. Narrowing it means those areas
are no longer part of this repository's documentation, so every written
document in a dropped area becomes a `retire` candidate.
`<area>` is a **transient work filter**: it narrows which in-scope
documents this run writes and nothing else.

`/docforge-revise architecture` passing `--group architecture` to
reconcile would nominate the entire rest of the written tree for
retirement. So it never does: reconcile runs with no `--group` (the
omitted-flag rule above keeps the stored scope), and only the write step
is narrowed. Only intake, or an explicit widen/narrow request, changes
`project.groups`.

Valid `<area>` values are the catalog group ids and their aliases, from
`query_catalog.{py,js} --groups`. An unknown area is an error that lists
the allowlist. It never falls back to a full-tree revise. `flow` and
`flows` are **reserved** for the flow pipeline (harvest → organize →
derive → write), which is strictly more than revising the `flows` group.
Neither is an area.

### Architecture revision

`/docforge-revise architecture` refreshes only the affected ledger blocks and
documents, never the whole architecture corpus:

1. **Resume from the persisted ledger.** Load `.docforge/architecture-plan.json`
   (schema 1.0) instead of re-planning from scratch. Re-run
   `architecture_plan validate --repo <repo>` to confirm the ledger is
   mechanically sound, then apply the revise scope to the affected
   documents.
2. **Research stays gated.** Re-fetch external sources only when
   research remains authorized for the run (an explicit `--research` flag).
   If research is declined or unavailable, preserve unchanged external
   references but mark sections whose claims require revalidation as
   `needs_review`. Never update them from memory.
3. **Only affected blocks re-ground.** A subsystem change re-grounds that
   subsystem's document and the ledger rows it owns. Unrelated architecture
   documents keep `FRESH` provenance and are not regenerated. The pack audit
   checks cross-block edges that the change touches.
4. **Pack audit repeats.** After the affected documents pass their
   individual audits, repeat the architecture-pack audit
   (`architecture_plan audit --repo <repo> --verdict <PASS|FAIL>
   --report <path>`) to re-establish cross-document consistency. The
   architecture group cannot complete without it.

## Annotated plan tree

Before any writing, revise (and fresh-start planning) displays the plan
tree with a per-document action comment. `scaffold_docs.{py,js} --dry-run --revise` (backed by
`plan.document_action`) produces this **base** tree from status and
provenance alone; it has no notion of *why* a document rewrites. Overlay a
reason annotation onto that base action before display. `rewrite (template)`
below is already an agent-side overlay on the CLI's base tree, not CLI
output:

- `add` — not planned yet, or planned with no file (will be scaffolded).
- `update` — file exists; changed sections will be re-ground.
- `rewrite` — full re-ground (provenance missing/unparseable, status is
  `in_progress` / `needs_review`, or structure / format / content deviates
  from the current template per step 1b). Annotate a template rewrite
  `rewrite (template)` in the tree, so the user sees which documents move
  to the newest template instead of being patched.
- `unchanged` — fresh with valid provenance; re-checked only when a
  structural change touches it.
- `skip` — explicitly skipped.
- `retire` — **written** but no longer selected (tier downgrade, profile /
  audience removal, or a layout switch). The entry stays in the manifest.
  The approved retire step moves or deletes the file, destination shown
  per Retirement below.
- `removed-planned` — planned, never written; dropped from the plan.
- `split` — compact → standard layout: one merged file becomes its N
  component files.
- `merge` — standard → compact layout: N component files become one
  merged file.

Selected flows (main-priority after the selection gate) are listed under a `Flows:` section mapping each flow
to its document path (`docs/flows/<slug>.md`) with the same action
annotation. Compact layout: the path is the merged file's anchor instead
(`docs/flows.md#<slug>`), and a flow over `COMPACT_DYNAMIC_CAP` is listed
as a matrix row. Run it directly with `scaffold_docs.{py,js} --dry-run
--revise`.

## Retirement

Three selection changes retire documents through this one mechanism:
a **tier downgrade**, a **profile or audience removal**, and a
**compact↔standard layout switch**. `reconcile` reports every affected
written document as a `retire` candidate before anything moves. The
retirement itself is a separate step the user explicitly approves.

Two destinations, chosen per run:

- **Move to the git-ignored obsolete location (default)** —
  `.docforge/obsolete/<year>/` (same relative path below the year folder).
  `.docforge/` already has maintained ignore machinery, so nothing is
  added to the repository's own `.gitignore`. The location is outside
  `docs/`, so the dashboard and the audit's `unexpected` check skip it.
- **Delete** — remove the file entirely. Offered as an explicit
  choice; never the default.

Apply an approved retirement mechanically:

```sh
python3 runtime/cli/python/manage_manifest.py retire --repo <repo> \
  --doc <id> [--doc <id> ...] --mode obsolete|delete [--dry-run]
```

Both modes are file operations: **always explicitly approved, never under
`--auto-accept`**, consistent with the
[flag → gate matrix](../flags.md#flag--gate-matrix) ("File archive /
deletion" row). Reconcile itself still never deletes
content; retirement runs only after the delta is confirmed. Keep the manifest
entry with `status: retired`, `retired_at`, and (for `obsolete`)
the `retired_destination` path, so a later revise
can report what happened and where the content went. A `retired` document
is excluded from the whole-tree gate's coverage expectations exactly like
a `skipped` one. A later selection change that re-selects a retired
document returns it to `planned` for a fresh scaffold.

Distinct from `docs/_archive/<year>/`, which stays tracked,
audit-known, and used for unmanaged (user-authored) document triage.
Retired documents are Docforge-generated content leaving scope, so they get
a different destination.

## Commands

### `/docforge-revise`

| Invocation | Behavior |
|---|---|
| `/docforge-revise` | **Metadata-only migration**: upgrade the manifest to current schema/version via `migrate_metadata.{py,js}`. No scope question, no detection, no writing, no dashboard (see below) |
| `/docforge-revise all` / `/docforge-revise <area>` | Run `migrate_metadata.{py,js}` first (see [`validation.md`](validation.md) "Manifest and provenance"), then apply the revise meaning above in scope — including the suitable-missing-audiences prompt (step 3a) after detect/catalog finds missing, new, or updated docs. Manifest has no audiences → run the full audience multi-select. `all` additionally asks the flow mode question and runs the full flow pipeline from its `--need flow` precheck onward (see `/docforge-revise flow` below), in scope with everything else and with the overlaps merged per the Ordering note above; `<area>` never does. |
| `/docforge-revise flow` | Run `migrate_metadata.{py,js}` first, then the full flow pipeline (see below) |

### Bare `/docforge-revise` — metadata-only migration

A bare `/docforge-revise` (no scope argument) only migrates/upgrades
manifest metadata. It asks no questions, does no detection or rediscovery,
writes no documents, and never starts the dashboard.

1. Run the read-only preview:
   `migrate_metadata.{py,js} --repo <repo> --dry-run`.
2. Migration is unconditional: upgrade to 3.11 / provenance 2.2. Version
   list, sidecar moves, scale-record backfill, and legacy re-registration
   mechanics: [`validation.md`](validation.md) "Manifest and provenance".
   The `--dry-run` preview lists the moves before anything is written.
3. Manifest already current → report that nothing needed migrating and
   stop. Optionally point at the scoped invocations (`/docforge-revise
   all`, `<area>`, `flow`) for a structural refresh.

Flag effects on this path are owned by [`flags.md`](../flags.md).

#### Flags

Every flag, including its revise-specific effect and the files
`--plan-only` writes on each revise path, is defined in
[`flags.md`](../flags.md). Flags combine with a scope argument, e.g.
`/docforge-revise flow --plan-only`.

Migration re-registers legacy manifests the same way as the bare
path ([`validation.md`](validation.md) "Manifest and provenance"). So a
revise run over an old manifest re-grounds and audits the adopted
documents like any other written tree (steps 1 / 1a / 1b above). A
task-clause revise over a manifest whose adopted documents never
completed hits the baseline precondition in [Revise
objective](#revise-objective). Offer the structural-revise-first choice
instead of running the task against a tree still full of
`generated`/`in_progress` entries.

The staleness sync runs `check_staleness.{py,js}`. Canonical invocations:
[`validation.md`](validation.md) "Manifest and provenance". Verdict
meanings:
[`../references/provenance-tracking.md`](../references/provenance-tracking.md)
"Staleness results". Unless `--plan-only`, it drives step 1 (re-ground what is
blocking), step 3 (add missing / newly selected documents), and steps 4–6
(refresh big-picture and connection surfaces). Step 6 overrides
freshness: a `FRESH` or `COSMETIC` section is preserved verbatim
only when this revise's new flows, documents, and connections leave it
untouched.

## Update one document

Natural-language **update** or **refresh** of a **named** document uses
this path — not full revise rediscovery.

**Unmanaged documents.** Named document has no manifest entry (or is
recorded in `project.unmanaged_docs`) → it is an unmanaged doc. Update
its content in place with the normal grounding and writing quality
([`writing.md`](writing.md) craft, without a manifest entry), but
**never** add it to the manifest, never stamp Docforge provenance, and
keep (or record) it in `project.unmanaged_docs`. The file stays the
user's. File is foreign and not yet recorded → ask the
keep-self-managed / archive triage first
([`../references/docs-tree.md`](../references/docs-tree.md) "Unmanaged
documents") and apply it with `manage_manifest.{py,js} unmanaged`, then
update the doc wherever it now lives.

1. Run `migrate_metadata.{py,js}` first — see [`validation.md`](validation.md)
   "Manifest and provenance" (unconditional, even for a single-document
   update).
2. Scan only that document — `check_staleness.{py,js}` with
   `--document <id|path> --sync-provenance --json` (canonical
   invocations: [`validation.md`](validation.md) "Manifest and
   provenance").
3. Branch on the result (verdict meanings:
   [`../references/provenance-tracking.md`](../references/provenance-tracking.md)
   "Staleness results"):
   - all `FRESH` or `COSMETIC` → report that recorded sources are
     unchanged. Do not rewrite
     unless the user also asked for wording edits unrelated to source
     drift, the document's structure / format / content deviates from
     the current template (step 1b) — then rewrite to the template — or
     the document's declared `dominant_form` warrants a visual the file
     does not carry (below).
   - blocking `PARTIAL` (`STALE` / `MISSING` / `NO_BLOB`) → open only
     the listed section ids and their source files; re-ground those
     sections; keep every `FRESH` and `COSMETIC` section verbatim;
     restamp provenance for changed sections (see
     [`writing.md`](writing.md) stamp recipe and
     [`../references/provenance-tracking.md`](../references/provenance-tracking.md)).
   - `UNTRACKED` / empty sections / `UNPARSEABLE` → full re-ground and
     stamp via [`writing.md`](writing.md).
4. **Illustration coverage is structural, never a blob check** — in every
   branch above, verify each view the manifest entry's
   `illustration_views` declares against the file, **by form**: a declared
   `sequenceDiagram` is not satisfied by a layout tree that happens to be
   present. Missing → author that view in its named section from the
   instruction's `## Illustration` block and `illustration.md`'s budget, in
   the same pass, without touching `FRESH`/`COSMETIC` section prose. A view
   marked `required: false` is authored only when its evidence exists. This
   makes an already-written, under-illustrated document gain the
   views it owes on the next revise.
5. **Re-expand source links** — run `link_sources.{py,js} --write` for the
   document (see [`writing.md`](writing.md)). This expands only the
   **unexpanded authoring form** of a link into a permalink pinned to the
   current commit. It skips `https?://` links. Once a document
   is written its links are already permalinks, and this pass does not
   re-examine or re-validate them; it is not a re-validation mode. A
   document whose sources are `FRESH` still gets this, because a newly
   written section can still carry unexpanded authoring-form links to pin.
   (A real re-validation mode for already-permalinked references is a
   runtime gap, tracked separately, not built here.)
6. Run mechanical lint, independent audit, and manifest status updates.

Graph precheck still applies when the document's `requires` list demands
it.

## `/docforge-revise flow`

Natural-language **revise flow**, with no task clause, always runs the
**full** flow pipeline below. It is not a blob-only pass. A task clause
that changes only how existing flow documents read, not which flows are
documented, keeps G4 closed instead ([Revise objective](#revise-objective)
"G4's sub-rule") and never reaches this pipeline. New flow connections force
re-ground of existing flow docs and big-picture surfaces even when their cited
`git_blob` values are still `FRESH`. At `spine`, the pipeline still
harvests but stops at the matrix render: no gate, no selection prompt
([`../references/graph/flow-derivation.md`](../references/graph/flow-derivation.md)
"Flow pipeline").

The **flow mode question** is answered in Turn 1 — see "Questions revise
asks". The **flow selection gate** is mandatory ([`../flags.md`](../flags.md));
only the execution-mode pauses around the gate honor the flag.

Run the canonical pipeline — precheck → harvest/import → organize →
v3 analyze/cold-review/adjudicate → combined selection/research gate →
apply-analysis → write → pack audit → write-back → render — exactly as
[`../references/graph/flow-derivation.md`](../references/graph/flow-derivation.md)
"Flow pipeline" specifies (every command and flag, the analysis depth rule,
the prompt's contents and `--main-limit` budget, the `update`
promote/demote/decline mapping).

Revise differs from a fresh start in five places, and only these:

- **Migration first.** `migrate_metadata.{py,js}` runs before the
  pipeline's precheck, as on every revise path
  ([`validation.md`](validation.md) "Manifest and provenance").
- **The flow-mode answer selects the harvest verb.** Re-analyze →
  `flow_index.{py,js} harvest`, a full re-harvest whose rows supersede
  every stored analysis. Reuse → `flow_index.{py,js} revise`, which
  catches **missing** candidates only; existing rows keep their stored
  status, priority, organization, `summary`, and `written_at`.
- **The same answer selects analysis breadth.** Re-analyze → the full deep
  v3 pack for main-priority standalone rows. Reuse → load
  `.docforge/flow-analysis.json`, validate it with `flow_analysis validate`,
  and investigate only missing, stale, `legacy-needs-analysis`, or newly
  promoted cards. Existing cards preserve their evidence-specific
  `document_design`; missing deep facts are never synthesized during upgrade.
  Deferred rows get summary-level context either way.
- **Per-row actions are add / remove / update**, not the fresh start's
  promote / demote / skip: **add** for missing or newly promoted
  candidates (analyzed first), **remove** for selected rows the user
  drops, **update** for documented flows whose `check_staleness` reports
  blocking sections or whose composition / connections changed. Unchanged
  rows are baseline facts, never re-asked.
- **Apply order is `revise` → `flow_analysis import/decide` → `flow_index
  apply-analysis` → `update` → `manage_manifest add`.** The
  re-harvest must land in the real index before `update` touches a row;
  `update` fails on an id the index has never seen. When the added
  documents include flow-related types the manifest's audiences do not
  cover, run the suitable-missing-audiences prompt (step 3a) before
  writing — e.g. Business analysts for `ba_process_flows`.

Writing the selected flows follows [`writing.md`](writing.md) in
`write_order`, with one revise-specific rule: an **updated** documented flow
limits source rework to its blocking / untracked sections
([`../references/provenance-tracking.md`](../references/provenance-tracking.md)
"Staleness results"). It still re-grounds connection, composition, and
cross-link sections when the index or its neighbors changed, even on `FRESH`
blobs. It is rewritten to the current `flow` template when its shape has
drifted (step 1b), never patched in place. Its reviser reads the existing
analysis card first, so a prose revision does not erase the original evidence
boundaries, chosen modules, diagram questions, or explicit gaps. If those
have changed, re-adjudicate the card before touching the artifact.

Distinct from `/docforge-revise <area>`, which does not re-harvest the
flow index, never asks the flow mode question, and still applies the
revise meaning (staleness, missing docs, big picture, connections)
inside that area.

## Completion

After the last document in scope passes its independent audit, finish the
run exactly as [`validation.md`](validation.md) "Completion criteria" and
"Dashboard auto-serve" define — the one owner of run completion (structural
and targeted, including the targeted revise's baseline-diffed gate) and of
every dashboard exemption. A targeted revise runs the whole-tree gate twice:
once before writing (the baseline) and once after.
