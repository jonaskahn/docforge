#!/usr/bin/env node
"use strict";
/** Harvest, rank, revise, organize, and render Docforge's repository flow index.
 *
 * Understand Anything JSON is read directly. GitNexus is consumed through a
 * deterministic interchange JSON the agent materializes at
 * `.docforge/tmp/gitnexus-flows.json` (from the GitNexus MCP or the offline
 * lbug reader — never a CLI flag). CodeGraph-only repositories seed derived
 * candidates through `import --analysis` from the agent's flow analysis.
 *
 *   node flow_index.js harvest --repo <repo>
 *   node flow_index.js revise --repo <repo>
 *   node flow_index.js organize emit --repo <repo>
 *   node flow_index.js organize apply --repo <repo> --organization <json>
 *   node flow_index.js update --repo <repo> --id <flow-id> [--priority main|deferred] [--status placeholder|skipped] [--summary <text>] [--written]
 *   node flow_index.js import --repo <repo> --analysis <flow-analysis.json> [--main-limit <n>]
 *   node flow_index.js render --repo <repo>
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const { fail, readJson } = require("../../common/js/_util.js");
const pf = require("../../common/js/provenance_frontmatter.js");
const store = require("../../common/js/provenance_store.js");
const { ensureTmpDirGitignored, validateFlowGraphShape } = require("../../graph/js/graph_storage.js");
const {
  FLOW_INDEX_VERSION: INDEX_VERSION,
  SUPPORTED_FLOW_INDEX_VERSIONS: SUPPORTED_INDEX_VERSIONS,
  upgradeIndex,
} = require("../../common/js/flow_index_schema.js");
const {
  ENTRY_WORDS,
  CORE_ENTRY_WORDS,
  SURFACE_WORDS,
  PATH_WORDS,
  isEntryLayer,
} = require("../../common/js/entry_vocabulary.js");
const { mainLimitFor, scaleClass } = require("./budgets.js");

const INDEX_REL = path.join(".docforge", "flow-index.json");
const TMP_REL = path.join(".docforge", "tmp");
const ORG_PACK_REL = path.join(TMP_REL, "flow-organization-pack.json");
const GITNEXUS_FLOWS_REL = path.join(TMP_REL, "gitnexus-flows.json");
const DERIVED_FLOW_GRAPH_REL = path.join(TMP_REL, "flow-graph.json");
// The deep analysis pack, kept outside tmp/ so it survives the run that
// produced it — the flow writer reads its steps/branches/rules/failures.
const ANALYSIS_PACK_REL = path.join(".docforge", "flow-analysis.json");
const FLOW_EVIDENCE_REL = path.join(".docforge", "flow-evidence.json");
const UA_DIRS = [".ua", ".understand-anything"];
const BARE_VERBS = new Set([
  "get", "save", "create", "update", "delete", "execute", "init", "count",
  "publish", "verify", "connect", "archive", "resend", "authorize", "send",
  "post", "put", "patch", "run", "start", "handle", "process", "dispatch",
  "receive", "consume", "track", "aggregate",
]);
// Identifier-shaped tokens mined from UA step prose to join against code nodes.
const IDENTIFIER_RE = /[A-Za-z_][A-Za-z0-9_]{2,}/g;
// Prose words that are identifier-shaped but never a symbol worth joining on.
const STEP_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "into", "this", "that", "then",
  "when", "user", "users", "page", "data", "request", "response", "returns",
  "selects", "sends", "gets", "sets", "uses", "calls", "via", "are", "was",
  "not", "all", "any", "new", "get", "post", "put", "patch", "delete",
]);
const FAMILY_RE = /^[a-z0-9][a-z0-9-]*$/;
const FLOW_ID_RE = /^flow-[a-z0-9][a-z0-9-]*$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
function findUa(repo, name) {
  for (const directory of UA_DIRS) {
    const target = path.join(repo, directory, name);
    if (fs.existsSync(target) && fs.statSync(target).isFile()) return target;
  }
  return null;
}
function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "unnamed-flow";
}
function splitSymbolId(value) {
  if (!value) return [null, null];
  const parts = String(value).split(":");
  return parts.length >= 3 ? [parts[1], parts[parts.length - 1]] : [null, parts[parts.length - 1]];
}
function moduleFromPath(filePath) {
  if (!filePath) return null;
  const normalized = String(filePath).replace(/\\/g, "/");
  let match = normalized.match(/(?:^|\/)(?:src\/)?modules\/([^/]+)/);
  if (match) return slugify(match[1]);
  match = normalized.match(/(?:^|\/)src\/([^/]+)\//);
  if (match) {
    const segment = match[1].toLowerCase();
    if (!["lib", "utils", "common", "shared", "helpers", "types"].includes(segment)) {
      return slugify(segment);
    }
  }
  return null;
}
function baseSlugFor(row) {
  const name = String(row.name || "");
  const base = slugify(name);
  const symbol = String((row.entry_ref && row.entry_ref.symbol) || name);
  const symbolSlug = slugify(symbol);
  if (BARE_VERBS.has(base) || BARE_VERBS.has(symbolSlug)) {
    const moduleName = moduleFromPath(row.entry_ref && row.entry_ref.filePath);
    if (moduleName) return `${moduleName}-${base}`;
  }
  return base;
}
function inferKind(signature, filePath = null) {
  const text = `${signature} ${filePath || ""}`.toLowerCase();
  if (/\b(get|post|put|patch|delete)\b|\/api\/|controller|handler|route/.test(text)) return "http";
  if (/queue|consumer|listener/.test(text)) return "queue";
  if (/cron|schedule|job/.test(text)) return "schedule";
  if (/command|cli/.test(text)) return "cli";
  if (/screen|view|component|page/.test(text)) return "ui";
  return "internal";
}
function normalizeKind(value, signature, filePath = null) {
  const aliases = {
    http: "http", api: "http", web: "http",
    queue: "queue", event: "queue", message: "queue",
    schedule: "schedule", scheduled: "schedule", cron: "schedule", timer: "schedule",
    cli: "cli", command: "cli", ui: "ui", screen: "ui", internal: "internal",
  };
  return aliases[String(value || "").toLowerCase()] || inferKind(signature, filePath);
}
function candidate({ name, kind, signature, filePath, symbol, area, evidence, confidence = "candidate", steps = 0, boundaries = 0,
  surfaceRef = null, evidenceRefs = null, surfaceConfidence = null, analysisReady = null }) {
  const value = {
    name,
    entry_ref: { kind, signature, filePath: filePath || null, symbol: symbol || null },
    area: area || "Unclassified",
    evidence: [evidence],
    confidence,
    reach: { steps: Number(steps || 0), boundaries: Number(boundaries || 0), churn: 0 },
  };
  if (surfaceRef !== null) value.surface_ref = surfaceRef;
  if (evidenceRefs !== null) value.evidence_refs = [...evidenceRefs];
  if (surfaceConfidence !== null) value.surface_confidence = surfaceConfidence;
  if (analysisReady !== null) value.analysis_ready = analysisReady;
  return value;
}
/** Index the UA knowledge graph's code nodes by lowercased symbol name.
 *
 * UA's domain graph names and describes every flow step but carries no file
 * for any of them; the knowledge graph carries `filePath` and `lineRange` per
 * function/class. This index is the join between the two. Returns an empty map
 * when no knowledge graph is available, leaving steps unlocated. */
function buildUaLocatorIndex(knowledgePath) {
  const index = new Map();
  if (!knowledgePath) return index;
  let doc;
  try {
    doc = readJson(knowledgePath);
  } catch {
    return index;
  }
  for (const node of doc.nodes || []) {
    if (!node || (node.type !== "function" && node.type !== "class")) continue;
    const name = String(node.name || "").trim();
    const filePath = node.filePath;
    if (!name || !filePath) continue;
    const lineRange = node.lineRange;
    const line = Array.isArray(lineRange) && lineRange.length ? lineRange[0] : null;
    const key = name.toLowerCase();
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({ symbol: name, filePath, line: typeof line === "number" ? line : null });
  }
  return index;
}

/** Turn a UA flow_step node into a step record, attaching a code locator when
 * — and only when — the join is unambiguous. A token matching two or more code
 * nodes resolves to neither: a wrong file:line is worse than a missing one,
 * because the audit treats locators as evidence. */
function resolveUaStep(step, order, locators) {
  const record = {
    order,
    name: String(step.name || "").trim() || `step ${order}`,
    nodeId: step.id,
  };
  if (step.summary) record.summary = String(step.summary);
  if (!locators.size) return record;
  const text = `${step.name || ""} ${step.summary || ""}`;
  const matches = [];
  const tokens = [...new Set(text.match(IDENTIFIER_RE) || [])];
  for (const token of tokens) {
    if (STEP_STOPWORDS.has(token.toLowerCase())) continue;
    const found = locators.get(token.toLowerCase());
    if (found && found.length === 1 && !matches.includes(found[0])) matches.push(found[0]);
  }
  if (matches.length === 1) {
    record.symbol = matches[0].symbol;
    record.filePath = matches[0].filePath;
    if (matches[0].line !== null) record.line = matches[0].line;
  }
  return record;
}

/** Every `flow_step` node reachable from a flow node, in execution order.
 *
 * UA emits steps as a chain — flow -> step:1 -> step:2 -> step:3 — so reading
 * only the edges whose source is the flow node finds exactly one step per flow
 * no matter how long the chain is. Some UA versions emit a star instead, so
 * walk breadth-first and accept either shape. Ordering is the step node's own
 * `order`, falling back to the edge's and then to discovery order — sorted
 * explicitly so the Python twin agrees. */
function flowStepChain(flowId, stepsBySource, byId) {
  const seen = new Set([flowId]);
  const queue = [flowId];
  const found = [];
  while (queue.length) {
    const current = queue.shift();
    const outgoing = (stepsBySource.get(current) || [])
      .slice()
      .sort((a, b) => (a[0] - b[0]) || String(a[1]).localeCompare(String(b[1])));
    for (const [edgeOrder, targetId] of outgoing) {
      if (seen.has(targetId)) continue; // cycle guard
      seen.add(targetId);
      const node = byId.get(targetId);
      if (!node || node.type !== "flow_step") continue;
      const rank = Number.isInteger(node.order) ? node.order : edgeOrder;
      found.push([rank, found.length, node]);
      queue.push(targetId);
    }
  }
  return found.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1])).map((item) => item[2]);
}

