# GitNexus source

GitNexus persists a property graph in `.gitnexus/lbug` and index metadata in
`.gitnexus/gitnexus.json` or legacy `.gitnexus/meta.json`. Its ingestion
pipeline precomputes calls, dependencies, communities, and execution
processes. It serves `code_graph` and, when Process nodes exist, native
`flow_graph`.

## Prepare

Global/editor MCP setup is user-run; it changes agent configuration:

```sh
npx gitnexus setup
```

From the repository root, the agent may build or refresh the index only
after explicit approval:

```sh
npx gitnexus analyze
```

The command can also generate or update agent context files and hooks.
Disclose those effects before requesting approval. Later commands may use a
project-local `.gitnexus/run.cjs` when GitNexus generated it.
`--auto-accept` never supplies index-build approval.

GitNexus queries the last completed index. Compare its indexed commit with
`HEAD`. Refresh after material changes. Do not run an index writer while the
MCP server or another process holds the embedded database.

## Query

Prefer the installed GitNexus skill and MCP server. Start by listing indexed
repositories. Pass the repository identifier explicitly when more than one
is registered.

Use narrow native operations:

- `query`: find a concept, functional area, or process;
- `context`: inspect a symbol's callers, callees, references, and process
  participation;
- `impact`: measure upstream/downstream blast radius and risk;
- `trace`: find a directed path between two symbols;
- `detect_changes`: relate a diff to affected symbols and processes;
- `route_map`, `tool_map`, or `api_impact`: ground applicable profile plans;
- `cypher`: answer a precise structural question not covered by a
  higher-level tool.

Repository context and schema resources help orientation. Process
resources or Process nodes provide ordered flow evidence. Community nodes are
functional clusters, not automatically business domains.

CLI equivalents when MCP is unavailable:

```sh
node .gitnexus/run.cjs query "authentication flow" --repo <repo>
node .gitnexus/run.cjs context <symbol> --repo <repo>
node .gitnexus/run.cjs impact <symbol> --direction upstream --repo <repo>
node .gitnexus/run.cjs cypher "<read-only query>" --repo <repo>
```

The optional `graph_source_gitnexus_reader.{py,js}` tools inventory
`.gitnexus/lbug` in place. The Node reader requires `@ladybugdb/core`. The
Python peer requires a compatible LadybugDB binding. It is a read-only
inventory fallback, not a replacement for GitNexus's richer MCP responses.

## Use in Docforge

- Architecture: query communities, high-connectivity symbols, and
  representative call paths.
- Flow index: enumerate Routes and Processes, group Processes by
  `entryPointId`, preserve terminal/community reach, and rank one candidate
  per entry. Materialize the deterministic interchange at
  `.docforge/tmp/gitnexus-flows.json` (`{routes, processes, communities}`
  shape in [`flow-derivation.md`](flow-derivation.md)). `flow_index
  harvest` / `revise` discover it automatically; there is no CLI flag. Add
  manifest documents only for main rows. A Process node is not
  automatically a business flow.

  The offline reader writes it in one step:

  ```sh
  python3 runtime/cli/python/graph_source_gitnexus_reader.py --repo <repo> --interchange
  node runtime/cli/js/graph_source_gitnexus_reader.js --repo <repo> --interchange
  ```

  Through the MCP, use the query that preserves order. A Process's value is
  its **sequence**. An interchange without `steps` reduces a twelve-step
  process to the number 12:

  ```cypher
  MATCH (s)-[r:CodeRelation {type:'STEP_IN_PROCESS'}]->(p:Process)
  RETURN p.id AS processId, p.heuristicLabel AS name,
         p.entryPointId AS entry, p.terminalId AS terminal,
         p.processType AS type, s.id AS stepId,
         s.filePath AS file, s.name AS symbol, r.order AS ord
  ORDER BY p.id, r.order
  ```

  If a GitNexus index is ready and the interchange is missing, `flow_index
  harvest` fails naming this command. It does not fall through to derived
  candidates. An unread indexed native flow source is a setup gap, not an
  absence of flows.
- BA views: translate process steps into business language and confirm every
  decision rule in source.
- PO views: connect shipped entry points and releases to features; never
  derive product value from cluster names.

Preserve graph labels as evidence. Use a clearer business name only when
source, existing docs, or stakeholder evidence supports it.
