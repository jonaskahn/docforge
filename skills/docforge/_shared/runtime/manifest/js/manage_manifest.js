#!/usr/bin/env node
"use strict";
/** Create and maintain a Docforge manifest from the canonical catalog. */

const fs = require("fs");
const path = require("path");
const { dumpJson, ensureDocforgeGitignore, ensureGitignoredDir, fail, finishDocforge, loadManifest } = require("../../common/js/_util.js");
const { isLegacyAgentPath } = require("../../common/js/doc_roles.js");
const { planLines } = require("../../common/js/plan.js");
const { computeScale, LAYOUT_BY_CLASS, LayoutTierError, layoutFor } = require("../../common/js/scale.js");
const { detect: detectProfiles, inventory: inventoryFiles } = require("../../catalog/js/detect_profiles.js");
const pf = require("../../common/js/provenance_frontmatter.js");
const store = require("../../common/js/provenance_store.js");
const queryCatalog = require("../../catalog/js/query_catalog.js");
const factLedger = require("./fact_ledger.js");
const repoIdentity = require("../../common/js/repo_identity.js");
const { SOURCES: GRAPH_SOURCES, flowCapabilityOf, resolveAllReady, resolveFirstReady } = require("../../graph/js/graph_source_registry.js");

const SKILL_ROOT = path.resolve(fs.realpathSync(__dirname), "..", "..", "..");
const FLOW_INDEX_REL = path.join(".docforge", "flow-index.json");
const STATUSES = ["planned", "in_progress", "generated", "needs_review", "complete", "skipped", "retired"];
const WRITTEN = new Set(["generated", "needs_review", "complete"]);
const TRANSITIONS = {
  planned: new Set(["in_progress", "skipped"]),
  in_progress: new Set(["generated", "needs_review", "skipped"]),
  generated: new Set(["needs_review", "complete", "skipped"]),
  needs_review: new Set(["in_progress", "skipped"]),
  complete: new Set(["in_progress"]),
  skipped: new Set(["planned"]),
  retired: new Set(["planned"]),
};
const TOOL_VERSION = pf.GENERATOR_VERSION;
const MANIFEST_VERSION = "3.11";
const USER_CONFIRMED_TRIGGERS = new Set([
  "new-trust-boundary", "per-interaction-review", "regulated-workload",
  "high-criticality", "new-external-integration", "new-data-classification",
]);

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
const MANIFEST_HINT =
  "run migrate_metadata.js to re-register legacy manifests";