function harvestUaDomain(target, knowledgePath) {
  const doc = readJson(target);
  const nodes = doc.nodes || [];
  const edges = doc.edges || [];
  const byId = new Map(nodes.filter((node) => node && typeof node === "object").map((node) => [node.id, node]));
  const domainFor = new Map();
  const domainIdFor = new Map();
  const stepsBySource = new Map();
  for (const edge of edges) {
    if (!edge || typeof edge !== "object") continue;
    if (edge.type === "contains_flow") {
      const domain = byId.get(edge.source) || {};
      domainFor.set(edge.target, domain.name || "Unclassified");
      domainIdFor.set(edge.target, edge.source);
    } else if (edge.type === "flow_step") {
      if (!stepsBySource.has(edge.source)) stepsBySource.set(edge.source, []);
      stepsBySource.get(edge.source).push([Number.isInteger(edge.order) ? edge.order : 0, edge.target]);
    }
  }

  // One load for the whole harvest — the knowledge graph runs to megabytes, so
  // this must never move inside the per-flow loop.
  const locators = buildUaLocatorIndex(knowledgePath);

  const rows = [];
  for (const flow of nodes) {
    if (!flow || flow.type !== "flow") continue;
    const meta = flow.domainMeta || {};
    const chain = flowStepChain(flow.id, stepsBySource, byId);
    const signature = String(meta.entryPoint || flow.name || flow.id);
    const stepRecords = chain.map((step, index) => resolveUaStep(step, index + 1, locators));
    // flow_step nodes carry no filePath of their own; the locator join is the
    // only way a UA row gets a real file.
    const located = stepRecords.find((record) => record.filePath);
    const filePath = located ? located.filePath : null;
    const domainId = domainIdFor.get(flow.id);
    const crossings = edges
      .filter((edge) => edge && edge.type === "cross_domain" && (edge.source === domainId || edge.target === domainId))
      .map((edge) => ({ from: String(edge.source), to: String(edge.target), description: edge.description }));
    const evidence = { provider: "understand-anything", artifact: target, nodeId: flow.id };
    // UA already states the outcome in prose and names every step; keeping only
    // a count is what made downstream flow docs read thin.
    if (flow.summary) evidence.summary = String(flow.summary);
    if (flow.complexity) evidence.complexity = String(flow.complexity);
    if (stepRecords.length) evidence.steps = stepRecords;
    if (crossings.length) evidence.crossings = crossings;
    rows.push(candidate({
      name: String(flow.name || signature),
      kind: normalizeKind(meta.entryType, signature, filePath),
      signature,
      filePath,
      symbol: null,
      area: domainFor.get(flow.id),
      evidence,
      confidence: "confirmed",
      steps: stepRecords.length,
      boundaries: crossings.length,
    }));
  }
  return rows;
}
function harvestUaKnowledge(target) {
  const doc = readJson(target);
  const nodes = (doc.nodes || []).filter((node) => node && typeof node === "object");
  const areaById = new Map();
  for (const layer of doc.layers || []) {
    if (!layer || typeof layer !== "object") continue;
    const layerName = String(layer.name || "");
    if (!isEntryLayer(layerName)) continue;
    for (const nodeId of layer.nodeIds || []) areaById.set(nodeId, layerName);
  }
  const rows = [];
  const seen = new Set();
  for (const node of nodes) {
    const name = String(node.name || "");
    const filePath = node.filePath;
    const inEntryLayer = areaById.has(node.id);
    const pathSignal = Boolean(filePath && PATH_WORDS.test(String(filePath)));
    const isSurfaceClass = node.type === "class" && (inEntryLayer || pathSignal) && SURFACE_WORDS.test(name);
    const isEntryFunction = node.type === "function"
      && ((pathSignal && ENTRY_WORDS.test(name)) || (inEntryLayer && CORE_ENTRY_WORDS.test(name)));
    if (!(isSurfaceClass || isEntryFunction)) continue;
    const key = `${filePath}:${name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(candidate({
      name,
      kind: inferKind(name, filePath),
      signature: name,
      filePath,
      symbol: name,
      area: areaById.get(node.id),
      evidence: { provider: "understand-anything", artifact: target, nodeId: node.id },
    }));
  }
  return rows;
}
function harvestGitnexus(target) {
  const doc = readJson(target);
  const communities = new Map((doc.communities || [])
    .filter((item) => item && typeof item === "object")
    .map((item) => [String(item.id), item.heuristicLabel || item.name]));
  const grouped = new Map();
  for (const process of doc.processes || []) {
    if (!process || typeof process !== "object") continue;
    const entry = process.entryPointId || process.entry_point_id;
    if (!entry) continue;
    if (!grouped.has(String(entry))) grouped.set(String(entry), []);
    grouped.get(String(entry)).push(process);
  }
  const rows = [];
  for (const route of doc.routes || []) {
    if (!route || typeof route !== "object") continue;
    if ([...grouped.keys()].some((entryId) => gitnexusRouteMatches(route, entryId, splitSymbolId(entryId)[1]))) continue;
    const signature = String(route.path || route.route || route.name || route.id);
    rows.push(candidate({
      name: String(route.name || signature),
      kind: "http",
      signature,
      filePath: route.filePath,
      symbol: route.symbol,
      area: route.communityLabel,
      evidence: { provider: "gitnexus", artifact: target, nodeId: route.id },
      steps: 1,
    }));
  }
  for (const [entryId, processes] of grouped.entries()) {
    const [filePath, symbol] = splitSymbolId(entryId);
    const matchingRoutes = (doc.routes || []).filter((route) => route && typeof route === "object" && gitnexusRouteMatches(route, entryId, symbol));
    const terminals = [...new Set(processes.map((item) => item.terminalId || item.terminal_id).filter(Boolean).map(String))].sort();
    const communityIds = new Set(processes.flatMap((item) => item.communities || []).map((value) => String(value).replace(/^'|'$/g, "")));
    const labels = [...new Set([...communityIds].filter((value) => communities.get(value)).map((value) => String(communities.get(value))))].sort((a, b) => a.localeCompare(b));
    const cross = processes.some((item) => (item.processType || item.process_type) === "cross_community");
    const name = String(symbol || processes[0].heuristicLabel || entryId);
    const evidence = {
      provider: "gitnexus",
      artifact: target,
      nodeId: entryId,
      processIds: processes.map((item) => item.id).filter(Boolean).map(String).sort(),
      terminalIds: terminals,
    };
    if (matchingRoutes.length) evidence.routes = matchingRoutes.map((route) => ({ id: route.id, path: route.path || route.route }));
    // Each Process remains an independent ordered execution variant; shared
    // prefixes never become a fictional concatenated path.
    const variants = gitnexusProcessVariants(processes);
    if (variants.length) evidence.pathVariants = variants;
    const stepCount = Math.max(0, ...variants.map((item) => item.steps.length))
      || Math.max(...processes.map((item) => Number(item.stepCount || item.steps || 0)));
    rows.push(candidate({
      name: matchingRoutes.length ? String(matchingRoutes[0].name || matchingRoutes[0].path || matchingRoutes[0].route) : name,
      kind: matchingRoutes.length ? "http" : inferKind(name, filePath),
      signature: matchingRoutes.length ? String(matchingRoutes[0].path || matchingRoutes[0].route) : entryId,
      filePath,
      symbol,
      area: labels.join(", ") || processes[0].communityLabel,
      evidence,
      steps: stepCount,
      boundaries: Math.max(communityIds.size - 1, cross ? 1 : 0),
    }));
  }
  return rows;
}

function gitnexusRouteMatches(route, entryId, symbol) {
  const values = new Set([route.id, route.symbol, route.name, route.path, route.route].map((value) => String(value || "")));
  return values.has(String(entryId)) || Boolean(symbol && values.has(String(symbol)));
}

/** Preserve each native Process as its own ordered path variant. */
function gitnexusProcessVariants(processes) {
  const variants = [];
  for (const process of processes) {
    if (!Array.isArray(process.steps)) continue;
    const ordered = [];
    const sorted = process.steps
      .filter((item) => item && typeof item === "object")
      .slice()
      .sort((a, b) => (Number.isInteger(a.order) ? a.order : 0) - (Number.isInteger(b.order) ? b.order : 0));
    for (const step of sorted) {
      const nodeId = step.nodeId || step.node_id;
      const record = { order: ordered.length + 1, nodeId };
      for (const [sourceKey, targetKey] of [
        ["filePath", "filePath"], ["file_path", "filePath"],
        ["symbol", "symbol"], ["name", "name"], ["line", "line"],
      ]) {
        if (step[sourceKey] !== undefined && step[sourceKey] !== null && !(targetKey in record)) {
          record[targetKey] = step[sourceKey];
        }
      }
      ordered.push(record);
    }
    variants.push({
      processId: String(process.id || ""), steps: ordered,
      terminalId: process.terminalId || process.terminal_id || null,
      type: process.processType || process.process_type || "native-process",
      communities: [...(process.communities || [])],
    });
  }
  return variants;
}
function uniqueArea(...areas) {
  const labels = [];
  const seen = new Set();
  for (const area of areas) {
    if (!area || area === "Unclassified") continue;
    for (const part of String(area).split(",")) {
      const label = part.trim();
      const key = label.toLowerCase();
      if (label && !seen.has(key)) {
        seen.add(key);
        labels.push(label);
      }
    }
  }
  return labels.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join(", ") || "Unclassified";
}
function rowKey(row) {
  const entry = row.entry_ref;
  if (entry.filePath && entry.symbol) return `${entry.filePath}::${entry.symbol}`.toLowerCase();
  return `${entry.kind}::${entry.signature}`.toLowerCase();
}
function nearKey(row) {
  const entry = row.entry_ref;
  const filePath = String(entry.filePath || "").replace(/\\/g, "/").toLowerCase().trim();
  const nameSlug = slugify(row.name);
  if (filePath && nameSlug) return `path+name::${filePath}::${nameSlug}`;
  const signature = String(entry.signature || "").toLowerCase().trim();
  if (signature) return `sig::${signature}`;
  return `exact::${rowKey(row)}`;
}
function foldRow(current, row) {
  for (const item of row.evidence) {
    if (!current.evidence.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) current.evidence.push(item);
  }
  if (row.confidence === "confirmed") {
    current.confidence = "confirmed";
    current.name = row.name;
    current.entry_ref = row.entry_ref;
  }
  current.reach.steps = Math.max(current.reach.steps, row.reach.steps);
  current.reach.boundaries = Math.max(current.reach.boundaries, row.reach.boundaries);
  current.reach.churn = Math.max(current.reach.churn || 0, row.reach.churn || 0);
  current.area = uniqueArea(current.area, row.area);
  if (row.surface_ref && !current.surface_ref) current.surface_ref = row.surface_ref;
  if (row.evidence_refs) current.evidence_refs = [...new Set([...(current.evidence_refs || []), ...row.evidence_refs])].sort();
  if (row.surface_confidence === "confirmed") current.surface_confidence = "confirmed";
  if (row.analysis_ready === false) current.analysis_ready = false;
  if (row.summary && !current.summary) {
    current.summary = row.summary;
    current.written_at = row.written_at;
  }
}
function mergeRows(rows) {
  const merged = new Map();
  for (const row of rows) {
    const key = rowKey(row);
    if (!merged.has(key)) {
      merged.set(key, row);
      continue;
    }
    foldRow(merged.get(key), row);
  }
  const near = new Map();
  for (const row of merged.values()) {
    const key = nearKey(row);
    if (!near.has(key)) {
      near.set(key, row);
      continue;
    }
    foldRow(near.get(key), row);
  }
  return [...near.values()];
}
function writeCommunitiesSummary(repo, exportPath) {
  const doc = readJson(exportPath);
  const byLabel = new Map();
  for (const item of doc.communities || []) {
    if (!item || typeof item !== "object") continue;
    const communityId = String(item.id || "").trim();
    if (!communityId) continue;
    const label = String(item.heuristicLabel || item.name || communityId);
    if (!byLabel.has(label)) byLabel.set(label, []);
    byLabel.get(label).push(communityId);
  }
  ensureTmpDirGitignored(repo);
  const tmp = path.join(path.resolve(repo), TMP_REL);
  const lines = [
    "# Communities (deduplicated by label)", "",
    "Community IDs remain distinct for reach/boundary math; labels are",
    "collapsed here so agent flow analysis is not flooded by duplicates.", "",
    "| Label | Count | Community IDs |",
    "| --- | --- | --- |",
  ];
  const payload = [];
  for (const label of [...byLabel.keys()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
    const ids = byLabel.get(label).slice().sort();
    payload.push({ label, count: ids.length, ids });
    let shown = ids.slice(0, 12).join(", ");
    if (ids.length > 12) shown += `, … (+${ids.length - 12})`;
    lines.push(`| ${label.replace(/\|/g, "\\|")} | ${ids.length} | ${shown} |`);
  }
  lines.push("", `_Source: \`${exportPath}\`_`, "");
  const markdownPath = path.join(tmp, "communities.md");
  const jsonPath = path.join(tmp, "communities.json");
  fs.writeFileSync(markdownPath, lines.join("\n"));
  fs.writeFileSync(jsonPath, JSON.stringify({ version: "1.0", labels: payload }, null, 2) + "\n");
  return markdownPath;
}
function score(row) {
  const kindScores = { http: 400, queue: 350, schedule: 300, cli: 280, ui: 250, internal: 80 };
  return (kindScores[row.entry_ref.kind] || 0)
    + (row.confidence === "confirmed" ? 600 : 0)
    + (SURFACE_WORDS.test(row.name) ? 150 : 0)
    + Math.min(row.reach.boundaries, 5) * 80
    + Math.min(row.reach.steps, 20) * 5
    + Math.min(row.reach.churn || 0, 20) * 2
    + Math.min(row.evidence.length, 3) * 20
    + (row.analysis_ready ? 100 : 0);
}
function addChurn(repo, rows) {
  const result = spawnSync("git", ["-C", repo, "log", "-n", "200", "--name-only", "--pretty=format:"], { encoding: "utf8" });
  if (result.error || result.status !== 0) return;
  const counts = new Map();
  for (const line of result.stdout.split(/\r?\n/)) {
    const relative = line.trim().replace(/\\/g, "/");
    if (relative) counts.set(relative, (counts.get(relative) || 0) + 1);
  }
  for (const row of rows) {
    const filePath = row.entry_ref.filePath;
    row.reach.churn = filePath ? (counts.get(String(filePath).replace(/\\/g, "/")) || 0) : 0;
  }
}
function defaultDocPath(slug, family = null) {
  if (family) return `docs/flows/${family}/${slug}.md`;
  return `docs/flows/${slug}.md`;
}
function applyOrgDefaults(row) {
  const priority = row.priority || rowPriority(row) || "deferred";
  if (!("display_name" in row) || !row.display_name) {
    row.display_name = row.name || row.slug || "unnamed";
  }
  if (!("family" in row)) row.family = null;
  if (!("composed_into" in row)) row.composed_into = null;
  if (!("parent_flow" in row)) row.parent_flow = null;
  if (!("analysis_state" in row)) {
    row.analysis_state = row.status === "documented" || Boolean(row.written)
      ? "ready" : "not-analyzed";
  }
  if (!["standalone", "member", "index_only"].includes(row.doc_role)) {
    row.doc_role = priority === "main" ? "standalone" : "index_only";
  }
  if (row.doc_role === "member" || row.doc_role === "index_only") {
    row.doc_path = null;
  } else if (!row.doc_path) {
    row.doc_path = defaultDocPath(row.slug, row.family);
  }
}
function finalize(rows, mainLimit, repo = null) {
  rows = mergeRows(rows);
  if (repo) addChurn(repo, rows);
  for (const row of rows) row.rank = score(row);
  rows.sort((a, b) => b.rank - a.rank || a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || rowKey(a).localeCompare(rowKey(b)));
  // Coverage comes before score: reserve one main candidate for each strong
  // runtime surface, then spend the remaining budget in deterministic rank
  // order. This keeps a large HTTP surface from hiding jobs/CLI/UI roots.
  let selected = new Set();
  const surfaces = [...new Set(rows
    .filter((row) => row.surface_ref && row.surface_confidence === "confirmed")
    .map((row) => String(row.surface_ref)))].sort();
  for (const surface of surfaces) {
    const index = rows.findIndex((row) => row.surface_ref === surface);
    if (index >= 0) selected.add(index);
  }
  if (selected.size > Math.max(mainLimit, 0)) {
    selected = new Set([...selected].sort((left, right) => {
      const a = rows[left]; const b = rows[right];
      return (b.rank - a.rank)
        || String(a.surface_ref).localeCompare(String(b.surface_ref))
        || (a.evidence_refs || []).join(",").localeCompare((b.evidence_refs || []).join(","))
        || rowKey(a).localeCompare(rowKey(b));
    }).slice(0, Math.max(mainLimit, 0)));
  }
  for (let index = 0; index < rows.length && selected.size < Math.max(mainLimit, 0); index++) selected.add(index);
  const used = new Map();
  rows.forEach((row, index) => {
    const base = baseSlugFor(row);
    used.set(base, (used.get(base) || 0) + 1);
    const slug = used.get(base) === 1 ? base : `${base}-${used.get(base)}`;
    row.slug = slug;
    row.id = `flow-${slug}`;
    const priority = selected.has(index) ? "main" : "deferred";
    row.priority = priority;
    row.status = priority;
    row.display_name = row.name || slug;
    row.family = null;
    row.composed_into = null;
    row.doc_role = priority === "main" ? "standalone" : "index_only";
    row.doc_path = priority === "main" ? defaultDocPath(slug) : null;
  });
  return rows;
}
function loadExistingIndex(repo) {
  const target = path.join(repo, INDEX_REL);
  if (!fs.existsSync(target)) return null;
  try {
    return readJson(target);
  } catch {
    return null;
  }
}
function priorByKey(existing) {
  if (!existing) return new Map();
  return new Map((existing.flows || []).filter((row) => row && typeof row === "object").map((row) => [rowKey(row), row]));
}
function applyReviseStatuses(rows, prior) {
  const orgKeys = [
    "display_name", "family", "doc_role", "composed_into", "doc_path",
    "parent_flow", "analysis_state",
  ];
  const carryKeys = ["summary", "written_at"];
  for (const row of rows) {
    const previous = prior.get(rowKey(row));
    if (!previous) {
      row.status = "placeholder";
      applyOrgDefaults(row);
      continue;
    }
    const priorStatus = previous.status;
    if (priorStatus === "documented" || priorStatus === "skipped") {
      row.status = priorStatus;
      if (previous.slug) {
        row.slug = previous.slug;
        row.id = previous.id || `flow-${previous.slug}`;
      }
      if (previous.priority === "main" || previous.priority === "deferred") row.priority = previous.priority;
    } else {
      row.status = "placeholder";
      if (previous.slug && ["placeholder", "main", "deferred"].includes(previous.status)) {
        row.slug = previous.slug;
        row.id = previous.id || `flow-${previous.slug}`;
      }
    }
    for (const key of orgKeys) {
      if (key in previous && previous[key] != null) {
        row[key] = previous[key];
      } else if (key in previous && ["family", "composed_into", "doc_path", "parent_flow"].includes(key)) {
        row[key] = previous[key];
      }
    }
    for (const key of carryKeys) {
      if (key in previous && previous[key] != null) row[key] = previous[key];
    }
    applyOrgDefaults(row);
    if (row.doc_role === "member" || row.doc_role === "index_only") {
      row.doc_path = null;
    } else if (row.priority === "main" && !row.doc_path) {
      row.doc_path = defaultDocPath(row.slug, row.family);
    }
  }
  return rows;
}
function rowPriority(row) {
  if (row.priority === "main" || row.priority === "deferred") return row.priority;
  if (row.status === "main" || row.status === "deferred") return row.status;
  return null;
}
function summaryFor(rows) {
  return {
    total: rows.length,
    main: rows.filter((row) => rowPriority(row) === "main").length,
    deferred: rows.filter((row) => rowPriority(row) === "deferred").length,
    placeholder: rows.filter((row) => row.status === "placeholder").length,
    documented: rows.filter((row) => row.status === "documented").length,
    written: rows.filter((row) => row.status === "documented" && Boolean(row.summary)).length,
    skipped: rows.filter((row) => row.status === "skipped").length,
    confirmed: rows.filter((row) => row.confidence === "confirmed").length,
  };
}
function writeIndex(repo, rows, sources) {
  for (const row of rows) applyOrgDefaults(row);
  const providers = [...new Set(rows.flatMap((row) => row.evidence.map((item) => item.provider)))].sort();
  const value = {
    version: INDEX_VERSION,
    generated_at: nowIso(),
    project: path.basename(path.resolve(repo)),
    sources,
    providers,
    summary: summaryFor(rows),
    flows: rows,
  };
  const target = path.join(repo, INDEX_REL);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(value, null, 2) + "\n");
  return target;
}
function resolveDocPath(row) {
  if (row.doc_path) return String(row.doc_path).replace(/\\/g, "/");
  if (row.doc_role === "member" || row.doc_role === "index_only") return null;
  if (row.priority === "main" || row.status === "documented") {
    return defaultDocPath(row.slug, row.family);
  }
  return null;
}
// Stamp the folder sidecar and return the frontmatter-free document text.
function renderDoc(repo, docPath, provenance, title, body) {
  const entry = { id: provenance.doc_id, title, provenance };
  store.writeEntry(repo, docPath, entry);
  return body;
}

