"use strict";
/**
 * Render a Docforge diagram spec (JSON) into one self-contained animated SVG.
 *
 * Node peer of runtime/diagrams/python/render_diagram.py. Output is
 * byte-identical to the Python engine for the same spec (tests enforce it),
 * so a session may lock either engine. Python numeric semantics are mirrored
 * explicitly: banker's rounding (round), the `:g` float format, code-point
 * string length, and insertion-ordered maps keyed by non-string values.
 *
 * Usage:
 *   render_diagram.js <spec.json> [-o out.svg]
 *   render_diagram.js --validate <spec.json>
 */

const fs = require("fs");
const path = require("path");

const GRID = 4;
const TYPES_GRAPH = new Set(["flow", "state", "container", "data-flow", "entity"]);
const TYPES = new Set([...TYPES_GRAPH, "sequence", "layers", "timeline", "journey"]);
const MOTIONS = new Set(["pulse", "draw", "breathe", "order"]);
const NODE_KINDS = new Set(["default", "store", "external", "actor", "async", "boundary", "start", "end"]);
const EDGE_STYLES = new Set(["solid", "dashed"]);
const BUDGET = { orientation: 5, working: 8, "deep-dive": 12, reference: 12, router: 12 };
const MAX_FOCAL = 2;
const MAX_MOVING = 2;
const SEQ_MAX_PARTICIPANTS = 5;
const STATE_MAX = 8;
const ENTITY_MAX = 8;
const JOURNEY_MAX_SECTIONS = 4;
const GENERIC_VERBS = new Set(["calls", "uses", "sends", "handles", "call", "use", "send", "handle"]);

const FONT_SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

const TOKENS_LIGHT = {
  paper: "#fbfbf9", paper2: "#f2f3ef", ink: "#1f2a2e", muted: "#5d6a6e",
  soft: "#9aa5a8", rule: "#d5dad6", accent: "#10b981", "accent-tint": "#d9f5ea",
  link: "#2563eb",
};
const TOKENS_DARK = {
  paper: "#111614", paper2: "#18201d", ink: "#e6ece9", muted: "#9fb0aa",
  soft: "#61716b", rule: "#2c3833", accent: "#34d399", "accent-tint": "#12352a",
  link: "#7aa7ff",
};

class SpecError extends Error {}

// ---------------------------------------------------------------- python parity

