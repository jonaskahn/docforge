#!/usr/bin/env python3
"""Render a Docforge diagram spec (JSON) into one self-contained animated SVG.

Deterministic: the same spec always yields byte-identical output. No
JavaScript, no external resources, system fonts only — the file must work
when loaded through <img> or Markdown image syntax, where scripts, web fonts
and external references are unavailable.

The resting frame is always the complete diagram. Motion is a decorative
layer on top (CSS keyframes + SMIL token travel) and is switched off by
`prefers-reduced-motion: reduce`.

Usage:
    render_diagram.py <spec.json> [-o out.svg]
    render_diagram.py --validate <spec.json>
"""

from __future__ import annotations

import argparse
import json
import sys
from html import escape
from pathlib import Path

GRID = 4
TYPES_GRAPH = {"flow", "state", "container", "data-flow", "entity"}
TYPES = TYPES_GRAPH | {"sequence", "layers", "timeline", "journey"}
MOTIONS = {"pulse", "draw", "breathe", "order"}
NODE_KINDS = {"default", "store", "external", "actor", "async", "boundary", "start", "end"}
EDGE_STYLES = {"solid", "dashed"}

BUDGET = {"orientation": 5, "working": 8, "deep-dive": 12, "reference": 12, "router": 12}
MAX_FOCAL = 2
MAX_MOVING = 2
SEQ_MAX_PARTICIPANTS = 5
STATE_MAX = 8
ENTITY_MAX = 8
JOURNEY_MAX_SECTIONS = 4

FONT_SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"

TOKENS_LIGHT = {
    "paper": "#fbfbf9", "paper2": "#f2f3ef", "ink": "#1f2a2e", "muted": "#5d6a6e",
    "soft": "#9aa5a8", "rule": "#d5dad6", "accent": "#10b981", "accent-tint": "#d9f5ea",
    "link": "#2563eb",
}
TOKENS_DARK = {
    "paper": "#111614", "paper2": "#18201d", "ink": "#e6ece9", "muted": "#9fb0aa",
    "soft": "#61716b", "rule": "#2c3833", "accent": "#34d399", "accent-tint": "#12352a",
    "link": "#7aa7ff",
}


class SpecError(ValueError):
    pass


def snap(v: float) -> int:
    return int(round(v / GRID) * GRID)


def text_w(label: str, size: float = 13.0, mono: bool = False) -> float:
    return len(label or "") * size * (0.62 if mono else 0.56)


# ---------------------------------------------------------------- validation

