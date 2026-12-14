# Flow indexing and derivation

Flow discovery has two layers. The **flow index** lists every evidence-backed
candidate, including deferred work. A **flow document** is a deep analysis of
one main standalone candidate (or a composed parent). Never turn every graph
node or GitNexus Process into a document.

## What counts as a step

A step is **one hop in the graph, carrying a `file` and (where the source has
it) a `line`**. "Content is indexed into Elasticsearch → `src/lib/utils/searchUtils.lib.js`"
is a paraphrase of a subsystem, not a step. `indexContent` at
`src/lib/utils/searchUtils.lib.js:88` is a step.

Division of labour:

| Layer | Owns | Never |
|---|---|---|
| The scripts | Entry-point ranking, ordered call chains, `file:line` per hop | Business naming |
| The agent/LLM | Outcome, actors, branch conditions, rules, failures | Inventing step order |

If the graph cannot evidence an ordered chain, say so in the index and leave
the flow a `candidate`. Do not narrate one. Every step in a v2 analysis
records `evidence: "graph"` (walked out of the code graph) or
`"source"` (read in a file). A step with neither a locator nor a source
citation is not a documented step.

## Build the complete index

Run:

```sh
python3 runtime/cli/python/flow_index.py harvest --repo <repo> \
node runtime/cli/js/flow_index.js harvest --repo <repo> \
# bun  runtime/cli/js/flow_index.js harvest --repo <repo> \
# deno run -A runtime/cli/js/flow_index.js harvest --repo <repo> \
  [--main-limit N]  # default follows project.scale.class: 15 / 25 / 40

python3 runtime/cli/python/flow_index.py revise --repo <repo> \
node runtime/cli/js/flow_index.js revise --repo <repo> \
# bun  runtime/cli/js/flow_index.js revise --repo <repo> \
# deno run -A runtime/cli/js/flow_index.js revise --repo <repo> \
  [--main-limit N]  # default follows project.scale.class: 15 / 25 / 40
```

`--main-limit` defaults are **scale-aware**. The deep-dive document budget
follows `project.scale.class` from the manifest (small 15, medium 25,
large 40; fallback 15 when the manifest is missing or names an unknown
class). An explicit `--main-limit` always wins. 0 / negative counts as
"not passed". `--max-flows` on `derive_flow_graph prepare` scales the same
way (small 15, medium 30, large 50).

There are no provider flags, but the session lock decides whose evidence is
read. With a provider locked in `manifest["graph"]`, harvest collects that
provider's flow evidence and leaves other providers' artifacts alone. It falls
through only if the locked provider yields nothing, and names the fallback in
`sources`. Without a lock, harvest and revise discover whatever flow
evidence the repository holds. Understand Anything `.ua/domain-graph.json`
and `.ua/knowledge-graph.json` are read in place. GitNexus flows arrive as
the auto-discovered interchange `.docforge/tmp/gitnexus-flows.json` (see
below). A code graph without native flows contributes derived candidates
through `flow_index import --analysis` (see "Derived candidates").

The Node command uses `flow_index.js` (scripts and README:
[`../../runtime/flows/README.md`](../../runtime/flows/README.md)). Harvest
writes `.docforge/flow-index.json` (schema **1.4**; a 1.1–1.3 index is upgraded
additively on load) during repository discovery with `main` / `deferred`
priorities. Revise:

- re-harvests and merges with the existing index (preserving `documented`,
  `skipped`, written `summary` / `written_at`);
- sets other rows to `placeholder`;
- creates stub markdown **only for main-priority standalone** placeholders;
- prunes orphan scaffold stubs for deferred/`index_only`/`member` rows;
- prints a NOTICE listing main standalone flows eligible for full
  documentation.

Bare verb symbols (`get`, `save`, `create`, …) receive deterministic
`{module}-{symbol}` slugs when a module path is available. This prevents
`save-2.md`-style collisions.

After the manifest tree passes the plan gate and `flows_index` reaches
its write turn, run `flow_index.{py,js} render --repo <repo>`. It projects the
machine record into `docs/flows/README.md`. Rendering is document writing and
never precedes the plan gate.

