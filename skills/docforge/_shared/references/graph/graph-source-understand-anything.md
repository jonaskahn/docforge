# Understand Anything source

Understand Anything writes a code graph to `.ua/knowledge-graph.json`
and a native flow graph to `.ua/domain-graph.json`. Repositories already
using `.understand-anything/` keep that legacy data directory. The artifacts
are JSON. Docforge can inventory them deterministically with
`read_graph.{py,js}` (see
[`../../runtime/graph/README.md`](../../runtime/graph/README.md)), and can
use the provider's own skills for semantic exploration.

## Prepare

Plugin/skill installation is user-run and may require an agent restart. On
Codex, invoke the skills with `$`. On hosts with slash commands, use `/`.

After explicit approval, invoke the installed `understand` skill to build the
code graph:

```text
/understand
```

The first run analyzes the full codebase and can consume substantial tokens.
State that cost before approval. It also creates intermediate directories,
may build its plugin dependencies on first use, and pauses for ignore-rule
review. Disclose those expected phases. Later runs are incremental. Large
monorepos may be scoped to a subdirectory, but the Docforge plan must state
the resulting graph scope.

Invoke the provider's flow-extraction skill only when the selected manifest
contains a `flow_graph` requirement:

```text
/understand-domain
```

With an existing code graph it derives flow knowledge cheaply. Without one it
can run a lightweight scan; Docforge's universal code-graph gate means the
normal path already has the code graph. It adds business domains, flows, and
ordered steps. `--auto-accept` never supplies approval for either
graph-generation run. Optional provider auto-update hooks are a separate side
effect.

## Query

Use the installed provider skills when available:

- `understand-chat` for a narrow architecture or behavior question;
- `understand-explain` for a focused file or symbol;
- `understand-diff` for change impact;
- `understand-onboard` for orientation evidence;
- `understand-domain` to create or refresh native flow data.

For deterministic inventory, or without the interactive MCP/skill path, read
the JSON in place:

```sh
python3 runtime/cli/python/read_graph.py --graph <repo>/.ua/knowledge-graph.json --probe
node runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --probe
# bun  runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --probe
# deno run -A runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --probe
python3 runtime/cli/python/read_graph.py --graph <repo>/.ua/knowledge-graph.json --layers
node runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --layers
# bun  runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --layers
# deno run -A runtime/cli/js/read_graph.js --graph <repo>/.ua/knowledge-graph.json --layers
```

The code graph contains files, functions, classes, dependencies, summaries,
and architectural layers. The flow graph contains domains, flows,
and steps. Do not assume a semantic summary or domain label is authoritative.
Confirm business rules, failures, and externally visible behavior in source.

### Reading the domain graph correctly

Three properties of the format decide whether a UA harvest is deep or empty:

- **`flow_step` edges form a chain, not a star.** The shape is
  `flow → step:1 → step:2 → step:3`. Grouping edges by their `source` finds
  exactly one step per flow, however long the chain. Walk it transitively,
  ordered by the step node's own `order`. (Some UA versions use a star shape;
  a breadth-first walk handles both.)
- **UA's prose is evidence, not decoration.** A `flow` carries a `summary` and
  `complexity`. Every `flow_step` carries a `name` and `summary`. Every
  `cross_domain` edge carries a `description`. This is a ready-made ordered
  narrative. Carry it into the flow index's `evidence`; do not reduce it to a
  step count.
- **`flow_step` nodes have no `filePath`.** Get locators by joining step
  names and summaries against `knowledge-graph.json` function/class nodes,
  which carry `filePath` and `lineRange`. Attach a locator only on an
  unambiguous single match. A wrong `file:line` is worse than a missing one;
  the audit treats locators as evidence.

Layer names match against a broad vocabulary
(`entry_vocabulary.ENTRY_LAYER_WORDS`) that includes frontend surfaces. A
service-only list misses `Screens & Routes`, which on a UI repository is the
entire entry surface.

## Use in Docforge

- Use layers, imports, symbols, and tours to plan the architecture and agent
  views.
- Add dynamic flow documents from actual flows in
  `.ua/domain-graph.json`—never from example seeds.
- Generate the BA process view, rules, and requirements links from native
  flow evidence plus source confirmation.
- Use PO feature and metric evidence only when code, history,
  instrumentation, or stakeholder material supports it.

The target repository may commit and share the graph under the provider's
own guidance. Docforge neither moves it into `docs/` nor records it as
generated documentation.