def validate(spec: dict) -> list[str]:
    errs: list[str] = []
    t = spec.get("type")
    if t not in TYPES:
        errs.append(f"type must be one of {sorted(TYPES)}, got {t!r}")
        return errs
    for key in ("id", "title", "description"):
        if not isinstance(spec.get(key), str) or not spec[key].strip():
            errs.append(f"'{key}' is required (non-empty string)")
    if isinstance(spec.get("title"), str) and len(spec["title"]) > 60:
        errs.append("'title' must be 60 characters or fewer")
    desc = spec.get("description", "")
    if isinstance(desc, str) and desc.strip().lower() in {f"{t} diagram", "diagram", t}:
        errs.append("'description' must name the relationships shown, not the diagram type")
    sid = spec.get("id", "")
    if isinstance(sid, str) and (not sid or not all(c.isalnum() or c == "-" for c in sid)):
        errs.append("'id' must be kebab-case [a-z0-9-]")
    depth = spec.get("depth", "working")
    if depth not in BUDGET:
        errs.append(f"depth must be one of {sorted(BUDGET)}")
        depth = "working"
    motion = spec.get("motion", ["pulse", "draw"])
    if not isinstance(motion, list) or any(m not in MOTIONS for m in motion):
        errs.append(f"motion must be a list drawn from {sorted(MOTIONS)}")

    nodes = spec.get("nodes", [])
    ids = [n.get("id") for n in nodes if isinstance(n, dict)]
    if len(ids) != len(set(ids)):
        errs.append("node ids must be unique")
    for n in nodes:
        if not isinstance(n, dict) or not n.get("id") or not n.get("label"):
            errs.append("every node needs 'id' and 'label'")
            continue
        if n.get("kind", "default") not in NODE_KINDS:
            errs.append(f"node {n['id']}: kind must be one of {sorted(NODE_KINDS)}")
    focal = [n for n in nodes if isinstance(n, dict) and n.get("focal")]
    if len(focal) > MAX_FOCAL:
        errs.append(f"at most {MAX_FOCAL} focal nodes, got {len(focal)}")

    if t in TYPES_GRAPH or t == "sequence":
        idset = set(ids)
        for i, e in enumerate(spec.get("edges", [])):
            if e.get("from") not in idset or e.get("to") not in idset:
                errs.append(f"edge {i}: 'from'/'to' must reference node ids")
            if t == "sequence" and e.get("from") == e.get("to"):
                errs.append(f"edge {i}: self-messages are not supported")
            verb = (e.get("label") or "").strip()
            if not verb:
                errs.append(f"edge {i}: 'label' (a specific active verb) is required")
            elif verb.lower() in {"calls", "uses", "sends", "handles", "call", "use", "send", "handle"}:
                errs.append(f"edge {i}: generic verb {verb!r}; state what the call does")
            if e.get("style", "solid") not in EDGE_STYLES:
                errs.append(f"edge {i}: style must be solid|dashed")

    count = len(nodes) if t not in {"layers", "timeline", "journey"} else len(spec.get("items", []))
    limit = BUDGET[depth]
    if t == "sequence":
        limit = SEQ_MAX_PARTICIPANTS
    elif t == "state":
        limit = min(limit, STATE_MAX)
    elif t == "entity":
        limit = min(limit, ENTITY_MAX)
    elif t == "journey":
        limit = JOURNEY_MAX_SECTIONS
    if count > limit:
        errs.append(f"{count} elements exceeds the {t}/{depth} budget of {limit}; split into linked views")
    if t in {"layers", "timeline", "journey"}:
        for i, it in enumerate(spec.get("items", [])):
            if not isinstance(it, dict) or not it.get("label"):
                errs.append(f"item {i}: 'label' is required")
    if count < 2:
        errs.append("fewer than 2 elements: write a sentence instead of a diagram")
    return errs


# ---------------------------------------------------------------- svg shell

def _color_rules(p: str, t: dict) -> str:
    return "\n".join([
        f"{p} .bg{{fill:{t['paper']}}}",
        f"{p} .node{{fill:{t['paper2']};stroke:{t['ink']}}}",
        f"{p} .node.store,{p} .node.external{{fill:{t['paper']}}}",
        f"{p} .node.external,{p} .node.async{{stroke:{t['muted']}}}",
        f"{p} .node.boundary{{fill:none;stroke:{t['soft']}}}",
        f"{p} .node.focal{{fill:{t['accent-tint']};stroke:{t['accent']}}}",
        f"{p} .name{{fill:{t['ink']}}}",
        f"{p} .sub,{p} .tag,{p} .elabel{{fill:{t['muted']}}}",
        f"{p} .edge{{stroke:{t['muted']}}}",
        f"{p} .edge.focal{{stroke:{t['accent']}}}",
        f"{p} .mask{{fill:{t['paper']}}}",
        f"{p} .rule{{stroke:{t['rule']}}}",
        f"{p} .life{{stroke:{t['soft']}}}",
        f"{p} .arrowhead{{fill:{t['muted']}}}",
        f"{p} .arrowhead.focal,{p} .token,{p} .order{{fill:{t['accent']}}}",
        f"{p} .draw,{p} .breathe{{stroke:{t['accent']}}}",
    ])