function loadCatalog() {
  return queryCatalog.asLegacyCatalog();
}
function manifestPath(repo) {
  return path.join(repo, ".docforge", "manifest.json");
}
function flowIsMainPriority(row) {
  if (row.priority === "main") return true;
  if (row.priority === "deferred") return false;
  return ["main", "documented"].includes(row.status);
}
function loadMainFlow(repo, docId, docPath) {
  const target = path.join(repo, FLOW_INDEX_REL);
  if (!fs.existsSync(target)) {
    throw new Error(`flow index not found: ${target}; run flow_index.js harvest before adding flow documents`);
  }
  let index;
  try {
    index = JSON.parse(fs.readFileSync(target, "utf8"));
  } catch (error) {
    throw new Error(`invalid flow index: ${target}: ${error.message}`);
  }
  const slug = path.posix.basename(docPath, path.posix.extname(docPath));
  const row = (index.flows || []).find((item) => item.id === docId || item.slug === slug);
  if (!row) throw new Error(`flow is not present in ${FLOW_INDEX_REL}: ${docId}`);
  const status = row.status || "unranked";
  if (["main", "documented"].includes(status)) return [index, row];
  if (status === "placeholder" && flowIsMainPriority(row)) return [index, row];
  throw new Error(`flow ${docId} is ${status}; only main-priority flows become documents`);
}
function saveManifest(repo, manifest) {
  const docs = manifest.documents;
  manifest.metadata = {
    total_documents: docs.length,
    planned: docs.filter((d) => d.status === "planned").length,
    in_progress: docs.filter((d) => d.status === "in_progress").length,
    generated: docs.filter((d) => d.status === "generated").length,
    needs_review: docs.filter((d) => d.status === "needs_review").length,
    complete: docs.filter((d) => d.status === "complete").length,
    skipped: docs.filter((d) => d.status === "skipped").length,
    retired: docs.filter((d) => d.status === "retired").length,
    last_updated: nowIso(),
  };
  const target = manifestPath(repo);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, dumpJson(manifest));
  ensureDocforgeGitignore(path.dirname(target));
  ensureGitignoredDir(path.join(path.dirname(target), "tmp"));
  ensureGitignoredDir(path.join(path.dirname(target), "audits"));
}
function exists(repo, rel) {
  return fs.existsSync(path.join(repo, ...rel.split("/")));
}
function conditionEvidence(repo, condition) {
  if (condition === "conventions_source") {
    return ["CONVENTIONS.md", "docs/CONVENTIONS.md", "docs/conventions.md", ".editorconfig", "STYLEGUIDE.md"]
      .filter((candidate) => exists(repo, candidate));
  }
  if (condition === "ticket_evidence") {
    return [".docforge/tickets.json", "tickets.json", "backlog.json", "BACKLOG.md", "docs/backlog.md", ".github/ISSUE_TEMPLATE"]
      .filter((candidate) => exists(repo, candidate));
  }
  if (condition === "multi_flow_repo") {
    const target = path.join(repo, FLOW_INDEX_REL);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return [];
    let index;
    try {
      index = JSON.parse(fs.readFileSync(target, "utf8"));
    } catch {
      return [];
    }
    const mainCount = (index.flows || []).filter((row) => flowIsMainPriority(row)).length;
    return mainCount > 1 ? [FLOW_INDEX_REL] : [];
  }
  return [];
}
function validateRelativePath(value) {
  if (!value || path.posix.isAbsolute(value) || value.split("/").includes("..") || value === ".") {
    throw new Error(`path must be a safe repository-relative path: ${value}`);
  }
}
function validateSelectionEvidence(repo, values) {
  const validated = [];
  for (const value of values) {
    if (value.includes("\n")) throw new Error("selection evidence must not contain newlines");
    if (value.startsWith("path:")) {
      const rel = value.slice("path:".length); validateRelativePath(rel);
      if (!exists(repo, rel)) throw new Error(`selection evidence path does not exist: ${rel}`);
    } else if (value.startsWith("graph:")) {
      if (!/^graph:[a-z0-9][a-z0-9-]*:[A-Za-z0-9._:/-]+$/.test(value)) throw new Error(`invalid graph selection evidence: ${value}`);
    } else if (value.startsWith("user-confirmed:")) {
      const trigger = value.slice("user-confirmed:".length);
      if (!USER_CONFIRMED_TRIGGERS.has(trigger)) throw new Error(`unregistered user-confirmed trigger: ${trigger}`);
    } else throw new Error(`selection evidence must use path:, graph:, or user-confirmed:: ${value}`);
    if (!validated.includes(value)) validated.push(value);
  }
  return validated;
}
function makeDocument(definition, origins, evidence = [], catalogId = null, audiences = []) {
  // `definition` comes from the legacy-view catalog (bare filenames, kept
  // stable for --legacy CLI output); the manifest's scaffold_template must
  // be a skill-root-relative path so scaffold_docs.js can locate the file
  // after Phase 5 moved content artifacts out of one flat directory. For
  // dynamic types, `definition.id` is already the per-instance manifest id
  // by the time this runs, so callers pass the original catalog id
  // explicitly via `catalogId`.
  const detail = queryCatalog.loadType(catalogId || definition.id);
  const [primaryAudience, presentation] = queryCatalog.resolvePresentation(detail, audiences);
  const document = {
    id: definition.id,
    title: detail.title || definition.id.replace(/[-_]/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
    description: detail.summary || "",
    type: definition.type,
    path: definition.path,
    group: definition.group,
    selection: { origins, evidence },
    status: "planned",
    requires: [...definition.requires],
    scaffold_template: detail.template_file,
    instruction_file: detail.instruction_file === undefined ? null : detail.instruction_file,
    target_depth: definition.target_depth,
    write_order: definition.write_order,
    provenance_mode: definition.provenance_mode,
    audit_profile: definition.audit_profile,
    dominant_form: detail.dominant_form === undefined ? null : detail.dominant_form,
    presentation: { primary_audience: primaryAudience, ...presentation },
    provenance: pf.scaffoldProvenance(definition.id, definition.path, {
      target_depth: definition.target_depth,
    }),
    audit: null,
  };
  if (detail.illustration_views && detail.illustration_views.length) {
    document.illustration_views = detail.illustration_views;
  }
  if (detail.contract_revision !== undefined && detail.contract_revision !== null) {
    document.contract_revision = detail.contract_revision;
  }
  if (detail.nav_order !== undefined && detail.nav_order !== null) {
    document.nav_order = detail.nav_order;
  }
  return document;
}
const PROFILE_DIMENSIONS = ["shapes", "platforms", "frameworks", "concerns", "audiences"];
const ORIGIN_KINDS = {
  shapes: "shape", platforms: "platform", frameworks: "framework",
  concerns: "concern", audiences: "audience",
};
function normalizeProfiles(catalog, raw) {
  const normalized = {};
  for (const dimension of PROFILE_DIMENSIONS) {
    const definitions = catalog.profiles[dimension];
    const aliases = new Map();
    for (const definition of definitions) {
      aliases.set(definition.id, definition.id);
      for (const alias of definition.aliases || []) aliases.set(alias, definition.id);
    }
    const unknown = (raw[dimension] || []).filter((value) => !aliases.has(value));
    if (unknown.length) {
      const singular = dimension === "audiences" ? "audience" : dimension.slice(0, -1);
      throw new Error(`unknown ${singular}: ${unknown[0]}; expected one of: ${definitions.map((item) => item.id).join(", ")}`);
    }
    const requested = new Set((raw[dimension] || []).map((value) => aliases.get(value)));
    normalized[dimension] = definitions.filter((item) => requested.has(item.id)).map((item) => item.id);
  }
  return normalized;
}
function matchingOrigins(rule, profiles) {
  const origins = [];
  for (const dimension of PROFILE_DIMENSIONS) {
    const accepted = (rule.selectors || {})[dimension] || [];
    for (const value of profiles[dimension] || []) {
      if (accepted.includes(value)) origins.push({ kind: ORIGIN_KINDS[dimension], id: value });
    }
  }
  return origins;
}
function addAncestorIndexes(catalog, selected, audiences, skipIds = new Set()) {
  const indexTypes = new Set(["folder-index", "docs-index", "portfolio-index", "decision-index", "portfolio-decisions-index", "flow-index"]);
  const definitions = new Map(catalog.documents
    .filter((item) => item.selection.mode === "static" && indexTypes.has(item.type))
    .map((item) => [item.path, item]));
  const selectedPaths = new Set(selected.map((item) => item.path));
  let changed = true;
  while (changed) {
    changed = false;
    for (const child of [...selected]) {
      let parent = path.posix.dirname(child.path);
      while (parent !== ".") {
        const candidate = path.posix.join(parent, "README.md");
        const definition = definitions.get(candidate);
        if (definition && !skipIds.has(definition.id) && !selectedPaths.has(candidate)) {
          selected.push(makeDocument(definition, [{ kind: "ancestor", id: child.id }], [], null, audiences));
          selectedPaths.add(candidate);
          changed = true;
        }
        parent = path.posix.dirname(parent);
      }
    }
  }
}
// Compact-layout fold: replace every selected document whose catalog record
// declares a `compact_group` with the group's single merged entry at its
// `compact_target`, members recorded on the entry so provenance and revise
// can trace them back. Strictly gated on `layout === "compact"` by the
// caller — a standard run never folds. Folded member ids are returned so
// ancestor-index computation skips resurrecting them.
// Order members by `compact_order`, then id. The id tiebreak is required:
// `compact_order` defaults to 0, so two members without an explicit order
// would otherwise have an unspecified relative order.
function compactMemberOrder(a, b) {
  return a[0] - b[0] || a[1].id.localeCompare(b[1].id);
}
function foldCompactGroups(catalog, selected, audiences) {
  const byId = new Map(catalog.documents.map((item) => [item.id, item]));
  const groups = new Map();
  const kept = [];
  for (const doc of selected) {
    const detail = queryCatalog.loadType(doc.id);
    const groupId = detail.compact_group;
    if (groupId) {
      if (!groups.has(groupId)) groups.set(groupId, []);
      groups.get(groupId).push([detail.compact_order || 0, doc]);
    } else {
      kept.push(doc);
    }
  }
  const foldedIds = new Set();
  for (const groupId of [...groups.keys()].sort()) {
    const members = groups.get(groupId);
    const definition = byId.get(groupId);
    if (!definition || (definition.selection || {}).mode !== "compact") {
      kept.push(...[...members].sort(compactMemberOrder).map(([, doc]) => doc));
      continue;
    }
    members.sort(compactMemberOrder);
    // A group whose selected membership exceeds COMPACT_SECTION_CAP spills:
    // the merged file keeps its core members plus profile-driven ones in
    // `compact_order` until the cap is reached, and the overflow stays at its
    // own standard path, linked from the merged file. That is the pre-fold
    // behavior, so a pathological many-shape repository degrades to the
    // standard tree instead of producing one unreadable file.
    const spilled = members.splice(queryCatalog.COMPACT_SECTION_CAP);
    kept.push(...spilled.map(([, doc]) => doc));
    const merged = makeDocument(
      definition,
      [
        { kind: "tier", id: definition.selection.min_tier },
        { kind: "compact", id: groupId },
      ],
      [],
      null,
      audiences,
    );
    merged.compact_members = members.map(([, doc]) => doc.id);
    for (const [, doc] of members) foldedIds.add(doc.id);
    kept.push(merged);
  }
  return [kept, foldedIds];
}
// Every catalog id that declares a `compact_group`, selected this run or not.
// addAncestorIndexes needs the full set, not just what folded: a Diligence-only
// index such as `security_index` is never selected at Spine, so it never folds,
// and the ancestor pass would otherwise resurrect `docs/security/README.md`
// inside a compact tree.
function compactGroupIds(catalog) {
  return new Set(
    catalog.documents
      .filter((item) => queryCatalog.loadType(item.id).compact_group)
      .map((item) => item.id),
  );
}
// Explain an empty selection by naming the audience that would unlock it.
// A group whose every type is gated on an audience selects nothing without
// that audience; saying so beats writing an empty manifest or a bare count of
// zero.
function emptySelectionMessage(groups, profiles) {
  if (!groups.length) return "no documents selected for this tier and profile set";
  const missing = [];
  for (const group of groups) {
    const unlocking = queryCatalog.groupAudiences(group);
    if (unlocking.length && !unlocking.some((a) => profiles.audiences.includes(a))) {
      missing.push(`${group} requires audience ${unlocking.join(" or ")}`);
    }
  }
  const detail = missing.length ? `; ${missing.join("; ")}` : "";
  return `no documents selected: group scope ${groups.join(", ")}${detail} — add the audience or widen --group`;
}

// `groups` restricts the run to those catalog groups; empty means all. The
// filter is strictly subtractive and runs before every other test, so it can
// never add a document and skips `conditionEvidence` filesystem work for
// out-of-scope types.
// Document types already seeded as dynamic instances in a manifest.
function dynamicTypesPresent(documents) {
  const types = new Set();
  for (const doc of documents) {
    const origins = (doc.selection || {}).origins || [];
    if (origins.some((origin) => origin.kind === "dynamic")) types.add(doc.type);
  }
  return types;
}

// `dynamicTypes` names the dynamic instance types a manifest already holds. In
// standard layout an index declaring `requires_children` is selected only when
// one of its member types is present: tier alone would otherwise materialize a
// folder and README whose only possible children are agent-asserted, which is
// how `concepts/`, `decisions/`, and `runbooks/` shipped containing nothing but
// an index explaining its own emptiness. Seeding the first child brings the
// index back through `addAncestorIndexes`.
//
// Compact layout is unaffected: a folded member is a `##` section inside a
// merged file, so it creates no folder and no empty README, and dropping it
// from the fold would strand the dynamic instances that merge into it.
function selectedStaticDocuments(catalog, repo, tier, profiles, layout = "standard", groups = null, dynamicTypes = null) {
  const ranks = Object.fromEntries(catalog.tiers.map((item) => [item.id, item.order]));
  const scoped = new Set(groups || []);
  const seeded = dynamicTypes || new Set();
  let selected = [];
  for (const definition of catalog.documents) {
    const rule = definition.selection;
    if (rule.mode !== "static") continue;
    if (scoped.size && !scoped.has(definition.group)) continue;
    const tierSelected = ranks[rule.min_tier] <= ranks[tier];
    if (!tierSelected) continue;
    const members = rule.requires_children;
    if (layout !== "compact" && members && !members.some((member) => seeded.has(member))) continue;
    const origins = matchingOrigins(rule, profiles);
    const hasSelectors = Object.values(rule.selectors || {}).some((values) => values.length);
    if (hasSelectors && !origins.length) continue;
    const evidence = conditionEvidence(repo, rule.condition);
    if (rule.condition && !evidence.length) continue;
    if (!hasSelectors) origins.push({ kind: "tier", id: rule.min_tier });
    if (rule.condition) origins.push({ kind: "condition", id: rule.condition });
    selected.push(makeDocument(definition, origins, evidence, null, profiles.audiences));
  }
  let skipIds = new Set();
  if (layout === "compact") {
    [selected] = foldCompactGroups(catalog, selected, profiles.audiences);
    skipIds = compactGroupIds(catalog);
  }
  if (scoped.size) {
    // An out-of-scope index must not be pulled back in as an ancestor: the
    // group filter is subtractive and never adds a document outside it.
    for (const definition of catalog.documents) {
      if (!scoped.has(definition.group)) skipIds.add(definition.id);
    }
  }
  addAncestorIndexes(catalog, selected, profiles.audiences, skipIds);
  return selected.sort((a, b) => a.write_order - b.write_order || a.path.localeCompare(b.path) || a.id.localeCompare(b.id));
}
function parseArgs(argv) {
  if (!argv.length || argv.includes("-h") || argv.includes("--help")) return { help: true };
  const command = argv[0];
  const knownCommands = new Set(["init", "preview", "add", "set", "presentation", "audit", "status", "fact-ledger", "set-graph", "set-repository", "reconcile", "finish", "unmanaged", "retire"]);
  if (!knownCommands.has(command)) throw new Error(`unknown command: ${argv[0]}`);
  const repeatable = new Set(["shape", "platform", "framework", "concern", "audience", "group", "overlay", "evidence", "doc"]);
  const boolean = new Set(["force", "keep-tmp", "reset", "dry-run", "json"]);
  const allowed = {
    init: new Set(["repo", "tier", "scale-class", "layout", "shape", "platform", "framework", "concern", "audience", "group", "overlay", "name", "force", "graph-provider"]),
    preview: new Set(["repo", "tier", "layout", "scale-class", "shape", "platform", "framework", "concern", "audience", "group", "json"]),
    add: new Set(["repo", "type", "id", "path", "title", "evidence"]),
    set: new Set(["repo", "id", "status"]),
    presentation: new Set(["repo", "id", "primary-audience", "code", "related-docs", "repository-paths", "reset"]),
    audit: new Set(["repo", "id", "mode", "verdict", "report"]),
    status: new Set(["repo"]),
    "fact-ledger": new Set(["repo", "document"]),
    "set-graph": new Set(["repo", "provider", "force"]),
    "set-repository": new Set(["repo", "web-base", "forge", "blob-template"]),
    reconcile: new Set(["repo", "tier", "scale-class", "layout", "shape", "platform", "framework", "concern", "audience", "group"]),
    finish: new Set(["repo", "keep-tmp"]),
    unmanaged: new Set(["repo", "action", "path", "dry-run"]),
    retire: new Set(["repo", "doc", "mode", "dry-run"]),
  }[command];
  const result = { command, shape: [], platform: [], framework: [], concern: [], audience: [], group: [], overlay: [], evidence: [], doc: [] };
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) throw new Error(`unexpected argument: ${token}`);
    const key = token.slice(2).replace(/-/g, "_");
    const rawKey = token.slice(2);
    if (!allowed.has(rawKey)) throw new Error(`unknown option: ${token}`);
    if (boolean.has(rawKey)) {
      result[key] = true;
      continue;
    }
    if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) throw new Error(`option requires a value: ${token}`);
    const value = argv[++i];
    if (repeatable.has(rawKey)) result[key].push(value);
    else result[key] = value;
  }
  return result;
}
function required(args, names) {
  for (const name of names) if (!args[name]) throw new Error(`missing required option: --${name.replace(/_/g, "-")}`);
}
function resolveGraphLock(repo, provider) {
  if (provider) {
    const known = new Set(GRAPH_SOURCES.map((s) => s.name));
    if (!known.has(provider)) {
      throw new Error(`unknown graph provider: ${provider}; expected one of: ${[...known].sort().join(", ")}`);
    }
    const readyNames = new Set(resolveAllReady(repo, "code_graph").map(([s]) => s.name));
    if (!readyNames.has(provider)) {
      throw new Error(`graph provider ${provider} is not ready in this repo`);
    }
    // flowCapabilityOf, not precheck's reportFlowGraph: the stored value must
    // describe the *chosen* provider. The repo-wide question answered "native" for
    // a CodeGraph lock whenever an unrelated .ua/domain-graph.json existed, which
    // is the "Native flow source: CodeGraph" claim graph-sources.md forbids.
    return { provider, flow: flowCapabilityOf(repo, provider), locked_at: nowIso() };
  }
  const [source] = resolveFirstReady(repo, "code_graph");
  if (!source) return null;
  return { provider: source.name, flow: flowCapabilityOf(repo, source.name), locked_at: nowIso() };
}
// Build the `project.scale` record. Omitted flags adopt detection; any
// explicit flag records `decided_by: "user"` with `detected_class` preserved
// so a later run never silently re-classifies an override. `files` and
// `detections` let a caller that already walked the repo avoid a second walk.
//
// `tier` gates the layout through `layoutFor`: an explicit compact pick at
// Portfolio throws LayoutTierError, and a detected compact layout there is
// forced to standard as `decided_by: "tier-constraint"`.
function resolveScale(repo, scaleClass, layout, files = null, detections = null, tier = "diligence") {
  const detected = computeScale(repo, files, detections);
  if (!scaleClass && !layout) {
    const resolved = layoutFor(tier, detected.suggested_layout, { explicit: false });
    const record = {
      class: detected.class,
      layout: resolved.layout,
      decided_by: resolved.decided_by,
      decided_at: nowIso(),
      signals: detected.signals,
    };
    if (resolved.decided_by === "tier-constraint") record.detected_class = detected.class;
    return record;
  }
  const chosenClass = scaleClass || detected.class;
  const resolved = layoutFor(tier, layout || LAYOUT_BY_CLASS[chosenClass], { explicit: Boolean(layout) });
  // Either flag being present makes this a user decision; the tier can still
  // override the layout it implied, and that override is what gets recorded.
  return {
    class: chosenClass,
    layout: resolved.layout,
    detected_class: detected.class,
    decided_by: resolved.decided_by === "tier-constraint" ? "tier-constraint" : "user",
    decided_at: nowIso(),
    signals: detected.signals,
  };
}
function cmdInit(args) {
  required(args, ["repo", "tier"]);
  if (args.overlay.length) return fail("--overlay is unsupported in Docforge 2.0; use --shape, --platform, --framework, --concern, or --audience", 2);
  if (!["spine", "diligence", "portfolio"].includes(args.tier)) return fail(`invalid tier: ${args.tier}`, 2);
  if (args.scale_class && !["small", "medium", "large"].includes(args.scale_class)) return fail(`invalid scale class: ${args.scale_class}`, 2);
  if (args.layout && !["compact", "standard"].includes(args.layout)) return fail(`invalid layout: ${args.layout}`, 2);
  const target = manifestPath(args.repo);
  if (fs.existsSync(target) && !args.force) return fail(`manifest already exists: ${target}; pass --force to replace it`);
  const catalog = loadCatalog();
  let profiles;
  try {
    profiles = normalizeProfiles(catalog, {
      shapes: args.shape, platforms: args.platform, frameworks: args.framework,
      concerns: args.concern,
      audiences: args.audience.length ? args.audience : ["engineers", "beginners"],
    });
  } catch (error) {
    return fail(error.message, 2);
  }
  // One walk feeds both the discovery record and the scale record.
  const walked = inventoryFiles(fs.realpathSync(args.repo));
  const discovery = detectProfiles(fs.realpathSync(args.repo), true, walked);
  let projectScale;
  try {
    projectScale = resolveScale(args.repo, args.scale_class, args.layout, walked, discovery, args.tier);
  } catch (error) {
    if (error instanceof LayoutTierError) return fail(error.message, 2);
    throw error;
  }
  let scopedGroups;
  try {
    scopedGroups = queryCatalog.normalizeGroups(args.group);
  } catch (error) {
    return fail(error.message, 2);
  }
  const docs = selectedStaticDocuments(catalog, args.repo, args.tier, profiles, projectScale.layout, scopedGroups);
  if (!docs.length) return fail(emptySelectionMessage(scopedGroups, profiles), 2);
  const manifest = {
    version: MANIFEST_VERSION,
    generated_at: nowIso(),
    project: {
      name: args.name || path.basename(path.resolve(args.repo)),
      root: path.resolve(args.repo),
      tier: args.tier,
      scale: projectScale,
      profiles,
      provenance_storage: store.STORAGE_JSON,
      unmanaged_docs: [],
    },
    discovery,
    discovery_gate: null,
    documents: docs,
    metadata: {},
  };
  // An unscoped run genuinely has no group scope.
  if (scopedGroups.length) manifest.project.groups = scopedGroups;
  let graphLock;
  try {
    graphLock = resolveGraphLock(args.repo, args.graph_provider);
  } catch (error) {
    return fail(error.message, 2);
  }
  if (graphLock) manifest.graph = graphLock;
  saveManifest(args.repo, manifest);
  console.log(`Wrote ${target} — tier ${args.tier}, ${docs.length} static documents planned.`);
  if (graphLock) {
    console.log(`Locked graph provider: ${graphLock.provider} (flow: ${graphLock.flow})`);
  } else {
    console.log("No graph provider ready yet — run `set-graph` once a code graph is built.");
  }
  console.log("");
  for (const line of planLines(args.repo, manifest, path.join(args.repo, ".docforge", "flow-index.json"))) {
    console.log(line);
  }
  return 0;
}
/**
 * Declare the repository web base source permalinks are built from.
 *
 * Detection fills in what it can, but the forge flavor of a self-hosted host is
 * never guessed: the line-anchor syntax differs per forge, and a wrong guess
 * yields links that open the right file with the wrong lines highlighted. When
 * detection cannot name the flavor, `--forge` is required.
 */