For GitNexus, a **command** produces the deterministic interchange at
`.docforge/tmp/gitnexus-flows.json`, not a hand edit:

```sh
python3 runtime/cli/python/graph_source_gitnexus_reader.py --repo <repo> --interchange
node runtime/cli/js/graph_source_gitnexus_reader.js --repo <repo> --interchange
```

or emit the same shape from the GitNexus MCP/cypher interface
([`graph-source-gitnexus.md`](graph-source-gitnexus.md)). Harvest discovers it
automatically; there is no CLI flag. When a GitNexus index is ready and the
interchange is absent, `flow_index harvest` **fails naming this command**. It
never silently skips a native flow source.

The interchange carries `Route`, `Process`, and `Community` properties.
Processes are heuristic Entry-to-Terminal paths, not business flows. Group them
by `entryPointId`. Keep the terminal set and community crossing as reach
evidence. Emit one candidate per entry. Each process carries its ordered
`STEP_IN_PROCESS` steps. Harvest merges them across processes sharing an entry,
de-duplicates the shared early hops, and stores the sequence in `evidence`.
`stepCount` stays the fallback for an interchange produced without `steps`.
Community **IDs** stay distinct for boundary/reach math. Area strings and the
compact `.docforge/tmp/communities.md` table collapse duplicate
`heuristicLabel` values, so agent/LLM analysis is not flooded. After exact
`entry_ref` merge, harvest and revise also merge near-duplicate candidates:
same `filePath` + `slugify(name)`, or the same lowercased signature. On
merge, union evidence and unique area labels; prefer confirmed confidence.
The deterministic interchange object is:

```json
{
  "routes": [{"id": "route-id", "path": "GET /items", "filePath": "src/api.ts", "symbol": "listItems"}],
  "processes": [{"id": "proc-id", "entryPointId": "Function:src/api.ts:listItems", "terminalId": "Function:src/db.ts:query", "processType": "cross_community", "stepCount": 4, "communities": ["comm-api", "comm-db"],
                 "steps": [{"order": 1, "nodeId": "Function:src/api.ts:listItems", "filePath": "src/api.ts", "symbol": "listItems"}]}],
  "communities": [{"id": "comm-api", "heuristicLabel": "API"}]
}
```

`steps` is optional for back-compatibility. Without it, a native ordered
process shrinks to a number.

For Understand Anything, native `domain-graph.json` flow nodes are confirmed
candidates: authoritative but possibly incomplete. Scan
`knowledge-graph.json` for more candidates through presentation/API and
application/service layer membership, tour context, and entry-like
file/symbol names. A knowledge graph with only `contains` edges supplies
structure, not an ordered call flow.

## Derived candidates

When the selected code graph has no native flow evidence (CodeGraph-only,
or any provider without native flows), flows still come from the available
code graph. Candidates are derived, then imported into the index, so the
write-start selection gate works for every provider.

**CodeGraph is not data-free here.** `graph_source_codegraph_reader` reads
`.codegraph/codegraph.db` read-only and supplies ranked entry points plus
ordered call chains. So `harvest` works on a CodeGraph-only repository, and
`prepare` emits real clusters, not an instruction to go look. Each
cluster's `paths` are ordered hops with `file` and `line`: the step skeleton.
The analyzer names the outcome and confirms branches, rules, and failures
against source or `codegraph_explore`. It does **not** invent the order.

Two limits:

- Chains stop where CodeGraph stops. Method dispatch through a service object
  (`contentService.getActivities()`) resolves to the object, not the method, so
  a chain can end at a `constant`. Continue from there by reading the file.
- A self-recursive handler is a one-hop chain, not a deep one, because of the
  walk's cycle guard. Without the guard, a single self-edge fabricates a chain
  to the depth limit.