/** Python's round(): round half to even. */
function pyRound(x) {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff > 0.5) return f + 1;
  if (diff < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
/** Python's round(x, 1). */
function pyRound1(x) {
  return pyRound(x * 10) / 10;
}
/** Python's format(x, "g") for the coordinate ranges used here. */
function g(x) {
  if (Number.isInteger(x)) return String(x);
  return String(parseFloat(x.toPrecision(6)));
}
const plen = (s) => Array.from(s || "").length;
const pslice = (s, n) => Array.from(s).slice(0, n).join("");
const pyStr = (s) => `'${s}'`;
const pyList = (arr) => `[${arr.map(pyStr).join(", ")}]`;
function pyRepr(v) {
  if (v === undefined || v === null) return "None";
  if (typeof v === "string") return pyStr(v);
  if (typeof v === "boolean") return v ? "True" : "False";
  return String(v);
}
function escape(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}
const snap = (v) => pyRound(v / GRID) * GRID;
const textW = (label, size = 13.0, mono = false) => plen(label) * size * (mono ? 0.62 : 0.56);
const sortedStr = (set) => [...set].sort();
const nonEmptyStr = (v) => typeof v === "string" && v.trim().length > 0;

/** json.dumps(obj, ensure_ascii=False) single-line form: ", " and ": " separators. */
function pyDumps(v) {
  if (Array.isArray(v)) return `[${v.map(pyDumps).join(", ")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyDumps(x)}`).join(", ")}}`;
  }
  return JSON.stringify(v);
}

// ---------------------------------------------------------------- validation

function validate(spec) {
  const errs = [];
  const t = spec.type;
  if (!TYPES.has(t)) {
    errs.push(`type must be one of ${pyList(sortedStr(TYPES))}, got ${pyRepr(t)}`);
    return errs;
  }
  for (const key of ["id", "title", "description"]) {
    if (!nonEmptyStr(spec[key])) errs.push(`'${key}' is required (non-empty string)`);
  }
  if (typeof spec.title === "string" && plen(spec.title) > 60) errs.push("'title' must be 60 characters or fewer");
  const desc = spec.description === undefined ? "" : spec.description;
  if (typeof desc === "string" && new Set([`${t} diagram`, "diagram", t]).has(desc.trim().toLowerCase())) {
    errs.push("'description' must name the relationships shown, not the diagram type");
  }
  const sid = spec.id === undefined ? "" : spec.id;
  if (typeof sid === "string" && (!sid || !Array.from(sid).every((c) => /^[\p{L}\p{N}-]$/u.test(c)))) {
    errs.push("'id' must be kebab-case [a-z0-9-]");
  }
  let depth = spec.depth === undefined ? "working" : spec.depth;
  if (!(depth in BUDGET)) {
    errs.push(`depth must be one of ${pyList(Object.keys(BUDGET).sort())}`);
    depth = "working";
  }
  const motion = spec.motion === undefined ? ["pulse", "draw"] : spec.motion;
  if (!Array.isArray(motion) || motion.some((m) => !MOTIONS.has(m))) {
    errs.push(`motion must be a list drawn from ${pyList(sortedStr(MOTIONS))}`);
  }

  const nodes = spec.nodes || [];
  const ids = nodes.filter((n) => n && typeof n === "object").map((n) => n.id);
  if (ids.length !== new Set(ids).size) errs.push("node ids must be unique");
  for (const n of nodes) {
    if (!n || typeof n !== "object" || !n.id || !n.label) {
      errs.push("every node needs 'id' and 'label'");
      continue;
    }
    if (!NODE_KINDS.has(n.kind === undefined ? "default" : n.kind)) {
      errs.push(`node ${n.id}: kind must be one of ${pyList(sortedStr(NODE_KINDS))}`);
    }
  }
  const focal = nodes.filter((n) => n && typeof n === "object" && n.focal);
  if (focal.length > MAX_FOCAL) errs.push(`at most ${MAX_FOCAL} focal nodes, got ${focal.length}`);

  if (TYPES_GRAPH.has(t) || t === "sequence") {
    const idset = new Set(ids);
    (spec.edges || []).forEach((e, i) => {
      if (!idset.has(e.from) || !idset.has(e.to)) errs.push(`edge ${i}: 'from'/'to' must reference node ids`);
      if (t === "sequence" && e.from === e.to) errs.push(`edge ${i}: self-messages are not supported`);
      const verb = (e.label || "").trim();
      if (!verb) errs.push(`edge ${i}: 'label' (a specific active verb) is required`);
      else if (GENERIC_VERBS.has(verb.toLowerCase())) errs.push(`edge ${i}: generic verb ${pyRepr(verb)}; state what the call does`);
      if (!EDGE_STYLES.has(e.style === undefined ? "solid" : e.style)) errs.push(`edge ${i}: style must be solid|dashed`);
    });
  }

  const stacked = new Set(["layers", "timeline", "journey"]);
  const count = stacked.has(t) ? (spec.items || []).length : nodes.length;
  let limit = BUDGET[depth];
  if (t === "sequence") limit = SEQ_MAX_PARTICIPANTS;
  else if (t === "state") limit = Math.min(limit, STATE_MAX);
  else if (t === "entity") limit = Math.min(limit, ENTITY_MAX);
  else if (t === "journey") limit = JOURNEY_MAX_SECTIONS;
  if (count > limit) errs.push(`${count} elements exceeds the ${t}/${depth} budget of ${limit}; split into linked views`);
  if (stacked.has(t)) {
    (spec.items || []).forEach((it, i) => {
      if (!it || typeof it !== "object" || !it.label) errs.push(`item ${i}: 'label' is required`);
    });
  }
  if (count < 2) errs.push("fewer than 2 elements: write a sentence instead of a diagram");
  return errs;
}

// ---------------------------------------------------------------- svg shell

function colorRules(p, t) {
  return [
    `${p} .bg{fill:${t.paper}}`,
    `${p} .node{fill:${t.paper2};stroke:${t.ink}}`,
    `${p} .node.store,${p} .node.external{fill:${t.paper}}`,
    `${p} .node.external,${p} .node.async{stroke:${t.muted}}`,
    `${p} .node.boundary{fill:none;stroke:${t.soft}}`,
    `${p} .node.focal{fill:${t["accent-tint"]};stroke:${t.accent}}`,
    `${p} .name{fill:${t.ink}}`,
    `${p} .sub,${p} .tag,${p} .elabel{fill:${t.muted}}`,
    `${p} .edge{stroke:${t.muted}}`,
    `${p} .edge.focal{stroke:${t.accent}}`,
    `${p} .mask{fill:${t.paper}}`,
    `${p} .rule{stroke:${t.rule}}`,
    `${p} .life{stroke:${t.soft}}`,
    `${p} .arrowhead{fill:${t.muted}}`,
    `${p} .arrowhead.focal,${p} .token,${p} .order{fill:${t.accent}}`,
    `${p} .draw,${p} .breathe{stroke:${t.accent}}`,
  ].join("\n");
}

function styleBlock(specId) {
  const p = `#${specId}`;
  return `<style>
${p} .node{stroke-width:1.25}
${p} .node.external{stroke-dasharray:4 3}
${p} .node.async{stroke-dasharray:5 4}
${p} .node.boundary{stroke-dasharray:6 4}
${p} .node.focal{stroke-width:1.75}
${p} .name{font:600 13px ${FONT_SANS}}
${p} .sub{font:400 11px ${FONT_MONO}}
${p} .tag{font:600 9px ${FONT_MONO};letter-spacing:.06em}
${p} .elabel{font:500 10px ${FONT_MONO};letter-spacing:.04em}
${p} .edge{fill:none;stroke-width:1.25}
${p} .edge.dashed{stroke-dasharray:5 4}
${p} .edge.focal{stroke-width:1.75}
${p} .rule,${p} .life{stroke-width:1}
${p} .life{stroke-dasharray:3 4}
${colorRules(p, TOKENS_LIGHT)}
@media (prefers-color-scheme: dark){
${colorRules(p, TOKENS_DARK)}
}
${p} .draw{fill:none;stroke-width:2;stroke-dasharray:1;stroke-dashoffset:1;
  animation:df-draw 1.6s cubic-bezier(.2,.8,.2,1) .2s 1 forwards}
${p} .breathe{fill:none;stroke-width:2;opacity:0;animation:df-breathe 4s ease-in-out infinite}
${p} .order{opacity:0;animation-name:df-order;animation-timing-function:linear;animation-iteration-count:infinite}
@keyframes df-draw{to{stroke-dashoffset:0;opacity:0}}
@keyframes df-breathe{0%,100%{opacity:0}50%{opacity:.55}}
@keyframes df-order{0%{opacity:0}3%{opacity:.16}11%{opacity:.16}14%{opacity:0}100%{opacity:0}}
@media (prefers-reduced-motion: reduce){
${p} .motion{display:none !important}
${p} *{animation:none !important}
}
@media print{${p} .motion{display:none !important}}
</style>`;
}