def style_block(spec_id: str) -> str:
    """Concrete colors (no CSS variables) so non-browser renderers agree with browsers."""
    p = f"#{spec_id}"
    return f"""<style>
{p} .node{{stroke-width:1.25}}
{p} .node.external{{stroke-dasharray:4 3}}
{p} .node.async{{stroke-dasharray:5 4}}
{p} .node.boundary{{stroke-dasharray:6 4}}
{p} .node.focal{{stroke-width:1.75}}
{p} .name{{font:600 13px {FONT_SANS}}}
{p} .sub{{font:400 11px {FONT_MONO}}}
{p} .tag{{font:600 9px {FONT_MONO};letter-spacing:.06em}}
{p} .elabel{{font:500 10px {FONT_MONO};letter-spacing:.04em}}
{p} .edge{{fill:none;stroke-width:1.25}}
{p} .edge.dashed{{stroke-dasharray:5 4}}
{p} .edge.focal{{stroke-width:1.75}}
{p} .rule,{p} .life{{stroke-width:1}}
{p} .life{{stroke-dasharray:3 4}}
{_color_rules(p, TOKENS_LIGHT)}
@media (prefers-color-scheme: dark){{
{_color_rules(p, TOKENS_DARK)}
}}
{p} .draw{{fill:none;stroke-width:2;stroke-dasharray:1;stroke-dashoffset:1;
  animation:df-draw 1.6s cubic-bezier(.2,.8,.2,1) .2s 1 forwards}}
{p} .breathe{{fill:none;stroke-width:2;opacity:0;animation:df-breathe 4s ease-in-out infinite}}
{p} .order{{opacity:0;animation-name:df-order;animation-timing-function:linear;animation-iteration-count:infinite}}
@keyframes df-draw{{to{{stroke-dashoffset:0;opacity:0}}}}
@keyframes df-breathe{{0%,100%{{opacity:0}}50%{{opacity:.55}}}}
@keyframes df-order{{0%{{opacity:0}}3%{{opacity:.16}}11%{{opacity:.16}}14%{{opacity:0}}100%{{opacity:0}}}}
@media (prefers-reduced-motion: reduce){{
{p} .motion{{display:none !important}}
{p} *{{animation:none !important}}
}}
@media print{{{p} .motion{{display:none !important}}}}
</style>"""


def defs_block(sid: str) -> str:
    return (
        f'<defs>'
        f'<marker id="{sid}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path class="arrowhead" d="M0,0 L10,5 L0,10 z"/></marker>'
        f'<marker id="{sid}-arrow-focal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path class="arrowhead focal" d="M0,0 L10,5 L0,10 z"/></marker>'
        f'</defs>'
    )


def shell(spec: dict, w: int, h: int, body: list[str]) -> str:
    sid = spec["id"]
    title = escape(spec["title"])
    desc = escape(spec["description"])
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" id="{sid}" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'role="img" aria-labelledby="{sid}-title {sid}-desc" data-docforge-diagram="{spec["type"]}">',
        f'<title id="{sid}-title">{title}</title>',
        f'<desc id="{sid}-desc">{desc}</desc>',
        style_block(sid),
        defs_block(sid),
        f'<rect class="bg" width="{w}" height="{h}"/>',
        *body,
        "</svg>",
        "",
    ])


# ---------------------------------------------------------------- primitives

def node_box(n: dict, x: int, y: int, w: int, h: int) -> str:
    kind = n.get("kind", "default")
    cls = f"node {kind}" + (" focal" if n.get("focal") else "")
    rx = 18 if kind in {"start", "end", "actor"} else 6
    parts = [f'<g data-node="{escape(n["id"])}">',
             f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}"/>']
    if kind == "store":
        parts.append(f'<line class="rule" x1="{x}" y1="{y + 8}" x2="{x + w}" y2="{y + 8}"/>')
    cy = y + h / 2
    sub = n.get("sub")
    if n.get("tag"):
        parts.append(f'<text class="tag" x="{x + 10}" y="{y + 14}">{escape(n["tag"].upper())}</text>')
    if sub:
        parts.append(f'<text class="name" x="{x + w / 2:g}" y="{cy - 2:g}" text-anchor="middle">{escape(n["label"])}</text>')
        parts.append(f'<text class="sub" x="{x + w / 2:g}" y="{cy + 14:g}" text-anchor="middle">{escape(sub)}</text>')
    else:
        parts.append(f'<text class="name" x="{x + w / 2:g}" y="{cy + 4:g}" text-anchor="middle">{escape(n["label"])}</text>')
    parts.append("</g>")
    return "".join(parts)


