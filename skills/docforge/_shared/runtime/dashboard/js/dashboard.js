#!/usr/bin/env node
"use strict";
/**
 * Docforge dashboard runtime (JS peer of dashboard.py).
 *
 * Backs the dashboard capability of the `docforge` skill (the optional
 * `/docforge-dashboard` skill is only a thin entrypoint into this cartridge).
 * Builds and serves a local Fumadocs application under `<repo>/.docforge/dashboard/`
 * from the Docforge manifest and the repository's `docs/` Markdown. The
 * dashboard directory is self-contained: its own package.json, lockfile, and
 * node_modules; it never touches the repository's package files.
 *
 * Subcommands: scan, start, export, status, stop. Python and JS peers are
 * equivalent.
 *
 * `scan` reports missing metadata, incomplete or missing documents, stale
 * provenance sources, broken internal links, route-plan problems, and
 * untracked `docs/` files -- each tagged blocking (would break a build) or
 * advisory. Self-managed docs (`project.unmanaged_docs`) and everything
 * under `docs/_archive/` are known and never reported as untracked; `scan`
 * lists the self-managed ones under its `unmanaged` info line instead.
 * `start`/`export` auto-migrate a legacy (pre-3.0) manifest
 * instead of stopping to ask, since the metadata migration is safe and
 * non-destructive; `scan`/`status` stay strictly read-only.
 */

const { execFileSync, spawn, spawnSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const net = require("net");
const path = require("path");

const { dumpJson, ensureDocforgeGitignore, fail, loadManifest, readJson, unmanagedPaths } = require("../../common/js/_util.js");
const pf = require("../../common/js/provenance_frontmatter.js");
const store = require("../../common/js/provenance_store.js");
const { classifySource, rawBlobHash } = require("../../common/js/evidence_hash.js");
const { scanFences } = require("../../common/js/markdown_fences.js");
const { isLegacyAgentPath } = require("../../common/js/doc_roles.js");
const {
  MANIFEST_CURRENT,
  isAgentRow,
  migrate: migrateManifestMetadata,
} = require("../../manifest/js/migrate_metadata.js");

const TOOL_VERSION = "2.28.0";
const TEMPLATE_VERSION = "1";
const STATE_SCHEMA = 1;
const STATE_FILE = ".docforge-dashboard.json";
const BASE_URL = "/docs";
const DOC_PREFIX = "docs/";
const COMPACT_TYPE = "compact-doc";
const WRITTEN = new Set(["generated", "needs_review", "complete"]);
const INACTIVE = new Set(["skipped", "retired"]);
const NO_HUMAN_DOCS_MESSAGE = "no human-facing documentation to render; the manifest has no active documents";
const FRONTMATTER_HEAD_BYTES = 64 * 1024;
const ASSET_EXTS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico", ".bmp"];
const ASSET_MAX_BYTES = 10 * 1024 * 1024;
const SCHEMES = ["http://", "https://", "mailto:", "tel:", "//"];
const ENTITY = { "<": "&lt;", ">": "&gt;", "{": "&#123;", "}": "&#125;" };

const LINK_RE = /(!?\[[^\]]*\])(\(([^)\s]+)(?:\s+["'][^"']*["'])?\))/g;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const CUSTOM_ANCHOR_RE = /\[#([^\]]+)\]$/;
const INLINE_LINK_RE = /\]\(([^)]+)\)/g;
const SKIP_LINK_RE = /^(#|http:\/\/|https:\/\/|mailto:|tel:|\/\/)/;

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function sha256Bytes(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function titleFor(doc) {
  return doc.title || doc.id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function gitRemoteUrl(repo) {
  const result = spawnSync("git", ["-C", repo, "config", "--get", "remote.origin.url"], { encoding: "utf8", timeout: 10000 });
  const value = result.status === 0 ? result.stdout.trim() : "";
  if (!value) return null;
  let out = value.endsWith(".git") ? value.slice(0, -4) : value;
  if (out.startsWith("git@")) {
    out = out.replace(":", "/", 1).replace("git@", "https://", 1);
  }
  if (out.startsWith("http://") || out.startsWith("https://")) return out;
  return null;
}

function rootDocHasProvenance(repo, rel, manifest) {
  const meta = store.readDocMetadata(repo, { path: rel });
  if ((meta.state === "ok" || meta.state === "inline") && meta.provenance && typeof meta.provenance === "object") {
    return pf.SUPPORTED_SCHEMA_VERSIONS.has(meta.provenance.schema);
  }
  return false;
}

function readFrontmatterHead(target) {
  // Read only the frontmatter block from the file head (bounded read; the
  // body is never read). Returns { raw, bodyStart } or null when the file
  // has no frontmatter. Falls back to a full read only when the frontmatter
  // exceeds the head bound.
  let head;
  try {
    const fd = fs.openSync(target, "r");
    try {
      const buffer = Buffer.alloc(FRONTMATTER_HEAD_BYTES);
      const bytes = fs.readSync(fd, buffer, 0, FRONTMATTER_HEAD_BYTES, 0);
      head = buffer.subarray(0, bytes);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  if (head.toString("utf8", 0, 4) !== "---\n") return null;
  const marker = Buffer.from("\n---\n");
  const end = head.indexOf(marker, 4);
  if (end < 0) {
    const split = pf.splitFrontmatter(fs.readFileSync(target, "utf8"));
    if (split.raw == null) return null;
    return { raw: split.raw, bodyStart: split.end };
  }
  return { raw: head.subarray(4, end).toString("utf8"), bodyStart: end + marker.length };
}

function manifestProvenance(doc) {
  if (doc.provenance_mode !== "manifest") return false;
  return !!(doc.provenance && typeof doc.provenance === "object" && pf.SUPPORTED_SCHEMA_VERSIONS.has(doc.provenance.schema));
}

// Manifest records in the dashboard scope: every managed document.
// Manifest records in the dashboard scope: every managed document. Rows for
// agent outputs removed in Docforge 2.28 are skipped, so a manifest that has
// not been migrated yet never renders them as pages.
function dashboardDocuments(manifest) {
  return (manifest.documents || []).filter((doc) => !isAgentRow(doc));
}

function hasHumanFacingDocuments(manifest) {
  return dashboardDocuments(manifest).some((doc) => !INACTIVE.has(doc.status));
}

function includedDocuments(repo, manifest) {
  const out = [];
  for (const doc of dashboardDocuments(manifest)) {
    if (!WRITTEN.has(doc.status)) continue;
    const p = doc.path || "";
    if (!(p.endsWith(".md") || p.endsWith(".mdx"))) continue;
    if (!p.startsWith(DOC_PREFIX) && p.includes("/")) continue;
    if (!fs.existsSync(path.join(repo, p))) continue;
    if (!p.startsWith(DOC_PREFIX) && !rootDocHasProvenance(repo, p, manifest) && !manifestProvenance(doc)) continue;
    out.push(doc);
  }
  return out.sort((a, b) => (a.path === b.path ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.path < b.path ? -1 : 1));
}

function routeForDoc(doc) {
  const p = doc.path || "";
  if (p.startsWith(DOC_PREFIX)) {
    const rel = p.slice(DOC_PREFIX.length);
    if (rel === "README.md") return ["index.mdx", BASE_URL];
    if (rel.endsWith("/README.md")) {
      const directory = rel.slice(0, -"/README.md".length);
      return [`${directory}/index.mdx`, `${BASE_URL}/${directory}`];
    }
    const stem = rel.endsWith(".md") ? rel.slice(0, -3) : rel.slice(0, -4);
    if (doc.type === COMPACT_TYPE) {
      // A merged compact file stands in for its folder's index, and its
      // unfolded children still live in `docs/<stem>/`. Emitting `<stem>.mdx`
      // collides with that directory, and Fumadocs resolves such a name to the
      // folder — which drops the merged page from the sidebar entirely. Routing
      // it as the folder's index keeps the URL byte-identical and nests the
      // children under it.
      return [`${stem}/index.mdx`, `${BASE_URL}/${stem}`];
    }
    return [`${stem}.mdx`, `${BASE_URL}/${stem}`];
  }
  const stem = p.endsWith(".md") ? p.slice(0, -3) : p.slice(0, -4);
  const slug = stem.toLowerCase();
  return [`root/${slug}.mdx`, `${BASE_URL}/root/${slug}`];
}

function buildLedger(docs) {
  const ledger = { pages: [], by_path: {}, by_url: {} };
  for (const doc of docs) {
    if (isAgentRow(doc)) continue;
    const [output, url] = routeForDoc(doc);
    const page = {
      id: doc.id,
      doc_id: doc.id,
      doc,
      title: titleFor(doc),
      source_path: doc.path,
      output_path: output,
      url,
      write_order: doc.write_order || 0,
      nav_order: doc.nav_order,
    };
    ledger.pages.push(page);
    ledger.by_path[doc.path] = page;
    ledger.by_url[url] = page;
  }
  return ledger;
}

function treeFiles(repo) {
  const root = path.join(repo, "docs");
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      const stat = fs.statSync(full);
      if (stat.isFile()) out.push(path.relative(repo, full).split(path.sep).join("/"));
      else if (stat.isDirectory()) walk(full);
    }
  };
  walk(root);
  return out.sort();
}

function sortedTemplateFiles(templateDir) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      const stat = fs.statSync(full);
      if (stat.isFile()) out.push(full);
      else if (stat.isDirectory()) walk(full);
    }
  };
  walk(templateDir);
  return out.sort((a, b) => (path.relative(templateDir, a) < path.relative(templateDir, b) ? -1 : 1));
}