function defsBlock(sid) {
  return (
    `<defs>` +
    `<marker id="${sid}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path class="arrowhead" d="M0,0 L10,5 L0,10 z"/></marker>` +
    `<marker id="${sid}-arrow-focal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path class="arrowhead focal" d="M0,0 L10,5 L0,10 z"/></marker>` +
    `</defs>`
  );
}

function shell(spec, w, h, body) {
  const sid = spec.id;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" id="${sid}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ` +
      `role="img" aria-labelledby="${sid}-title ${sid}-desc" data-docforge-diagram="${spec.type}">`,
    `<title id="${sid}-title">${escape(spec.title)}</title>`,
    `<desc id="${sid}-desc">${escape(spec.description)}</desc>`,
    styleBlock(sid),
    defsBlock(sid),
    `<rect class="bg" width="${w}" height="${h}"/>`,
    ...body,
    "</svg>",
    "",
  ].join("\n");
}

// ---------------------------------------------------------------- primitives

function nodeBox(n, x, y, w, h) {
  const kind = n.kind === undefined ? "default" : n.kind;
  const cls = `node ${kind}` + (n.focal ? " focal" : "");
  const rx = new Set(["start", "end", "actor"]).has(kind) ? 18 : 6;
  const parts = [`<g data-node="${escape(n.id)}">`,
    `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`];
  if (kind === "store") parts.push(`<line class="rule" x1="${x}" y1="${y + 8}" x2="${x + w}" y2="${y + 8}"/>`);
  const cy = y + h / 2;
  const sub = n.sub;
  if (n.tag) parts.push(`<text class="tag" x="${x + 10}" y="${y + 14}">${escape(n.tag.toUpperCase())}</text>`);
  if (sub) {
    parts.push(`<text class="name" x="${g(x + w / 2)}" y="${g(cy - 2)}" text-anchor="middle">${escape(n.label)}</text>`);
    parts.push(`<text class="sub" x="${g(x + w / 2)}" y="${g(cy + 14)}" text-anchor="middle">${escape(sub)}</text>`);
  } else {
    parts.push(`<text class="name" x="${g(x + w / 2)}" y="${g(cy + 4)}" text-anchor="middle">${escape(n.label)}</text>`);
  }
  parts.push("</g>");
  return parts.join("");
}

function rounded(points, r = 8) {
  const pts = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  if (pts.length < 2) return "";
  const d = [`M${g(pts[0][0])},${g(pts[0][1])}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const l1 = Math.abs(x1 - x0) + Math.abs(y1 - y0);
    const l2 = Math.abs(x2 - x1) + Math.abs(y2 - y1);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr <= 0) {
      d.push(`L${g(x1)},${g(y1)}`);
      continue;
    }
    const sgn = (a, b) => (a > b ? rr : a < b ? -rr : 0);
    const ax = x1 - sgn(x1, x0);
    const ay = y1 - sgn(y1, y0);
    const bx = x1 + sgn(x2, x1);
    const by = y1 + sgn(y2, y1);
    d.push(`L${g(ax)},${g(ay)} Q${g(x1)},${g(y1)} ${g(bx)},${g(by)}`);
  }
  d.push(`L${g(pts[pts.length - 1][0])},${g(pts[pts.length - 1][1])}`);
  return d.join(" ");
}