def rounded(points: list[tuple[float, float]], r: int = 8) -> str:
    """Orthogonal polyline with rounded elbows (quadratic corners)."""
    pts = [p for i, p in enumerate(points) if i == 0 or p != points[i - 1]]
    if len(pts) < 2:
        return ""
    d = [f"M{pts[0][0]:g},{pts[0][1]:g}"]
    for i in range(1, len(pts) - 1):
        (x0, y0), (x1, y1), (x2, y2) = pts[i - 1], pts[i], pts[i + 1]
        l1 = abs(x1 - x0) + abs(y1 - y0)
        l2 = abs(x2 - x1) + abs(y2 - y1)
        rr = min(r, l1 / 2, l2 / 2)
        if rr <= 0:
            d.append(f"L{x1:g},{y1:g}")
            continue
        ax = x1 - (rr if x1 > x0 else -rr if x1 < x0 else 0)
        ay = y1 - (rr if y1 > y0 else -rr if y1 < y0 else 0)
        bx = x1 + (rr if x2 > x1 else -rr if x2 < x1 else 0)
        by = y1 + (rr if y2 > y1 else -rr if y2 < y1 else 0)
        d.append(f"L{ax:g},{ay:g} Q{x1:g},{y1:g} {bx:g},{by:g}")
    d.append(f"L{pts[-1][0]:g},{pts[-1][1]:g}")
    return " ".join(d)


def label_rect(x: float, y: float, text: str, anchor: str = "middle") -> tuple[float, float, float, float]:
    w = snap(text_w(text.upper()[:24], 10, mono=True) + 12)
    rx = x - w / 2 if anchor == "middle" else (x if anchor == "start" else x - w)
    return (rx, y - 8, w, 16)


def _hits(r: tuple, segs: list, rects: list, pad: float = 4) -> int:
    x, y, w, h = r
    x0, y0, x1, y1 = x - pad, y - pad, x + w + pad, y + h + pad
    n = 0
    for (ax, ay), (bx, by) in segs:
        if min(ax, bx) <= x1 and max(ax, bx) >= x0 and min(ay, by) <= y1 and max(ay, by) >= y0:
            n += 1
    for (rx, ry, rw, rh) in rects:
        if rx < x1 and rx + rw > x0 and ry < y1 and ry + rh > y0:
            n += 1
    return n


def place_labels(reqs: list, edge_pts: dict, node_rects: list) -> list[str]:
    """Pick, per label, the first candidate that touches no foreign edge, node or placed label.

    reqs: (edge_index, text, [(x, y, anchor), ...]) in spec order (deterministic).
    Falls back to the candidate with the fewest collisions.
    """
    placed: list = []
    out: list[str] = []
    for k, text, cands in reqs:
        foreign = [(pts[i - 1], pts[i]) for j, pts in edge_pts.items() if j != k for i in range(1, len(pts))]
        best, best_hits = cands[0], None
        for c in cands:
            hits = _hits(label_rect(c[0], c[1], text, c[2]), foreign, node_rects + placed)
            if best_hits is None or hits < best_hits:
                best, best_hits = c, hits
            if hits == 0:
                break
        placed.append(label_rect(best[0], best[1], text, best[2]))
        out.append(label_on(best[0], best[1], text, best[2]))
    return out


def label_on(x: float, y: float, text: str, anchor: str = "middle") -> str:
    t = text.upper()[:24]
    rx, _, w, h = label_rect(x, y, text, anchor)
    tx = x if anchor == "middle" else (rx + 6 if anchor == "start" else x - 6)
    return (f'<rect class="mask" data-label-mask="1" x="{rx:g}" y="{y - h / 2:g}" width="{w}" height="{h}" rx="2"/>'
            f'<text class="elabel" x="{tx:g}" y="{y + 3.5:g}" text-anchor="{anchor}">{escape(t)}</text>')


def edge_path(sid: str, d: str, e: dict, idx: int) -> str:
    cls = "edge" + (" dashed" if e.get("style") == "dashed" else "") + (" focal" if e.get("focal") else "")
    marker = f"{sid}-arrow-focal" if e.get("focal") else f"{sid}-arrow"
    return (f'<path id="{sid}-e{idx}" data-edge="{escape(e["from"])}->{escape(e["to"])}" class="{cls}" '
            f'd="{d}" marker-end="url(#{marker})"/>')


# ---------------------------------------------------------------- motion