```sh
python3 runtime/cli/python/derive_flow_graph.py prepare --repo <repo> \
node runtime/cli/js/derive_flow_graph.js prepare --repo <repo> \
# …then the agent/LLM derives candidate rows into .docforge/tmp/derived-flow-analysis.json…
python3 runtime/cli/python/flow_index.py import --repo <repo> \
node runtime/cli/js/flow_index.js import --repo <repo> \
# bun  runtime/cli/js/flow_index.js import --repo <repo> \
# deno run -A runtime/cli/js/flow_index.js import --repo <repo> \
  --analysis .docforge/tmp/derived-flow-analysis.json [--main-limit 15]
```

### Derived candidate interchange (schema 2, legacy evidence)

Write `.docforge/tmp/derived-flow-analysis.json` in this shape. The older v1 shape
(`{name, entryPoint?, domain?, steps[{order, name, path?}]}`) still imports.
It has nowhere to put six of the seven facts
[`../../content/flows/flow.contract.md`](../../content/flows/flow.contract.md)
requires, so everything but the name and a step count was discarded on import.

```json
{ "schemaVersion": 2, "source": "codegraph",
  "flows": [{
    "name": "Crop an uploaded image",
    "domain": "ai",
    "outcome": "Caller receives a smart-cropped image derived from the upload",
    "trigger": {"kind": "http", "signature": "POST /smartCrop"},
    "actors": ["API client", "AI service"],
    "entryPoint": {"symbol": "smartCrop", "file": "src/modules/ai/ai.routes.js",
                   "line": 12, "nodeId": "route:1"},
    "steps": [{"order": 1, "name": "Route accepts the upload",
               "file": "src/modules/ai/ai.routes.js", "line": 12,
               "symbol": "smartCrop", "nodeId": "route:1", "evidence": "graph"}],
    "branches": [{"afterStep": 2, "condition": "payload missing image",
                  "goesTo": "400 response", "file": "…", "line": 44}],
    "rules":    [{"statement": "Images above 10MB are rejected", "file": "…", "line": 47}],
    "failures": [{"trigger": "vision API timeout", "handling": "retry once then 502",
                  "file": "…", "line": 96}]
  }]}
```

v2 requires `trigger.kind`, `outcome`, and a `file` on every step; import
refuses the pack otherwise and writes nothing.

`import`:

- builds `entry_ref` from `entryPoint`, taking signature and file from the
  same place, so the two always agree;
- sets `confidence: confirmed` only when **every** step carries a graph
  `nodeId`, so an LLM-only flow never outranks a graph-derived one;
- derives `reach.boundaries` from the distinct top-level directories the
  steps span;
- copies steps, branches, rules, failures, actors, and outcome into
  `evidence`.

The interchange seeds durable candidate rows. It is not the adaptive v3 deep
pack and cannot make a row analysis-ready. The later `flow_analysis` phase
keeps it as legacy evidence while investigators fill the missing guarantee,
runtime patterns, modules, gaps, and document design. Rows are finalized
(rank / slug / main budget), then merged with the existing index through the
same state-preserving merge `revise` uses. Documented and skipped rows keep
their status, summaries, and organization. New rows land as `placeholder`
rows awaiting the selection gate. Derived evidence is provisional: confirm
business rules against source before publishing deep-dive flow documents.

Every row records a normalized `entry_ref`, evidence, confidence, reach,
rank, `priority` (`main` or `deferred`), status (`main`, `deferred`,
`placeholder`, `documented`, or `skipped`), and organization fields:

| Field | Meaning |
| --- | --- |
| `display_name` | Reader-recognizable outcome (not a bare symbol) |
| `family` | Optional kebab group/folder key (`email`, `content`) |
| `doc_role` | `standalone` (own deep-dive), `member` (composed into parent), `index_only` (no stub) |
| `composed_into` | Parent flow id when `doc_role` is `member` |
| `doc_path` | Markdown path under `docs/flows/` (null for member/index_only) |

Harvest defaults: main → `standalone` + `docs/flows/{slug}.md`; deferred →
`index_only` + null path. Add only main-priority **standalone** rows as
dynamic deep-dive documents in the manifest. Deferred/`index_only` rows
stay in the index until promoted. Members stay in the index under their
parent.