function cmdSetRepository(args) {
  let manifest;
  try {
    manifest = loadManifest(manifestPath(args.repo), MANIFEST_HINT);
  } catch (error) {
    return fail(error.message, 2);
  }
  const detected = repoIdentity.detect(args.repo);
  const webBase = args.web_base || (detected ? detected.web_base : null);
  if (!webBase) return fail("no `origin` remote to detect a web base from; pass --web-base", 2);
  const forge = args.forge || repoIdentity.detectFlavor(webBase);
  if (!forge) {
    return fail(
      `cannot infer the forge flavor of ${webBase}; pass --forge ` +
        `(${Object.keys(repoIdentity.BLOB_TEMPLATES).sort().join(", ")}). Line-anchor ` +
        "syntax differs per forge, so this is asked rather than guessed",
      2,
    );
  }
  const record = { web_base: webBase, forge };
  if (args.blob_template) record.blob_template = args.blob_template;
  let normalized;
  try {
    normalized = repoIdentity.normalize(record);
  } catch (error) {
    return fail(error.message, 2);
  }
  normalized.declared_by = !args.web_base && !args.forge && !args.blob_template ? "detected" : "user";
  normalized.declared_at = nowIso();
  manifest.project.repository = normalized;
  saveManifest(args.repo, manifest);
  console.log(`Source permalinks resolve against ${normalized.web_base} (${forge}).`);
  console.log(`  template: ${normalized.blob_template}`);
  return 0;
}