class Motion:
    def __init__(self, spec: dict):
        self.sid = spec["id"]
        self.modes = set(spec.get("motion", ["pulse", "draw"]))
        self.layer: list[str] = []
        self.moving = 0

    def pulse(self, edge_id: str, length_hint: float, delay: float) -> None:
        if "pulse" not in self.modes or self.moving >= MAX_MOVING:
            return
        self.moving += 1
        dur = max(3.0, round(length_hint / 90, 1))
        self.layer.append(
            f'<circle class="token" r="3.5" visibility="hidden" aria-hidden="true">'
            f'<set attributeName="visibility" to="visible" begin="{delay:g}s"/>'
            f'<animateMotion dur="{dur:g}s" begin="{delay:g}s" repeatCount="indefinite" rotate="auto">'
            f'<mpath href="#{edge_id}"/></animateMotion></circle>')

    def draw(self, d: str) -> None:
        if "draw" in self.modes:
            self.layer.append(f'<path class="draw" pathLength="1" d="{d}" aria-hidden="true"/>')

    def breathe(self, x: float, y: float, w: float, h: float) -> None:
        if "breathe" in self.modes:
            self.layer.append(f'<rect class="breathe" x="{x - 4:g}" y="{y - 4:g}" width="{w + 8:g}" '
                              f'height="{h + 8:g}" rx="9" aria-hidden="true"/>')

    def order(self, rects: list[tuple[float, float, float, float]]) -> None:
        if "order" not in self.modes or not rects:
            return
        n = len(rects)
        cycle = max(3.0, round(1.2 * max(n, 7), 1))  # >= 7 slots so highlights never overlap
        for i, (x, y, w, h) in enumerate(rects):
            self.layer.append(
                f'<rect class="order" style="animation-duration:{cycle:g}s;animation-delay:{i * cycle / n:g}s" '
                f'x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="3" aria-hidden="true"/>')

    def render(self) -> str:
        if not self.layer:
            return ""
        return '<g class="motion" aria-hidden="true">' + "".join(self.layer) + "</g>"


# ---------------------------------------------------------------- graph layout

def _ranks(ids: list[str], edges: list[dict]) -> tuple[dict, set]:
    adj: dict[str, list[str]] = {i: [] for i in ids}
    for k, e in enumerate(edges):
        adj[e["from"]].append((e["to"], k))
    back: set[int] = set()
    state: dict[str, int] = {}

    def dfs(u: str) -> None:
        state[u] = 1
        for v, k in adj[u]:
            if state.get(v) == 1:
                back.add(k)
            elif v not in state:
                dfs(v)
        state[u] = 2

    for i in ids:
        if i not in state:
            dfs(i)
    rank = {i: 0 for i in ids}
    for _ in ids:
        changed = False
        for k, e in enumerate(edges):
            if k in back or e["from"] == e["to"]:
                continue
            if rank[e["to"]] < rank[e["from"]] + 1:
                rank[e["to"]] = rank[e["from"]] + 1
                changed = True
        if not changed:
            break
    return rank, back