function labelRect(x, y, text, anchor = "middle") {
  const w = snap(textW(pslice(text.toUpperCase(), 24), 10, true) + 12);
  const rx = anchor === "middle" ? x - w / 2 : anchor === "start" ? x : x - w;
  return [rx, y - 8, w, 16];
}

function hits(r, segs, rects, pad = 4) {
  const [x, y, w, h] = r;
  const x0 = x - pad, y0 = y - pad, x1 = x + w + pad, y1 = y + h + pad;
  let n = 0;
  for (const [[ax, ay], [bx, by]] of segs) {
    if (Math.min(ax, bx) <= x1 && Math.max(ax, bx) >= x0 && Math.min(ay, by) <= y1 && Math.max(ay, by) >= y0) n++;
  }
  for (const [rx, ry, rw, rh] of rects) {
    if (rx < x1 && rx + rw > x0 && ry < y1 && ry + rh > y0) n++;
  }
  return n;
}

function placeLabels(reqs, edgePts, nodeRects) {
  const placed = [];
  const out = [];
  for (const [k, text, cands] of reqs) {
    const foreign = [];
    for (const [j, pts] of edgePts) {
      if (j === k) continue;
      for (let i = 1; i < pts.length; i++) foreign.push([pts[i - 1], pts[i]]);
    }
    let best = cands[0];
    let bestHits = null;
    for (const c of cands) {
      const h = hits(labelRect(c[0], c[1], text, c[2]), foreign, nodeRects.concat(placed));
      if (bestHits === null || h < bestHits) {
        best = c;
        bestHits = h;
      }
      if (h === 0) break;
    }
    placed.push(labelRect(best[0], best[1], text, best[2]));
    out.push(labelOn(best[0], best[1], text, best[2]));
  }
  return out;
}

function labelOn(x, y, text, anchor = "middle") {
  const t = pslice(text.toUpperCase(), 24);
  const [rx, , w, h] = labelRect(x, y, text, anchor);
  const tx = anchor === "middle" ? x : anchor === "start" ? rx + 6 : x - 6;
  return (
    `<rect class="mask" data-label-mask="1" x="${g(rx)}" y="${g(y - h / 2)}" width="${w}" height="${h}" rx="2"/>` +
    `<text class="elabel" x="${g(tx)}" y="${g(y + 3.5)}" text-anchor="${anchor}">${escape(t)}</text>`
  );
}

function edgePath(sid, d, e, idx) {
  const cls = "edge" + (e.style === "dashed" ? " dashed" : "") + (e.focal ? " focal" : "");
  const marker = e.focal ? `${sid}-arrow-focal` : `${sid}-arrow`;
  return (
    `<path id="${sid}-e${idx}" data-edge="${escape(e.from)}->${escape(e.to)}" class="${cls}" ` +
    `d="${d}" marker-end="url(#${marker})"/>`
  );
}

// ---------------------------------------------------------------- motion