function stubBody(row, repo) {
  const name = row.display_name || row.name;
  const docPath = resolveDocPath(row) || defaultDocPath(row.slug, row.family);
  const entry = row.entry_ref;
  const signature = entry.signature || name;
  const provenance = pf.scaffoldProvenance(row.id, docPath, {
    tier: "diligence",
    target_depth: "deep-dive",
    provider: "unknown",
    flow: "derived",
    generated_at: nowIso(),
  });
  const body = [
    `# ${name}`, "",
    "_Last reviewed: {{YYYY-MM-DD}}_", "",
    `Placeholder flow candidate for \`${signature}\`.`, "",
    "Status: `placeholder` — awaiting full flow documentation.", "",
    `- Area: ${row.area || "Unclassified"}`,
    `- Family: ${row.family || "—"}`,
    `- Trigger kind: ${entry.kind}`,
    `- Entry: \`${signature}\``, "",
    "{{Write this document from the evidence required by its catalog entry.}}", "",
  ].join("\n");
  return renderDoc(repo, docPath, provenance, String(name), body);
}
function isScaffoldOrPlaceholder(text) {
  return text.includes("{{") || text.includes("TODO(") || text.includes("Status: `placeholder`") || text.includes("<DOC_ID>");
}
function shouldStub(row) {
  if (row.status !== "placeholder") return false;
  if (row.priority !== "main") return false;
  if (row.doc_role === "member" || row.doc_role === "index_only") return false;
  return true;
}
function ensureStubs(repo, rows) {
  const created = [];
  for (const row of rows) {
    if (!shouldStub(row)) continue;
    const rel = resolveDocPath(row) || defaultDocPath(row.slug, row.family);
    row.doc_path = rel;
    const target = path.join(repo, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (fs.existsSync(target)) {
      const existing = fs.readFileSync(target, "utf8");
      if (!isScaffoldOrPlaceholder(existing)) continue;
    }
    fs.writeFileSync(target, stubBody(row, repo));
    created.push({
      id: row.id,
      slug: row.slug,
      path: rel,
      priority: row.priority || "deferred",
      name: row.display_name || row.name,
    });
  }
  return created;
}
function walkMarkdownFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkMarkdownFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".md")) results.push(full);
  }
  return results;
}
function pruneOrphanStubs(repo, rows) {
  const keep = new Set();
  for (const row of rows) {
    if (row.doc_role === "member" || row.doc_role === "index_only") continue;
    if (row.status === "documented" || (row.priority === "main" && row.doc_role === "standalone")) {
      const rel = resolveDocPath(row);
      if (rel) keep.add(rel.replace(/\\/g, "/"));
    }
  }
  const flowsDir = path.join(repo, "docs", "flows");
  if (!fs.existsSync(flowsDir) || !fs.statSync(flowsDir).isDirectory()) return [];
  const removed = [];
  const repoResolved = path.resolve(repo);
  for (const full of walkMarkdownFiles(flowsDir)) {
    const rel = path.relative(repoResolved, full).split(path.sep).join("/");
    if (path.basename(full) === "README.md") continue;
    if (keep.has(rel)) continue;
    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    if (!isScaffoldOrPlaceholder(text)) continue;
    fs.unlinkSync(full);
    removed.push(rel);
    const parent = path.dirname(full);
    if (path.resolve(parent) !== path.resolve(flowsDir) && fs.existsSync(parent) && fs.statSync(parent).isDirectory()) {
      if (fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
    }
  }
  return removed;
}
function flowDocExists(repo, rowOrSlug) {
  if (!repo) return false;
  if (rowOrSlug && typeof rowOrSlug === "object") {
    const rel = resolveDocPath(rowOrSlug);
    if (!rel) return false;
    return fs.existsSync(path.join(repo, rel));
  }
  return fs.existsSync(path.join(repo, "docs", "flows", `${rowOrSlug}.md`));
}
function linkForRow(row) {
  const name = String(row.display_name || row.name).replace(/\|/g, "\\|");
  const rel = resolveDocPath(row);
  if (!rel) return name;
  let link = rel;
  if (link.startsWith("docs/flows/")) link = "./" + link.slice("docs/flows/".length);
  else link = "./" + path.basename(link);
  return `[${name}](${link})`;
}
function markdown(index, tier = "spine", repo = null) {
  const generated = index.generated_at;
  const provider = (index.providers || []).join(", ") || "unknown";
  const provenance = pf.scaffoldProvenance("flows_index", "docs/flows/README.md", {
    tier,
    target_depth: "orientation",
    provider,
    flow: "none",
    generated_at: generated,
  });
  const sections = [];
  if (repo) {
    const flowFile = path.join(repo, ".docforge", "flow-index.json");
    if (fs.existsSync(flowFile) && fs.statSync(flowFile).isFile()) {
      const content = fs.readFileSync(flowFile);
      const blob = crypto.createHash("sha1")
        .update(Buffer.from(`blob ${content.length}\0`))
        .update(content)
        .digest("hex");
      sections.push({
        id: "flow-index",
        sources: [{ path: ".docforge/flow-index.json", git_blob: blob, role: "manifest" }],
        unresolved: [],
      });
    }
  }
  provenance.sections = sections;
  const lines = [
    "# Flows", "",
    "This index lists every evidence-backed flow candidate and routes readers",
    "to the deep-dive flow documents. **Main** priority **standalone** rows get",
    "deep-dive documentation; **member** rows are composed into a parent;",
    "**index_only** / deferred rows stay discoverable without stub files.",
    "",
    "## How to read this index", "",
    "Pick a flow by trigger or entry point. **main** rows are the current",
    "operating paths and own deep-dive documents; **deferred** rows are",
    "evidenced but not yet documented; **placeholder** rows are candidates",
    "awaiting confirmation; **documented** rows point at their flow document;",
      "**skipped** rows were examined and set aside. `Confidence` states how much",
      "evidence backs the candidate; `Reach` is steps / boundaries / changes.",
      "A documented row links its flow document and adds one line on what it does.",
      "",
  ];
  const flows = (index.flows || []).filter((row) => row && typeof row === "object");
  const families = new Map();
  const ungrouped = [];
  for (const row of flows) {
    if (row.family) {
      const key = String(row.family);
      if (!families.has(key)) families.set(key, []);
      families.get(key).push(row);
    } else {
      ungrouped.push(row);
    }
  }
  function appendTable(rows) {
    lines.push("| Status | Role | Flow | Trigger | Entry point | Area | Confidence | Reach |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const row of rows) {
      const entry = row.entry_ref;
      let name = row.display_name || row.name;
      if ((row.status === "documented" || row.status === "placeholder") && flowDocExists(repo, row)) {
        name = linkForRow(row);
      } else if (row.status === "documented") {
        name = linkForRow(row);
      } else {
        name = String(name).replace(/\|/g, "\\|");
      }
      if (row.status === "documented" && row.summary) {
        name = `${name} — ${summaryLine(row.summary)}`;
      }
      if (row.doc_role === "member" && row.composed_into) {
        name = `${name} → \`${row.composed_into}\``;
      }
      const signature = String(entry.signature || "").replace(/\|/g, "\\|");
      const area = String(row.area || "").replace(/\|/g, "\\|");
      const reach = `${row.reach.steps} steps / ${row.reach.boundaries} boundaries / ${row.reach.churn || 0} changes`;
      lines.push(
        `| ${row.status} | ${row.doc_role || "—"} | ${name} | ${entry.kind} | `
        + `\`${signature}\` | ${area} | ${row.confidence} | ${reach} |`,
      );
    }
    lines.push("");
  }
  for (const family of [...families.keys()].sort()) {
    lines.push(`## ${family}`, "");
    appendTable(families.get(family));
  }
  if (ungrouped.length) {
    if (families.size) lines.push("## Ungrouped", "");
    appendTable(ungrouped);
  }
  lines.push(`_Generated ${generated}; source of truth: \`.docforge/flow-index.json\`._`, "");
  const body = lines.join("\n");
  return renderDoc(repo, "docs/flows/README.md", provenance, "Flows", body);
}
// The first sentence of a written flow summary, on one line. The index is a
// router: a documented row carries its link, its title, and one line -- never
// a paragraph that restates what the flow document owns.
function summaryLine(text) {
  const flat = String(text).split(/\s+/).filter(Boolean).join(" ");
  const match = /^(.+?[.!?])(?:\s|$)/.exec(flat);
  return (match ? match[1] : flat).replace(/\|/g, "\\|");
}
function findGitnexusInterchange(repo) {
  // The deterministic GitNexus interchange, materialized from the GitNexus MCP
  // or the offline lbug reader — discovered automatically, never passed as a
  // flag.
  const target = path.join(repo, GITNEXUS_FLOWS_REL);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
  return target;
}

function findFlowEvidence(repo) {
  const target = path.join(repo, FLOW_EVIDENCE_REL);
  return fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
}

function refreshPreflight(repo, lockedProvider = null) {
  const provider = ["codegraph", "gitnexus"].includes(lockedProvider) ? lockedProvider
    : (findGitnexusInterchange(repo) ? "gitnexus"
      : (fs.existsSync(path.join(repo, ".codegraph", "codegraph.db")) ? "codegraph" : null));
  const source = provider === "gitnexus" ? findGitnexusInterchange(repo)
    : (provider === "codegraph" ? path.join(repo, ".codegraph", "codegraph.db") : null);
  if (!provider || !source || !fs.existsSync(source)) return { refreshed: false, error: null };
  const script = path.join(__dirname, "..", "..", "cli", "python", "flow_preflight.py");
  const result = spawnSync("python3", [script, "prepare", "--repo", repo], { encoding: "utf8" });
  if (result.error || result.status !== 0) {
    return { refreshed: false, error: (result.stderr || (result.error && result.error.message) || "preflight command failed").trim() };
  }
  return { refreshed: true, error: null };
}

/** Reduce the persistent topology ledger to a document-catalog candidate.
 * Required evidence gaps keep the row selectable but explicitly unready. */
function harvestFlowEvidence(repo, provider) {
  const target = findFlowEvidence(repo);
  if (!target) return [[], []];
  let ledger;
  try { ledger = readJson(target); } catch { return [[], []]; }
  if (ledger.schemaVersion !== "1.0" || !ledger.provider || ledger.provider.id !== provider) return [[], []];
  const source = provider === "gitnexus" ? findGitnexusInterchange(repo)
    : (provider === "codegraph" ? path.join(repo, ".codegraph", "codegraph.db") : null);
  if (!source || !fs.existsSync(source)) return [[], []];
  const raw = fs.readFileSync(source);
  const fingerprint = {
    path: provider === "gitnexus" ? ".docforge/tmp/gitnexus-flows.json" : ".codegraph/codegraph.db",
    sha256: crypto.createHash("sha256").update(raw).digest("hex"), bytes: raw.length,
  };
  if (JSON.stringify(ledger.provider.fingerprint || null) !== JSON.stringify(fingerprint)) return [[], []];
  const surfaces = new Map((ledger.runtime_surfaces || []).filter((item) => item && typeof item === "object").map((item) => [item.id, item]));
  const variants = (ledger.path_variants || []).filter((item) => item && typeof item === "object");
  const nodes = new Map((ledger.topology_nodes || []).filter((item) => item && typeof item === "object").map((item) => [item.id, item]));
  const terminals = new Map((ledger.terminals || []).filter((item) => item && typeof item === "object").map((item) => [item.id, item]));
  const gaps = (ledger.evidence_gaps || []).filter((item) => item && typeof item === "object");
  const rows = [];
  for (const entry of (ledger.entry_points || [])) {
    if (!entry || typeof entry !== "object") continue;
    const trigger = entry.trigger && typeof entry.trigger === "object" ? entry.trigger : {};
    const loc = entry.locator && typeof entry.locator === "object" ? entry.locator : {};
    const entryVariants = variants.filter((item) => item.entry_ref === entry.id);
    const required = gaps.filter((item) => item.entry_ref === entry.id && item.required);
    const surface = surfaces.get(entry.surface_ref) || {};
    const roots = new Set(entry.graph_root_refs || []);
    const summaries = entryVariants.slice().sort((a, b) => String(a.process_id || "").localeCompare(String(b.process_id || "")) || String(a.id).localeCompare(String(b.id))).map((variant) => {
      const terminalNode = (terminals.get(variant.terminal_ref) || {}).node_ref;
      const steps = [];
      for (const nodeRef of variant.ordered_nodes || []) {
        if (roots.has(nodeRef) || nodeRef === terminalNode) continue;
        const loc = (nodes.get(nodeRef) || {}).locator || {};
        const step = { order: steps.length + 1, nodeId: loc.node_id, symbol: loc.symbol, filePath: loc.file_path };
        if (loc.line !== undefined && loc.line !== null) step.line = loc.line;
        for (const key of Object.keys(step)) if (step[key] === undefined || step[key] === null) delete step[key];
        steps.push(step);
      }
      return { id: variant.id, processId: variant.process_id, terminalId: terminalNode, type: variant.type, communities: variant.communities || [], steps };
    });
    const evidence = {
      provider, artifact: FLOW_EVIDENCE_REL, nodeId: loc.node_id || entry.id,
      topology: { pathVariants: entryVariants.map((item) => item.id), terminals: entryVariants.map((item) => item.terminal_ref), gaps: required.map((item) => item.id) },
    };
    if (summaries.length) {
      evidence.pathVariants = summaries;
      evidence.steps = summaries.slice().sort((a, b) => (b.steps.length - a.steps.length) || String(a.id).localeCompare(String(b.id)))[0].steps;
    }
    rows.push(candidate({
      name: String(entry.name || trigger.signature || entry.id),
      kind: normalizeKind(String(trigger.subtype || "internal"), String(trigger.signature || entry.name || ""), loc.file_path),
      signature: String(trigger.signature || entry.name || entry.id),
      filePath: loc.file_path, symbol: loc.symbol, area: moduleFromPath(loc.file_path),
      evidence,
      confidence: surface.confidence === "confirmed" ? "confirmed" : "candidate",
      steps: Math.max(0, ...entryVariants.map((item) => Number(item.step_count || 0) || Math.max(0, (item.ordered_nodes || []).length - 1))),
      boundaries: 0, surfaceRef: entry.surface_ref, evidenceRefs: entry.evidence_refs || [],
      surfaceConfidence: surface.confidence, analysisReady: Boolean(entry.analysis_ready) && !required.length,
    }));
  }
  return [rows, [provider === "codegraph" ? ".codegraph/codegraph.db" : GITNEXUS_FLOWS_REL]];
}

function relativeOrString(target, repo) {
  const relative = path.relative(path.resolve(repo), String(target));
  return relative.startsWith("..") ? String(target) : relative;
}

/** Remediation lines for a source that advertises `flow_graph`, has its index
 * built, and still contributed nothing to this harvest.
 *
 * Harvest globs for artifacts on disk and never asks the registry what is
 * ready, so a fully indexed GitNexus whose interchange was never produced used
 * to be skipped in silence — the run then fell through to derived candidates
 * without ever saying a native flow source went unread. */
function unreadFlowSources(repo, harvested) {
  let resolveAllReady;
  let readGraphLock;
  try {
    ({ resolveAllReady, readGraphLock } = require("../../graph/js/graph_source_registry.js"));
  } catch {
    return []; // registry is optional for the flows runtime
  }
  const lock = readGraphLock(repo);
  const lockedProvider = lock ? String(lock.provider) : null;
  const lines = [];
  const interchangeRel = GITNEXUS_FLOWS_REL.split(path.sep).join("/");
  for (const [source, target] of resolveAllReady(repo, "flow_graph")) {
    const name = source.name;
    // Only the locked provider's unread flows are the user's problem. Telling a
    // codegraph-locked session to produce a GitNexus interchange reads like a
    // required step for a provider they declined.
    if (lockedProvider !== null && name !== lockedProvider) continue;
    if (harvested.some((entry) => entry.includes(name) || String(target).includes(entry))) continue;
    const display = source.display || name;
    if (name === "gitnexus") {
      lines.push(
        `${display} is indexed at ${relativeOrString(target, repo)} and advertises native flows, but ${interchangeRel} does not exist — its processes were not read.`,
        "  Produce the interchange, then re-run harvest:",
        "    python3 runtime/cli/python/graph_source_gitnexus_reader.py --repo <repo> --interchange",
        "    node runtime/cli/js/graph_source_gitnexus_reader.js --repo <repo> --interchange",
        "  Or emit the same shape from the gitnexus MCP (see references/graph/graph-source-gitnexus.md).",
      );
    } else {
      lines.push(`${display} advertises native flows at ${relativeOrString(target, repo)} but contributed no candidates.`);
    }
  }
  return lines;
}
/** Structural candidates from a CodeGraph index: one row per ranked entry
 * point, carrying its longest ordered call chain as evidence.
 *
 * Bounded to twice the main budget — this seeds the selection gate, it does
 * not enumerate 1300 entry points into the index. */
function harvestCodegraph(repo, mainLimit) {
  let entryPoints;
  let orderedPaths;
  try {
    ({ entryPoints, orderedPaths } = require("../../graph/js/graph_source_codegraph_reader.js"));
  } catch {
    return [];
  }
  const seeds = entryPoints(repo, Math.max(mainLimit || 0, 1) * 2);
  const rows = [];
  for (const seed of seeds) {
    const chains = orderedPaths(repo, seed.id);
    const longest = chains.length ? chains[0] : [];
    const steps = longest.map((hop) => ({
      order: hop.order,
      nodeId: hop.nodeId,
      symbol: hop.symbol,
      filePath: hop.file,
      line: hop.line,
    }));
    const evidence = { provider: "codegraph", artifact: ".codegraph/codegraph.db", nodeId: seed.id };
    if (steps.length) evidence.steps = steps;
    if (chains.length > 1) evidence.branchCount = chains.length;
    rows.push(candidate({
      name: String(seed.name || seed.id),
      kind: normalizeKind(seed.kind === "route" ? "http" : null, String(seed.name || ""), seed.path),
      signature: String(seed.name || seed.id),
      filePath: seed.path,
      symbol: seed.name,
      area: moduleFromPath(seed.path),
      evidence,
      steps: steps.length,
      boundaries: stepBoundaries(steps.map((step) => ({ path: step.filePath }))),
    }));
  }
  return rows;
}

/** UA rows from whichever of the two graphs exist, with their source paths. */
function harvestUnderstandAnything(repo) {
  const rows = [];
  const sources = [];
  const domain = findUa(repo, "domain-graph.json");
  const knowledge = findUa(repo, "knowledge-graph.json");
  if (domain) {
    // The knowledge graph is passed in so domain steps can resolve to a real
    // file:line — the domain graph alone carries no locators.
    rows.push(...harvestUaDomain(domain, knowledge));
    sources.push(path.relative(repo, domain).split(path.sep).join("/"));
  }
  if (knowledge) {
    rows.push(...harvestUaKnowledge(knowledge));
    sources.push(path.relative(repo, knowledge).split(path.sep).join("/"));
  }
  return [rows, sources];
}

/** GitNexus rows from the auto-discovered interchange, if it was produced. */
function harvestGitnexusProvider(repo) {
  const [ledgerRows, ledgerSources] = harvestFlowEvidence(repo, "gitnexus");
  if (ledgerRows.length) return [ledgerRows, ledgerSources];
  const interchange = findGitnexusInterchange(repo);
  if (!interchange) return [[], []];
  return [harvestGitnexus(interchange), [path.relative(repo, interchange).split(path.sep).join("/")]];
}

/** CodeGraph rows: structural (entry + ordered call chain), not business flows —
 * `import --analysis` still layers the semantics on top. */
function harvestCodegraphProvider(repo, mainLimit) {
  const [ledgerRows, ledgerSources] = harvestFlowEvidence(repo, "codegraph");
  if (ledgerRows.length) return [ledgerRows, ledgerSources];
  const rows = harvestCodegraph(repo, mainLimit);
  return [rows, rows.length ? [".codegraph/codegraph.db"] : []];
}

// Provider id -> harvester, so the locked provider can be dispatched by name and
// a fourth source slots in exactly as graph_source_registry already promises.
const HARVESTERS = {
  "understand-anything": (repo) => harvestUnderstandAnything(repo),
  gitnexus: (repo) => harvestGitnexusProvider(repo),
  codegraph: (repo, mainLimit) => harvestCodegraphProvider(repo, mainLimit),
};

// Fallback order when no provider is locked — native flow evidence first, then
// CodeGraph's structural rows as a last resort.
const HARVEST_FALLBACK_ORDER = ["understand-anything", "gitnexus", "codegraph"];

/* Harvest flow candidates from the session's locked provider.
 *
 * The provider the user chose at intake is locked into manifest["graph"] and is
 * authoritative here (references/graph/graph-sources.md "Session persistence").
 * Harvesting whatever artifact happened to be on disk is what made a repo with
 * both `.ua/` and `.codegraph/` ignore a `codegraph` lock entirely — CodeGraph
 * sat behind an `if (!rows.length)` guard and was never reached.
 *
 * Without a lock (a harvest before `init`) the original fallback order stands:
 * native flow evidence first, CodeGraph's structural rows last.
 *
 * Returns [rows, sources, gitnexusInterchange, notes]. `sources` stays real
 * artifact paths only — it is persisted into the index — so a provider
 * substitution is reported through `notes` instead. */
function collectCandidates(args) {
  let readGraphLock;
  try {
    ({ readGraphLock } = require("../../graph/js/graph_source_registry.js"));
  } catch {
    readGraphLock = () => null; // registry is optional for the flows runtime
  }
  const lock = readGraphLock(args.repo);
  const lockedProvider = lock ? String(lock.provider) : null;

  let rows = [];
  let sources = [];
  const notes = [];
  const preflight = refreshPreflight(args.repo, lockedProvider);
  if (preflight.refreshed) notes.push("refreshed surface-aware flow preflight evidence before candidate selection");
  else if (preflight.error) notes.push(`surface-aware preflight could not be refreshed; using compatibility reader: ${preflight.error}`);
  if (lockedProvider && HARVESTERS[lockedProvider]) {
    [rows, sources] = HARVESTERS[lockedProvider](args.repo, args.main_limit);
    if (!rows.length) {
      // The locked provider yielded nothing. Falling back beats failing, but it
      // is a substitution the user must be told about.
      for (const name of HARVEST_FALLBACK_ORDER) {
        if (name === lockedProvider) continue;
        const [extraRows, extraSources] = HARVESTERS[name](args.repo, args.main_limit);
        if (extraRows.length) {
          rows = extraRows;
          sources = extraSources;
          notes.push(
            `locked provider ${lockedProvider} contributed no flow candidates; ` +
              `harvested ${name} instead. Confirm this is intended, or relock ` +
              `with set-graph --provider ${name} --force.`
          );
          break;
        }
      }
    }
  } else {
    for (const name of HARVEST_FALLBACK_ORDER) {
      const [providerRows, providerSources] = HARVESTERS[name](args.repo, args.main_limit);
      rows.push(...providerRows);
      sources.push(...providerSources);
      // CodeGraph is structural, not native flow evidence — only reach for it
      // when the native providers produced nothing at all.
      if (rows.length && name === "gitnexus") break;
    }
  }

  if (rows.length && !findFlowEvidence(args.repo)) {
    const legacyProvider = ["codegraph", "gitnexus"].includes(lockedProvider)
      ? lockedProvider
      : (sources.some((source) => String(source).includes("gitnexus-flows.json")) ? "gitnexus"
        : (sources.some((source) => String(source).includes("codegraph")) ? "codegraph" : null));
    if (legacyProvider) {
      notes.push(`${legacyProvider} legacy flow reader is a compatibility fallback; run flow_preflight prepare to persist lossless runtime-surface evidence.`);
    }
  }

  // `revise` needs the interchange path itself, independent of who harvested.
  return [rows, sources, findGitnexusInterchange(args.repo), notes];
}
function maybeWriteCommunities(repo, exportPath) {
  if (!exportPath) return null;
  const target = writeCommunitiesSummary(repo, exportPath);
  console.log(`Wrote compact communities summary ${target}.`);
  return target;
}
function parseArgs(argv) {
  if (!argv.length || argv.includes("-h") || argv.includes("--help")) return { help: true };
  const command = argv[0];
  if (!["harvest", "revise", "render", "organize", "update", "import", "apply-analysis"].includes(command)) {
    throw new Error(`unknown command: ${command}`);
  }
  let index = 1;
  let organizeCommand = null;
  if (command === "organize") {
    if (index >= argv.length || argv[index].startsWith("--")) {
      throw new Error("organize requires a subcommand: emit|apply");
    }
    organizeCommand = argv[index++];
    if (!["emit", "apply"].includes(organizeCommand)) {
      throw new Error(`unknown organize subcommand: ${organizeCommand}`);
    }
  }
  let allowed;
  if (command === "render") allowed = new Set(["repo", "output"]);
  else if (command === "organize" && organizeCommand === "emit") allowed = new Set(["repo", "output"]);
  else if (command === "organize" && organizeCommand === "apply") allowed = new Set(["repo", "organization"]);
  else if (command === "update") allowed = new Set(["repo", "id", "priority", "status", "summary", "written"]);
  else if (command === "import") allowed = new Set(["repo", "analysis", "main-limit"]);
  else if (command === "apply-analysis") allowed = new Set(["repo"]);
  else allowed = new Set(["repo", "main-limit"]);
  // main_limit: null — the scale-aware default (budgets.js) applies unless an
  // explicit value was passed; the integer check below only runs when it was.
  const args = { command, organize_command: organizeCommand, main_limit: null };
  for (; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith("--")) throw new Error(`unexpected argument: ${token}`);
    const raw = token.slice(2);
    if (!allowed.has(raw)) throw new Error(`unknown option: ${token}`);
    if (raw === "written") {
      const key = raw.replace(/-/g, "_");
      args[key] = true;
      continue;
    }
    if (index + 1 >= argv.length || argv[index + 1].startsWith("--")) throw new Error(`option requires a value: ${token}`);
    const key = raw.replace(/-/g, "_");
    args[key] = argv[++index];
  }
  if (command === "harvest" || command === "revise" || command === "import") {
    if (args.main_limit !== null) {
      args.main_limit = Number(args.main_limit);
      if (!Number.isInteger(args.main_limit)) throw new Error("--main-limit must be an integer");
    }
  }
  if (command === "update") {
    if (!args.id) throw new Error("--id is required for update");
    if (args.priority && !["main", "deferred"].includes(args.priority)) throw new Error("--priority must be main|deferred");
    if (args.status && !["main", "deferred", "placeholder", "skipped"].includes(args.status)) throw new Error("--status must be main|deferred|placeholder|skipped");
  }
  if (command === "import" && !args.analysis) throw new Error("--analysis is required for import");
  if (command === "organize" && organizeCommand === "apply" && !args.organization) {
    throw new Error("--organization is required for organize apply");
  }
  return args;
}
function usage() {
  console.log([
    "usage: flow_index.js harvest|revise --repo <path> [--main-limit <n>]",
    "       flow_index.js render --repo <path> [--output <path>]",
    "       flow_index.js organize emit --repo <path> [--output <path>]",
    "       flow_index.js organize apply --repo <path> --organization <json>",
    "       flow_index.js update --repo <path> --id <flow-id> [--priority main|deferred] [--status main|deferred|placeholder|skipped] [--summary <text>] [--written]",
    "       flow_index.js import --repo <path> --analysis <flow-analysis.json> [--main-limit <n>]",
    "       flow_index.js apply-analysis --repo <path>",
  ].join("\n"));
}
/** ` — scale <class>` when the manifest names a class, else `` — so the
 * resolved main budget's provenance is visible on the summary line. */