def render_graph(spec: dict) -> str:
    sid = spec["id"]
    nodes = spec["nodes"]
    edges = spec.get("edges", [])
    vertical = spec.get("direction", "LR") == "TD"
    ids = [n["id"] for n in nodes]
    by_id = {n["id"]: n for n in nodes}
    rank, back = _ranks(ids, edges)

    cols: dict[int, list[str]] = {}
    for i in ids:
        cols.setdefault(rank[i], []).append(i)
    # one barycenter pass to reduce crossings, deterministic tie-break on spec order
    order_pos = {i: k for k, i in enumerate(ids)}
    for r in sorted(cols)[1:]:
        prev = {v: k for k, v in enumerate(cols[r - 1])} if r - 1 in cols else {}

        def bary(v: str) -> float:
            ps = [prev[e["from"]] for e in edges if e["to"] == v and e["from"] in prev]
            return sum(ps) / len(ps) if ps else order_pos[v]

        cols[r].sort(key=lambda v: (bary(v), order_pos[v]))

    nw = {i: snap(max(120, text_w(by_id[i]["label"]) + 32, text_w(by_id[i].get("sub", ""), 11, True) + 28))
          for i in ids}
    nh = {i: 64 if by_id[i].get("sub") else 48 for i in ids}
    colw = {r: max(nw[i] for i in cols[r]) for r in cols}
    fan = max([sum(1 for e in edges if e["from"] == i) for i in ids] + [1])
    gap_main, gap_cross, margin = 112 + 32 * (fan - 1), 40, 40
    max_cross = max(sum(nh[i] for i in cols[r]) + gap_cross * (len(cols[r]) - 1) for r in cols) if not vertical \
        else max(sum(nw[i] for i in cols[r]) + gap_cross * (len(cols[r]) - 1) for r in cols)

    pos: dict[str, tuple[int, int]] = {}
    main = margin
    for r in sorted(cols):
        span = colw[r] if not vertical else max(nh[i] for i in cols[r])
        members = cols[r]
        total = (sum(nh[i] for i in members) if not vertical else sum(nw[i] for i in members)) \
            + gap_cross * (len(members) - 1)
        cross = margin + (max_cross - total) / 2
        for i in members:
            if not vertical:
                pos[i] = (snap(main + (colw[r] - nw[i]) / 2), snap(cross))
                cross += nh[i] + gap_cross
            else:
                pos[i] = (snap(cross), snap(main))
                cross += nw[i] + gap_cross
        main += span + gap_main

    # attach-point fan-out per node side
    out_side: dict[str, list[int]] = {}
    in_side: dict[str, list[int]] = {}
    for k, e in enumerate(edges):
        if k in back:
            continue
        out_side.setdefault(e["from"], []).append(k)
        in_side.setdefault(e["to"], []).append(k)
    for lst in list(out_side.values()) + list(in_side.values()):
        lst.sort(key=lambda k: (order_pos[edges[k]["to"]], order_pos[edges[k]["from"]], k))

    def attach(nid: str, k: int, outgoing: bool) -> tuple[float, float]:
        x, y = pos[nid]
        w, h = nw[nid], nh[nid]
        lst = (out_side if outgoing else in_side)[nid]
        n, j = len(lst), lst.index(k) + 1
        if not vertical:
            return (x + w if outgoing else x, snap(y + h * j / (n + 1)))
        return (snap(x + w * j / (n + 1)), y + h if outgoing else y)

    W = int(main - gap_main + margin) if not vertical else int(max_cross + 2 * margin)
    H = int(max_cross + 2 * margin) if not vertical else int(main - gap_main + margin)
    bottom = H
    H += 24 * max(1, len(back)) + 16 if back else 0

    edge_svgs, label_reqs, edge_pts = [], [], {}
    motion = Motion(spec)
    channel: dict[int, int] = {}
    for k, e in enumerate(edges):
        if k in back:
            a, b = e["from"], e["to"]
            ax, ay = pos[a]
            bx, by = pos[b]
            lane = bottom + 12 + 24 * sorted(back).index(k)
            if not vertical:
                p1 = (ax + nw[a] / 2, ay + nh[a])
                p2 = (bx + nw[b] / 2, by + nh[b])
                pts = [p1, (p1[0], lane), (p2[0], lane), p2]
                lx, ly = (p1[0] + p2[0]) / 2, lane
            else:
                p1 = (ax + nw[a], ay + nh[a] / 2)
                p2 = (bx + nw[b], by + nh[b] / 2)
                right = W - 16 - 24 * sorted(back).index(k)
                pts = [p1, (right, p1[1]), (right, p2[1]), p2]
                lx, ly = right, (p1[1] + p2[1]) / 2
            if vertical:
                W = max(W, int(right + 24))
            d = rounded(pts)
            edge_svgs.append(edge_path(sid, d, dict(e, style=e.get("style", "dashed")), k))
            edge_pts[k] = pts
            label_reqs.append((k, e["label"], [(lx, ly, "middle"), (lx - 64, ly, "middle"), (lx + 64, ly, "middle")]))
            continue
        p1 = attach(e["from"], k, True)
        p2 = attach(e["to"], k, False)
        r_from = rank[e["from"]]
        slot = channel.get(r_from, 0)
        if not vertical:
            if p1[1] == p2[1]:
                pts = [p1, p2]
                cx = (p1[0] + p2[0]) / 2
                lbl = [(cx, p1[1] - 14, "middle"), (p2[0] - 16, p1[1] - 14, "end"),
                       (p2[0] - 16, p1[1] + 14, "end"), (cx, p1[1] + 14, "middle")]
            else:
                mid = snap(p1[0] + 28 + 16 * slot)
                channel[r_from] = slot + 1
                pts = [p1, (mid, p1[1]), (mid, p2[1]), p2]
                cy = (p1[1] + p2[1]) / 2
                lbl = [(mid + 8, cy, "start"), (mid - 8, cy, "end"), (mid + 8, cy + 20, "start"),
                       (mid - 8, cy + 20, "end"), (mid + 8, cy - 20, "start")]
        else:
            if p1[0] == p2[0]:
                pts = [p1, p2]
                cy = (p1[1] + p2[1]) / 2
                lbl = [(p1[0] + 8, cy, "start"), (p1[0] - 8, cy, "end")]
            else:
                mid = snap(p1[1] + 28 + 16 * slot)
                channel[r_from] = slot + 1
                pts = [p1, (p1[0], mid), (p2[0], mid), p2]
                cx = (p1[0] + p2[0]) / 2
                lbl = [(cx, mid - 14, "middle"), (cx, mid + 14, "middle"), (cx + 48, mid - 14, "middle")]
        d = rounded(pts)
        edge_svgs.append(edge_path(sid, d, e, k))
        edge_pts[k] = pts
        label_reqs.append((k, e["label"], lbl))
        length = sum(abs(pts[i][0] - pts[i - 1][0]) + abs(pts[i][1] - pts[i - 1][1]) for i in range(1, len(pts)))
        if e.get("focal") or not any(x.get("focal") for x in edges):
            motion.draw(d)
            motion.pulse(f"{sid}-e{k}", length, delay=0.4 * motion.moving)

    label_svgs = place_labels(label_reqs, edge_pts,
                              [(pos[i][0], pos[i][1], nw[i], nh[i]) for i in ids])
    node_svgs = []
    for i in ids:
        x, y = pos[i]
        node_svgs.append(node_box(by_id[i], x, y, nw[i], nh[i]))
        if by_id[i].get("focal"):
            motion.breathe(x, y, nw[i], nh[i])

    body = ['<g class="edges">', *edge_svgs, "</g>",
            '<g class="nodes">', *node_svgs, "</g>",
            '<g class="labels">', *label_svgs, "</g>",
            motion.render()]
    return shell(spec, snap(W), snap(H), body)


