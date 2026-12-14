# CodeGraph source

CodeGraph stores a local SQLite index at `.codegraph/codegraph.db`. It
provides `code_graph`: symbols, relationships, routes, relevant source, call
paths, and blast-radius context. It does not expose a native business
`flow_graph`.

## Prepare

CLI installation and agent MCP wiring are user-run:

```sh
codegraph install
```

The agent must restart for newly wired MCP tools to appear. Once the tool is available,
the agent may build the repository index only after explicit approval:

```sh
codegraph init
```

`init` creates `.codegraph/` and builds the graph. Detecting the SQLite
file does not prove the current agent session can query it. Both the
artifact and `codegraph_explore` must be available.

CodeGraph normally watches changes and reconciles at MCP connection time.
In exceptional environments, check with:

```sh
codegraph status
codegraph sync
```

Do not run manual sync as routine. Run it only when status reports
pending changes, the watcher is disabled, or a script needs a pre-flight
refresh. `--auto-accept` never supplies install or build approval.

## Query

Use `codegraph_explore` before grep/read for structural questions. Name the
area, file, or symbol. Ask the complete relationship question in one call.
The response includes relevant line-numbered source, call paths (including
resolved dynamic-dispatch hops where supported), and a blast-radius summary.

Useful Docforge queries:

- "Show the request path from route X through persistence, with the relevant
  source and failure branches."
- "Explain the modules and dependency direction in area Y; identify boundary
  crossings and high fan-in/out symbols."
- "Locate configuration reads for feature Z and the tests exercising each
  branch."
- "Find entry points for this worker/command and trace the downstream calls."

Pass `projectPath` when querying a project other than the current indexed
root, or an indexed service inside a monorepo. Treat returned source as read
evidence. On a staleness warning, read the named live file.

## Use in Docforge

- Plan architecture, API, web, library, and infrastructure documents directly
  from the returned nodes and relationships.
- Use framework-aware route nodes and call paths as candidates for dynamic
  flows.
- Derive a provisional flow graph through `flow-derivation.md` only if a
  selected document requires `flow_graph` and no native provider supplies it.
  The reader below gives that derivation an ordered, located skeleton.
- Confirm business actors, rules, and outcomes from source or stakeholder
  evidence. A structural path alone is not a business process.

## Structural reads

Never **write** to `codegraph.db`, and never treat it as a general query
surface. CodeGraph's own CLI and watcher own schema and synchronization.

Read-only structural queries go through
`graph_source_codegraph_reader.{py,js}`. It opens the file read-only. It
refuses a `schema_versions` newer than it knows and falls back to the MCP
path:

```sh
python3 runtime/cli/python/graph_source_codegraph_reader.py entries --repo <repo> --limit 15
python3 runtime/cli/python/graph_source_codegraph_reader.py paths  --repo <repo> --seed <node-id>
```

`entries` ranks flow seeds: routes first (scored by what their handler
reaches; a route node has no outgoing calls of its own), then exported
functions nothing calls, then call fan-out. `paths` walks ordered
entry-to-terminal chains, each hop carrying `file` and `line`. Both feed
`derive_flow_graph prepare` and `flow_index harvest`. That makes a
CodeGraph-only repository harvestable at all.

**The reader supplies structure, the MCP supplies meaning.** After walking a
chain, use `codegraph_explore` on its symbols for what the reader cannot
supply: branch conditions, business rules, failure handling. Do not ask the
reader for those. Do not ask the MCP to re-derive the call order.

Two limits. Method dispatch through a service object
(`contentService.getActivities()`) resolves to the object, so a chain may end
at a `constant`. Continue by reading the file. A self-recursive handler
yields a one-hop chain, not a deep one. That is the cycle guard working, not a
truncation.