## Organize names, families, and composition

After `harvest` or `revise`, and **before** deep-dive analysis, run the
organize step to settle naming and grouping:

```sh
python3 runtime/cli/python/flow_index.py organize emit --repo <repo>
node runtime/cli/js/flow_index.js organize emit --repo <repo>
# bun  runtime/cli/js/flow_index.js organize emit --repo <repo>
# deno run -A runtime/cli/js/flow_index.js organize emit --repo <repo>
# Agent writes .docforge/tmp/flow-organization.json from the pack
python3 runtime/cli/python/flow_index.py organize apply --repo <repo> \
node runtime/cli/js/flow_index.js organize apply --repo <repo> \
# bun  runtime/cli/js/flow_index.js organize apply --repo <repo> \
# deno run -A runtime/cli/js/flow_index.js organize apply --repo <repo> \
  --organization .docforge/tmp/flow-organization.json
```

`organize emit` writes a compact pack
(`.docforge/tmp/flow-organization-pack.json`) with entry refs, module hints,
ranks, and organization rules. The agent/LLM proposes:

- descriptive `display_name` / `slug` values
- `family` keys and optional `docs/flows/{family}/…` paths
- composition groups: small related ops become `doc_role: member` with
  `composed_into` pointing at a standalone parent (use `compose_members` on
  the parent update)

`organize apply` validates stable ids, slug uniqueness, and path shape. It
updates the index, moves or refreshes stubs, and prunes orphan scaffolds.

### Layout rules

- **Name** = business outcome; file slug = kebab of that name.
- **Compose or split** only through an approved v3 decomposition proposal.
  Shared naming or domain is not evidence; separate guarantees, entry
  boundaries, failure domains, or operational ownership are.
- **Family folder** when ≥3 documentable siblings or composed parents share a
  domain (`docs/flows/email/…`).
- **Main budget** (`--main-limit`) still caps deep-dives. Members do not
  consume separate deep-dive slots. The default is scale-aware
  (small 15, medium 25, large 40 per `project.scale.class`), so a large
  repo's budget grows with its breadth without an explicit flag.
- README render groups by family. Deferred/`index_only` rows list without
  stub files.

Human shorthand: **primary** ≈ main + standalone/parent; **secondary** ≈
member composed into a parent, or deferred index-only. Do not invent a
parallel priority enum.

## Combined selection/research gate and write-back

Which harvested candidates become deep-dive documents is a **user
decision at write start** (fresh start: after the plan gate, before
writing; revise flow: after the flow-mode question and analysis). The
gate is mandatory. `--auto-accept` never
waives it; the user must choose to proceed. See the owning workflows:
[`../../workflows/planning.md`](../../workflows/planning.md) "Flow gate
(write-start)" and [`../../workflows/revision.md`](../../workflows/revision.md)
"`/docforge-revise flow`".

- **Analysis depth.** Main-priority standalone rows get full v3 cards and cold
  review. Deferred rows get summary-level context only (name, trigger, entry
  ref, reach, one-line evidence), enough to decide promotion. Deep-analyze a
  promoted row before writing.
- **Prompt.** List every candidate with its reader question,
  characteristics, document design, exact external questions, and affected
  artifacts. Approved decomposition proposals show the parent/child hierarchy
  and reason. Main standalone rows are pre-selected. Deferred rows are
  promotable. Budget = `--main-limit` deep-dives (default follows
  `project.scale.class`: small 15, medium 25, large 40, fallback 15).
  Exceeding it needs explicit confirmation.