function manifestProjection(manifest) {
  return dashboardDocuments(manifest)
    .slice()
    .sort((a, b) => ((a.path || "") < (b.path || "") ? -1 : 1))
    .map((doc) => ({
      id: doc.id || "",
      path: doc.path || "",
      status: doc.status || "",
      title: titleFor(doc),
      description: doc.description || "",
      write_order: doc.write_order || 0,
      nav_order: doc.nav_order,
    }));
}

function renderSignature(repo, manifest) {
  const records = [];
  const projection = manifestProjection(manifest);
  const renderedDocs = includedDocuments(repo, manifest);
  for (const doc of projection) {
    records.push(`doc\x00${JSON.stringify(doc, Object.keys(doc).sort())}`);
  }
  const renderedPaths = new Set(
    renderedDocs.filter((doc) => doc.path.startsWith(DOC_PREFIX)).map((doc) => doc.path),
  );
  for (const rel of treeFiles(repo)) {
    if (ASSET_EXTS.some((ext) => rel.endsWith(ext))) renderedPaths.add(rel);
  }
  for (const rel of [...renderedPaths].sort()) {
    records.push(`file\x00${rel}\x00${sha256Bytes(fs.readFileSync(path.join(repo, rel)))}`);
  }
  for (const doc of renderedDocs) {
    const rel = doc.path;
    const entry = store.entryFor(repo, rel);
    if (entry) {
      const provenance = entry.provenance;
      const metadata = {
        description: entry.description || "",
        id: entry.id || "",
        path: rel,
        provenance_schema: provenance && typeof provenance === "object" ? provenance.schema || "" : "",
        title: entry.title || "",
      };
      records.push(`metadata\x00${JSON.stringify(metadata, Object.keys(metadata).sort())}`);
    }
    if (!rel.includes("/")) {
      records.push(`root\x00${rel}\x00${sha256Bytes(fs.readFileSync(path.join(repo, rel)))}`);
    }
  }
  const settings = {
    base_url: BASE_URL,
    generator: TOOL_VERSION,
    include: "docs/**, root/*.md",
  };
  records.push(`settings\x00${JSON.stringify(settings)}`);
  return sha256Bytes(Buffer.from(records.join("\n")));
}

function shellSignature(templateDir, repo, manifest) {
  const records = [];
  for (const full of sortedTemplateFiles(templateDir)) {
    const rel = path.relative(templateDir, full).split(path.sep).join("/");
    records.push(`template\x00${rel}\x00${sha256Bytes(fs.readFileSync(full))}`);
  }
  const project = {
    git_url: gitRemoteUrl(repo) || "",
    name: (manifest.project && manifest.project.name) || path.basename(repo),
  };
  records.push(`project\x00${JSON.stringify(project)}`);
  records.push(`template_version\x00${TEMPLATE_VERSION}`);
  return sha256Bytes(Buffer.from(records.join("\n")));
}

function statePath(dashboard) {
  return path.join(dashboard, STATE_FILE);
}

function loadState(dashboard) {
  const target = statePath(dashboard);
  if (fs.existsSync(target)) {
    try {
      const value = readJson(target);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      /* fall through */
    }
  }
  return {};
}

function saveState(dashboard, state) {
  fs.mkdirSync(dashboard, { recursive: true });
  fs.writeFileSync(statePath(dashboard), dumpJson(state), "utf8");
}

function pageFrontmatter(docId, title, description = null) {
  // Public frontmatter for converted dashboard pages: id, title, and
  // description (when present). docforge_provenance stays out of the
  // rendered site — the sidecar / manifest remain the authoritative store.
  const lines = [
    "---",
    `id: ${JSON.stringify(docId)}`,
    `title: ${JSON.stringify(title)}`,
  ];
  if (description) lines.push(`description: ${JSON.stringify(description)}`);
  lines.push("---");
  return `${lines.join("\n")}\n`;
}

function splitFrontmatterRaw(text) {
  const split = pf.splitFrontmatter(text);
  return { raw: split.raw, body: split.body };
}

function reconcileMetadata(repo, manifest, dryRun = false) {
  const report = { reconciled: [], unchanged: [], skipped: [], errors: [] };
  for (const doc of dashboardDocuments(manifest)) {
    if (INACTIVE.has(doc.status) || doc.provenance_mode === "manifest") continue;
    const p = doc.path || "";
    if (!p.startsWith(DOC_PREFIX) || !p.endsWith(".md")) continue;
    const target = path.join(repo, p);
    if (!fs.existsSync(target)) continue;
    const wantId = doc.id;
    const wantTitle = titleFor(doc);
    const wantDescription = doc.description || "";
    const entry = store.entryFor(repo, p);
    if (!entry) {
      report.skipped.push({ doc: doc.id, detail: "no provenance entry" });
      continue;
    }
    const provenance = entry.provenance;
    if (!provenance || typeof provenance !== "object" || !pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema)) {
      report.skipped.push({ doc: doc.id, detail: "provenance schema unsupported" });
      continue;
    }
    const problems = [];
    if (entry.id !== wantId) problems.push("id");
    if (entry.title !== wantTitle) problems.push("title");
    if ((entry.description || "") !== wantDescription) problems.push("description");
    if (provenance.doc_id !== wantId) problems.push("provenance.doc_id");
    if (provenance.path !== p) problems.push("provenance.path");
    if (problems.length === 0) {
      report.unchanged.push({ doc: doc.id });
      continue;
    }
    report.reconciled.push({ doc: doc.id, path: p, fixed: problems });
    if (!dryRun) {
      const updated = { ...entry };
      updated.id = wantId;
      updated.title = wantTitle;
      if (wantDescription) updated.description = wantDescription;
      else delete updated.description;
      provenance.doc_id = wantId;
      provenance.path = p;
      updated.provenance = provenance;
      store.writeEntry(repo, p, updated);
    }
    continue;
  }
  report.counts = {
    reconciled: report.reconciled.length,
    unchanged: report.unchanged.length,
    errors: report.errors.length,
  };
  return report;
}

function escapeMdxText(line) {
  let out = "";
  let inCode = false;
  for (const char of line) {
    if (char === "`") {
      inCode = !inCode;
      out += char;
    } else if (inCode) {
      out += char;
    } else {
      out += ENTITY[char] || char;
    }
  }
  return out;
}