# ---------------------------------------------------------------- sequence

def render_sequence(spec: dict) -> str:
    sid = spec["id"]
    parts = spec["nodes"]
    msgs = spec.get("edges", [])
    margin, top = 40, 40
    colw = max(160, snap(max(text_w(p["label"]) + 40 for p in parts)))
    xs = {p["id"]: margin + colw * i + colw / 2 for i, p in enumerate(parts)}
    W = snap(margin * 2 + colw * len(parts))
    head_h = 40
    step = 48
    y0 = top + head_h + 32
    H = snap(y0 + step * len(msgs) + head_h + 24)
    motion = Motion(spec)
    body = ['<g class="lifelines">']
    for p in parts:
        x = xs[p["id"]]
        body.append(f'<line class="life" x1="{x:g}" y1="{top + head_h}" x2="{x:g}" y2="{H - top - head_h + 16}"/>')
    body.append("</g><g class=\"edges\">")
    labels, rows = [], []
    for k, m in enumerate(msgs):
        y = y0 + step * k
        x1, x2 = xs[m["from"]], xs[m["to"]]
        sign = 1 if x2 > x1 else -1
        d = f"M{x1 + 4 * sign:g},{y} L{x2 - 6 * sign:g},{y}"
        body.append(edge_path(sid, d, m, k))
        labels.append(label_on((x1 + x2) / 2, y - 14, f"{k + 1}. {m['label']}"))
        rows.append((min(x1, x2), y - 24, abs(x2 - x1), 32))
        if m.get("focal"):
            motion.pulse(f"{sid}-e{k}", abs(x2 - x1), delay=0)
    body.append("</g><g class=\"nodes\">")
    for p in parts:
        x = xs[p["id"]]
        w = colw - 32
        for yy in (top, H - top - head_h + 16):
            body.append(node_box(p, snap(x - w / 2), yy, snap(w), head_h))
    body.append("</g><g class=\"labels\">")
    body += labels
    body.append("</g>")
    motion.order(rows)
    body.append(motion.render())
    return shell(spec, W, H, body)