- **Decide and apply.** Record flow selection, approved decomposition ids, and
  the run's one research policy with `flow_analysis decide` — shown as
  already recorded and never asked again when an earlier checkpoint (or
  `--research`) settled it; asked here only when this gate is the run's first
  research checkpoint
  ([`../../workflows/planning.md`](../../workflows/planning.md) "Architecture
  research consent", its one-policy-per-run rule) — then
  run `flow_index apply-analysis`. Continue mechanically with
  `flow_index.{py,js} update`:
  promote → `--priority main --status placeholder`; demote →
  `--priority deferred`; decline → `--status skipped`. The command
  normalizes `doc_role` / `doc_path` to match. Promoted rows become
  `standalone` with a `docs/flows/{slug}.md` path. Skipped/demoted rows
  become `index_only` with no path. On a revise flow, run
  `flow_index.{py,js} revise` into the real index **first**. A row the
  re-harvest introduced does not exist in the real index yet, and `update`
  fails on an unknown id. On a fresh start, `harvest` already wrote the real
  index, so no revise step is needed. Then run
  `manage_manifest.{py,js} add --type flow` for each selected
  standalone.
- **Write-back.** After a flow document passes lint and its independent
  audit, the orchestrator runs
  `flow_index.{py,js} update --id <flow-id> --summary "<one-line
  outcome>" --written`. It is refused unless the row is `documented`. The
  rendered matrix shows the summary's first sentence beside the row's link,
  never a paragraph. A parallel writer never runs it; the index stays
  orchestrator-serial.

## Flow pipeline

The pipeline is identical in fresh-start planning and
`/docforge-revise flow`. Only the harvest mode and the prompt's per-row
actions differ. Fresh start: after the plan gate, before the first
document write. Revise: after the flow-mode question and analysis. The
mandatory selection gate and its `update` mapping live in "Combined
selection/research gate and write-back" above.

1. **Precheck** — `precheck_graph.{py,js} --repo <repo> --need flow`.
   Native flow graph first; CodeGraph-only → Docforge-derived
   (provisional).
2. **Harvest or import** — native flow evidence: `flow_index.{py,js}
   harvest` (fresh start, re-analyze) or `revise` (reuse). No native
   flow evidence (CodeGraph-only): `derive_flow_graph.{py,js} prepare`,
   then the agent/LLM derives bounded candidates into
   `.docforge/tmp/derived-flow-analysis.json`, then `flow_index.{py,js}
   import --analysis` seeds the rows through the same state-preserving merge
   revise uses. This schema-2 payload is discovery evidence, not the v3 deep
   pack.
3. **Organize** — `organize emit`, the agent writes
   `.docforge/tmp/flow-organization.json`, `organize apply`. Naming and
   grouping settle before the prompt. The user never chooses among
   bare symbols.
4. **Analyze and cold-review** — run `flow_analysis prepare`. Investigate one
   main standalone candidate per worker. Cold-review every card. Then
   adjudicate names, boundaries, relationships, modules, exact section order,
   diagram questions, and decomposition proposals serially. Import the frozen
   v3 pack with `flow_analysis import`. Deferred rows get summary context but
   keep explicit gaps.
5. **Combined selection/research gate** — mandatory. Show selections,
   deferrals, decomposition hierarchy and reasons, exact external questions,
   affected artifacts, source classes, document/diagram designs, and expected
   concurrency. Record the answer with `flow_analysis decide`, passing the
   run's one recorded research policy (never re-asked; see "Decide and
   apply" above); `--auto-accept` never authorizes research or
   decomposition.
6. **Apply** — in this exact order:
   1. `flow_index.{py,js} revise` into the real index on a revise flow
      (upsert every harvested row, preserve `documented` / `skipped`
      state, set other rows to `placeholder`, create stub markdown only
      for main-priority standalone placeholders, prune orphan
      scaffolds). Fresh start: `harvest` already wrote the real index —
      no revise step.
   2. `flow_index.{py,js} apply-analysis` to freeze approved names,
      hierarchy, family paths, and analysis readiness.
   3. `flow_index.{py,js} update` per changed row (promote / demote /
      decline). Never update before revise: newly harvested rows do not
      exist in the real index yet.
   4. `manage_manifest.{py,js} add --type flow` for each selected
      standalone.
   5. Show the annotated plan tree / structure update; honor the
      execution-mode checkpoint.
7. **Write and audit** — one writer per independent artifact, queued at the
   host limit; then one cold auditor per artifact. Children close before
   parents. Compact layout uses independent summary payloads followed by one
   deterministic merge. Run `flow_analysis audit` as the final cross-flow
   pack gate. The index, manifest, sidecars, and links stay serial.
8. **Write-back** — after lint + independent audit: `flow_index update
   --id <flow-id> --summary "<one-paragraph outcome>" --written`
   (refused unless `documented`).
9. **Render and refresh** — `flow_index render` the matrix (its `Flow
   summaries` section carries the write-backs); update any selected
   overview / index docs whose flow counts or links changed.

Harvest, revise, and import write **metadata only**: the flow index
and placeholder stubs, never user content. So they run in the
repository itself before the gate; there is no provisional copy. The
gate still always precedes `update`, `manage_manifest add`, and every
document write.

**Fresh start vs revise:**

| Step | Fresh start (planning) | `/docforge-revise flow` |
|---|---|---|
| Harvest | `harvest` — full; every row re-derived | Re-analyze: `harvest`; Reuse: `revise` (missing candidates only; stored status, summaries, organization reused) |
| Analyze | New v3 card + cold reviewer per main standalone row | Re-analyze: rebuild v3 cards; Reuse: investigate missing, stale, legacy, and newly promoted cards |
| Gate | Combined selection, decomposition, and research checkpoint | Same combined checkpoint; unchanged rows are baseline facts |
| Apply | decide → apply-analysis → update → add | revise → decide → apply-analysis → update → add |

**Tier rule.** The gate fires only for `diligence` and `portfolio`. At
`spine` the harvest still ran during repository inspection, but
`docs/flows/README.md` renders the candidate matrix only: no gate, no
selection prompt, no flow deep-dives.

## Derive main-flow detail

Use this procedure after organize (when needed) and `flow_index.{py,js}
harvest` / `revise`, when main standalone rows need deep analysis. The
agent/LLM does the reasoning. Scripts only prepare compact context and
validate JSON.

1. Prefer the post-dedup analysis pack:
   - main-priority **standalone** rows from `.docforge/flow-index.json` (rank order)
   - `.docforge/tmp/communities.md` / `communities.json` when present
   - existing documented flow docs that need re-grounding
2. When the chosen provider has a code graph but no native flow graph, also
   run `derive_flow_graph.{py,js} prepare --repo <repo>` for the bounded
   code-graph digest (see
   [`../../runtime/flows/README.md`](../../runtime/flows/README.md)) in
   `.docforge/tmp/flow-context.json`.
3. Run `flow_analysis prepare`, then assign **main standalone only** cards to
   independent investigators. Each card records the full schema-v3 semantics
   in `flow-analysis-schema.json`: characteristics, ordered source-located
   steps, patterns, applicable modules, residual state, conflicts, evidence
   gaps, external questions, and document design. Take order and locators
   from graph paths where available. Verify semantics against source.
4. When a provisional graph is required, run
   `derive_flow_graph.{py,js} write --repo <repo> --analysis
   .docforge/tmp/derived-flow-analysis.json` when the provisional graph still
   needs the legacy interchange.
5. Treat `.docforge/tmp/flow-graph.json` as provisional. Confirm business
   rules against source before asserting them in deep-dive flow documents.
6. Rerun `precheck_graph.{py,js} --repo <repo> --need flow` (see
   [`../../runtime/graph/README.md`](../../runtime/graph/README.md)) before
   writing documents that require `flow_graph`.

Containment edges never establish execution order. The derived file is
temporary, git-ignored, and regenerated when needed. Native provider detail
takes precedence. Do not feed the raw per-ID community dump to the analyzer.
Always use the deduplicated label summary.

## Cross-repository use

`entry_ref` is the durable join surface for Portfolio analysis. Normalize
HTTP routes, queue/topic names, schedules, and CLI commands so an outbound
boundary in one member repository can match an inbound flow entry in
another. Preserve the original signatures in evidence. Do not claim a
cross-repository link from name similarity alone.
