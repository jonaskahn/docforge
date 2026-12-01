"use strict";
/**
 * Lint a Docforge diagram SVG against the illustration contract.
 *
 * Node peer of runtime/diagrams/python/lint_svg.py: same rules, same order,
 * same messages (tests enforce parity). The runtime is dependency-free, so a
 * small strict XML reader is included: elements, attributes, namespaces,
 * text, CDATA, comments, processing instructions, the five predefined
 * entities and character references. Anything else fails as a parse finding,
 * matching what Python's expat parser rejects for these files.
 *
 * Usage: lint_svg.js <file.svg>... [--depth working] [--json]
 */

const fs = require("fs");

const NS = "http://www.w3.org/2000/svg";
const BUDGET = { orientation: 5, working: 8, "deep-dive": 12, reference: 12, router: 12 };
const MAX_FOCAL = 2;
const MAX_BYTES = 64 * 1024;
const SEMANTIC_CLASSES = ["node", "edge", "name", "sub", "elabel", "life"];

// ---------------------------------------------------------------- strict xml

class XmlError extends Error {}

const NAME = /^[A-Za-z_:][\w.:-]*/;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(s, at) {
  return s.replace(/&([^;&\s]*);?/g, (m, body) => {
    if (!m.endsWith(";")) throw new XmlError(`unterminated entity near offset ${at}`);
    if (body in ENT) return ENT[body];
    let cp = null;
    if (/^#x[0-9a-fA-F]+$/.test(body)) cp = parseInt(body.slice(2), 16);
    else if (/^#[0-9]+$/.test(body)) cp = parseInt(body.slice(1), 10);
    if (cp === null || cp > 0x10ffff) throw new XmlError(`undefined entity &${body}; near offset ${at}`);
    return String.fromCodePoint(cp);
  });
}

/** Parse to {name, local, ns, attrs: Map(localName -> value), children, text, parent}. */
function parseXml(src) {
  let i = 0;
  const n = src.length;
  if (src.charCodeAt(0) === 0xfeff) i = 1;
  let root = null;
  let cur = null;
  const scope = [new Map([["xml", "http://www.w3.org/XML/1998/namespace"]])];
  const resolve = (prefix) => {
    for (let k = scope.length - 1; k >= 0; k--) if (scope[k].has(prefix)) return scope[k].get(prefix);
    return prefix === "" ? "" : null;
  };
  const appendText = (t) => {
    if (!cur) {
      if (t.trim()) throw new XmlError("text outside the root element");
      return;
    }
    const last = cur.children[cur.children.length - 1];
    if (last) last.tail += t;
    else cur.text += t;
  };
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt === -1) {
      appendText(decode(src.slice(i), i));
      break;
    }
    if (lt > i) appendText(decode(src.slice(i, lt), i));
    if (src.startsWith("<!--", lt)) {
      const end = src.indexOf("-->", lt + 4);
      if (end === -1) throw new XmlError("unterminated comment");
      i = end + 3;
    } else if (src.startsWith("<![CDATA[", lt)) {
      const end = src.indexOf("]]>", lt + 9);
      if (end === -1 || !cur) throw new XmlError("bad CDATA section");
      appendText(src.slice(lt + 9, end));
      i = end + 3;
    } else if (src.startsWith("<?", lt)) {
      const end = src.indexOf("?>", lt + 2);
      if (end === -1) throw new XmlError("unterminated processing instruction");
      i = end + 2;
    } else if (src.startsWith("<!DOCTYPE", lt)) {
      if (root) throw new XmlError("DOCTYPE after the root element");
      let depth = 0, j = lt + 9;
      for (; j < n; j++) {
        if (src[j] === "[") depth++;
        else if (src[j] === "]") depth--;
        else if (src[j] === ">" && depth === 0) break;
      }
      if (j >= n) throw new XmlError("unterminated DOCTYPE");
      i = j + 1;
    } else if (src[lt + 1] === "/") {
      const m = NAME.exec(src.slice(lt + 2));
      const end = src.indexOf(">", lt);
      if (!m || end === -1 || src.slice(lt + 2 + m[0].length, end).trim()) throw new XmlError(`bad end tag at offset ${lt}`);
      if (!cur || cur.name !== m[0]) throw new XmlError(`mismatched tag </${m[0]}> at offset ${lt}`);
      cur = cur.parent;
      scope.pop();
      i = end + 1;
    } else {
      const m = NAME.exec(src.slice(lt + 1));
      if (!m) throw new XmlError(`not well-formed (invalid token) at offset ${lt}`);
      if (root && !cur) throw new XmlError("junk after document element");
      const name = m[0];
      let j = lt + 1 + name.length;
      const raw = [];
      const seen = new Set();
      for (;;) {
        const ws = /^\s*/.exec(src.slice(j))[0];
        j += ws.length;
        if (j >= n) throw new XmlError(`unclosed token at offset ${lt}`);
        if (src[j] === ">" || src.startsWith("/>", j)) break;
        if (!ws) throw new XmlError(`not well-formed (invalid token) at offset ${j}`);
        const am = /^([A-Za-z_:][\w.:-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/.exec(src.slice(j));
        if (!am) throw new XmlError(`not well-formed (invalid token) at offset ${j}`);
        if (seen.has(am[1])) throw new XmlError(`duplicate attribute ${am[1]}`);
        seen.add(am[1]);
        raw.push([am[1], decode(am[3] !== undefined ? am[3] : am[4], j)]);
        j += am[0].length;
      }
      const selfClose = src.startsWith("/>", j);
      const frame = new Map();
      for (const [k, v] of raw) {
        if (k === "xmlns") frame.set("", v);
        else if (k.startsWith("xmlns:")) frame.set(k.slice(6), v);
      }
      scope.push(frame);
      const [prefix, local] = name.includes(":") ? name.split(":", 2) : ["", name];
      const ns = resolve(prefix);
      if (ns === null) throw new XmlError(`unbound prefix ${prefix}`);
      const attrs = new Map();
      for (const [k, v] of raw) {
        if (k === "xmlns" || k.startsWith("xmlns:")) continue;
        if (k.includes(":") && resolve(k.split(":", 1)[0]) === null) throw new XmlError(`unbound prefix in ${k}`);
        attrs.set(k.includes(":") ? k.split(":", 2)[1] : k, v);
      }
      const el = { name, local, ns, attrs, children: [], text: "", tail: "", parent: cur };
      if (cur) cur.children.push(el);
      else root = el;
      if (selfClose) {
        scope.pop();
        i = j + 2;
      } else {
        cur = el;
        i = j + 1;
      }
    }
  }
  if (!root) throw new XmlError("no element found");
  if (cur) throw new XmlError(`unclosed element <${cur.name}>`);
  return root;
}

function* iter(el) {
  yield el;
  for (const c of el.children) yield* iter(c);
}
const classes = (el) => new Set((el.attrs.get("class") || "").split(/\s+/).filter(Boolean));
const isSvg = (el, local) => el.ns === NS && el.local === local;

// ---------------------------------------------------------------- path segments

function segments(d) {
  const segs = [];
  let cur = [0, 0], start = [0, 0];
  const re = /([MLHVQCSTAZmlhvqcstaz])([^MLHVQCSTAZmlhvqcstaz]*)/g;
  let m;
  while ((m = re.exec(d))) {
    const cmd = m[1];
    const nums = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (cmd === "M") {
      cur = start = [nums[0], nums[1]];
      for (let i = 2; i < nums.length - 1; i += 2) { const nx = [nums[i], nums[i + 1]]; segs.push([cur, nx]); cur = nx; }
    } else if (cmd === "L") {
      for (let i = 0; i < nums.length - 1; i += 2) { const nx = [nums[i], nums[i + 1]]; segs.push([cur, nx]); cur = nx; }
    } else if (cmd === "H") {
      for (const x of nums) { const nx = [x, cur[1]]; segs.push([cur, nx]); cur = nx; }
    } else if (cmd === "V") {
      for (const y of nums) { const nx = [cur[0], y]; segs.push([cur, nx]); cur = nx; }
    } else if (cmd === "Q") {
      cur = [nums[nums.length - 2], nums[nums.length - 1]];
    } else if (cmd === "Z" || cmd === "z") {
      segs.push([cur, start]); cur = start;
    } else {
      segs.push([[NaN, 0], [0, NaN]]);
    }
  }
  return segs;
}

// ---------------------------------------------------------------- lint

function lint(file, depth = "working") {
  const findings = [];
  const add = (rule, message, fix) => findings.push({ rule, message, fix });
  const raw = fs.readFileSync(file);
  if (raw.length > MAX_BYTES) add("size", `${raw.length} bytes exceeds ${MAX_BYTES}`, "split the view or drop decorative layers");
  const text = raw.toString("utf8");
  let root;
  try {
    root = parseXml(text);
  } catch (exc) {
    if (!(exc instanceof XmlError)) throw exc;
    add("parse", `not well-formed XML: ${exc.message}`, "re-render from the spec");
    return findings;
  }
  if (!isSvg(root, "svg")) {
    add("parse", "root element is not <svg> in the SVG namespace", 'add xmlns="http://www.w3.org/2000/svg"');
    return findings;
  }

  // a11y
  const sid = root.attrs.get("id") || "";
  if (root.attrs.get("role") !== "img") add("a11y", '<svg> lacks role="img"', 'set role="img" on the root');
  if (!root.children.length || root.children[0].local !== "title") {
    add("a11y", "<title> is not the first child of <svg>", "move <title> before <style>/<defs>");
  }
  const title = root.children.find((c) => isSvg(c, "title"));
  const desc = root.children.find((c) => isSvg(c, "desc"));
  const labelled = (root.attrs.get("aria-labelledby") || "").split(/\s+/).filter(Boolean);
  for (const [el, name] of [[title, "title"], [desc, "desc"]]) {
    const id = el ? el.attrs.get("id") : undefined;
    if (!el || !(el.text || "").trim()) add("a11y", `<${name}> missing or empty`, `fill <${name}> with the figure's ${name}`);
    else if (!labelled.includes(id)) add("a11y", `aria-labelledby does not reference <${name}>`, `add the ${name} id to aria-labelledby`);
    else if (id === "title" || id === "desc" || (sid && !(id || "").startsWith(sid + "-"))) {
      add("a11y", `<${name}> id is not prefixed with the diagram id`, `use id='${sid}-${name}'`);
    }
  }
  if (desc && (desc.text || "").trim().toLowerCase().endsWith(" diagram")) {
    add("a11y", "<desc> names the diagram type, not its relationships", "describe what connects to what");
  }

  // safety
  const FORBIDDEN = new Set(["script", "foreignObject", "iframe", "embed", "object", "image"]);
  for (const el of iter(root)) {
    if (FORBIDDEN.has(el.local)) add("safety", `forbidden element <${el.local}>`, "remove it; diagrams are pure vector");
    for (const [key, v] of el.attrs) {
      if (key.toLowerCase().startsWith("on")) add("safety", `event handler attribute ${key} on <${el.local}>`, "remove it");
      if (key === "href" && !v.startsWith("#")) {
        add("safety", `external reference '${v}' on <${el.local}>`, "use same-document #id references only");
      }
    }
  }
  if (/url\(\s*['"]?(?!#)/.test(text)) add("safety", "external url() in styles", "use same-document url(#id) only");
  if (/@import|@font-face/.test(text)) add("safety", "@import/@font-face in styles", "use the system font stacks only");

  // motion
  const motion = [...iter(root)].filter((el) => classes(el).has("motion"));
  if (!motion.length) add("motion", "no motion layer (class='motion')", "add at least one of pulse|draw|breathe|order");
  else {
    for (const el of motion) {
      if (el.attrs.get("aria-hidden") !== "true") add("motion", "motion layer is not aria-hidden", 'set aria-hidden="true" on the motion group');
    }
  }
  if (!/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/.test(text)) {
    add("motion", "no prefers-reduced-motion: reduce block", "add the reduced-motion block that hides .motion");
  }

  // resting frame
  const styles = [...iter(root)].filter((el) => isSvg(el, "style")).map((el) => el.text || "").join("");
  for (const cls of SEMANTIC_CLASSES) {
    if (new RegExp(`\\.${cls}\\b[^{}]*\\{[^}]*animation`).test(styles)) {
      add("resting-frame", `semantic class .${cls} is animated`, "animate a decorative overlay instead");
    }
  }
  const inMotion = new Set();
  for (const m of motion) for (const el of iter(m)) inMotion.add(el);
  for (const el of iter(root)) {
    if (["animate", "animateMotion", "animateTransform", "set"].includes(el.local) && !inMotion.has(el)) {
      add("resting-frame", `<${el.local}> outside the motion layer`, "move it into the .motion group");
    }
  }

  // orthogonal
  for (const el of iter(root)) {
    if (!isSvg(el, "path") || !classes(el).has("edge")) continue;
    for (const [[ax, ay], [bx, by]] of segments(el.attrs.get("d") || "")) {
      if (Number.isNaN(ax) || Number.isNaN(by) || (Math.abs(ax - bx) > 0.5 && Math.abs(ay - by) > 0.5)) {
        add("orthogonal", `diagonal or curved segment on edge ${el.attrs.get("data-edge") || el.attrs.get("id")}`,
          "route with horizontal/vertical segments and rounded elbows");
        break;
      }
    }
  }

  // budget + focal
  const nodes = [...iter(root)].filter((el) => el.attrs.get("data-node"));
  const kind = root.attrs.get("data-docforge-diagram") || "";
  const limit = BUDGET[depth] || 8;
  if (!["sequence", "layers", "timeline", "journey"].includes(kind) && nodes.length > limit) {
    add("budget", `${nodes.length} nodes exceeds the ${depth} budget of ${limit}`, "split into linked views");
  }
  const focal = [...iter(root)].filter((el) => classes(el).has("focal") && classes(el).has("node"));
  if (focal.length > MAX_FOCAL) {
    add("focal", `${focal.length} focal nodes (max ${MAX_FOCAL})`, "keep the accent for the 1-2 nodes the reader must notice");
  }
  return findings;
}

function main(argv = process.argv.slice(2)) {
  const files = [];
  let depth = "working", asJson = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--depth") depth = argv[++i];
    else if (argv[i] === "--json") asJson = true;
    else files.push(argv[i]);
  }
  if (!files.length || !(depth in BUDGET)) {
    process.stderr.write("usage: lint_svg.js <file.svg>... [--depth orientation|working|deep-dive|reference|router] [--json]\n");
    return 2;
  }
  const report = {};
  for (const f of files) report[f] = lint(f, depth);
  const bad = Object.values(report).some((fs_) => fs_.length);
  if (asJson) process.stdout.write(JSON.stringify({ ok: !bad, files: report }, null, 2) + "\n");
  else {
    for (const [f, fs_] of Object.entries(report)) for (const x of fs_) process.stdout.write(`${f}: [${x.rule}] ${x.message} -> ${x.fix}\n`);
    if (!bad) process.stdout.write(`ok: ${files.length} file(s) clean\n`);
  }
  return bad ? 1 : 0;
}

module.exports = { lint, parseXml, XmlError, main };

if (require.main === module) process.exitCode = main();