class Motion {
  constructor(spec) {
    this.sid = spec.id;
    this.modes = new Set(spec.motion === undefined ? ["pulse", "draw"] : spec.motion);
    this.layer = [];
    this.moving = 0;
  }
  pulse(edgeId, lengthHint, delay) {
    if (!this.modes.has("pulse") || this.moving >= MAX_MOVING) return;
    this.moving += 1;
    const dur = Math.max(3.0, pyRound1(lengthHint / 90));
    this.layer.push(
      `<circle class="token" r="3.5" visibility="hidden" aria-hidden="true">` +
        `<set attributeName="visibility" to="visible" begin="${g(delay)}s"/>` +
        `<animateMotion dur="${g(dur)}s" begin="${g(delay)}s" repeatCount="indefinite" rotate="auto">` +
        `<mpath href="#${edgeId}"/></animateMotion></circle>`,
    );
  }
  draw(d) {
    if (this.modes.has("draw")) this.layer.push(`<path class="draw" pathLength="1" d="${d}" aria-hidden="true"/>`);
  }
  breathe(x, y, w, h) {
    if (this.modes.has("breathe")) {
      this.layer.push(
        `<rect class="breathe" x="${g(x - 4)}" y="${g(y - 4)}" width="${g(w + 8)}" ` +
          `height="${g(h + 8)}" rx="9" aria-hidden="true"/>`,
      );
    }
  }
  order(rects) {
    if (!this.modes.has("order") || !rects.length) return;
    const n = rects.length;
    const cycle = Math.max(3.0, pyRound1(1.2 * Math.max(n, 7)));
    rects.forEach(([x, y, w, h], i) => {
      this.layer.push(
        `<rect class="order" style="animation-duration:${g(cycle)}s;animation-delay:${g((i * cycle) / n)}s" ` +
          `x="${g(x)}" y="${g(y)}" width="${g(w)}" height="${g(h)}" rx="3" aria-hidden="true"/>`,
      );
    });
  }
  render() {
    if (!this.layer.length) return "";
    return '<g class="motion" aria-hidden="true">' + this.layer.join("") + "</g>";
  }
}

// ---------------------------------------------------------------- graph layout

