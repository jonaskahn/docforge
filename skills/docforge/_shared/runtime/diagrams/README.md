# Diagrams runtime

Docforge's own diagram system. A writer emits a small JSON **spec**; the
renderer turns it into one self-contained, animated SVG. Both scripts are
paired Python/JS public commands with launchers in
[`runtime/cli/`](../cli/README.md), and the two engines produce
byte-identical output (`tests/test_diagrams_parity.py`).

## Load this when

- A document owes an illustration view → write the spec, then
  `render_diagram`.
- Checking a rendered or hand-edited SVG before it counts → `lint_svg`.

## Scripts

| Script | js/py | Kind | Purpose |
|---|---|---|---|
| `render_diagram` | both | CLI | Spec → SVG. `--validate` checks the spec without rendering |
| `lint_svg` | both | CLI | Contract lint; exit 1 with one finding + fix per broken rule |

## Output contract

- One file per view: `docs/assets/diagrams/<doc-slug>/<view-id>.svg`, with
  its spec beside it as `<view-id>.diagram.json`. The spec is the source of
  truth; provenance hashes it, and revise re-renders on drift.
- Embed as an image, never inline: `![<specific relationships>](…svg)` or
  `<img src="…svg" alt="…">`. GitHub strips inline `<svg>` from Markdown.
- An SVG loaded as an image runs no JavaScript and loads nothing external,
  so the file uses CSS keyframes and SMIL only, system font stacks, and
  concrete colours. Light and dark both come from
  `prefers-color-scheme` inside the file.
- **Resting frame = complete diagram.** Every node, edge and label is static
  markup. Motion is a separate `aria-hidden` layer on top, removed by
  `prefers-reduced-motion: reduce` and by print. Screenshots, PDF export,
  and non-animating renderers lose nothing.

## Spec

```json
{
  "id": "request-path",
  "type": "flow",
  "title": "Request path through the API",
  "description": "The gateway authenticates requests; the API reads the cache and enqueues jobs.",
  "depth": "working",
  "direction": "LR",
  "motion": ["pulse", "draw", "breathe"],
  "nodes": [
    {"id": "gw", "label": "Gateway", "sub": "nginx · TLS"},
    {"id": "api", "label": "Orders API", "sub": "FastAPI", "focal": true},
    {"id": "cache", "label": "Cache", "kind": "store", "sub": "Redis"}
  ],
  "edges": [
    {"from": "gw", "to": "api", "label": "authenticates", "focal": true},
    {"from": "api", "to": "cache", "label": "reads"}
  ]
}
```

| Field | Values |
|---|---|
| `type` | `flow` `state` `container` `data-flow` `entity` (graph layout) · `sequence` · `layers` · `timeline` · `journey` |
| `direction` | `LR` (default) or `TD`; graph types only |
| `depth` | `orientation` (5) · `working` (8) · `deep-dive` / `reference` / `router` (12) |
| node `kind` | `default` `store` `external` `actor` `async` `boundary` `start` `end` |
| node `focal` | at most 2 per diagram |
| edge `label` | a specific active verb; `calls` / `uses` / `sends` / `handles` are rejected |
| edge `style` | `solid` (default) or `dashed` (async, optional, return) |
| `items` | `layers` / `timeline` / `journey`: `{label, sub?, when?, score? (journey 1–5), focal?}` |

Type limits: sequence ≤ 5 participants, state ≤ 8, entity ≤ 8, journey ≤ 4
sections. Fewer than 2 elements is rejected: write a sentence instead.

## Motion vocabulary

| Motion | What moves | Limit |
|---|---|---|
| `pulse` | a token travels each edge in its direction (SMIL, ≥ 3 s cycle) | ≤ 2 moving items |
| `draw` | a one-time accent draw-in over the edges, ending invisible | once, 1.6 s |
| `breathe` | the focal node's outline slowly fades in and out | focal nodes only |
| `order` | each step/row is highlighted in turn, in a loop | ≥ 7 slots per cycle, no overlap |

When any edge is `focal`, only focal edges draw and pulse. No motion moves
layout, text, or the `viewBox`, and nothing flashes.

## Layout

Graph types use a deterministic layered layout:

- **Ranks:** longest path, with back edges detected by DFS and routed in
  dashed lanes beside the graph.
- **Ordering:** one barycenter pass, with ties broken by spec order.
- **Grid and connectors:** 4px grid, orthogonal edges with rounded elbows,
  and fanned attach points.
- **Labels:** collision-aware placement on opaque masks.

## `lint_svg` rules

`parse`, `a11y`, `safety`, `motion`, `resting-frame`, `orthogonal`,
`budget`, `focal`, `size`. Each finding names the fix.

```sh
python3 runtime/cli/python/render_diagram.py docs/assets/diagrams/arch/request-path.diagram.json \
  -o docs/assets/diagrams/arch/request-path.svg
python3 runtime/cli/python/lint_svg.py docs/assets/diagrams/arch/*.svg --depth working
```