function budgetScaleSuffix(repo) {
  const klass = scaleClass(repo);
  return klass ? ` — scale ${klass}` : "";
}
function cmdHarvest(args) {
  args.main_limit = mainLimitFor(args.repo, args.main_limit);
  const [rows, sources, gitnexusInterchange, notes] = collectCandidates(args);
  // A provider substitution is never silent, on either path.
  for (const note of notes) console.log(`NOTICE: ${note}`);
  if (!rows.length) {
    const unread = unreadFlowSources(args.repo, sources);
    // A ready native flow source going unread is a setup gap, not an absence
    // of flows — say so instead of falling through to derived.
    if (unread.length) return fail(["no flow candidates harvested:", ...unread].join("\n  "), 2);
    return fail("no flow candidates found; provide UA graphs, a GitNexus .docforge/tmp/gitnexus-flows.json interchange, or use flow_index import --analysis for derived candidates", 2);
  }
  maybeWriteCommunities(args.repo, gitnexusInterchange);
  const finalRows = finalize(rows, args.main_limit, args.repo);
  const target = writeIndex(args.repo, finalRows, sources);
  const summary = summaryFor(finalRows);
  console.log(`Wrote ${target} — ${summary.total} flow candidates (${summary.main} main, ${summary.deferred} deferred). (main budget ${args.main_limit}${budgetScaleSuffix(args.repo)})`);
  // Harvesting something is not the same as harvesting everything: a second
  // ready flow source silently contributing nothing is worth a NOTICE even on
  // the success path.
  for (const line of unreadFlowSources(args.repo, sources)) {
    console.log(line.startsWith("  ") ? line : `NOTICE: ${line}`);
  }
  return 0;
}
function cmdRevise(args) {
  args.main_limit = mainLimitFor(args.repo, args.main_limit);
  const [rows, sources, gitnexusInterchange, notes] = collectCandidates(args);
  // A provider substitution is never silent, on either path.
  for (const note of notes) console.log(`NOTICE: ${note}`);
  if (!rows.length) {
    const unread = unreadFlowSources(args.repo, sources);
    // A ready native flow source going unread is a setup gap, not an absence
    // of flows — say so instead of falling through to derived.
    if (unread.length) return fail(["no flow candidates harvested:", ...unread].join("\n  "), 2);
    return fail("no flow candidates found; provide UA graphs, a GitNexus .docforge/tmp/gitnexus-flows.json interchange, or use flow_index import --analysis for derived candidates", 2);
  }
  const communitiesPath = maybeWriteCommunities(args.repo, gitnexusInterchange);
  let existing = loadExistingIndex(args.repo);
  if (existing) existing = upgradeIndex(existing);
  const prior = priorByKey(existing);
  if (existing && existing.sources) {
    for (const source of existing.sources) {
      if (!sources.includes(source)) sources.push(source);
    }
  }
  let finalRows = finalize(rows, args.main_limit, args.repo);
  finalRows = applyReviseStatuses(finalRows, prior);
  // Approved decomposition children are analysis-owned and will not be
  // rediscovered by provider harvest. Keep them until an explicit decision
  // retires them.
  const presentIds = new Set(finalRows.map((row) => row.id));
  if (existing) {
    for (const previous of existing.flows || []) {
      if (previous && typeof previous === "object" && previous.parent_flow && !presentIds.has(previous.id)) {
        applyOrgDefaults(previous);
        finalRows.push(previous);
        presentIds.add(previous.id);
      }
    }
  }
  const stubs = ensureStubs(args.repo, finalRows);
  const pruned = pruneOrphanStubs(args.repo, finalRows);
  const target = writeIndex(args.repo, finalRows, sources);
  const summary = summaryFor(finalRows);
  const mainPriority = finalRows
    .filter((row) => row.priority === "main" && row.status !== "skipped" && row.doc_role === "standalone")
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      path: resolveDocPath(row) || defaultDocPath(row.slug, row.family),
      name: row.display_name || row.name,
      status: row.status,
      doc_role: row.doc_role,
    }));
  const documented = finalRows.filter((row) => row.status === "documented").map((row) => row.id);
  console.log(`Revised ${target} — ${summary.total} flows (${summary.placeholder} placeholder, ${summary.documented} documented, ${summary.main} main-priority). (main budget ${args.main_limit}${budgetScaleSuffix(args.repo)})`);
  console.log(`Created/refreshed ${stubs.length} main-priority placeholder stub(s).`);
  if (pruned.length) console.log(`Pruned ${pruned.length} orphan scaffold stub(s).`);
  if (mainPriority.length) {
    console.log("NOTICE: main-priority flows eligible for full documentation:");
    for (const item of mainPriority) {
      console.log(`  - ${item.name} (${item.path}) [${item.status}]`);
    }
  }
  console.log(JSON.stringify({
    index: target,
    summary,
    stubs,
    pruned,
    main_priority: mainPriority,
    documented,
    update_existing: documented,
    communities: communitiesPath || null,
  }, null, 2));
  return 0;
}
function buildOrganizationPack(index) {
  const flows = [];
  for (const row of index.flows || []) {
    if (!row || typeof row !== "object") continue;
    const entry = row.entry_ref || {};
    flows.push({
      id: row.id,
      name: row.name,
      display_name: row.display_name || row.name,
      slug: row.slug,
      priority: row.priority,
      status: row.status,
      doc_role: row.doc_role,
      family: row.family,
      composed_into: row.composed_into,
      doc_path: row.doc_path,
      area: row.area,
      rank: row.rank,
      confidence: row.confidence,
      entry_ref: entry,
      module_hint: moduleFromPath(entry.filePath),
    });
  }
  return {
    version: "1.0",
    generated_at: nowIso(),
    project: index.project,
    rules: {
      display_name: "Reader-recognizable business outcome, not a bare symbol.",
      family: "Kebab folder/group key when ≥3 related documentable siblings.",
      compose: "Small related endpoint/service ops sharing a domain become doc_role=member with composed_into pointing at a standalone parent.",
      doc_path: "docs/flows/{family}/{slug}.md when family is set; else docs/flows/{slug}.md.",
      doc_role: {
        standalone: "Own deep-dive markdown (main budget).",
        member: "Section inside parent; no stub file.",
        index_only: "Index row only; typical for deferred.",
      },
    },
    flows,
  };
}
function cmdOrganizeEmit(args) {
  const index = readJson(path.join(args.repo, INDEX_REL));
  for (const row of index.flows || []) {
    if (row && typeof row === "object") applyOrgDefaults(row);
  }
  const pack = buildOrganizationPack(index);
  ensureTmpDirGitignored(args.repo);
  const target = args.output || path.join(args.repo, ORG_PACK_REL);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(pack, null, 2) + "\n");
  console.log(`Wrote organization pack ${target} — ${pack.flows.length} flows.`);
  console.log("Next: agent writes .docforge/tmp/flow-organization.json, then flow_index organize apply --organization <path>.");
  return 0;
}
function validateOrganization(org, byId) {
  const errors = [];
  if (org.version !== "1.0") errors.push("organization version must be 1.0");
  const updates = org.updates;
  if (!Array.isArray(updates) || !updates.length) {
    errors.push("organization.updates must be a non-empty array");
    return errors;
  }
  const seenSlugs = new Map();
  for (const row of byId.values()) {
    if (row.doc_role !== "member") seenSlugs.set(row.slug, row.id);
  }
  updates.forEach((update, index) => {
    if (!update || typeof update !== "object" || Array.isArray(update)) {
      errors.push(`updates[${index}] must be an object`);
      return;
    }
    const flowId = update.id;
    if (typeof flowId !== "string" || !byId.has(flowId)) {
      errors.push(`updates[${index}].id must reference an existing flow`);
      return;
    }
    if ("slug" in update && update.slug != null) {
      const slug = update.slug;
      if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
        errors.push(`updates[${index}].slug is invalid`);
      } else {
        const owner = seenSlugs.get(slug);
        if (owner && owner !== flowId) {
          const ownerUpdate = updates.find((u) => u && typeof u === "object" && u.id === owner);
          if (!ownerUpdate || ownerUpdate.slug == null || ownerUpdate.slug === slug) {
            if (!ownerUpdate || !("slug" in ownerUpdate)) {
              errors.push(`updates[${index}].slug '${slug}' already used by ${owner}`);
            }
          }
        }
        seenSlugs.set(slug, flowId);
      }
    }
    if ("family" in update && update.family != null) {
      if (typeof update.family !== "string" || !FAMILY_RE.test(update.family)) {
        errors.push(`updates[${index}].family is invalid`);
      }
    }
    if ("doc_role" in update && update.doc_role != null
      && !["standalone", "member", "index_only"].includes(update.doc_role)) {
      errors.push(`updates[${index}].doc_role is invalid`);
    }
    if ("composed_into" in update && update.composed_into != null) {
      const parent = update.composed_into;
      if (typeof parent !== "string" || !FLOW_ID_RE.test(parent)) {
        errors.push(`updates[${index}].composed_into is invalid`);
      } else if (!byId.has(parent) && parent !== flowId) {
        if (!byId.has(parent)) {
          errors.push(`updates[${index}].composed_into unknown: ${parent}`);
        }
      }
    }
    const members = update.compose_members;
    if (members != null) {
      if (!Array.isArray(members)) {
        errors.push(`updates[${index}].compose_members must be an array`);
      } else {
        for (const memberId of members) {
          if (!byId.has(memberId)) {
            errors.push(`updates[${index}].compose_members unknown id: ${memberId}`);
          }
        }
      }
    }
    if ("doc_path" in update && update.doc_path != null) {
      const docPath = update.doc_path;
      if (typeof docPath !== "string" || !docPath.startsWith("docs/flows/") || !docPath.endsWith(".md")) {
        errors.push(`updates[${index}].doc_path must be under docs/flows/*.md`);
      }
    }
  });
  return errors;
}
function moveOrWriteStub(repo, row, previousPath) {
  const newPath = resolveDocPath(row);
  if (previousPath && previousPath !== newPath) {
    const old = path.join(repo, previousPath);
    if (fs.existsSync(old) && fs.statSync(old).isFile()) {
      const text = fs.readFileSync(old, "utf8");
      if (newPath) {
        const target = path.join(repo, newPath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (!fs.existsSync(target)) {
          fs.writeFileSync(target, text);
        } else if (isScaffoldOrPlaceholder(fs.readFileSync(target, "utf8")) && !isScaffoldOrPlaceholder(text)) {
          fs.writeFileSync(target, text);
        }
      }
      if (isScaffoldOrPlaceholder(text) || (newPath && fs.existsSync(path.join(repo, newPath)))) {
        const newFull = newPath ? path.resolve(path.join(repo, newPath)) : null;
        if (fs.existsSync(old) && (!newPath || path.resolve(old) !== newFull)) {
          fs.unlinkSync(old);
        }
      }
    }
  }
  if (shouldStub(row) && newPath) {
    const target = path.join(repo, newPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target) || isScaffoldOrPlaceholder(fs.readFileSync(target, "utf8"))) {
      fs.writeFileSync(target, stubBody(row, repo));
    }
  }
}
function cmdOrganizeApply(args) {
  const index = readJson(path.join(args.repo, INDEX_REL));
  const org = readJson(args.organization);
  const rows = (index.flows || []).filter((row) => row && typeof row === "object");
  for (const row of rows) applyOrgDefaults(row);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const errors = validateOrganization(org, byId);
  if (errors.length) {
    for (const item of errors) process.stderr.write(`error: ${item}\n`);
    return 2;
  }
  const previousPaths = new Map(rows.map((row) => [row.id, resolveDocPath(row)]));
  for (const update of org.updates) {
    const row = byId.get(update.id);
    if ("display_name" in update && update.display_name) row.display_name = String(update.display_name);
    if ("slug" in update && update.slug) row.slug = String(update.slug);
    if ("family" in update) row.family = update.family;
    if ("doc_role" in update && update.doc_role) row.doc_role = update.doc_role;
    if ("composed_into" in update) row.composed_into = update.composed_into;
    if ("doc_path" in update) row.doc_path = update.doc_path;
    const members = update.compose_members || [];
    if (members.length) {
      row.doc_role = "standalone";
      if (row.priority !== "main") row.priority = "main";
      if (!row.doc_path) row.doc_path = defaultDocPath(row.slug, row.family);
      for (const memberId of members) {
        const member = byId.get(memberId);
        member.doc_role = "member";
        member.composed_into = row.id;
        member.family = row.family || member.family;
        member.doc_path = null;
      }
    }
  }
  const usedSlugs = new Map();
  for (const row of rows) {
    applyOrgDefaults(row);
    if (row.doc_role === "member") {
      row.doc_path = null;
      continue;
    }
    if (row.doc_role === "index_only") {
      row.doc_path = null;
      continue;
    }
    if (!row.doc_path) row.doc_path = defaultDocPath(row.slug, row.family);
    const owner = usedSlugs.get(row.slug);
    if (owner && owner !== row.id) return fail(`duplicate slug after apply: ${row.slug}`, 2);
    usedSlugs.set(row.slug, row.id);
  }
  for (const row of rows) {
    moveOrWriteStub(args.repo, row, previousPaths.get(row.id));
  }
  const pruned = pruneOrphanStubs(args.repo, rows);
  index.version = INDEX_VERSION;
  index.generated_at = nowIso();
  index.flows = rows;
  index.summary = summaryFor(rows);
  const target = path.join(args.repo, INDEX_REL);
  fs.writeFileSync(target, JSON.stringify(index, null, 2) + "\n");
  console.log(`Applied organization to ${target} — ${org.updates.length} update(s).`);
  if (pruned.length) console.log(`Pruned ${pruned.length} orphan scaffold stub(s).`);
  console.log(JSON.stringify({
    index: target,
    updates: org.updates.length,
    pruned,
    summary: index.summary,
  }, null, 2));
  return 0;
}
function applyRowUpdate(row, priority, status) {
  // Apply selection fields, then normalize role/path against them.
  if (priority) row.priority = priority;
  if (status) row.status = status;
  if (row.doc_role === "member") {
    row.doc_path = null;
    return;
  }
  if (row.status === "documented") {
    if (row.priority === "main" && !row.doc_path) {
      row.doc_path = defaultDocPath(row.slug, row.family);
    }
    return;
  }
  if (row.status === "skipped" || row.priority === "deferred") {
    row.doc_role = "index_only";
    row.doc_path = null;
    return;
  }
  if (row.priority === "main") {
    row.doc_role = "standalone";
    if (!row.doc_path) row.doc_path = defaultDocPath(row.slug, row.family);
  }
}
function cmdUpdate(args) {
  const index = upgradeIndex(readJson(path.join(args.repo, INDEX_REL)));
  const rows = (index.flows || []).filter((row) => row && typeof row === "object");
  const row = rows.find((item) => item.id === args.id);
  if (!row) return fail(`unknown flow id: ${args.id}`, 2);
  if ((args.summary != null || args.written) && row.status !== "documented") {
    return fail(`flow ${args.id} is not documented; summary write-back requires status 'documented'`, 2);
  }
  applyRowUpdate(row, args.priority || null, args.status || null);
  if (args.summary != null) {
    row.summary = args.summary;
    row.written_at = nowIso();
  } else if (args.written) {
    row.written_at = nowIso();
  }
  index.generated_at = nowIso();
  index.summary = summaryFor(rows);
  const target = path.join(args.repo, INDEX_REL);
  fs.writeFileSync(target, JSON.stringify(index, null, 2) + "\n");
  console.log(`Updated ${target} — ${row.id} [priority=${row.priority}, status=${row.status}, summary=${row.summary ? "yes" : "no"}]`);
  return 0;
}
/** Normalize a flow's entry point across the v1 and v2 analysis shapes.
 *
 * v1 carried `entryPoint` as a bare string and nothing else, so the old code
 * took the signature from it but the file from `steps[0].path` — two fields
 * that describe different things, which is how rows ended up with
 * `signature: src/jobs/enrichDomain.job.js` beside
 * `filePath: src/models/queue`. Both now come from the same place. */