function stripHtmlComments(body) {
  let out = "";
  let inFence = false;
  let inComment = false;
  for (const line of body.split(/(?<=\n)/)) {
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence;
      out += line;
      continue;
    }
    if (inFence) {
      out += line;
      continue;
    }
    let lineOut = "";
    let inCode = false;
    let i = 0;
    while (i < line.length) {
      const char = line[i];
      if (inComment) {
        const end = line.indexOf("-->", i);
        if (end < 0) {
          i = line.length;
          continue;
        }
        inComment = false;
        i = end + 3;
        continue;
      }
      if (char === "`") {
        inCode = !inCode;
        lineOut += char;
        i += 1;
        continue;
      }
      if (!inCode && line.startsWith("<!--", i)) {
        const end = line.indexOf("-->", i + 4);
        if (end < 0) {
          inComment = true;
          i = line.length;
          continue;
        }
        i = end + 3;
        continue;
      }
      lineOut += char;
      i += 1;
    }
    out += lineOut;
  }
  return out;
}

function resolveLink(target, sourcePath, ledger, assetsNeeded) {
  const index = target.indexOf("#");
  const fragment = index >= 0 ? target.slice(index) : "";
  const clean = index >= 0 ? target.slice(0, index) : target;
  if (!clean) return target;
  if (clean.startsWith("#")) return null;
  if (SCHEMES.some((scheme) => clean.startsWith(scheme))) return null;
  const base = path.posix.dirname(sourcePath);
  const repoRel = clean.startsWith("/") ? clean.replace(/^\/+/, "") : path.posix.normalize(path.posix.join(base, clean));
  const normalized = repoRel.replace(/\/+$/, "");
  let page = ledger.by_path[normalized];
  if (!page && !normalized.endsWith(".md")) {
    page = ledger.by_path[`${normalized}/README.md`];
  }
  if (page) return page.url + fragment;
  if (ledger.assets && ledger.assets.has(normalized)) {
    assetsNeeded.add(normalized);
    return `/docs-assets/${normalized}` + fragment;
  }
  return null;
}

function convertBody(body, sourcePath, ledger, assetsNeeded) {
  const unresolved = [];
  body = stripHtmlComments(body);
  let inFence = false;
  const replace = (whole, label, __, inner) => {
    const rewritten = resolveLink(inner, sourcePath, ledger, assetsNeeded);
    if (rewritten == null || rewritten === inner) return whole;
    return `${label}(${rewritten})`;
  };
  const lines = [];
  for (const line of body.split(/(?<=\n)/)) {
    const stripped = line.trimStart();
    if (stripped.startsWith("```")) {
      inFence = !inFence;
      lines.push(line);
      continue;
    }
    const convertedLine = inFence ? line : escapeMdxText(line);
    lines.push(inFence ? convertedLine : convertedLine.replace(LINK_RE, replace));
  }
  return [lines.join(""), unresolved];
}