function ranks(ids, edges) {
  const adj = new Map(ids.map((i) => [i, []]));
  edges.forEach((e, k) => adj.get(e.from).push([e.to, k]));
  const back = new Set();
  const state = new Map();
  const dfs = (u) => {
    state.set(u, 1);
    for (const [v, k] of adj.get(u)) {
      if (state.get(v) === 1) back.add(k);
      else if (!state.has(v)) dfs(v);
    }
    state.set(u, 2);
  };
  for (const i of ids) if (!state.has(i)) dfs(i);
  const rank = new Map(ids.map((i) => [i, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    edges.forEach((e, k) => {
      if (back.has(k) || e.from === e.to) return;
      if (rank.get(e.to) < rank.get(e.from) + 1) {
        rank.set(e.to, rank.get(e.from) + 1);
        changed = true;
      }
    });
    if (!changed) break;
  }
  return [rank, back];
}

const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const numSort = (arr) => [...arr].sort((a, b) => a - b);

function renderGraph(spec) {
  const sid = spec.id;
  const nodes = spec.nodes;
  const edges = spec.edges || [];
  const vertical = (spec.direction === undefined ? "LR" : spec.direction) === "TD";
  const ids = nodes.map((n) => n.id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const [rank, back] = ranks(ids, edges);

  const cols = new Map();
  for (const i of ids) {
    if (!cols.has(rank.get(i))) cols.set(rank.get(i), []);
    cols.get(rank.get(i)).push(i);
  }
  const orderPos = new Map(ids.map((i, k) => [i, k]));
  const rankKeys = numSort(cols.keys());
  for (const r of rankKeys.slice(1)) {
    const prev = cols.has(r - 1) ? new Map(cols.get(r - 1).map((v, k) => [v, k])) : new Map();
    const bary = (v) => {
      const ps = edges.filter((e) => e.to === v && prev.has(e.from)).map((e) => prev.get(e.from));
      return ps.length ? sum(ps) / ps.length : orderPos.get(v);
    };
    cols.get(r).sort((a, b) => bary(a) - bary(b) || orderPos.get(a) - orderPos.get(b));
  }

  const nw = new Map(ids.map((i) => {
    const n = byId.get(i);
    return [i, snap(Math.max(120, textW(n.label) + 32, textW(n.sub || "", 11, true) + 28))];
  }));
  const nh = new Map(ids.map((i) => [i, byId.get(i).sub ? 64 : 48]));
  const colw = new Map(rankKeys.map((r) => [r, Math.max(...cols.get(r).map((i) => nw.get(i)))]));
  const fan = Math.max(...ids.map((i) => edges.filter((e) => e.from === i).length), 1);
  const gapMain = 112 + 32 * (fan - 1);
  const gapCross = 40;
  const margin = 40;
  const crossOf = (r) => sum(cols.get(r).map((i) => (vertical ? nw.get(i) : nh.get(i)))) + gapCross * (cols.get(r).length - 1);
  // Python iterates the dict in insertion order; max() is order-independent.
  const maxCross = Math.max(...[...cols.keys()].map(crossOf));

  const pos = new Map();
  let main = margin;
  for (const r of rankKeys) {
    const members = cols.get(r);
    const span = !vertical ? colw.get(r) : Math.max(...members.map((i) => nh.get(i)));
    const total = crossOf(r);
    let cross = margin + (maxCross - total) / 2;
    for (const i of members) {
      if (!vertical) {
        pos.set(i, [snap(main + (colw.get(r) - nw.get(i)) / 2), snap(cross)]);
        cross += nh.get(i) + gapCross;
      } else {
        pos.set(i, [snap(cross), snap(main)]);
        cross += nw.get(i) + gapCross;
      }
    }
    main += span + gapMain;
  }

  const outSide = new Map();
  const inSide = new Map();
  edges.forEach((e, k) => {
    if (back.has(k)) return;
    if (!outSide.has(e.from)) outSide.set(e.from, []);
    outSide.get(e.from).push(k);
    if (!inSide.has(e.to)) inSide.set(e.to, []);
    inSide.get(e.to).push(k);
  });
  for (const lst of [...outSide.values(), ...inSide.values()]) {
    lst.sort((a, b) =>
      orderPos.get(edges[a].to) - orderPos.get(edges[b].to) ||
      orderPos.get(edges[a].from) - orderPos.get(edges[b].from) || a - b);
  }
  const attach = (nid, k, outgoing) => {
    const [x, y] = pos.get(nid);
    const w = nw.get(nid), h = nh.get(nid);
    const lst = (outgoing ? outSide : inSide).get(nid);
    const n = lst.length, j = lst.indexOf(k) + 1;
    if (!vertical) return [outgoing ? x + w : x, snap(y + (h * j) / (n + 1))];
    return [snap(x + (w * j) / (n + 1)), outgoing ? y + h : y];
  };

  let W = !vertical ? Math.trunc(main - gapMain + margin) : Math.trunc(maxCross + 2 * margin);
  let H = !vertical ? Math.trunc(maxCross + 2 * margin) : Math.trunc(main - gapMain + margin);
  const bottom = H;
  H += back.size ? 24 * Math.max(1, back.size) + 16 : 0;
  const backSorted = numSort(back);

  const edgeSvgs = [];
  const labelReqs = [];
  const edgePts = new Map();
  const motion = new Motion(spec);
  const channel = new Map();
  const anyFocal = edges.some((x) => x.focal);
  edges.forEach((e, k) => {
    if (back.has(k)) {
      const a = e.from, b = e.to;
      const [ax, ay] = pos.get(a);
      const [bx, by] = pos.get(b);
      const lane = bottom + 12 + 24 * backSorted.indexOf(k);
      let p1, p2, pts, lx, ly, right;
      if (!vertical) {
        p1 = [ax + nw.get(a) / 2, ay + nh.get(a)];
        p2 = [bx + nw.get(b) / 2, by + nh.get(b)];
        pts = [p1, [p1[0], lane], [p2[0], lane], p2];
        lx = (p1[0] + p2[0]) / 2; ly = lane;
      } else {
        p1 = [ax + nw.get(a), ay + nh.get(a) / 2];
        p2 = [bx + nw.get(b), by + nh.get(b) / 2];
        right = W - 16 - 24 * backSorted.indexOf(k);
        pts = [p1, [right, p1[1]], [right, p2[1]], p2];
        lx = right; ly = (p1[1] + p2[1]) / 2;
      }
      if (vertical) W = Math.max(W, Math.trunc(right + 24));
      const d = rounded(pts);
      edgeSvgs.push(edgePath(sid, d, { ...e, style: e.style === undefined ? "dashed" : e.style }, k));
      edgePts.set(k, pts);
      labelReqs.push([k, e.label, [[lx, ly, "middle"], [lx - 64, ly, "middle"], [lx + 64, ly, "middle"]]]);
      return;
    }
    const p1 = attach(e.from, k, true);
    const p2 = attach(e.to, k, false);
    const rFrom = rank.get(e.from);
    const slot = channel.has(rFrom) ? channel.get(rFrom) : 0;
    let pts, lbl;
    if (!vertical) {
      if (p1[1] === p2[1]) {
        pts = [p1, p2];
        const cx = (p1[0] + p2[0]) / 2;
        lbl = [[cx, p1[1] - 14, "middle"], [p2[0] - 16, p1[1] - 14, "end"],
          [p2[0] - 16, p1[1] + 14, "end"], [cx, p1[1] + 14, "middle"]];
      } else {
        const mid = snap(p1[0] + 28 + 16 * slot);
        channel.set(rFrom, slot + 1);
        pts = [p1, [mid, p1[1]], [mid, p2[1]], p2];
        const cy = (p1[1] + p2[1]) / 2;
        lbl = [[mid + 8, cy, "start"], [mid - 8, cy, "end"], [mid + 8, cy + 20, "start"],
          [mid - 8, cy + 20, "end"], [mid + 8, cy - 20, "start"]];
      }
    } else if (p1[0] === p2[0]) {
      pts = [p1, p2];
      const cy = (p1[1] + p2[1]) / 2;
      lbl = [[p1[0] + 8, cy, "start"], [p1[0] - 8, cy, "end"]];
    } else {
      const mid = snap(p1[1] + 28 + 16 * slot);
      channel.set(rFrom, slot + 1);
      pts = [p1, [p1[0], mid], [p2[0], mid], p2];
      const cx = (p1[0] + p2[0]) / 2;
      lbl = [[cx, mid - 14, "middle"], [cx, mid + 14, "middle"], [cx + 48, mid - 14, "middle"]];
    }
    const d = rounded(pts);
    edgeSvgs.push(edgePath(sid, d, e, k));
    edgePts.set(k, pts);
    labelReqs.push([k, e.label, lbl]);
    let length = 0;
    for (let i = 1; i < pts.length; i++) {
      length += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
    }
    if (e.focal || !anyFocal) {
      motion.draw(d);
      motion.pulse(`${sid}-e${k}`, length, 0.4 * motion.moving);
    }
  });

  const labelSvgs = placeLabels(labelReqs, edgePts, ids.map((i) => [...pos.get(i), nw.get(i), nh.get(i)]));
  const nodeSvgs = [];
  for (const i of ids) {
    const [x, y] = pos.get(i);
    nodeSvgs.push(nodeBox(byId.get(i), x, y, nw.get(i), nh.get(i)));
    if (byId.get(i).focal) motion.breathe(x, y, nw.get(i), nh.get(i));
  }
  const body = ['<g class="edges">', ...edgeSvgs, "</g>",
    '<g class="nodes">', ...nodeSvgs, "</g>",
    '<g class="labels">', ...labelSvgs, "</g>",
    motion.render()];
  return shell(spec, snap(W), snap(H), body);
}

// ---------------------------------------------------------------- sequence

function renderSequence(spec) {
  const sid = spec.id;
  const parts = spec.nodes;
  const msgs = spec.edges || [];
  const margin = 40, top = 40;
  const colw = Math.max(160, snap(Math.max(...parts.map((p) => textW(p.label) + 40))));
  const xs = new Map(parts.map((p, i) => [p.id, margin + colw * i + colw / 2]));
  const W = snap(margin * 2 + colw * parts.length);
  const headH = 40, step = 48;
  const y0 = top + headH + 32;
  const H = snap(y0 + step * msgs.length + headH + 24);
  const motion = new Motion(spec);
  const body = ['<g class="lifelines">'];
  for (const p of parts) {
    const x = xs.get(p.id);
    body.push(`<line class="life" x1="${g(x)}" y1="${top + headH}" x2="${g(x)}" y2="${H - top - headH + 16}"/>`);
  }
  body.push('</g><g class="edges">');
  const labels = [], rows = [];
  msgs.forEach((m, k) => {
    const y = y0 + step * k;
    const x1 = xs.get(m.from), x2 = xs.get(m.to);
    const sign = x2 > x1 ? 1 : -1;
    const d = `M${g(x1 + 4 * sign)},${y} L${g(x2 - 6 * sign)},${y}`;
    body.push(edgePath(sid, d, m, k));
    labels.push(labelOn((x1 + x2) / 2, y - 14, `${k + 1}. ${m.label}`));
    rows.push([Math.min(x1, x2), y - 24, Math.abs(x2 - x1), 32]);
    if (m.focal) motion.pulse(`${sid}-e${k}`, Math.abs(x2 - x1), 0);
  });
  body.push('</g><g class="nodes">');
  for (const p of parts) {
    const x = xs.get(p.id);
    const w = colw - 32;
    for (const yy of [top, H - top - headH + 16]) body.push(nodeBox(p, snap(x - w / 2), yy, snap(w), headH));
  }
  body.push('</g><g class="labels">');
  body.push(...labels);
  body.push("</g>");
  motion.order(rows);
  body.push(motion.render());
  return shell(spec, W, H, body);
}

// ---------------------------------------------------------------- stacked forms

function renderLayers(spec) {
  const items = spec.items;
  const W = 640, margin = 40, h = 56, gap = 8;
  const H = snap(margin * 2 + items.length * h + (items.length - 1) * gap);
  const motion = new Motion(spec);
  const body = ['<g class="nodes">'];
  const rows = [];
  items.forEach((it, i) => {
    const y = margin + i * (h + gap);
    const n = { id: `l${i}`, label: it.label, sub: it.sub, focal: it.focal, tag: it.tag };
    body.push(nodeBox(n, margin, y, W - 2 * margin, h));
    rows.push([margin, y, W - 2 * margin, h]);
    if (it.focal) motion.breathe(margin, y, W - 2 * margin, h);
  });
  body.push("</g>");
  motion.order(rows);
  body.push(motion.render());
  return shell(spec, W, H, body);
}

function renderTimeline(spec, journey = false) {
  const sid = spec.id;
  const items = spec.items;
  const margin = 40;
  const colw = Math.max(160, snap(Math.max(...items.map((i) => textW(i.label) + 32))));
  const W = snap(margin * 2 + colw * items.length);
  const axisY = journey ? 120 : 96;
  const H = journey ? 240 : 176;
  const motion = new Motion(spec);
  const d = `M${margin},${axisY} L${W - margin},${axisY}`;
  const body = [`<path id="${sid}-axis" class="edge" d="${d}" marker-end="url(#${sid}-arrow)"/>`, '<g class="nodes">'];
  const rows = [];
  items.forEach((it, i) => {
    const cx = margin + colw * i + colw / 2;
    const dotCls = it.focal ? "node focal" : "node";
    body.push(`<circle class="${dotCls}" cx="${g(cx)}" cy="${axisY}" r="6"/>`);
    if (it.when) body.push(`<text class="sub" x="${g(cx)}" y="${axisY - 20}" text-anchor="middle">${escape(it.when)}</text>`);
    body.push(`<text class="name" x="${g(cx)}" y="${axisY + 32}" text-anchor="middle">${escape(it.label)}</text>`);
    if (it.sub) body.push(`<text class="sub" x="${g(cx)}" y="${axisY + 50}" text-anchor="middle">${escape(it.sub)}</text>`);
    if (journey && Number.isInteger(it.score) && typeof it.score !== "boolean") {
      const s = Math.max(1, Math.min(5, it.score));
      body.push(`<text class="tag" x="${g(cx)}" y="${axisY + 76}" text-anchor="middle">` +
        `${"●".repeat(s)}${"○".repeat(5 - s)} ${s}/5</text>`);
    }
    rows.push([cx - colw / 2 + 8, axisY - 36, colw - 16, journey ? 96 : 80]);
  });
  body.push("</g>");
  motion.draw(d);
  motion.pulse(`${sid}-axis`, W, 0);
  motion.order(rows);
  body.push(motion.render());
  return shell(spec, W, H, body);
}

// ---------------------------------------------------------------- entry

function render(spec) {
  const errs = validate(spec);
  if (errs.length) throw new SpecError(errs.join("; "));
  const t = spec.type;
  if (TYPES_GRAPH.has(t)) return renderGraph(spec);
  if (t === "sequence") return renderSequence(spec);
  if (t === "layers") return renderLayers(spec);
  if (t === "timeline") return renderTimeline(spec);
  return renderTimeline(spec, true);
}

function main(argv = process.argv.slice(2)) {
  let out = null, validateOnly = false, specPath = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-o" || a === "--out") out = argv[++i];
    else if (a === "--validate") validateOnly = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write("usage: render_diagram.js <spec.json> [-o out.svg] | --validate <spec.json>\n");
      return 0;
    } else specPath = a;
  }
  if (!specPath) {
    process.stderr.write("error: spec path required\n");
    return 2;
  }
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  if (validateOnly) {
    const errs = validate(spec);
    process.stdout.write(JSON.stringify({ ok: !errs.length, errors: errs }, null, 2) + "\n");
    return errs.length ? 1 : 0;
  }
  let svg;
  try {
    svg = render(spec);
  } catch (exc) {
    if (!(exc instanceof SpecError)) throw exc;
    process.stderr.write(JSON.stringify({ ok: false, errors: exc.message.split("; ") }, null, 2) + "\n");
    return 1;
  }
  const dest = out || path.join(path.dirname(specPath), `${spec.id}.svg`);
  fs.writeFileSync(dest, svg, "utf8");
  process.stdout.write(pyDumps({ ok: true, out: dest, bytes: Buffer.byteLength(svg) }) + "\n");
  return 0;
}

module.exports = { render, validate, SpecError, main, MAX_MOVING, BUDGET };

if (require.main === module) process.exitCode = main();