# ---------------------------------------------------------------- stacked forms

def render_layers(spec: dict) -> str:
    items = spec["items"]
    W, margin, h, gap = 640, 40, 56, 8
    H = snap(margin * 2 + len(items) * h + (len(items) - 1) * gap)
    motion = Motion(spec)
    body, rows = ['<g class="nodes">'], []
    for i, it in enumerate(items):
        y = margin + i * (h + gap)
        n = {"id": f"l{i}", "label": it["label"], "sub": it.get("sub"), "focal": it.get("focal"),
             "tag": it.get("tag")}
        body.append(node_box(n, margin, y, W - 2 * margin, h))
        rows.append((margin, y, W - 2 * margin, h))
        if it.get("focal"):
            motion.breathe(margin, y, W - 2 * margin, h)
    body.append("</g>")
    motion.order(rows)
    body.append(motion.render())
    return shell(spec, W, H, body)


def render_timeline(spec: dict, journey: bool = False) -> str:
    sid = spec["id"]
    items = spec["items"]
    margin = 40
    colw = max(160, snap(max(text_w(i["label"]) + 32 for i in items)))
    W = snap(margin * 2 + colw * len(items))
    axis_y = 120 if journey else 96
    H = 240 if journey else 176
    motion = Motion(spec)
    d = f"M{margin},{axis_y} L{W - margin},{axis_y}"
    body = [f'<path id="{sid}-axis" class="edge" d="{d}" marker-end="url(#{sid}-arrow)"/>', '<g class="nodes">']
    rows = []
    for i, it in enumerate(items):
        cx = margin + colw * i + colw / 2
        dot_cls = "node focal" if it.get("focal") else "node"
        body.append(f'<circle class="{dot_cls}" cx="{cx:g}" cy="{axis_y}" r="6"/>')
        if it.get("when"):
            body.append(f'<text class="sub" x="{cx:g}" y="{axis_y - 20}" text-anchor="middle">{escape(it["when"])}</text>')
        body.append(f'<text class="name" x="{cx:g}" y="{axis_y + 32}" text-anchor="middle">{escape(it["label"])}</text>')
        if it.get("sub"):
            body.append(f'<text class="sub" x="{cx:g}" y="{axis_y + 50}" text-anchor="middle">{escape(it["sub"])}</text>')
        score = it.get("score")
        if journey and isinstance(score, (int, float)) and not isinstance(score, bool) and float(score).is_integer():
            s = max(1, min(5, int(score)))
            body.append(f'<text class="tag" x="{cx:g}" y="{axis_y + 76}" text-anchor="middle">'
                        f'{"●" * s}{"○" * (5 - s)} {s}/5</text>')
        rows.append((cx - colw / 2 + 8, axis_y - 36, colw - 16, 96 if journey else 80))
    body.append("</g>")
    motion.draw(d)
    motion.pulse(f"{sid}-axis", W, 0)
    motion.order(rows)
    body.append(motion.render())
    return shell(spec, W, H, body)


# ---------------------------------------------------------------- entry

def render(spec: dict) -> str:
    errs = validate(spec)
    if errs:
        raise SpecError("; ".join(errs))
    t = spec["type"]
    if t in TYPES_GRAPH:
        return render_graph(spec)
    if t == "sequence":
        return render_sequence(spec)
    if t == "layers":
        return render_layers(spec)
    if t == "timeline":
        return render_timeline(spec)
    return render_timeline(spec, journey=True)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("spec")
    ap.add_argument("-o", "--out")
    ap.add_argument("--validate", action="store_true", help="validate the spec only")
    a = ap.parse_args(argv)
    spec = json.loads(Path(a.spec).read_text(encoding="utf-8"))
    if a.validate:
        errs = validate(spec)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=2, ensure_ascii=False))
        return 0 if not errs else 1
    try:
        svg = render(spec)
    except SpecError as exc:
        print(json.dumps({"ok": False, "errors": str(exc).split("; ")}, indent=2, ensure_ascii=False), file=sys.stderr)
        return 1
    out = Path(a.out) if a.out else Path(a.spec).with_name(spec["id"] + ".svg")
    out.write_text(svg, encoding="utf-8")
    print(json.dumps({"ok": True, "out": str(out), "bytes": len(svg.encode())}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