function analysisEntryPoint(item) {
  const entry = item.entryPoint;
  if (entry && typeof entry === "object" && !Array.isArray(entry)) {
    return {
      signature: String(entry.symbol || entry.file || item.name || ""),
      filePath: entry.file,
      symbol: entry.symbol,
      line: entry.line,
      nodeId: entry.nodeId,
    };
  }
  const steps = (item.steps || []).filter((step) => step && typeof step === "object");
  const first = steps[0] || {};
  let filePath = first.file || first.path;
  // v1: the entry string is usually the file the flow starts in, so trust it
  // for filePath too rather than reaching into a different step.
  if (entry && (String(entry).includes("/") || String(entry).includes("."))) {
    filePath = String(entry);
  }
  return {
    signature: String(entry || item.name || ""),
    filePath,
    symbol: item.name,
    line: null,
    nodeId: null,
  };
}

/** How many module boundaries a flow crosses, counted as the distinct
 * top-level source directories its steps touch (minus the one it starts in).
 * Reach was previously always 0 for derived rows, which flattened ranking. */
function stepBoundaries(steps) {
  const roots = [];
  for (const step of steps) {
    const value = step.file || step.path;
    if (!value) continue;
    const parts = String(value).replace(/\\/g, "/").split("/");
    const root = parts.length > 1 ? parts.slice(0, 2).join("/") : parts[0];
    if (!roots.includes(root)) roots.push(root);
  }
  return Math.max(roots.length - 1, 0);
}

