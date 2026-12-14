# Skill flags

This file owns **every** skill flag of all three entrypoints — its meaning,
its per-entrypoint effect, and the flag → gate matrix. `help.md`, each
`SKILL.md`, and every workflow carry at most a one-line summary plus a link
here.

## `/docforge` and `/docforge-revise`

Shared by both (combinable with a scope argument on revise):

| Flag | Effect |
|---|---|
| `--plan-only` | Analyze, show the plan / dry-run tree, then stop before the write phase. Files it writes, per path: [`--plan-only` writes](#--plan-only-writes) below |
| `--auto-accept` | Display plans/trees/results, then continue without routine conversational pauses. What it never waives: the [Flag → gate matrix](#flag--gate-matrix) below. On revise, the flow selection gate stays mandatory, and the unmanaged-doc archive and retirement moves stay separately approved. On a bare `/docforge-revise` it has no effect (there are no pauses) |
| `--no-dashboard` | Skip the dashboard step at run completion. Suppresses both the forced serve and, in compact layout, the dashboard offer. The run still validates and completes; render later with `/docforge-dashboard` (or the internal `dashboard start`). One of the dashboard exemptions owned by [`workflows/validation.md`](workflows/validation.md) "Dashboard auto-serve". No effect on a bare `/docforge-revise`, which has no dashboard step |
| `--research <mode>` | Authorize external web research for this run. Modes: `official-primary` (standards bodies and normative specs, then official framework/platform/protocol/vendor documentation, then primary research papers; recommended), `official-only` (official documentation only, no primary research), `off` (no web access). The flag is prior user confirmation for that run. Without it, the run asks once, at its first research checkpoint, and never again ([`workflows/planning.md`](workflows/planning.md) "Architecture research consent"); `--auto-accept` never grants web access implicitly. On revise without it, preserve unchanged external references and mark claims needing revalidation `needs_review`. On `--plan-only`, record the selected policy but defer actual web research until a writing run |
| `--help` | Print this command's purpose and parameter summary from [`help.md`](help.md), then stop without loading a workflow |

### `--plan-only` writes

The one rule: **`--plan-only` writes metadata, never a document body.** It
never runs a `scaffold_docs` scaffold, never grounds or re-grounds a
document, and never starts the dashboard. It may write only:

- `.docforge/manifest.json` and the `.docforge/provenance/` sidecars
  (migration, manifest init / update / reconcile, staleness sync);
- the ledgers that record gate answers — `.docforge/architecture-plan.json`
  (including the recorded research policy) and `.docforge/flow-analysis.json`;
- `.docforge/flow-index.json`, plus one placeholder stub `.md` per
  main-priority standalone flow, which `flow_index` writes together with the
  index (each marked `Status: placeholder`), so the dry-run tree carries a
  real flow-document count. Write these only when the run reaches the
  flow gate.

Per path:

| Path | Runs, then stops | Flow index and stubs |
|---|---|---|
| `/docforge` | Precheck, analyze, manifest init/update, plan and architecture-pack gates, flow gate, dry-run tree | Written (Diligence and Portfolio; Spine has no flow gate) |
| Scoped `/docforge-revise` (`flow` / `<area>` / `all`), no task clause | Migrate, staleness sync, detect/catalog, the suitable-missing-audiences prompt, the flow gate when the scope re-harvests flows, structure update / dry-run tree | Written when the scope re-harvests flows (`flow`, `all`); never on `<area>` |
| Targeted `/docforge-revise` (a stated task clause; [`workflows/revision.md`](workflows/revision.md) "Revise objective") | Migrate, staleness sync, and only the steps whose gates the task opens, then the dry-run tree | Not written — a targeted revise never reaches the flow gate unless the task itself changes which flows are documented |
| Bare `/docforge-revise` | The `migrate_metadata --dry-run` preview only ([`workflows/revision.md`](workflows/revision.md) "Bare `/docforge-revise` — metadata-only migration") | Nothing is written at all |
| `/docforge-dashboard` | See the dashboard table below | Nothing is written at all |

## `/docforge-dashboard`

| Flag | Effect |
|---|---|
| `--force` | `start` only: ignore signatures and always regenerate generated output (`content/docs`, assets, navigation, app shell), keeping `node_modules` |
| `--plan-only` | `start` only: preflight, metadata dry-run, signatures, and route plan; no conversion, no install, no writes, no server. On a legacy manifest, the metadata dry-run is the `migrate_metadata.{py,js} --dry-run` preview ([`workflows/dashboard.md`](workflows/dashboard.md) "Legacy manifest gate") |
| `--auto-accept` | `/docforge-dashboard` has no interactive prompt of its own to skip. `start` always renders current documentation (build-if-changed), and its preflight gates apply the same way in both modes. Never authorizes installing Node.js, changing package files, or deleting the dashboard directory, and never suppresses scan or build-failure findings |
| `--no-open` | `start` only: skip opening the default browser after the server is healthy |
| `--port N` | `start` only: bind the dev server to port `N` instead of an auto-picked free port |
| `--help` | Print this command's purpose and parameter summary from [`help.md`](help.md), then stop; run no workflow |

`--no-dashboard` and `--research` do not apply to `/docforge-dashboard` (its
purpose is the dashboard itself). `export`, `scan`, `status`, and `stop` take
no skill flags.

## Flag → gate matrix

`--auto-accept` waives *routine conversational pauses* and nothing else. The
tables below are the complete list of what it does not waive. This is the one
place a gate's waiver status is decided.

**Side-effect gates** — each needs its own approval:

| Gate | Why it is not routine |
|---|---|
| Provider installation, global setup, MCP wiring | Changes the user's machine, not the repository |
| Repository index build / refresh | Expensive and environment-affecting |
| Root `README.md` migrate / skip / rewrite | Overwrites or reshapes a file the user may own |
| File archive / deletion — `unmanaged archive` moves, `retire` moves or deletes | Removes content from its current location |
| External web research | Reaches outside the repository; authorize with `--research` |

**Mandatory selection gates** — each is a scope decision the user must make:

| Gate | Owner |
|---|---|
| Flow selection gate (which flows become documents) | [`references/graph/flow-derivation.md`](references/graph/flow-derivation.md) "Combined selection/research gate and write-back" |
| Architecture-pack gate | [`workflows/planning.md`](workflows/planning.md) "Architecture-pack gate" |
| Final intake confirmation | [`workflows/intake.md`](workflows/intake.md) "Confirmation summary" |

The plan-tree view is *displayed* under `--auto-accept` but not paused on;
the architecture pack is confirmed at that same checkpoint and is not waived.
A targeted revise ([`workflows/revision.md`](workflows/revision.md) "Revise
objective") never reaches the flow pipeline, so there is no gate there to
waive.

Manifest initialization is an ordinary, ungated planning step in both Review
and Auto-accept. It is not on either list above.

There is no `--resume` or `--status` skill flag.

- Continue an incomplete run via interactive intake (Resume goal) or
  plain language → [`workflows/writing.md`](workflows/writing.md).
- Read-only progress: plain language or
  `manage_manifest status --repo <repo>`.