function firstH1Title(body) {
  for (const line of body.split(/\r?\n/)) {
    const match = HEADING_RE.exec(line);
    if (!match || match[1] !== "#") continue;
    let text = match[2];
    text = text.replace(/(\s*\[(?:[!#]|toc)[^\]]*\])+\s*$/, "");
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    text = text.replace(/[*_`]/g, "");
    text = text.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return null;
}

function headingAnchors(text) {
  const anchors = [];
  for (const line of text.split(/\r?\n/)) {
    const match = HEADING_RE.exec(line);
    if (!match) continue;
    const content = match[2].trim();
    const custom = CUSTOM_ANCHOR_RE.exec(content);
    if (custom) {
      anchors.push(custom[1]);
      continue;
    }
    const slug = content.replace(/[^\w\s-]/g, "").toLowerCase().replace(/\s+/g, "-").replace(/^-+|-+$/g, "");
    anchors.push(slug);
  }
  return anchors;
}

function collectAssetMap(repo) {
  const result = new Set();
  for (const rel of treeFiles(repo)) {
    if (ASSET_EXTS.some((ext) => rel.endsWith(ext))) result.add(rel);
  }
  return result;
}

function blobSha1(content) {
  return rawBlobHash(content);
}

// Every ```mermaid fence across the included documents, as a validation task.
// `scanFences` already skips anything inside a nested/unrelated fence type.
function mermaidTasks(repo, manifest) {
  const tasks = [];
  for (const doc of includedDocuments(repo, manifest)) {
    const text = fs.readFileSync(path.join(repo, doc.path), "utf8");
    for (const fence of scanFences(text)) {
      if (fence.language !== "mermaid") continue;
      tasks.push({ doc: doc.id, line: fence.start, chart: fence.lines.map(([, line]) => line).join("\n") });
    }
  }
  return tasks;
}

// Real Mermaid parsing, via the dashboard instance's own `mermaid`/`jsdom`
// (installed by `ensureDependencies`) -- not the dependency-free static
// checks the rest of `scan` performs. `validate_mermaid.mjs` runs from
// inside `dashboardDir` so those packages resolve from its own
// `node_modules`; it is copied there by `scaffoldApp`, so it may not exist
// yet on the very first pass before a build has ever run.
function mermaidFindings(repo, manifest, dashboardDir) {
  const empty = { problems: [], counts: { invalid_mermaid: 0 }, blocking: false };
  const tasks = mermaidTasks(repo, manifest);
  if (tasks.length === 0) return empty;
  const script = path.join(dashboardDir, "scripts", "validate_mermaid.mjs");
  // Guards the case where ensureDependencies ran but `mermaid` still isn't
  // actually there -- a corrupted/interrupted install, or a fully faked one,
  // as this repo's own tests do to stay npm-network-free. Skip rather than
  // crash the whole build on a check we cannot actually run; the
  // browser-side error boundary (mermaid.tsx) is the remaining net.
  if (!fs.existsSync(script) || !fs.existsSync(path.join(dashboardDir, "node_modules", "mermaid"))) return empty;
  const result = spawnSync("node", [script], {
    input: JSON.stringify(tasks.map((task) => ({ chart: task.chart }))),
    cwd: dashboardDir,
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`mermaid validation failed to run: ${result.error ? result.error.message : result.stderr}`);
  }
  let verdicts;
  try {
    verdicts = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`mermaid validation produced invalid output: ${error.message}`);
  }
  const problems = [];
  verdicts.forEach((verdict, index) => {
    if (verdict.ok) return;
    const task = tasks[index];
    problems.push({ kind: "invalid_mermaid", doc: task.doc, detail: `line ${task.line}: ${verdict.error}`, blocking: true });
  });
  return { problems, counts: { invalid_mermaid: problems.length }, blocking: problems.length > 0 };
}

function scan(repo, manifest, dashboardDir = null) {
  const selfManaged = unmanagedPaths(manifest);
  const kinds = ["metadata", "incomplete", "missing_file", "drift", "untracked", "broken_link", "route_plan", "invalid_mermaid"];
  if (!hasHumanFacingDocuments(manifest)) {
    const counts = {};
    for (const kind of kinds) counts[kind] = 0;
    return {
      problems: [],
      counts,
      unmanaged: [...selfManaged].sort(),
      blocking: false,
      no_human_docs: true,
      message: NO_HUMAN_DOCS_MESSAGE,
    };
  }

  const humanDocs = dashboardDocuments(manifest);
  const docs = includedDocuments(repo, manifest);
  const includedIds = new Set(docs.map((d) => d.id));
  const problems = [];
  const report = reconcileMetadata(repo, manifest, true);
  for (const entry of [...report.errors, ...report.skipped]) {
    problems.push({ kind: "metadata", doc: entry.doc, detail: entry.detail, blocking: includedIds.has(entry.doc) });
  }
  for (const doc of humanDocs) {
    const p = doc.path || "";
    if (!(p.endsWith(".md") || p.endsWith(".mdx"))) continue;
    if (!WRITTEN.has(doc.status)) {
      problems.push({ kind: "incomplete", doc: doc.id || "", detail: `status ${doc.status}`, blocking: false });
      continue;
    }
    if (!fs.existsSync(path.join(repo, p))) {
      problems.push({ kind: "missing_file", doc: doc.id || "", detail: p, blocking: false });
    }
  }
  for (const doc of humanDocs) {
    const prov = doc.provenance;
    if (!prov || typeof prov !== "object" || !pf.SUPPORTED_SCHEMA_VERSIONS.has(prov.schema)) continue;
    for (const section of prov.sections || []) {
      for (const source of section.sources || []) {
        const sourcePath = source.path;
        if (!sourcePath || !source.git_blob) continue;
        const target = path.join(repo, sourcePath);
        const currentBytes = fs.existsSync(target) ? fs.readFileSync(target) : null;
        const outcome = classifySource(source, currentBytes);
        if (outcome === "missing") {
          problems.push({ kind: "drift", doc: doc.id || "", detail: `${sourcePath} missing`, blocking: false });
        } else if (outcome === "stale") {
          problems.push({ kind: "drift", doc: doc.id || "", detail: `${sourcePath} changed since provenance`, blocking: false });
        }
      }
    }
  }
  const ledger = buildLedger(docs);
  ledger.assets = collectAssetMap(repo);
  const tracked = new Set((manifest.documents || []).map((d) => d.path).filter(Boolean));
  for (const rel of treeFiles(repo)) {
    if (!(rel.endsWith(".md") || rel.endsWith(".mdx")) || tracked.has(rel)) continue;
    if (`/${rel}`.includes("/_archive/") || rel.startsWith("_archive/") || selfManaged.has(rel)) continue;
    if (isLegacyAgentPath(rel)) continue;
    problems.push({ kind: "untracked", doc: "", detail: rel, blocking: false });
  }
  for (const doc of docs) {
    const text = fs.readFileSync(path.join(repo, doc.path), "utf8");
    const { raw, body } = splitFrontmatterRaw(text);
    const scanBody = raw == null ? text : body;
    for (const match of scanBody.matchAll(LINK_RE)) {
      const inner = match[3];
      if (resolveLink(inner, doc.path, ledger, new Set()) != null) continue;
      const clean = inner.split("#")[0];
      if (!clean || clean.startsWith("#") || SCHEMES.some((scheme) => clean.startsWith(scheme))) continue;
      const repoRel = clean.startsWith("/")
        ? clean.replace(/^\/+/, "")
        : path.posix.normalize(path.posix.join(path.posix.dirname(doc.path), clean));
      const normalized = repoRel.replace(/\/+$/, "");
      if (/\.mdx?(?:#|$)/.test(normalized) && (normalized.startsWith(DOC_PREFIX) || !normalized.includes("/"))) {
        problems.push({ kind: "broken_link", doc: doc.id, detail: `${doc.path}: ${inner}`, blocking: true });
      }
    }
  }
  const routePlan = plan(repo, manifest);
  for (const detail of routePlan.problems) {
    problems.push({ kind: "route_plan", doc: "", detail, blocking: true });
  }
  // Opportunistic: real Mermaid validation needs `mermaid`/`jsdom`, which only
  // exist once a prior `start`/`export` has installed the dashboard's
  // `node_modules`. `scan` stays instant and dependency-free otherwise, so a
  // fresh repo's first `scan` never pays for or requires an npm install; a
  // failure here (rather than a missing install) is swallowed rather than
  // taking down the rest of scan's diagnostics.
  if (dashboardDir && fs.existsSync(path.join(dashboardDir, "node_modules", "mermaid"))) {
    try {
      problems.push(...mermaidFindings(repo, manifest, dashboardDir).problems);
    } catch {
      // best-effort; the mandatory gate in prepareDashboard still catches this
    }
  }
  const counts = {};
  for (const kind of kinds) counts[kind] = problems.filter((p) => p.kind === kind).length;
  return {
    problems,
    counts,
    unmanaged: [...selfManaged].sort(),
    blocking: problems.some((p) => p.blocking),
    no_human_docs: false,
    message: null,
  };
}

// `includedDocuments` drops a written record silently -- a file that is not on
// disk, a root document whose provenance did not parse -- and Fumadocs then
// hard-404s the slug with no directory fallback. Nothing else notices: README
// child coverage skips a child that is not a file, and the planner previously
// validated only the root index. A `planned` document correctly has no page
// yet and is not reported.
function unrenderedDocuments(repo, manifest, ledger) {
  const rendered = new Set(ledger.pages.map((page) => page.source_path));
  const problems = [];
  for (const doc of dashboardDocuments(manifest)) {
    const docPath = doc.path || "";
    if (!docPath.startsWith(DOC_PREFIX) || !(docPath.endsWith(".md") || docPath.endsWith(".mdx"))) continue;
    if (!WRITTEN.has(doc.status) || rendered.has(docPath)) continue;
    const reason = !fs.existsSync(path.join(repo, docPath))
      ? "file missing from the working tree"
      : "excluded from the page ledger";
    problems.push(`no page for ${docPath} (${doc.id}): ${reason}`);
  }
  return problems.sort();
}

function plan(repo, manifest) {
  const docs = includedDocuments(repo, manifest);
  const ledger = buildLedger(docs);
  const noHumanDocs = !hasHumanFacingDocuments(manifest);
  const problems = [];
  const folded = {};
  for (const page of ledger.pages) {
    const key = page.url.toLowerCase();
    if (key in folded) {
      problems.push(`duplicate url: ${page.url} (docs ${folded[key]} and ${page.source_path})`);
    } else {
      folded[key] = page.source_path;
    }
  }
  const byDir = {};
  for (const page of ledger.pages) {
    const dir = dirOf(page.output_path);
    byDir[dir] = byDir[dir] || [];
    byDir[dir].push(page);
  }
  if (!ledger.pages.some((page) => page.url === BASE_URL) && !noHumanDocs) {
    problems.push("no docs index: docs/README.md is not a written document");
  }
  problems.push(...unrenderedDocuments(repo, manifest, ledger));
  return {
    base_url: BASE_URL,
    pages: ledger.pages,
    folder_count: Object.keys(byDir).length,
    problems,
    no_human_docs: noHumanDocs,
  };
}

function stemOf(name) {
  const ext = path.posix.extname(name);
  return ext ? name.slice(0, -ext.length) : name;
}

function dirOf(outputPath) {
  const dir = path.posix.dirname(outputPath);
  return dir === "." ? "" : dir;
}

function metaTitle(folder, ledger, manifest) {
  for (const page of ledger.pages) {
    if (page.output_path === (folder ? `${folder}/index.mdx` : "index.mdx")) return page.title;
  }
  if (folder === "") {
    for (const doc of dashboardDocuments(manifest)) {
      if (doc.id === "docs_index") return titleFor(doc);
    }
  }
  if (folder === "root") return "Project";
  const name = path.posix.basename(folder);
  return name.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function pageOrder(page) {
  return Number.isInteger(page.nav_order) ? page.nav_order : page.write_order;
}

function metaPlans(ledger, manifest) {
  const folders = {};
  for (const page of ledger.pages) {
    const folder = dirOf(page.output_path);
    folders[folder] = folders[folder] || { index: null, files: [], orders: {} };
    if (path.posix.basename(page.output_path) === "index.mdx") {
      folders[folder].index = page;
    } else {
      folders[folder].files.push(page);
    }
    folders[folder].orders[page.doc_id] = pageOrder(page);
  }
  for (const folder of Object.keys(folders)) {
    folders[folder].files.sort((a, b) => pageOrder(a) - pageOrder(b) || (a.source_path < b.source_path ? -1 : 1));
  }
  const folderOrder = (folder) => {
    // The `root` folder (repository-root files such as README.md and
    // CHANGELOG.md) always sorts last in the sidebar.
    if (folder === "root") return [Number.MAX_SAFE_INTEGER, folder];
    const info = folders[folder];
    if (!info) return [Number.MAX_SAFE_INTEGER, folder];
    if (info.index) return [pageOrder(info.index), folder];
    const min = info.files.length ? Math.min(...info.files.map((p) => pageOrder(p))) : Number.MAX_SAFE_INTEGER;
    return [min, folder];
  };

  const plans = {};
  for (const [folder, info] of Object.entries(folders)) {
    const names = new Set(
      Object.keys(folders)
        .filter((other) => other !== folder && (folder === "" || other.startsWith(folder + "/")))
        .map((other) => path.posix.relative(folder, other).split("/")[0]),
    );
    const entries = [];
    for (const name of names) {
      const [order] = folderOrder(folder ? `${folder}/${name}` : name);
      entries.push([[order, name], name]);
    }
    for (const page of info.files) {
      const stem = stemOf(path.posix.basename(page.output_path));
      entries.push([[pageOrder(page), stem], stem]);
    }
    entries.sort((a, b) => {
      const [oa, na] = a[0];
      const [ob, nb] = b[0];
      return oa - ob || (na < nb ? -1 : na > nb ? 1 : 0);
    });
    const pages = [];
    if (info.index) pages.push("index");
    // A folder name and a sibling page stem can collide (`reference/` next to
    // `reference.mdx`). Fumadocs resolves the name to the folder and would then
    // render that folder node once per entry, so keep the first occurrence and
    // drop the rest.
    const seen = new Set(pages);
    for (const [, name] of entries) {
      if (seen.has(name)) continue;
      seen.add(name);
      pages.push(name);
    }
    plans[folder] = {
      path: folder ? `${folder}/meta.json` : "meta.json",
      title: metaTitle(folder, ledger, manifest),
      pages,
    };
  }
  return plans;
}

function convertDocuments(repo, manifest, ledger, stageDocs) {
  const assetsNeeded = new Set();
  const anchors = {};
  const converted = [];
  for (const doc of ledger.pages) {
    const source = path.join(repo, doc.source_path);
    const text = fs.readFileSync(source, "utf8");
    const { raw, body } = splitFrontmatterRaw(text);
    const manifestDoc = doc.doc || {};
    let provenance;
    let publicMeta = {};
    if (raw == null) {
      const meta = store.readDocMetadata(repo, { path: doc.source_path });
      if (meta.state !== "ok" || !meta.provenance || typeof meta.provenance !== "object") {
        provenance = manifestDoc.provenance;
        if (
          manifestDoc.provenance_mode !== "manifest" ||
          !provenance || typeof provenance !== "object" || !pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema)
        ) {
          throw new Error(`document has no provenance entry: ${doc.source_path}`);
        }
      } else {
        provenance = meta.provenance;
        if (meta.public) publicMeta = meta.public;
      }
    } else if (raw == null) {
      provenance = manifestDoc.provenance;
      if (
        manifestDoc.provenance_mode !== "manifest" ||
        !provenance || typeof provenance !== "object" || !pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema)
      ) {
        throw new Error(`document has no frontmatter: ${doc.source_path}`);
      }
    } else {
      let data;
      try {
        data = pf.parseYamlMapping(raw);
      } catch (error) {
        throw new Error(`unparseable frontmatter: ${doc.source_path}: ${error.message}`);
      }
      provenance = data.docforge_provenance;
      if (!provenance || typeof provenance !== "object" || !pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema)) {
        throw new Error(`provenance schema unsupported: ${doc.source_path}`);
      }
      publicMeta = {};
      for (const key of ["id", "title", "description"]) {
        if (data[key]) publicMeta[key] = data[key];
      }
    }
    const [mdxBody] = convertBody(body, doc.source_path, ledger, assetsNeeded);
    const h1Title = firstH1Title(body);
    if (h1Title) doc.title = h1Title;
    const pageId = publicMeta.id || doc.doc_id;
    const pageTitle = doc.title;
    const content = pageFrontmatter(
      pageId,
      pageTitle,
      publicMeta.description || manifestDoc.description,
    ) + mdxBody;
    const target = path.join(stageDocs, doc.output_path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
    anchors[doc.url] = headingAnchors(mdxBody);
    converted.push({ doc: doc.doc_id, url: doc.url, output: doc.output_path });
  }
  return { converted, assets_needed: [...assetsNeeded].sort(), anchors };
}

function copyAssets(repo, targetAssetsDir, assets) {
  const copied = [];
  for (const rel of assets) {
    const source = path.join(repo, rel);
    if (!fs.existsSync(source) || !ASSET_EXTS.some((ext) => rel.endsWith(ext))) continue;
    if (fs.statSync(source).size > ASSET_MAX_BYTES) continue;
    const target = path.join(targetAssetsDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    copied.push(rel);
  }
  return copied;
}

function swapStage(dashboard, stageDocs, stageAssets) {
  const contentTarget = path.join(dashboard, "content", "docs");
  fs.rmSync(contentTarget, { recursive: true, force: true });
  fs.renameSync(stageDocs, contentTarget);
  const assetsTarget = path.join(dashboard, "public", "docs-assets");
  fs.rmSync(assetsTarget, { recursive: true, force: true });
  if (fs.existsSync(stageAssets)) {
    fs.mkdirSync(path.dirname(assetsTarget), { recursive: true });
    fs.renameSync(stageAssets, assetsTarget);
  }
}

function validateBuild(repo, manifest, contentDir, assetsDir) {
  const docs = includedDocuments(repo, manifest);
  const ledger = buildLedger(docs);
  const errors = [];
  const warnings = [];
  const folded = {};
  for (const page of ledger.pages) {
    const key = page.url.toLowerCase();
    if (key in folded) {
      errors.push(`duplicate url: ${page.url} (${folded[key]}, ${page.source_path})`);
    } else {
      folded[key] = page.source_path;
    }
    if (!fs.existsSync(path.join(contentDir, page.output_path))) {
      errors.push(`missing output: ${page.output_path} (${page.url})`);
    }
  }
  if (!fs.existsSync(path.join(contentDir, "index.mdx"))) {
    errors.push("missing docs index: content/docs/index.mdx");
  }
  const urlToPage = {};
  for (const page of ledger.pages) urlToPage[page.url] = page;
  const anchors = {};
  for (const page of ledger.pages) {
    const output = path.join(contentDir, page.output_path);
    if (fs.existsSync(output)) {
      anchors[page.url] = new Set(headingAnchors(fs.readFileSync(output, "utf8")));
    }
  }
  for (const page of ledger.pages) {
    const output = path.join(contentDir, page.output_path);
    if (!fs.existsSync(output)) continue;
    const text = fs.readFileSync(output, "utf8");
    for (const match of text.matchAll(INLINE_LINK_RE)) {
      const target = match[1].trim();
      if (SKIP_LINK_RE.test(target)) continue;
      if (target.startsWith(`${BASE_URL}/`) || target === BASE_URL || target.startsWith(`${BASE_URL}#`)) {
        const hashIndex = target.indexOf("#");
        const url = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
        const fragment = hashIndex >= 0 ? target.slice(hashIndex) : "";
        if (!urlToPage[url]) {
          errors.push(`broken link in ${page.output_path}: ${target}`);
          continue;
        }
        if (fragment && !anchors[url].has(fragment.slice(1))) {
          errors.push(`broken anchor in ${page.output_path}: ${target}`);
        }
      } else if (target.startsWith("/docs-assets/")) {
        const asset = target.slice("/docs-assets/".length).split("#")[0];
        if (!fs.existsSync(path.join(assetsDir, asset))) {
          errors.push(`missing asset in ${page.output_path}: ${target}`);
        }
      } else {
        const targetPath = target.split("#")[0];
        const normalized = path.posix.normalize(
          path.posix.join(DOC_PREFIX, path.posix.dirname(page.output_path), targetPath),
        );
        if (/\.mdx?(?:#|$)/.test(normalized) && (normalized.startsWith(DOC_PREFIX) || !normalized.includes("/"))) {
          errors.push(`unresolved internal link in ${page.output_path}: ${target}`);
        } else {
          warnings.push(`unresolved target in ${page.output_path}: ${target}`);
        }
      }
    }
  }
  let metaPaths = [];
  const rootMeta = path.join(contentDir, "meta.json");
  if (fs.existsSync(rootMeta)) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        const stat = fs.statSync(full);
        if (stat.isFile() && entry === "meta.json") metaPaths.push(full);
        else if (stat.isDirectory()) walk(full);
      }
    };
    walk(contentDir);
  }
  metaPaths.sort();
  for (const metaFile of metaPaths) {
    const folder = path.relative(contentDir, path.dirname(metaFile)).split(path.sep).join("/");
    let data;
    try {
      data = readJson(metaFile);
    } catch {
      errors.push(`invalid meta.json: ${metaFile}`);
      continue;
    }
    const expected = new Set();
    for (const page of ledger.pages) {
      if (dirOf(page.output_path) === folder) {
        expected.add(stemOf(path.posix.basename(page.output_path)));
      }
    }
    for (const entry of fs.readdirSync(path.dirname(metaFile))) {
      const full = path.join(path.dirname(metaFile), entry);
      if (fs.statSync(full).isDirectory() && fs.existsSync(path.join(full, "meta.json"))) {
        expected.add(entry);
      }
    }
    const listed = data.pages || [];
    const actual = new Set(listed);
    for (const missing of [...expected].sort()) {
      if (!actual.has(missing)) errors.push(`meta coverage missing in ${path.relative(dashboard, metaFile)}: ${missing}`);
    }
    // Compare the list, not just the set: a duplicated entry renders the same
    // sidebar node twice and would otherwise pass silently.
    const duplicates = [...new Set(listed.filter((name) => listed.filter((other) => other === name).length > 1))].sort();
    for (const duplicate of duplicates) {
      errors.push(`meta duplicate entry in ${path.relative(dashboard, metaFile)}: ${duplicate}`);
    }
    for (const extra of [...actual].sort()) {
      if (!expected.has(extra)) errors.push(`meta coverage extra in ${path.relative(dashboard, metaFile)}: ${extra}`);
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    counts: { pages: ledger.pages.length, meta_files: metaPaths.length },
  };
}

function ensureDashboardIgnored(dashboard) {
  ensureDocforgeGitignore(path.dirname(dashboard));
  const gitignore = path.join(path.dirname(dashboard), ".gitignore");
  const lines = fs.readFileSync(gitignore, "utf8").split(/\r?\n/);
  if (!lines.includes("dashboard/")) {
    let text = fs.readFileSync(gitignore, "utf8");
    const suffix = !text || text.endsWith("\n") ? "" : "\n";
    fs.writeFileSync(gitignore, text + suffix + "dashboard/\n", "utf8");
  }
}

function scaffoldApp(dashboard, templateDir, repo, manifest, force = false) {
  const current = loadState(dashboard);
  const sha = shellSignature(templateDir, repo, manifest);
  if (!force && current.shell_sig === sha && fs.existsSync(path.join(dashboard, "lib", "shared.ts"))) {
    return false;
  }
  for (const name of ["app", "components", "lib", "scripts", "next.config.mjs", "tsconfig.json", "postcss.config.mjs", "package.json", ".gitignore", "README.md"]) {
    const source = path.join(templateDir, name);
    const target = path.join(dashboard, name);
    if (fs.existsSync(source) && fs.statSync(source).isDirectory()) {
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(source, target, { recursive: true });
    } else if (fs.existsSync(source)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
  }
  const projectName = (manifest.project && manifest.project.name) || path.basename(repo);
  const gitUrl = gitRemoteUrl(repo) || "";
  const tpl = fs.readFileSync(path.join(templateDir, "lib", "shared.ts.tpl"), "utf8");
  fs.writeFileSync(
    path.join(dashboard, "lib", "shared.ts"),
    tpl.replaceAll("{{APP_NAME}}", projectName).replaceAll("{{GITHUB_URL}}", gitUrl),
    "utf8",
  );
  ensureDashboardIgnored(dashboard);
  return true;
}

function nodeMajor() {
  try {
    const version = execFileSync("node", ["--version"], { encoding: "utf8", timeout: 10000 }).trim().replace(/^v/, "");
    return parseInt(version.split(".")[0], 10) || 0;
  } catch {
    return 0;
  }
}

function buildDashboard(dashboard) {
  const result = spawnSync("npm", ["--prefix", dashboard, "run", "build"], {
    cwd: dashboard,
    stdio: "inherit",
    timeout: 1200000,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (result.status !== 0) {
    throw new Error(`dashboard export failed (exit ${result.status}); see the dashboard directory for logs`);
  }
}

function exportSignature(renderSig, shellSig) {
  return sha256Bytes(`${renderSig}\n${shellSig}`);
}

function ensureDependencies(dashboard, repo) {
  if (nodeMajor() < 22) {
    throw new Error("dashboard requires Node.js 22 or newer; install it before running /docforge-dashboard");
  }
  const rootGuards = {};
  for (const name of ["package.json", "package-lock.json"]) {
    const rootFile = path.join(repo, name);
    if (fs.existsSync(rootFile)) rootGuards[name] = sha256Bytes(fs.readFileSync(rootFile));
  }
  const nodeModules = path.join(dashboard, "node_modules");
  const lockfile = path.join(dashboard, "package-lock.json");
  const command = !fs.existsSync(nodeModules) || !fs.existsSync(lockfile)
    ? ["npm", "--prefix", dashboard, "install"]
    : ["npm", "--prefix", dashboard, "ci"];
  const result = spawnSync(command[0], command.slice(1), {
    cwd: dashboard,
    encoding: "utf8",
    timeout: 900000,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (result.error || result.status !== 0) {
    throw new Error(`npm install failed; see the dashboard directory for logs (${result.error ? result.error.message : `exit ${result.status}`})`);
  }
  for (const [name, before] of Object.entries(rootGuards)) {
    const after = fs.existsSync(path.join(repo, name)) ? sha256Bytes(fs.readFileSync(path.join(repo, name))) : null;
    if (after !== before) {
      throw new Error(`dashboard touched the repository's ${name}; refusing to continue`);
    }
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function serverUp(port) {
  try {
    await fetch(`http://127.0.0.1:${port}${BASE_URL}`, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function waitForServer(port, logPath, timeout = 180) {
  const deadline = Date.now() + timeout * 1000;
  while (Date.now() < deadline) {
    if (await serverUp(port)) return;
    await delay(250);
  }
  let tail = "";
  if (fs.existsSync(logPath)) {
    const lines = fs.readFileSync(logPath, "utf8").split(/\r?\n/);
    tail = lines.slice(-40).join("\n");
  }
  throw new Error(`dashboard server did not start within ${timeout}s; last log lines:\n${tail}`);
}

async function ensureServer(dashboard, requestedPort) {
  const state = loadState(dashboard);
  const logPath = path.join(dashboard, "dev.log");
  if (state.pid && state.dashboard === path.resolve(dashboard)) {
    if (typeof state.pid === "number" && pidAlive(state.pid) && typeof state.port === "number") {
      if (await serverUp(state.port)) {
        return { pid: state.pid, port: state.port, reused: true, url: `http://127.0.0.1:${state.port}${BASE_URL}` };
      }
    }
  }
  const port = typeof requestedPort === "number" && requestedPort > 0 ? requestedPort : await freePort();
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const log = fs.openSync(logPath, "a");
  const proc = spawn(
    "npm",
    ["--prefix", dashboard, "run", "dev", "--", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: dashboard,
      stdio: ["ignore", log, log],
      detached: true,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    },
  );
  proc.unref();
  const newState = {
    ...state,
    schema: STATE_SCHEMA,
    dashboard: path.resolve(dashboard),
    pid: proc.pid,
    port,
    url: `http://127.0.0.1:${port}${BASE_URL}`,
    started_at: nowIso(),
  };
  saveState(dashboard, newState);
  try {
    await waitForServer(port, logPath);
  } catch (error) {
    await stopServer(dashboard);
    throw error;
  }
  return { pid: proc.pid, port, reused: false, url: newState.url };
}

function processGroupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return pidAlive(pid);
  }
}

function signalProcessGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    try {
      process.kill(pid, signal);
      return true;
    } catch {
      return false;
    }
  }
}

async function stopServer(dashboard) {
  const state = loadState(dashboard);
  const pid = state.pid;
  const stopped = typeof pid === "number" && pid > 0;
  let forced = false;
  if (stopped && processGroupAlive(pid)) {
    signalProcessGroup(pid, "SIGTERM");
    const deadline = Date.now() + 3000;
    while (processGroupAlive(pid) && Date.now() < deadline) {
      await delay(50);
    }
    if (processGroupAlive(pid)) {
      forced = signalProcessGroup(pid, "SIGKILL");
    }
  }
  delete state.pid;
  delete state.port;
  delete state.url;
  saveState(dashboard, state);
  return { stopped, forced };
}

function openBrowser(url) {
  let command = process.platform === "darwin" ? "open" : "xdg-open";
  if (process.platform === "win32") {
    command = "start";
    const proc = spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" });
    proc.unref();
    return;
  }
  try {
    const proc = spawn(command, [url], { detached: true, stdio: "ignore" });
    proc.unref();
  } catch {
    /* browser opening must never fail the run */
  }
}

function stageBuild(dashboard, repo, manifest, templateDir, force) {
  const state = loadState(dashboard);
  const shellSig = shellSignature(templateDir, repo, manifest);
  scaffoldApp(dashboard, templateDir, repo, manifest, force || state.shell_sig !== shellSig);
  const routePlan = plan(repo, manifest);
  if (routePlan.problems.length) {
    for (const problem of routePlan.problems) console.log(`problem: ${problem}`);
    console.log("route plan has errors; fix the manifest or document tree before starting");
    throw new Error("route plan has errors");
  }
  const contentDir = path.join(dashboard, "content");
  const staging = path.join(contentDir, ".staging");
  const stageDocs = path.join(staging, "docs");
  const stageAssets = path.join(staging, "public", "docs-assets");
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(stageDocs, { recursive: true });
  try {
    const ledger = buildLedger(includedDocuments(repo, manifest));
    ledger.assets = collectAssetMap(repo);
    const converted = convertDocuments(repo, manifest, ledger, stageDocs);
    const meta = metaPlans(ledger, manifest);
    for (const [folder, item] of Object.entries(meta)) {
      const metaPath = path.join(stageDocs, item.path);
      fs.mkdirSync(path.dirname(metaPath), { recursive: true });
      fs.writeFileSync(metaPath, dumpJson({ title: item.title, pages: item.pages }), "utf8");
    }
    const copied = copyAssets(repo, stageAssets, converted.assets_needed);
    const validation = validateBuild(repo, manifest, stageDocs, stageAssets);
    for (const warning of validation.warnings) console.log(`  warning: ${warning}`);
    if (!validation.ok) {
      for (const error of validation.errors) console.log(`  error: ${error}`);
      throw new Error("dashboard validation failed; previous dashboard left in place");
    }
    swapStage(dashboard, stageDocs, stageAssets);
    fs.rmSync(staging, { recursive: true, force: true });
    return { converted: converted.converted, copied, validation };
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    console.log("dashboard was NOT opened: the documentation failed the dashboard build; run /docforge-revise to fix it, then `dashboard start` again");
    throw error;
  }
}

function planOnly(args, manifest, renderSig, shellSig, dashboard) {
  const metadataReport = reconcileMetadata(args.repo, manifest, true);
  const routePlan = plan(args.repo, manifest);
  const scanResult = scan(args.repo, manifest, dashboard);
  console.log(`metadata (dry-run): ${metadataReport.counts.reconciled} to reconcile, ${metadataReport.counts.unchanged} unchanged, ${metadataReport.counts.errors} errors`);
  for (const page of routePlan.pages) {
    console.log(`  ${page.doc_id.padEnd(32)} ${page.source_path.padEnd(48)} -> ${page.url}`);
  }
  console.log(`${routePlan.pages.length} pages in ${routePlan.folder_count} folders; ${routePlan.problems.length} problems`);
  for (const problem of routePlan.problems) console.log(`  problem: ${problem}`);
  if (scanResult.problems.length) {
    console.log(`scan: ${scanResult.problems.length} problems found:`);
    for (const problem of scanResult.problems) {
      const who = problem.doc ? `${problem.doc}: ` : "";
      const tag = problem.blocking ? " (blocking)" : "";
      console.log(`  [${problem.kind}]${tag} ${who}${problem.detail}`);
    }
  } else {
    console.log("scan: 0 problems");
  }
  console.log(`render_sig: ${renderSig}`);
  console.log(`shell_sig: ${shellSig}`);
  const ok = routePlan.problems.length === 0 && metadataReport.counts.errors === 0 && !scanResult.blocking;
  return ok ? 0 : 1;
}

// What to tell the user after a scan that found problems. A manifest with no
// active documents has nothing for a browsable site to show. That is a scope fact, so
// pointing the user at `/docforge-revise` would be wrong -- there is nothing to
// fix.
function reviseAdvice(scanResult) {
  if (scanResult.no_human_docs) return NO_HUMAN_DOCS_MESSAGE;
  return "you should revise again: run /docforge-revise to fix the documentation";
}

function prepareDashboard(args, dashboard, manifest, templateDir, renderSig, shellSig, force) {
  const metadataReport = reconcileMetadata(args.repo, manifest);
  console.log(`metadata: ${metadataReport.counts.reconciled} reconciled, ${metadataReport.counts.unchanged} unchanged`);
  const scanResult = scan(args.repo, manifest);
  if (scanResult.problems.length) {
    console.log(`scan: ${scanResult.problems.length} problems found:`);
    for (const problem of scanResult.problems) {
      const who = problem.doc ? `${problem.doc}: ` : "";
      const tag = problem.blocking ? " (blocking)" : "";
      console.log(`  [${problem.kind}]${tag} ${who}${problem.detail}`);
    }
    const advice = reviseAdvice(scanResult);
    console.log(advice.startsWith("nothing to render") ? advice : `${advice} before relying on this dashboard`);
  } else {
    console.log("scan: 0 problems");
  }
  if (scanResult.blocking) {
    console.log("dashboard was NOT opened: scan found blocking problems; run /docforge-revise to fix them, then `dashboard start` again");
    throw new Error("scan found blocking problems; see findings above");
  }
  // Reconcile rewrites frontmatter, so the render signature must be computed
  // after it: the stored signature must describe the exact bytes a rebuild
  // would consume.
  renderSig = renderSignature(args.repo, manifest);

  const state = loadState(dashboard);
  const built = fs.existsSync(path.join(dashboard, "content", "docs", "index.mdx"));
  const needsRender = force || state.render_sig !== renderSig || state.shell_sig !== shellSig || !built;
  const newState = { ...state };
  if (needsRender) {
    const result = stageBuild(dashboard, args.repo, manifest, templateDir, force);
    Object.assign(newState, {
      schema: STATE_SCHEMA,
      dashboard: path.resolve(dashboard),
      render_sig: renderSig,
      shell_sig: shellSig,
      built_at: nowIso(),
    });
    saveState(dashboard, newState);
    console.log(`converted ${result.converted.length} documents; copied ${result.copied.length} assets`);
  } else {
    console.log("signature unchanged: dashboard is up to date");
  }

  if (!fs.existsSync(path.join(dashboard, "node_modules"))) {
    ensureDependencies(dashboard, args.repo);
  }

  // Real Mermaid validation: needs `mermaid`/`jsdom`, which only exist once
  // dependencies are installed (just above), so this cannot be part of the
  // dependency-free `scan()` call earlier in this function.
  const mermaidResult = mermaidFindings(args.repo, manifest, dashboard);
  if (mermaidResult.problems.length) {
    console.log(`mermaid: ${mermaidResult.problems.length} invalid diagram(s) found:`);
    for (const problem of mermaidResult.problems) {
      console.log(`  [${problem.kind}] (blocking) ${problem.doc}: ${problem.detail}`);
    }
  }
  if (mermaidResult.blocking) {
    console.log("dashboard was NOT opened: invalid Mermaid diagrams found; run /docforge-revise to fix them, then `dashboard start` again");
    throw new Error("invalid Mermaid diagrams found; see findings above");
  }
  return { newState, renderSig };
}

async function cmdStart(args, dashboard, manifest, templateDir) {
  if (!hasHumanFacingDocuments(manifest)) {
    console.log(NO_HUMAN_DOCS_MESSAGE);
    return 0;
  }
  const shellSig = shellSignature(templateDir, args.repo, manifest);
  const renderSig = renderSignature(args.repo, manifest);
  if (args.plan_only) {
    return planOnly(args, manifest, renderSig, shellSig, dashboard);
  }
  prepareDashboard(args, dashboard, manifest, templateDir, renderSig, shellSig, args.force);

  const server = await ensureServer(dashboard, args.port);
  console.log(`dashboard: ${server.url} (reused=${server.reused})`);
  if (!args.no_open) openBrowser(server.url);
  console.log("dashboard server running in the background; stop it with `dashboard stop`");
  return 0;
}

async function cmdExport(args, dashboard, manifest, templateDir) {
  if (!hasHumanFacingDocuments(manifest)) {
    console.log(NO_HUMAN_DOCS_MESSAGE);
    return 0;
  }
  const shellSig = shellSignature(templateDir, args.repo, manifest);
  const prepared = prepareDashboard(args, dashboard, manifest, templateDir, renderSignature(args.repo, manifest), shellSig, false);
  const renderSig = prepared.renderSig;
  const newState = prepared.newState;

  const exportSig = exportSignature(renderSig, shellSig);
  const outDir = path.join(dashboard, "out");
  const hasOutput = fs.existsSync(outDir) && fs.readdirSync(outDir, { recursive: true }).some((f) => f.endsWith(".html"));
  const needsExport = newState.export_sig !== exportSig || !hasOutput;
  if (needsExport) {
    buildDashboard(dashboard);
    Object.assign(newState, {
      schema: STATE_SCHEMA,
      dashboard: path.resolve(dashboard),
      export_sig: exportSig,
      exported_at: nowIso(),
    });
    saveState(dashboard, newState);
    console.log(`exported: ${outDir}`);
  } else {
    console.log(`export up to date: ${outDir}`);
  }
  return 0;
}

async function cmdScan(args, manifest, dashboard) {
  const result = scan(args.repo, manifest, dashboard);
  if (args.json) {
    console.log(dumpJson(result));
    return result.problems.length ? 1 : 0;
  }
  if (result.no_human_docs) {
    console.log(NO_HUMAN_DOCS_MESSAGE);
    return 0;
  }
  if (result.problems.length === 0) {
    console.log("scan: 0 problems; the documentation is ready to render");
  } else {
    console.log(`scan: ${result.problems.length} problems found:`);
    for (const problem of result.problems) {
      const who = problem.doc ? `${problem.doc}: ` : "";
      const tag = problem.blocking ? " (blocking)" : "";
      console.log(`  [${problem.kind}]${tag} ${who}${problem.detail}`);
    }
    const advice = reviseAdvice(result);
    console.log(advice.startsWith("nothing to render") ? advice : `${advice}, then \`dashboard start\` again`);
  }
  if (result.unmanaged.length) {
    console.log(`unmanaged: ${result.unmanaged.length} self-managed docs (never tracked, never re-asked)`);
    for (const rel of result.unmanaged) console.log(`  ${rel}`);
  }
  return result.problems.length ? 1 : 0;
}

async function cmdStatus(args, dashboard, manifest, templateDir) {
  const docs = includedDocuments(args.repo, manifest);
  const state = loadState(dashboard);
  const renderSig = renderSignature(args.repo, manifest);
  const running = Boolean(
    state.pid && typeof state.port === "number" && pidAlive(state.pid) && (await serverUp(state.port)),
  );
  const result = {
    dashboard,
    exists: fs.existsSync(dashboard),
    render_sig: {
      current: renderSig,
      stored: state.render_sig || null,
      match: state.render_sig === renderSig,
    },
    server: {
      running,
      port: running ? state.port : null,
      url: running ? state.url : null,
    },
    counts: { included_docs: docs.length },
    built_at: state.built_at || null,
  };
  if (args.json) console.log(dumpJson(result));
  else {
    console.log(`dashboard: ${result.dashboard}`);
    console.log(`exists: ${result.exists}  render signature match: ${result.render_sig.match}`);
    console.log(`server: ${result.server.running ? `running on ${result.server.url}` : "not running"}`);
    console.log(`included documents: ${result.counts.included_docs}`);
  }
  return 0;
}

async function cmdStop(args, dashboard) {
  const result = await stopServer(dashboard);
  console.log(`stopped: ${result.stopped ? "True" : "False"}`);
  return 0;
}

function parseArgs(argv) {
  const args = {
    repo: ".",
    manifest: null,
    dashboard: null,
    json: false,
    command: null,
    force: false,
    plan_only: false,
    no_open: false,
    port: 0,
  };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--repo") args.repo = argv[++i];
    else if (arg === "--manifest") args.manifest = argv[++i];
    else if (arg === "--dashboard") args.dashboard = argv[++i];
    else if (arg === "--json") args.json = true;
    else if (arg === "--force") args.force = true;
    else if (arg === "--plan-only") args.plan_only = true;
    else if (arg === "--no-open") args.no_open = true;
    else if (arg === "--port") args.port = parseInt(argv[++i], 10) || 0;
    else if (arg.startsWith("-")) throw new Error(`unknown flag: ${arg}`);
    else positional.push(arg);
  }
  if (positional.length !== 1) throw new Error("expected exactly one subcommand: scan, start, export, status, stop");
  args.command = positional[0];
  if (args.command === "export" && (args.force || args.plan_only || args.no_open || args.port)) {
    throw new Error("export takes no flags; run `dashboard export --repo <repo>`");
  }
  return args;
}

function autoMigrateManifest(repo, manifestPath) {
  // Legacy manifest metadata migration is safe and non-destructive (bodies
  // untouched, manifest.json + frontmatter only), so `start`/`export` run it
  // automatically instead of stopping to ask -- mirroring the existing bare
  // `/docforge-revise` precedent. Never silent: prints what changed.
  const { reports } = migrateManifestMetadata(repo, manifestPath, false);
  const counts = {};
  for (const item of reports) counts[item.action] = (counts[item.action] || 0) + 1;
  const summary = Object.keys(counts).sort().map((action) => `${counts[action]} ${action}`).join(", ");
  console.log(`manifest: legacy manifest auto-migrated to ${MANIFEST_CURRENT} (${summary})`);
  return loadManifest(manifestPath);
}

function previewLegacyMigration(repo, manifestPath) {
  const { reports, changed } = migrateManifestMetadata(repo, manifestPath, true);
  console.log("manifest is legacy; --plan-only preview (no writes):");
  console.log(dumpJson({ changed, results: reports }));
  return changed ? 1 : 0;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    return 2;
  }
  const repo = path.resolve(args.repo);
  const manifestPath = args.manifest ? path.resolve(args.manifest) : path.join(repo, ".docforge", "manifest.json");
  const dashboard = args.dashboard ? path.resolve(args.dashboard) : path.join(repo, ".docforge", "dashboard");
  args.repo = repo;
  args.manifest = manifestPath;
  args.dashboard = dashboard;
  const templateDir = path.join(fs.realpathSync(__dirname), "..", "template");
  let manifest = {};
  if (args.command === "start" || args.command === "export" || args.command === "status" || args.command === "scan") {
    const hint = "run `dashboard start` or `dashboard export` to migrate it automatically, " +
      "or run migrate_metadata.js to re-register legacy manifests manually";
    try {
      manifest = loadManifest(manifestPath, { unsupportedHint: hint });
    } catch (error) {
      const canMigrate = (args.command === "start" || args.command === "export") &&
        fs.existsSync(manifestPath) && fs.statSync(manifestPath).isFile();
      if (!canMigrate) return fail(error.message);
      try {
        if (args.command === "start" && args.plan_only) {
          return previewLegacyMigration(repo, manifestPath);
        }
        manifest = autoMigrateManifest(repo, manifestPath);
      } catch (migrateError) {
        return fail(migrateError.message);
      }
    }
  }
  try {
    switch (args.command) {
      case "scan":
        return await cmdScan(args, manifest, dashboard);
      case "start":
        return await cmdStart(args, dashboard, manifest, templateDir);
      case "export":
        return await cmdExport(args, dashboard, manifest, templateDir);
      case "status":
        return await cmdStatus(args, dashboard, manifest, templateDir);
      case "stop":
        return await cmdStop(args, dashboard);
      default:
        return 2;
    }
  } catch (error) {
    return fail(error.message);
  }
}

module.exports = {
  main,
  renderSignature,
  shellSignature,
  plan,
  scan,
  includedDocuments,
  mermaidTasks,
  mermaidFindings,
  buildLedger,
  convertBody,
  headingAnchors,
  metaPlans,
  reconcileMetadata,
  validateBuild,
  treeFiles,
  gitRemoteUrl,
  titleFor,
  sha256Bytes,
  buildDashboard,
};

if (require.main === module) {
  main().then((code) => process.exit(code));
}