/** Map derived flow-analysis entries onto flow-index candidate rows.
 *
 * Everything the analysis states is preserved into `evidence` — ordered steps
 * with their locators, branches, rules, failures, actors, outcome. The
 * previous version kept only the name, the domain, and `steps.length`, so the
 * deep analysis was discarded the moment it was imported and the flow writer
 * had to re-derive it by grep. */
function analysisRows(analysis, source) {
  const rows = [];
  const provider = String(analysis.source || "codegraph");
  for (const item of analysis.flows || []) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim();
    if (!name) continue;
    const steps = (item.steps || []).filter((step) => step && typeof step === "object");
    const entry = analysisEntryPoint(item);
    const trigger = item.trigger && typeof item.trigger === "object" ? item.trigger : {};
    const kind = normalizeKind(trigger.kind, entry.signature || name, entry.filePath);
    const evidence = { provider, artifact: source, nodeId: entry.nodeId || name };
    for (const [key, value] of [
      ["outcome", item.outcome],
      ["actors", item.actors],
      ["trigger", item.trigger],
      ["steps", steps],
      ["branches", item.branches],
      ["rules", item.rules],
      ["failures", item.failures],
    ]) {
      if (value && (!Array.isArray(value) || value.length)) evidence[key] = value;
    }
    // A step carrying a graph nodeId was walked out of the code graph; one
    // without it was asserted by the analyzer. Only the former earns
    // `confirmed`, so an invented flow can never outrank a derived one.
    const graphBacked = steps.length > 0 && steps.every((step) => step.nodeId);
    rows.push(candidate({
      name,
      kind,
      signature: entry.signature || name,
      filePath: entry.filePath,
      symbol: entry.symbol || name,
      area: item.domain,
      evidence,
      confidence: graphBacked ? "confirmed" : "candidate",
      steps: steps.length,
      boundaries: stepBoundaries(steps),
    }));
  }
  return rows;
}
/** Copy the validated flow analysis to `.docforge/flow-analysis.json`.
 *
 * The analysis normally arrives under `.docforge/tmp/`, which carries a `*`
 * .gitignore and is emptied between runs — so the deep pack vanished before
 * any flow document was written. This committed copy is the writer's input for
 * steps, branches, rules, and failures. */
