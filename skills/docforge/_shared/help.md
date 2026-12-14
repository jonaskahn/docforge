# Docforge command help

Canonical `--help` reference for the three Docforge entrypoints. On `--help`,
show the matching section verbatim and stop; do not run a workflow.

## `/docforge`

Purpose: fresh-start documentation mode — plan and write new documentation
from repository evidence, driven by the Docforge catalog, with bounded
repository-evidence retrieval, manifest metadata, independent audits, and
equivalent Python/Node tools.

| Parameter | Meaning |
|---|---|
| *(none)* | Interactive intake → plan → write → validate → dashboard step |
| `--plan-only` | Plan / dry-run only; writes metadata, never document bodies |
| `--auto-accept` | Skip routine pauses; never a side-effect or mandatory selection gate |
| `--no-dashboard` | Skip the dashboard step at run completion |
| `--research <mode>` | Authorize web research: `official-primary`, `official-only`, or `off` |
| `--help` | Show this reference and stop |

Full definitions: [`flags.md`](flags.md).

Example: `/docforge --plan-only`.

Natural-language update / refresh of a named document uses the same command
(staleness-first revision, not a full rewrite).

## `/docforge-revise`

Purpose: structural refresh of the repository documentation — revise all, a
docs area, or the flow index, with the same catalog, manifest, provenance,
and audit discipline as `/docforge`. A bare invocation migrates manifest
metadata only (no scope question, no writing).

| Parameter | Meaning |
|---|---|
| *(none)* | Metadata-only: migrate the manifest; no questions, no writing, no dashboard |
| `flow` | Full flow pipeline, including the mandatory flow selection gate |
| `<area>` | Scoped revise of one catalog group (`query_catalog --groups` lists them); `flow`/`flows` is not an area |
| `all` | Full-tree structural revise |
| *(a stated task clause)* | Targeted revise — see [`workflows/revision.md`](workflows/revision.md) "Revise objective" |
| `--plan-only` | Revise analysis and dry-run tree only; writes metadata, never document bodies |
| `--auto-accept` | Skip routine pauses; never a side-effect or mandatory selection gate |
| `--research <mode>` | Authorize web research for this run |
| `--no-dashboard` | Skip the dashboard step at run completion |
| `--help` | Show this reference and stop |

Full definitions: [`flags.md`](flags.md).

Example: `/docforge-revise flow --plan-only`.

## `/docforge-dashboard`

Purpose: render the written Docforge documentation as a local Fumadocs site
under `<repo>/.docforge/dashboard/` — a generated, git-ignored, disposable
directory that never touches the repository's package files. A **view**, not
a documentation source; the source of truth stays `docs/` Markdown and
`.docforge/manifest.json`.

| Parameter | Meaning |
|---|---|
| *(none)* | `dashboard start`: scan → reconcile → rebuild when changed → serve → open |
| `--force` | Always regenerate generated output |
| `--plan-only` | Preflight and route plan only; no writes, no server |
| `--auto-accept` | No prompt of its own to skip; never installs Node.js or touches package files |
| `--no-open` | Do not open the browser |
| `--port N` | Bind the dev server to port `N` |
| `--help` | Show this reference and stop |

Full definitions: [`flags.md`](flags.md).

Subcommands: `scan` (read-only diagnostics, each finding tagged blocking or
advisory; exits 1 when anything is found), `start` (build-if-changed → serve
→ open, stopping before build on any blocking finding), `export` (static
HTML export under `<dashboard>/out/`), `status` (read-only state), `stop`
(shut down the detached dev server). `start`/`export` auto-migrate a legacy
manifest; `scan`/`status` never migrate. Blocking findings, the legacy
manifest gate, and the full lifecycle:
[`workflows/dashboard.md`](workflows/dashboard.md).