function cmdSetGraph(args) {
  required(args, ["repo"]);
  try {
    const manifest = loadManifest(manifestPath(args.repo), { unsupportedHint: MANIFEST_HINT });
    let lock;
    try {
      lock = resolveGraphLock(args.repo, args.provider);
    } catch (error) {
      return fail(error.message, 2);
    }
    if (!lock) return fail("no graph provider is ready in this repo", 2);
    const existing = manifest.graph;
    if (existing && existing.provider !== lock.provider && !args.force) {
      return fail(
        `graph provider is locked to ${existing.provider} for this session (locked_at ${existing.locked_at}); pass --force to relock to ${lock.provider}`,
        2,
      );
    }
    let verb = "Locked";
    if (existing) {
      verb = existing.provider === lock.provider ? "Updated" : "Relocked";
      if (existing.provider === lock.provider) lock.locked_at = existing.locked_at;
    }
    manifest.graph = lock;
    saveManifest(args.repo, manifest);
    console.log(`${verb} graph provider: ${lock.provider} (flow: ${lock.flow})`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
function dynamicDefinition(catalog, typeName) {
  const matches = catalog.documents.filter((item) => item.selection.mode === "dynamic" && item.type === typeName);
  if (!matches.length) {
    const valid = [...new Set(catalog.documents.filter((item) => item.selection.mode === "dynamic").map((item) => item.type))].sort();
    throw new Error(`unknown dynamic type: ${typeName}; expected one of: ${valid.join(", ")}`);
  }
  return matches[0];
}
function pathMatches(pattern, actual) {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("\\{slug\\}", "[a-z0-9][a-z0-9-]*");
  return new RegExp(`^${escaped}$`).test(actual);
}
// The merged manifest entry that hosts this dynamic type as a `##` section, or
// null when the instance gets its own file. Null covers every standard-layout
// project, a type with no `compact_group`, and a group that spilled past
// COMPACT_SECTION_CAP — in all three the pre-fold path is correct.
function compactHostFor(manifest, fullDefinition) {
  if ((manifest.project.scale || {}).layout !== "compact") return null;
  const groupId = fullDefinition.compact_group;
  if (!groupId) return null;
  for (const doc of manifest.documents) {
    if (doc.id === groupId && Array.isArray(doc.compact_members)) return doc;
  }
  return null;
}
function sectionSlug(value) {
  return path.posix.basename(value, path.posix.extname(value));
}
// Record a discovered instance as a `##` section of its group's merged file
// instead of a document of its own. The section descriptor keeps the dynamic
// type id — so the section is still written from that type's contract and
// template — plus the slug and title that name it, which is what provenance
// and a later compact -> standard `split` need to rebuild the component file.
function addCompactSection(args, manifest, definition, merged, flowIndex, flowRow) {
  const slug = sectionSlug(args.path);
  const existing = merged.compact_members;
  const sections = existing.filter((item) => item && typeof item === "object");
  if (sections.some((item) => item.id === definition.id && item.slug === slug)) {
    return fail(`section already exists in ${merged.path}: ${slug}`, 2);
  }
  const sameType = sections.filter((item) => item.id === definition.id);
  if (sameType.length >= queryCatalog.COMPACT_DYNAMIC_CAP) {
    return fail(
      `${merged.path} already carries ${queryCatalog.COMPACT_DYNAMIC_CAP} ${definition.type} `
      + `sections, the compact section budget; '${slug}' stays a row in that file's candidate matrix`,
      2,
    );
  }
  const fallback = slug.replace(/[-_]/g, " ");
  const title = args.title || (fallback.charAt(0).toUpperCase() + fallback.slice(1));
  existing.push({ id: definition.id, slug, title });
  saveManifest(args.repo, manifest);
  if (flowIndex && flowRow) {
    flowRow.status = "documented";
    fs.writeFileSync(path.join(args.repo, FLOW_INDEX_REL), dumpJson(flowIndex));
  }
  console.log(`Added ${slug} as a ${definition.type} section of ${merged.path} (compact layout).`);
  return 0;
}
function cmdAdd(args) {
  required(args, ["repo", "type", "id", "path"]);
  try {
    const manifest = loadManifest(manifestPath(args.repo), {
      unsupportedHint: MANIFEST_HINT,
    });
    const catalog = loadCatalog();
    const definition = dynamicDefinition(catalog, args.type);
    const scopedGroups = new Set(manifest.project.groups || []);
    if (scopedGroups.size && !scopedGroups.has(definition.group)) {
      return fail(`dynamic type ${args.type} is outside project.groups: ${[...scopedGroups].sort().join(", ")}`, 2);
    }
    const fullDefinition = queryCatalog.loadType(definition.id);
    validateRelativePath(args.path);
    let flowIndex = null;
    let flowRow = null;
    if (args.type === "flow") [flowIndex, flowRow] = loadMainFlow(args.repo, args.id, args.path);
    const ranks = Object.fromEntries(catalog.tiers.map((item) => [item.id, item.order]));
    const rule = definition.selection;
    if (ranks[rule.min_tier] > ranks[manifest.project.tier]) return fail(`dynamic type ${args.type} requires tier ${rule.min_tier}`, 2);
    const selectors = rule.selectors || {};
    const profileOrigins = matchingOrigins(rule, manifest.project.profiles);
    if (Object.values(selectors).some((values) => values.length) && !profileOrigins.length) {
      const requirements = Object.entries(selectors)
        .filter(([, values]) => values.length)
        .map(([dimension, values]) => `${ORIGIN_KINDS[dimension]}: ${values.join(", ")}`)
        .join(", ");
      return fail(`dynamic type ${args.type} requires profile ${requirements}`, 2);
    }
    let evidence = [...conditionEvidence(args.repo, rule.condition), ...validateSelectionEvidence(args.repo, args.evidence || [])];
    if (flowRow) {
      evidence = [FLOW_INDEX_REL, ...(flowRow.evidence || []).map((item) => String(item.artifact || "")).filter(Boolean)];
    }
    if (rule.condition === "ticket_evidence" && !evidence.length) return fail(`dynamic type ${args.type} requires ticket evidence in the repository`, 2);
    if (fullDefinition.selection_evidence_required && !evidence.length) return fail(`dynamic type ${args.type} requires selection evidence`, 2);
    if (!pathMatches(definition.path, args.path)) return fail(`path '${args.path}' does not match catalog pattern '${definition.path}'`, 2);
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(args.id)) return fail(`document id must use lowercase letters, digits, hyphens, or underscores: ${args.id}`, 2);
    if (manifest.documents.some((doc) => doc.id === args.id)) return fail(`document id already exists: ${args.id}`, 2);
    if (manifest.documents.some((doc) => doc.path === args.path)) return fail(`document path already exists: ${args.path}`, 2);
    const merged = compactHostFor(manifest, fullDefinition);
    if (merged) return addCompactSection(args, manifest, definition, merged, flowIndex, flowRow);
    const actual = { ...definition, id: args.id, path: args.path };
    if (args.title) actual.title = args.title;
    const origins = [{ kind: "dynamic", id: definition.type }, ...profileOrigins];
    if (rule.condition) origins.push({ kind: "condition", id: rule.condition });
    manifest.documents.push(makeDocument(actual, origins, evidence, definition.id, manifest.project.profiles.audiences));
    // An index declaring `requires_children` was skipped at selection time
    // precisely because this child did not exist yet. Now it does, so the
    // folder gets its router -- otherwise the child would hang off nothing.
    addAncestorIndexes(catalog, manifest.documents, manifest.project.profiles.audiences);
    manifest.documents.sort((a, b) => a.write_order - b.write_order || a.path.localeCompare(b.path) || a.id.localeCompare(b.id));
    saveManifest(args.repo, manifest);
    if (flowIndex && flowRow) {
      flowRow.status = "documented";
      fs.writeFileSync(path.join(args.repo, FLOW_INDEX_REL), dumpJson(flowIndex));
    }
    console.log(`Added ${args.id} (${args.path}) as dynamic type ${args.type}.`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
function catalogIdForDocument(catalog, doc) {
  if (doc.id === doc.type) return doc.id;
  for (const candidate of catalog.documents) {
    if (candidate.id === doc.id) return candidate.id;
    if (candidate.type === doc.type && (candidate.selection || {}).mode === "dynamic") {
      return candidate.id;
    }
  }
  return null;
}

function effectivePresentation(catalogId, audiences, override = null) {
  let detail = queryCatalog.loadType(catalogId);
  const effectiveOverride = { ...(override || {}) };
  if ((detail.presentation || {}).related_docs === "none") delete effectiveOverride.related_docs;
  if (Object.keys(effectiveOverride).length) {
    detail = { ...detail, presentation: { ...(detail.presentation || {}), ...effectiveOverride } };
  }
  const [primaryAudience, presentation] = queryCatalog.resolvePresentation(detail, audiences);
  return { primary_audience: primaryAudience, ...presentation };
}

// Send a written document back for re-grounding, clearing its audit. Shared by
// every mechanical trigger that invalidates existing prose.
function demoteWritten(doc) {
  if (["generated", "needs_review", "complete"].includes(doc.status)) {
    doc.status = "in_progress";
    doc.audit = null;
  }
}

function syncContractRevisions(catalog, docs) {
  // Refresh catalog-owned metadata on kept documents and demote written
  // documents whose content-contract revision drifted (so a revise run
  // re-grounds them even when source provenance is FRESH).
  const contractUpdated = [];
  for (const doc of docs) {
    const catalogId = catalogIdForDocument(catalog, doc);
    if (catalogId === null) continue;
    const detail = queryCatalog.loadType(catalogId);
    doc.title = detail.title || doc.title;
    doc.description = detail.summary || doc.description || "";
    doc.scaffold_template = detail.template_file;
    doc.instruction_file = detail.instruction_file === undefined ? null : detail.instruction_file;
    if (detail.target_depth !== undefined) doc.target_depth = detail.target_depth;
    if (detail.write_order !== undefined) doc.write_order = detail.write_order;
    if (detail.nav_order !== undefined && detail.nav_order !== null) doc.nav_order = detail.nav_order;
    if (detail.audit_profile !== undefined) doc.audit_profile = detail.audit_profile;
    doc.requires = [...(detail.requires || doc.requires || [])];
    const revision = detail.contract_revision === undefined ? null : detail.contract_revision;
    if (revision !== null && doc.contract_revision !== revision) {
      doc.contract_revision = revision;
      demoteWritten(doc);
      contractUpdated.push(doc.id);
    }
  }
  return contractUpdated;
}

function syncPresentations(catalog, docs, audiences) {
  const updated = [];
  for (const doc of docs) {
    const catalogId = catalogIdForDocument(catalog, doc);
    if (catalogId === null) continue;
    const resolved = effectivePresentation(catalogId, audiences, doc.presentation_override || null);
    if (!("presentation" in doc)) {
      doc.presentation = resolved;
      continue;
    }
    if (JSON.stringify(doc.presentation) !== JSON.stringify(resolved)) {
      doc.presentation = resolved;
      demoteWritten(doc);
      updated.push(doc.id);
    }
  }
  return updated;
}
function syncDominantForms(catalog, docs) {
  // Hydrate the catalog's `dominant_form` and `illustration_views`, demoting
  // written documents whose declared visuals changed, so the illustration gate
  // and the writer brief read one value.
  //
  // A changed view list is a real content change: a document written when it
  // owed one diagram is not complete once it owes three.
  const updated = [];
  for (const doc of docs) {
    const catalogId = catalogIdForDocument(catalog, doc);
    if (catalogId === null) continue;
    const detail = queryCatalog.loadType(catalogId);
    const declared = detail.dominant_form;
    const declaredViews = detail.illustration_views || [];
    let drifted = false;

    if (!("dominant_form" in doc)) {
      doc.dominant_form = declared === undefined ? null : declared;
    } else if (doc.dominant_form !== declared) {
      doc.dominant_form = declared === undefined ? null : declared;
      drifted = true;
    }

    // Adding the field to a manifest that predates it is hydration, not drift;
    // changing an already-recorded list is drift and re-grounds.
    const hadViews = "illustration_views" in doc;
    if (hadViews && JSON.stringify(doc.illustration_views) !== JSON.stringify(declaredViews)) {
      drifted = true;
    }
    if (declaredViews.length) doc.illustration_views = declaredViews;
    else delete doc.illustration_views;

    if (drifted) {
      demoteWritten(doc);
      updated.push(doc.id);
    }
  }
  return updated;
}
// Move discovered instances across a layout switch, so neither direction loses
// one. Returns `[extraDocuments, foldedIds]`.
//
// compact -> standard: every `{id, slug, title}` section on a merged entry
// becomes a dynamic document again, at the type's own path with the section's
// slug. Without this the merged entry is dropped as unselected and takes its
// sections with it.
//
// standard -> compact: every dynamic document whose type declares a
// `compact_group` present in the new selection becomes a section on that
// group's merged entry, and its id is returned so the caller retires or removes
// the standalone document. Instances past COMPACT_DYNAMIC_CAP keep their own
// file rather than being dropped — a section budget must never silently
// discard written work.
function relayoutDynamicDocuments(catalog, documents, selected, oldLayout, newLayout, audiences) {
  if (oldLayout === newLayout) return [[], new Set()];
  const byCatalogId = new Map(catalog.documents.map((item) => [item.id, item]));
  if (newLayout === "standard") {
    const extra = [];
    const taken = new Set([...documents.map((d) => d.id), ...selected.map((d) => d.id)]);
    for (const doc of documents) {
      for (const member of doc.compact_members || []) {
        if (!member || typeof member !== "object") continue;
        const definition = byCatalogId.get(member.id);
        if (!definition) continue;
        const { slug } = member;
        const docId = taken.has(slug) ? `${member.id}_${slug}` : slug;
        taken.add(docId);
        const actual = {
          ...definition,
          id: docId,
          path: definition.path.replace("{slug}", slug),
          title: member.title || slug,
        };
        extra.push(makeDocument(
          actual,
          [{ kind: "dynamic", id: definition.type }],
          [],
          definition.id,
          audiences,
        ));
      }
    }
    return [extra, new Set()];
  }
  const mergedByGroup = new Map(
    selected.filter((doc) => Array.isArray(doc.compact_members)).map((doc) => [doc.id, doc]),
  );
  const folded = new Set();
  for (const doc of documents) {
    const origins = ((doc.selection || {}).origins) || [];
    if (!origins.some((origin) => origin.kind === "dynamic")) continue;
    const catalogId = catalogIdForDocument(catalog, doc);
    if (!catalogId) continue;
    const groupId = queryCatalog.loadType(catalogId).compact_group;
    const merged = groupId ? mergedByGroup.get(groupId) : null;
    if (!merged) continue;
    const sections = merged.compact_members.filter((item) => item && typeof item === "object");
    if (sections.filter((item) => item.id === catalogId).length >= queryCatalog.COMPACT_DYNAMIC_CAP) continue;
    const slug = sectionSlug(doc.path);
    merged.compact_members.push({ id: catalogId, slug, title: doc.title || slug });
    folded.add(doc.id);
  }
  return [[], folded];
}
function cmdReconcile(args) {
  let manifest;
  try {
    manifest = loadManifest(manifestPath(args.repo), { unsupportedHint: MANIFEST_HINT });
  } catch (error) {
    return fail(error.message, 2);
  }
  const catalog = loadCatalog();
  const newTier = args.tier || manifest.project.tier;
  const currentScale = manifest.project.scale || {};
  const requestedLayout = args.layout
    || (args.scale_class ? LAYOUT_BY_CLASS[args.scale_class] : null)
    || currentScale.layout
    || "standard";
  // Moving to portfolio drops a compact manifest to standard; the folded
  // members return as planned and the merged entry becomes a retire candidate
  // through the ordinary compact->standard path below.
  let newLayout;
  let layoutConstraint;
  try {
    ({ layout: newLayout, decided_by: layoutConstraint } = layoutFor(newTier, requestedLayout, { explicit: Boolean(args.layout) }));
  } catch (error) {
    if (error instanceof LayoutTierError) return fail(error.message, 2);
    throw error;
  }
  const tierForcedLayout = layoutConstraint === "tier-constraint";
  const raw = {};
  for (const dimension of PROFILE_DIMENSIONS) {
    const singular = dimension === "audiences" ? "audience" : dimension.slice(0, -1);
    const values = [...(args[singular] || [])];
    raw[dimension] = values.length === 1 && values[0] === "none"
      ? []
      : (values.length ? values : (manifest.project.profiles[dimension] || []));
  }
  let profiles;
  try {
    profiles = normalizeProfiles(catalog, raw);
  } catch (error) {
    return fail(error.message, 2);
  }
  // Omitted --group keeps the stored scope, exactly like every other dimension
  // flag; `--group none` clears it back to every group.
  const requestedGroups = [...(args.group || [])];
  let newGroups;
  try {
    if (requestedGroups.length === 1 && requestedGroups[0] === "none") newGroups = [];
    else if (requestedGroups.length) newGroups = queryCatalog.normalizeGroups(requestedGroups);
    else newGroups = [...(manifest.project.groups || [])];
  } catch (error) {
    return fail(error.message, 2);
  }
  const selected = selectedStaticDocuments(
    catalog, args.repo, newTier, profiles, newLayout, newGroups, dynamicTypesPresent(manifest.documents),
  );
  if (!selected.length) return fail(emptySelectionMessage(newGroups, profiles), 2);
  const selectedIds = new Set(selected.map((doc) => doc.id));
  const [relaidOut, foldedAway] = relayoutDynamicDocuments(
    catalog,
    manifest.documents,
    selected,
    currentScale.layout || "standard",
    newLayout,
    profiles.audiences,
  );
  const kept = [];
  const removed = [];
  const retire = [];
  const keptIds = new Set();
  for (const doc of manifest.documents) {
    const origins = ((doc.selection || {}).origins) || [];
    const isDynamic = origins.some((origin) => origin.kind === "dynamic");
    if (foldedAway.has(doc.id)) {
      // Its subject now lives as a `##` in the merged file. A written file
      // still has prose to migrate, so it retires rather than vanishing; a
      // planned one just drops out of the plan.
      if (WRITTEN.has(doc.status)) {
        retire.push(doc.id);
        kept.push(doc);
        keptIds.add(doc.id);
      } else {
        removed.push(doc.id);
      }
      continue;
    }
    if (selectedIds.has(doc.id)) {
      if (doc.status === "retired") {
        doc.status = "planned";
        doc.audit = null;
        delete doc.retired_at;
        delete doc.retired_destination;
      }
      kept.push(doc);
      keptIds.add(doc.id);
    } else if (isDynamic || doc.status !== "planned") {
      if (!isDynamic && WRITTEN.has(doc.status)) retire.push(doc.id);
      kept.push(doc);
      keptIds.add(doc.id);
    } else {
      removed.push(doc.id);
    }
  }
  const added = [
    ...selected.filter((doc) => !keptIds.has(doc.id)),
    ...relaidOut.filter((doc) => !keptIds.has(doc.id)),
  ];
  const contractUpdated = syncContractRevisions(catalog, kept);
  const presentationUpdated = syncPresentations(catalog, kept, profiles.audiences);
  const formUpdated = syncDominantForms(catalog, kept);
  const oldTier = manifest.project.tier;
  manifest.documents = [...kept, ...added];
  manifest.documents.sort((a, b) => a.write_order - b.write_order || a.path.localeCompare(b.path) || a.id.localeCompare(b.id));
  manifest.project.tier = newTier;
  manifest.project.profiles = profiles;
  if (newGroups.length) manifest.project.groups = newGroups;
  else delete manifest.project.groups;
  if (args.scale_class || args.layout || tierForcedLayout) {
    let scaleRecord;
    if (currentScale.class) {
      scaleRecord = { ...currentScale };
    } else {
      // A pre-3.5 manifest reconciled before migrate has no usable prior
      // record. Detect a complete one rather than emit a record missing the
      // schema-required `class`.
      scaleRecord = resolveScale(args.repo, args.scale_class, args.layout);
    }
    const oldClass = scaleRecord.class;
    const oldLayout = scaleRecord.layout || "standard";
    if (args.scale_class && args.scale_class !== oldClass) {
      scaleRecord.class = args.scale_class;
      // A class change carries its class-default layout unless the user also
      // named a layout.
      if (!args.layout) scaleRecord.layout = LAYOUT_BY_CLASS[args.scale_class];
    }
    if (args.layout && args.layout !== oldLayout) {
      scaleRecord.layout = args.layout;
    }
    if (tierForcedLayout) {
      // The tier overrides whatever layout the flags or the manifest implied;
      // record that as the reason rather than as a user pick.
      scaleRecord.layout = newLayout;
    }
    scaleRecord.decided_by = tierForcedLayout ? "tier-constraint" : "user";
    scaleRecord.decided_at = nowIso();
    const detected = computeScale(args.repo);
    scaleRecord.detected_class = detected.class;
    scaleRecord.signals = detected.signals;
    manifest.project.scale = scaleRecord;
    if (oldClass !== scaleRecord.class) {
      console.log(`  scale class: ${oldClass} -> ${scaleRecord.class}`);
    }
    if (oldLayout !== scaleRecord.layout) {
      console.log(`  layout: ${oldLayout} -> ${scaleRecord.layout}`);
    }
  }
  saveManifest(args.repo, manifest);
  console.log(`Reconcile ${args.repo}:`);
  console.log(`  tier: ${oldTier} -> ${newTier}`);
  for (const dimension of PROFILE_DIMENSIONS) {
    console.log(`  ${dimension}: ${profiles[dimension].join(", ") || "(none)"}`);
  }
  const countParts = [];
  if (added.length) countParts.push(`${added.length} add`);
  if (removed.length) countParts.push(`${removed.length} removed-planned`);
  if (retire.length) countParts.push(`${retire.length} retire`);
  if (contractUpdated.length) countParts.push(`${contractUpdated.length} contract-updated`);
  if (presentationUpdated.length) countParts.push(`${presentationUpdated.length} presentation-updated`);
  if (formUpdated.length) countParts.push(`${formUpdated.length} dominant-form-updated`);
  console.log(`  counts: ${countParts.join(", ") || "no change"}`);
  if (added.length) console.log(`  added: ${added.map((doc) => doc.id).sort().join(", ")}`);
  if (removed.length) console.log(`  removed-planned: ${removed.sort().join(", ")}`);
  if (retire.length) console.log(`  retire: ${retire.sort().join(", ")} (written, out of scope — approve the retire step to move or delete)`);
  if (contractUpdated.length) console.log(`  contract-updated: ${contractUpdated.sort().join(", ")}`);
  if (presentationUpdated.length) console.log(`  presentation-updated: ${presentationUpdated.sort().join(", ")}`);
  if (formUpdated.length) console.log(`  dominant-form-updated: ${formUpdated.sort().join(", ")}`);
  console.log(`  kept: ${kept.length} documents`);
  console.log("");
  for (const line of planLines(args.repo, manifest, path.join(args.repo, ".docforge", "flow-index.json"), true)) {
    console.log(line);
  }
  return 0;
}
function findDocument(manifest, id) {
  const doc = manifest.documents.find((item) => item.id === id);
  if (!doc) throw new Error(`document id not found: ${id}`);
  return doc;
}
function cmdSet(args) {
  required(args, ["repo", "id", "status"]);
  if (!STATUSES.includes(args.status)) return fail(`invalid status: ${args.status}`, 2);
  try {
    const manifest = loadManifest(manifestPath(args.repo), {
      unsupportedHint: MANIFEST_HINT,
    });
    const doc = findDocument(manifest, args.id);
    const old = doc.status;
    if (old === args.status) {
      console.log(`${args.id}: ${old} -> ${args.status}`);
      return 0;
    }
    if (!(TRANSITIONS[old] || new Set()).has(args.status)) return fail(`invalid status transition for ${args.id}: ${old} -> ${args.status}`, 2);
    if (args.status === "complete" && (!doc.audit || doc.audit.verdict !== "PASS")) {
      return fail(`${args.id} cannot be complete without a passing independent audit`, 2);
    }
    if (args.status === "planned" || args.status === "in_progress") doc.audit = null;
    doc.status = args.status;
    saveManifest(args.repo, manifest);
    console.log(`${args.id}: ${old} -> ${args.status}`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
function cmdPresentation(args) {
  required(args, ["repo", "id"]);
  try {
    const manifest = loadManifest(manifestPath(args.repo), { unsupportedHint: MANIFEST_HINT });
    const doc = findDocument(manifest, args.id);
    const catalog = loadCatalog();
    const catalogId = catalogIdForDocument(catalog, doc);
    if (catalogId === null) throw new Error(`catalog definition not found for document: ${args.id}`);
    if (args.reset) {
      if (args.primary_audience || args.code || args.related_docs || args.repository_paths) {
        return fail("--reset cannot be combined with presentation values", 2);
      }
      delete doc.presentation_override;
    } else {
      const override = {};
      for (const [field, value] of Object.entries({
        primary_audience: args.primary_audience,
        code: args.code,
        related_docs: args.related_docs,
        repository_paths: args.repository_paths,
      })) {
        if (value !== undefined) override[field] = value;
      }
      if (!Object.keys(override).length) return fail("set at least one presentation value or pass --reset", 2);
      const audienceIds = new Set(catalog.profiles.audiences.map((item) => item.id));
      if (override.primary_audience && !audienceIds.has(override.primary_audience)) {
        return fail(`unknown audience: ${override.primary_audience}`, 2);
      }
      for (const [field, allowed] of Object.entries(queryCatalog.PRESENTATION_VALUES)) {
        if (field in override && !allowed.has(override[field])) return fail(`invalid ${field}: ${override[field]}`, 2);
      }
      doc.presentation_override = { ...(doc.presentation_override || {}), ...override };
    }
    const resolved = effectivePresentation(catalogId, manifest.project.profiles.audiences, doc.presentation_override || null);
    const changed = JSON.stringify(doc.presentation) !== JSON.stringify(resolved);
    doc.presentation = resolved;
    if (changed) demoteWritten(doc);
    saveManifest(args.repo, manifest);
    console.log(`Presentation ${args.id}: ${changed ? "updated" : "unchanged"}.`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
function cmdAudit(args) {
  required(args, ["repo", "id", "mode", "verdict", "report"]);
  if (args.mode !== "cold-pass") return fail(`invalid audit mode: ${args.mode}`, 2);
  if (!["PASS", "FAIL"].includes(args.verdict)) return fail(`invalid audit verdict: ${args.verdict}`, 2);
  try {
    const manifest = loadManifest(manifestPath(args.repo), {
      unsupportedHint: MANIFEST_HINT,
    });
    const doc = findDocument(manifest, args.id);
    if (doc.status !== "generated") return fail(`${args.id} must be generated before audit`, 2);
    validateRelativePath(args.report);
    doc.audit = { mode: args.mode, verdict: args.verdict, timestamp: nowIso(), report_path: args.report };
    if (args.verdict === "FAIL") doc.status = "needs_review";
    saveManifest(args.repo, manifest);
    console.log(`Audit ${args.id}: ${args.verdict} (${args.mode}) -> ${args.report}`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
// Write `.docforge/fact-ledger.json` from the fact map and the manifest. With
// `--document`, also print that document's slice -- the facts it owns and the
// facts it links to, with the host paths -- for its writer card.
function cmdFactLedger(args) {
  let manifest;
  try {
    manifest = loadManifest(manifestPath(args.repo), { unsupportedHint: MANIFEST_HINT });
  } catch (error) {
    return fail(error.message, 2);
  }
  const catalog = loadCatalog();
  let ledger;
  try {
    ledger = factLedger.build(manifest, (doc) => catalogIdForDocument(catalog, doc));
  } catch (error) {
    return fail(`fact map: ${error.message}`, 2);
  }
  if (args.document && !Object.prototype.hasOwnProperty.call(ledger.documents, args.document)) {
    return fail(`no selected document '${args.document}' in the manifest`, 2);
  }
  const target = path.join(args.repo, factLedger.LEDGER_REL);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, dumpJson(ledger), "utf8");
  if (args.document) {
    process.stdout.write(dumpJson({ id: args.document, ...ledger.documents[args.document] }));
  } else {
    console.log(`wrote ${factLedger.LEDGER_REL}: ${factLedger.summaryLine(ledger)}`);
  }
  return 0;
}
function cmdStatus(args) {
  required(args, ["repo"]);
  try {
    const manifest = loadManifest(manifestPath(args.repo), {
      unsupportedHint: MANIFEST_HINT,
    });
    const project = manifest.project;
    console.log(`repo: ${project.name}  tier: ${project.tier}`);
    for (const dimension of PROFILE_DIMENSIONS) {
      console.log(`  ${dimension}: ${project.profiles[dimension].join(", ") || "none"}`);
    }
    if (manifest.graph) {
      console.log(`  graph: ${manifest.graph.provider} (flow: ${manifest.graph.flow})`);
    }
    console.log();
    for (const doc of manifest.documents) {
      const verdict = doc.audit ? doc.audit.verdict : "-";
      console.log(`  ${doc.status.padEnd(12)}  ${verdict.padEnd(4)}  ${doc.id.padEnd(28)}  ${doc.path}`);
    }
    const c = manifest.metadata;
    console.log();
    console.log(`${c.total_documents} documents: planned=${c.planned} in_progress=${c.in_progress} generated=${c.generated} needs_review=${c.needs_review} complete=${c.complete} skipped=${c.skipped} retired=${c.retired || 0}`);
    return 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}
function cmdFinish(args) {
  required(args, ["repo"]);
  const docforgeDir = path.join(args.repo, ".docforge");
  if (!fs.existsSync(docforgeDir) || !fs.statSync(docforgeDir).isDirectory()) {
    return fail(`.docforge directory not found: ${docforgeDir}`, 2);
  }
  const cleanTmp = !args.keep_tmp;
  const result = finishDocforge(docforgeDir, { cleanTmp });
  const cleaned = result.cleaned_dirs.length > 0 ? result.cleaned_dirs.join(", ") : "none";
  console.log(`finish  ensured ${path.join(docforgeDir, ".gitignore")}`);
  console.log(`finish  cleaned ephemeral scratch dirs: ${cleaned}`);
  return 0;
}
// Move out-of-scope written documents to a git-ignored obsolete location
// (default) or delete them, marking the manifest entry `retired` — the entry
// itself is always preserved. A file operation: never under `--auto-accept`,
// always an explicitly approved step after `reconcile` reports the delta.
function cmdRetire(args) {
  required(args, ["repo", "doc", "mode"]);
  if (!["obsolete", "delete"].includes(args.mode)) return fail(`invalid retire mode: ${args.mode}`, 2);
  let manifest;
  try {
    manifest = loadManifest(manifestPath(args.repo), { unsupportedHint: MANIFEST_HINT });
  } catch (error) {
    return fail(error.message, 2);
  }
  const year = String(new Date().getUTCFullYear());
  if (!args.dry_run) ensureDocforgeGitignore(path.join(args.repo, ".docforge"));
  let movedAny = false;
  for (const docId of args.doc) {
    let doc;
    try {
      doc = findDocument(manifest, docId);
    } catch (error) {
      return fail(error.message, 2);
    }
    if (doc.status === "retired") {
      console.log(`retire  ${docId}: already retired; no changes.`);
      continue;
    }
    if (!WRITTEN.has(doc.status)) {
      return fail(`${docId} has status ${doc.status}; only written documents can be retired`, 2);
    }
    const value = doc.path.replace(/\\/g, "/");
    const valueParts = value.split("/");
    let label;
    if (args.mode === "obsolete") {
      const targetParts = [".docforge", "obsolete", year, ...valueParts];
      const target = targetParts.join("/");
      label = `move ${value} -> ${target}`;
      if (args.dry_run) {
        console.log(`DRY RUN  retire ${docId}: ${label}`);
        continue;
      }
      const source = path.join(args.repo, ...valueParts);
      if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
        return fail(`file not found: ${value}`, 2);
      }
      const destination = path.join(args.repo, ...targetParts);
      if (fs.existsSync(destination)) return fail(`retire target already exists: ${target}`, 2);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      ensureGitignoredDir(path.join(args.repo, ".docforge", "obsolete", year));
      fs.renameSync(source, destination);
      doc.retired_destination = target;
    } else {
      label = `delete ${value}`;
      if (args.dry_run) {
        console.log(`DRY RUN  retire ${docId}: ${label}`);
        continue;
      }
      const source = path.join(args.repo, ...valueParts);
      if (fs.existsSync(source) && fs.statSync(source).isFile()) fs.unlinkSync(source);
    }
    doc.retired_at = nowIso();
    doc.status = "retired";
    doc.audit = null;
    movedAny = true;
    console.log(`retire  ${docId}: ${label} (status -> retired; entry preserved)`);
  }
  if (!args.dry_run && movedAny) saveManifest(args.repo, manifest);
  return 0;
}

const UNMANAGED_ROOTS = ["docs/", "docs-portfolio/"];
function unmanagedSource(rel) {
  for (const root of UNMANAGED_ROOTS) {
    if (!rel.startsWith(root)) continue;
    const rest = rel.slice(root.length);
    if (!rest) continue;
    if (rest.endsWith(".md") || rest.endsWith(".mdx")) return root;
  }
  return null;
}
function validateUnmanagedPath(repo, value) {
  validateRelativePath(value);
  const root = unmanagedSource(value);
  if (!root) {
    throw new Error(`unmanaged path must be a .md/.mdx file under ${UNMANAGED_ROOTS.join(" or ")}: ${value}`);
  }
  if (isLegacyAgentPath(value)) {
    throw new Error(`${value} is a legacy agent file; Docforge ignores it and leaves it untouched`);
  }
  if (!fs.existsSync(path.join(repo, ...value.split("/"))) || !fs.statSync(path.join(repo, ...value.split("/"))).isFile()) {
    throw new Error(`file not found: ${value}`);
  }
  return value.replace(/\\/g, "/");
}
function cmdUnmanaged(args) {
  required(args, ["repo", "action"]);
  if (!["list", "add", "remove", "archive"].includes(args.action)) {
    return fail(`unknown unmanaged action: ${args.action}`, 2);
  }
  try {
    const manifest = loadManifest(manifestPath(args.repo), {
      unsupportedHint: MANIFEST_HINT,
    });
    const entries = manifest.project.unmanaged_docs || [];
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    if (args.action === "list") {
      if (!entries.length) {
        console.log("unmanaged  none");
        return 0;
      }
      for (const entry of entries) console.log(`unmanaged  ${entry.path}  (since ${entry.decided_at})`);
      return 0;
    }
    if (!args.path) return fail(`unmanaged ${args.action} requires --path`, 2);
    if (args.action === "add" || args.action === "archive") {
      const value = validateUnmanagedPath(args.repo, args.path);
      const tracked = new Set(manifest.documents.map((doc) => doc.path).filter(Boolean));
      if (tracked.has(value)) {
        return fail(`${value} is a tracked manifest document; unmanaged is for docs Docforge does not own`, 2);
      }
      if (args.action === "add") {
        if (byPath.has(value)) {
          console.log(`unmanaged  ${value} already self-managed; no changes.`);
          return 0;
        }
        entries.push({ path: value, decided_at: nowIso() });
        saveManifest(args.repo, manifest);
        console.log(`unmanaged  ${value} -> self-managed (never tracked, never re-asked)`);
        return 0;
      }
      const parts = value.split("/");
      const archiveRoot = parts[0] === "docs-portfolio" ? "docs-portfolio" : "docs";
      const target = [archiveRoot, "_archive", String(new Date().getUTCFullYear()), ...parts.slice(1)].join("/");
      if (args.dry_run) {
        console.log(`DRY RUN  move ${value} -> ${target}`);
        return 0;
      }
      if (fs.existsSync(path.join(args.repo, ...target.split("/")))) {
        return fail(`archive target already exists: ${target}`, 2);
      }
      fs.mkdirSync(path.dirname(path.join(args.repo, ...target.split("/"))), { recursive: true });
      fs.renameSync(path.join(args.repo, ...value.split("/")), path.join(args.repo, ...target.split("/")));
      entries.push({ path: target, decided_at: nowIso() });
      saveManifest(args.repo, manifest);
      console.log(`unmanaged  ${value} -> ${target} (archived)`);
      return 0;
    }
    if (args.action === "remove") {
      if (!byPath.has(args.path)) {
        console.log(`unmanaged  ${args.path} not in list; no changes.`);
        return 0;
      }
      manifest.project.unmanaged_docs = entries.filter((entry) => entry.path !== args.path);
      saveManifest(args.repo, manifest);
      console.log(`unmanaged  ${args.path} -> removed from list (file untouched)`);
      return 0;
    }
    return fail(`unknown unmanaged action: ${args.action}`, 2);
  } catch (error) {
    return fail(error.message, 2);
  }
}
// The `[dimension, value]` pairs this invocation actually selected.
function selectionValues(args) {
  const pairs = [];
  for (const [dimension, singular] of [
    ["shapes", "shape"], ["platforms", "platform"], ["frameworks", "framework"],
    ["concerns", "concern"], ["audiences", "audience"],
  ]) {
    for (const value of args[singular] || []) pairs.push([dimension, value]);
  }
  return pairs;
}
// Report how large a tree a scope would produce, without writing anything.
//
// Intake needs this before the confirmation gate: a user picking profiles and
// audiences has no way to know that most dimensions cost nothing while one
// audience can carry a third of the tree. Read-only — no manifest, no
// directories, no side effects of any kind.
function cmdPreview(args) {
  const catalog = loadCatalog();
  let profiles;
  try {
    profiles = normalizeProfiles(catalog, {
      shapes: args.shape, platforms: args.platform, frameworks: args.framework,
      concerns: args.concern,
      audiences: (args.audience && args.audience.length) ? args.audience : ["engineers", "beginners"],
    });
  } catch (error) {
    return fail(error.message, 2);
  }
  let scopedGroups;
  try {
    scopedGroups = queryCatalog.normalizeGroups(args.group);
  } catch (error) {
    return fail(error.message, 2);
  }
  const documents = (layout, drop) => {
    const trimmed = { ...profiles };
    if (drop) trimmed[drop[0]] = profiles[drop[0]].filter((v) => v !== drop[1]);
    return selectedStaticDocuments(catalog, args.repo, args.tier, trimmed, layout, scopedGroups);
  };
  const count = (layout, drop) => documents(layout, drop).length;
  const standardCount = count("standard");
  const report = { tier: args.tier, standard_count: standardCount };
  report.groups = scopedGroups;
  try {
    const resolved = layoutFor(args.tier, "compact", { explicit: true });
    report.compact_count = count(resolved.layout);
  } catch (error) {
    if (!(error instanceof LayoutTierError)) throw error;
    report.compact_count = null;
    report.compact_unavailable = error.message;
  }
  // Ablation, not origin-counting: "how many documents disappear if this value
  // is dropped" is the number a user weighing a choice actually wants, and it
  // stays correct when several selections claim the same document.
  let layout = args.layout || (report.compact_count !== null ? "compact" : "standard");
  if (layout === "compact" && report.compact_count === null) layout = "standard";
  const projected = documents(layout);
  const baseline = projected.length;
  report.layout = layout;
  report.count = baseline;
  const attribution = [];
  for (const [dimension, value] of selectionValues(args)) {
    if (!profiles[dimension].includes(value)) continue;
    attribution.push({ dimension, value, documents: baseline - count(layout, [dimension, value]) });
  }
  attribution.sort((a, b) => (b.documents - a.documents)
    || a.dimension.localeCompare(b.dimension) || a.value.localeCompare(b.value));
  report.attribution = attribution;

  // Compact trades files for sections, so a file count alone hides how dense
  // the result is. Report the densest merged files, and name any group that
  // spilled past the section cap — a spilled group keeps standard-layout
  // children, which is the one case where compact stops being bounded.
  if (layout === "compact") {
    const merged = selectedStaticDocuments(catalog, args.repo, args.tier, profiles, "compact", scopedGroups)
      .filter((doc) => (doc.compact_members || []).length);
    report.sections = merged
      .map((doc) => ({ path: doc.path, sections: doc.compact_members.length }))
      .sort((a, b) => (b.sections - a.sections) || a.path.localeCompare(b.path));
    report.spilled = report.sections
      .filter((item) => item.sections >= queryCatalog.COMPACT_SECTION_CAP)
      .map((item) => item.path)
      .sort();
  }

  if (args.json) {
    process.stdout.write(dumpJson(report));
    return 0;
  }
  console.log(`Preview ${args.repo} — tier: ${args.tier}`);
  console.log(`  standard: ${standardCount} documents`);
  if (report.compact_count === null) {
    console.log(`  compact:  unavailable — ${report.compact_unavailable}`);
  } else {
    console.log(`  compact:  ${report.compact_count} documents`);
  }
  console.log(`  projected (${layout}): ${baseline} documents`);
  if (attribution.length) {
    console.log("  attribution (documents lost if the value is dropped):");
    for (const item of attribution) {
      const share = (baseline && item.documents)
        ? ` — ${Math.round(100 * item.documents / baseline)}% of the tree` : "";
      console.log(`    ${item.dimension.slice(0, -1)}=${item.value}: ${item.documents}${share}`);
    }
  }
  for (const item of (report.sections || []).slice(0, 3)) {
    console.log(`  densest: ${item.path} — ${item.sections} sections`);
  }
  for (const spilledPath of report.spilled || []) {
    console.log(
      `  spilled: ${spilledPath} reached the ${queryCatalog.COMPACT_SECTION_CAP}-section `
      + "cap; the overflow keeps its own standard paths",
    );
  }
  console.log("  (read-only: nothing was written)");
  return 0;
}
function usage() {
  console.log("usage: manage_manifest.js init --repo <path> --tier <spine|diligence|portfolio> [--scale-class <small|medium|large>] [--layout <compact|standard>] [--shape <id>] [--platform <id>] [--framework <id>] [--concern <id>] [--audience <id>] [--graph-provider <id>] | preview --repo <path> --tier <spine|diligence|portfolio> [--layout <compact|standard>] [--shape <id>] [--platform <id>] [--framework <id>] [--concern <id>] [--audience <id>] [--json] | add --repo <path> --type <type> --id <id> --path <path> [--evidence <path:...|graph:...|user-confirmed:...>] | set --repo <path> --id <id> --status <status> | presentation --repo <path> --id <id> [--primary-audience <id>] [--code <mode>] [--related-docs <mode>] [--repository-paths <mode>] [--reset] | audit --repo <path> --id <id> --mode <cold-pass> --verdict <PASS|FAIL> --report <path> | status --repo <path> | fact-ledger --repo <path> [--document <id>] | set-graph --repo <path> [--provider <id>] [--force] | reconcile --repo <path> [--tier <spine|diligence|portfolio>] [--scale-class <small|medium|large>] [--layout <compact|standard>] [--shape <id>] [--platform <id>] [--framework <id>] [--concern <id>] [--audience <id>] | unmanaged --repo <path> --action <list|add|remove|archive> [--path <rel>] [--dry-run] | retire --repo <path> --doc <id> [--doc <id> ...] --mode <obsolete|delete> [--dry-run] | finish --repo <path> [--keep-tmp]");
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
    return { init: cmdInit, preview: cmdPreview, add: cmdAdd, set: cmdSet, presentation: cmdPresentation, audit: cmdAudit, status: cmdStatus, "fact-ledger": cmdFactLedger, "set-graph": cmdSetGraph, "set-repository": cmdSetRepository, reconcile: cmdReconcile, finish: cmdFinish, unmanaged: cmdUnmanaged, retire: cmdRetire }[args.command](args);
  } catch (error) {
    usage();
    return fail(error.message, 2);
  }
}
process.exit(main());