function persistAnalysisPack(repo, analysis) {
  const target = path.join(repo, ANALYSIS_PACK_REL);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(analysis, null, 2)}\n`, "utf8");
  return target;
}

function cmdImport(args) {
  // Seed derived candidates into the index (CodeGraph-only / no native flow
  // source), merging with existing rows and preserving their state.
  args.main_limit = mainLimitFor(args.repo, args.main_limit);
  let analysis;
  try {
    analysis = readJson(args.analysis);
  } catch (error) {
    return fail(error.message, 2);
  }
  if (!analysis || typeof analysis !== "object" || !Array.isArray(analysis.flows) || !analysis.flows.length) {
    return fail("analysis must be a JSON object with a non-empty 'flows' list", 2);
  }
  const shapeError = validateFlowGraphShape(analysis);
  if (shapeError) return fail(`${shapeError} (see references/graph/flow-derivation.md)`, 2);
  // Keep the deep pack where the writer can read it. The analysis usually
  // arrives under .docforge/tmp/, which is git-ignored and wiped between runs;
  // a flow document written days later needs the steps, branches, and failures
  // to still be there.
  const pack = persistAnalysisPack(args.repo, analysis);
  const rows = analysisRows(analysis, ANALYSIS_PACK_REL.split(path.sep).join("/"));
  if (!rows.length) return fail("no usable flow rows in the analysis", 2);
  let existing = loadExistingIndex(args.repo);
  if (existing) existing = upgradeIndex(existing);
  const existingRows = existing
    ? (existing.flows || []).filter((row) => row && typeof row === "object")
    : [];
  const sources = existing ? [...(existing.sources || [])] : [];
  const sourceLabel = DERIVED_FLOW_GRAPH_REL.split(path.sep).join("/");
  if (!sources.includes(sourceLabel)) sources.push(sourceLabel);
  const derived = finalize(rows, args.main_limit, args.repo);
  const prior = priorByKey(existing);
  const merged = applyReviseStatuses(derived, prior);
  const mergedKeys = new Set(merged.map((row) => rowKey(row)));
  for (const row of existingRows) {
    if (!mergedKeys.has(rowKey(row))) {
      merged.push(row);
      applyOrgDefaults(row);
    }
  }
  const target = writeIndex(args.repo, merged, sources);
  const summary = summaryFor(merged);
  console.log(`Imported ${rows.length} derived candidate(s) into ${target} — ${summary.total} total rows (${summary.main} main, ${summary.deferred} deferred). (main budget ${args.main_limit}${budgetScaleSuffix(args.repo)})`);
  console.log(`Deep pack kept at ${pack} — the flow writer reads it instead of re-deriving.`);
  return 0;
}

function proposalChildren(proposal) {
  if (Array.isArray(proposal.proposed_flows) && proposal.proposed_flows.length) {
    return proposal.proposed_flows.filter((child) => child && typeof child === "object");
  }
  const id = String(proposal.id || "");
  if (id.startsWith("flow-")) {
    return [{
      id,
      name: proposal.name || id,
      reader_question: proposal.reader_question || "",
      guarantee: proposal.guarantee || "",
    }];
  }
  return [];
}

function analysisChildRow(parentRow, parentFlow, proposal, child) {
  const childId = String(child.id);
  const childSlug = childId.replace(/^flow-/, "") || slugify(String(child.name || childId));
  const familyPath = String(child.family_path || parentRow.slug || "").replace(/^\/+|\/+$/g, "");
  const priority = parentRow.priority === "deferred" ? "deferred" : "main";
  const entry = parentRow.entry_ref || {};
  const parentEvidence = parentRow.evidence || [];
  let provider = parentEvidence.length && parentEvidence[0] && parentEvidence[0].provider
    ? parentEvidence[0].provider : "codegraph";
  if (!["gitnexus", "understand-anything", "codegraph"].includes(provider)) provider = "codegraph";
  const boundary = String(proposal.entry_boundary || child.reader_question || childId);
  return {
    id: childId,
    name: String(child.name || childId),
    display_name: String(child.name || childId),
    slug: childSlug,
    family: familyPath || null,
    doc_role: priority === "main" ? "standalone" : "index_only",
    composed_into: null,
    doc_path: priority === "main" ? defaultDocPath(childSlug, familyPath) : null,
    parent_flow: parentFlow.id,
    analysis_state: "not-analyzed",
    entry_ref: {
      kind: entry.kind || "internal",
      signature: boundary,
      filePath: entry.filePath || null,
      symbol: entry.symbol || null,
    },
    area: parentRow.area || null,
    evidence: [{
      provider,
      artifact: ANALYSIS_PACK_REL.split(path.sep).join("/"),
      parentFlow: parentFlow.id,
      proposalId: proposal.id,
      rationale: proposal.rationale,
      guarantee: child.guarantee,
    }],
    confidence: "candidate",
    reach: { steps: 0, boundaries: 0, churn: 0 },
    rank: Number(parentRow.rank || 0),
    priority,
    status: "placeholder",
  };
}

function cmdApplyAnalysis(args) {
  let analysis;
  let index;
  try {
    analysis = readJson(path.join(args.repo, ANALYSIS_PACK_REL));
    index = upgradeIndex(readJson(path.join(args.repo, INDEX_REL)));
  } catch (error) {
    return fail(error.message, 2);
  }
  const analysisVersion = analysis.schemaVersion === undefined ? 1 : analysis.schemaVersion;
  if (![1, 2, 3].includes(analysisVersion)) {
    return fail("flow analysis must use schemaVersion 1, 2, or 3", 2);
  }
  const rows = (index.flows || []).filter((row) => row && typeof row === "object");
  const byId = new Map(rows.map((row) => [row.id, row]));
  let updated = 0;
  let added = 0;
  const legacy = analysisVersion === 1 || analysisVersion === 2;
  for (const flow of analysis.flows || []) {
    if (!flow || typeof flow !== "object") continue;
    const flowId = flow.id || flow.flowId;
    const row = byId.get(flowId);
    if (!row) continue;
    row.analysis_state = legacy || flow.analysis_state === "legacy-needs-analysis"
      ? "legacy-needs-analysis" : (row.analysis_ready === false ? "not-analyzed" : "ready");
    row.parent_flow = flow.parent_flow || null;
    if (flow.name) {
      row.name = String(flow.name);
      row.display_name = String(flow.name);
    }
    updated += 1;
    if (legacy) continue;
    for (const proposal of flow.decomposition_proposals || []) {
      if (!proposal || typeof proposal !== "object" || proposal.approved !== true) continue;
      for (const child of proposalChildren(proposal)) {
        const childId = child.id;
        if (!childId || byId.has(childId)) continue;
        const childRow = analysisChildRow(row, flow, proposal, child);
        rows.push(childRow);
        byId.set(childId, childRow);
        added += 1;
      }
    }
  }
  const target = writeIndex(args.repo, rows, [...(index.sources || [])]);
  console.log(`Applied analysis: ${updated} flows updated, ${added} sub-flows added. (${target})`);
  return 0;
}
function cmdRender(args) {
  const index = readJson(path.join(args.repo, INDEX_REL));
  for (const row of index.flows || []) {
    if (row && typeof row === "object") applyOrgDefaults(row);
  }
  let tier = "spine";
  const manifestPath = path.join(args.repo, ".docforge", "manifest.json");
  if (fs.existsSync(manifestPath)) {
    try {
      tier = (((readJson(manifestPath).project || {}).tier) || tier);
    } catch {
      // A malformed manifest is handled by manifest tooling; index render can continue.
    }
  }
  const target = args.output || path.join(args.repo, "docs", "flows", "README.md");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, markdown(index, tier, args.repo));
  console.log(`Rendered ${target} — ${(index.flows || []).length} indexed flows.`);
  return 0;
}
function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
    if (args.help) {
      usage();
      return 0;
    }
    if (!args.repo || !fs.existsSync(args.repo) || !fs.statSync(args.repo).isDirectory()) {
      return fail(`not a directory: ${args.repo || ""}`, 2);
    }
    if (args.command === "harvest") return cmdHarvest(args);
    if (args.command === "revise") return cmdRevise(args);
    if (args.command === "update") return cmdUpdate(args);
    if (args.command === "import") return cmdImport(args);
    if (args.command === "apply-analysis") return cmdApplyAnalysis(args);
    if (args.command === "organize") {
      if (args.organize_command === "emit") return cmdOrganizeEmit(args);
      return cmdOrganizeApply(args);
    }
    return cmdRender(args);
  } catch (error) {
    return fail(error.message, 2);
  }
}

process.exit(main());
