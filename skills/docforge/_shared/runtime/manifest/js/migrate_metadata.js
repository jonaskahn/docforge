#!/usr/bin/env node
"use strict";
/* Migrate Docforge manifest metadata to 3.11 / provenance 2.2.
 *
 * Upgrades manifest 3.10 (stripping the agent outputs Docforge 2.28 no longer
 * writes: the `coding-agents` audience, `profiles.vendors`, the
 * `agent-context` group, and every agent document row; agent files on disk
 * are left untouched and ignored) and manifest 3.9
 * (seeding each document's catalog-owned
 * `dominant_form`) and manifest 3.3 (seeding the project's
 * `unmanaged_docs` list) and
 * manifest 3.2 / provenance 2.0 (seeding each document's
 * catalog-owned `description` and the project's `provenance_storage`, then
 * moving inline frontmatter into `.docforge/provenance/` sidecars when
 * storage is `json`) and manifest 3.1 / provenance 2.0, plus manifest
 * 3.0 / provenance 1.0 (converting schema 1.0 and schema-less legacy
 * frontmatter, including pre-schema `doc` / `graph_snapshot` shapes, while
 * preserving section evidence), and re-registers any older legacy manifest —
 * 1.1 (`project_context` / `document_groups`), 2.0 (flat `documents` with
 * overlay profiles), or any other pre-3.0 shape — as 3.11: written documents
 * are adopted as `generated` with provenance 2.2, bodies preserved, and plan
 * entries kept. When a document cannot be converted to complete provenance
 * 2.0 (missing or unparseable frontmatter, conversion failure, or incomplete
 * result for a written document), write a best-effort scaffold, mark the
 * document `in_progress` for agent regeneration, and report `failed`.
 */

const fs = require("fs");
const path = require("path");
const { dumpJson, fail, loadManifest, readJson } = require("../../common/js/_util.js");
const { isLegacyAgentPath } = require("../../common/js/doc_roles.js");
const pf = require("../../common/js/provenance_frontmatter.js");
const store = require("../../common/js/provenance_store.js");
const { computeScale, layoutFor } = require("../../common/js/scale.js");
const queryCatalog = require("../../catalog/js/query_catalog.js");
const { flowCapabilityOf, resolveFirstReady } = require("../../graph/js/graph_source_registry.js");

const MANIFEST_CURRENT = "3.11";
const MANIFEST_IN_PLACE = ["3.11", "3.10", "3.9", "3.8", "3.7", "3.6", "3.5", "3.4", "3.3", "3.2", "3.1", "3.0"];
const WRITTEN = new Set(["generated", "needs_review", "complete"]);
const SCALAR_FIELDS = ["doc_id", "path", "generated_at", "tier", "target_depth"];
const MANIFEST_LOAD = {
  allowedVersions: MANIFEST_IN_PLACE,
  unsupportedHint: "legacy manifests are re-registered by this command",
};
const LEGACY_TIER_MAP = { core: "spine", standard: "diligence", extended: "portfolio" };
const LEGACY_OVERLAY_MAP = {
  "business-analyst": ["audiences", "business-analysts"],
  "product-owner": ["audiences", "product-owners"],
  api: ["shapes", "api-service"],
  web: ["shapes", "web-app"],
  library: ["shapes", "library-sdk"],
  infrastructure: ["shapes", "infrastructure-platform"],
  "data-pipeline": ["shapes", "data-pipeline"],
};
const PROFILE_DIMENSIONS = ["shapes", "platforms", "frameworks", "concerns", "audiences"];
const STATUSES = ["planned", "in_progress", "generated", "needs_review", "complete", "skipped", "retired"];
// Docforge 2.28 removed every output written for AI coding agents. An older
// manifest may still carry them; these name what the 3.11 step strips.
const REMOVED_AGENT_GROUP = "agent-context";
const REMOVED_AGENT_AUDIENCE = "coding-agents";
const REMOVED_AGENT_DOC_IDS = new Set([
  "agents_index", "agents_kernel", "agents_compact", "agents_architecture",
  "agents_conventions", "agents_flow", "agents_glossary", "agents_layer_rule",
  "agents_patterns", "agents_tech_debt", "agents_testing", "claude_local",
  "claude_settings", "claude_shim", "vendor_aider", "vendor_codex",
  "vendor_copilot", "vendor_cursor", "vendor_gemini", "vendor_windsurf",
]);
const ORIGIN_KINDS = new Set([
  "tier", "shape", "platform", "framework", "concern", "audience", "condition", "dynamic", "ancestor",
  "compact",
]);

// Guards that seed a missing field must test the shape, not truthiness: a
// present-but-wrong-typed value has to be repaired, not preserved.
function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function needsProvenanceMigration(provenance) {
  if (!provenance || typeof provenance !== "object" || Array.isArray(provenance)) return false;
  if (!("schema" in provenance)) return false;
  if (
    pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema)
    && provenance.generator
    && !("tool_version" in provenance)
  ) {
    return false;
  }
  return true;
}

function bodyForRewrite(text) {
  const split = pf.splitFrontmatter(text);
  if (split.raw != null) return split.body;
  return text;
}

function migrationDefaults(doc, manifest) {
  const project = manifest.project && typeof manifest.project === "object" ? manifest.project : {};
  const embedded = doc.provenance && typeof doc.provenance === "object" ? doc.provenance : {};
  const graph = embedded.graph && typeof embedded.graph === "object" ? embedded.graph : {};
  return {
    doc_id: doc.id || embedded.doc_id || "<DOC_ID>",
    path: doc.path || embedded.path || embedded.doc || "<DOCUMENT_PATH>",
    tier: embedded.tier || project.tier || "<TIER>",
    target_depth: embedded.target_depth || doc.target_depth || "<TARGET_DEPTH>",
    provider: graph.provider || "<GRAPH_PROVIDER>",
    flow: graph.flow || "<FLOW_CAPABILITY>",
    generated_at: embedded.generated_at || "<GENERATED_AT>",
  };
}

function isConvertibleLegacy(provenance) {
  if (!provenance || typeof provenance !== "object" || Array.isArray(provenance)) return false;
  if ("schema" in provenance) return false;
  if (Array.isArray(provenance.sections) && provenance.sections.length) return true;
  if (typeof provenance.doc === "string" && provenance.doc) return true;
  if (typeof provenance.path === "string" && provenance.path) return true;
  if (typeof provenance.generated_at === "string" && provenance.generated_at) return true;
  return false;
}

function isScaffoldValue(value) {
  return typeof value !== "string" || !value || pf.SCAFFOLD_TOKEN.test(value);
}

function provenanceGaps(provenance) {
  if (!provenance || typeof provenance !== "object" || Array.isArray(provenance)) {
    return ["provenance"];
  }
  const gaps = [];
  for (const key of SCALAR_FIELDS) {
    if (isScaffoldValue(provenance[key])) gaps.push(key);
  }
  const generator = provenance.generator;
  if (!generator || typeof generator !== "object" || Array.isArray(generator)) {
    gaps.push("generator");
  } else {
    for (const key of ["name", "version"]) {
      if (isScaffoldValue(generator[key])) gaps.push(`generator.${key}`);
    }
  }
  const graph = provenance.graph;
  if (!graph || typeof graph !== "object" || Array.isArray(graph)) {
    gaps.push("graph");
  } else {
    if (isScaffoldValue(graph.provider)) gaps.push("graph.provider");
    if (isScaffoldValue(graph.flow) || !pf.FLOW_VALUES.has(graph.flow)) gaps.push("graph.flow");
  }
  const sections = provenance.sections;
  if (!Array.isArray(sections) || !sections.length) {
    gaps.push("sections");
  } else if (!sections.some((section) => (
    section
    && typeof section === "object"
    && !Array.isArray(section)
    && Array.isArray(section.sources)
    && section.sources.length
  ))) {
    gaps.push("section sources");
  }
  return gaps;
}

function markForAgentRegen(doc) {
  if (!WRITTEN.has(doc.status)) return false;
  doc.status = "in_progress";
  doc.audit = null;
  return true;
}

function provenanceFromManifest(doc, manifest) {
  const defaults = migrationDefaults(doc, manifest);
  const embedded = doc.provenance && typeof doc.provenance === "object" ? doc.provenance : {};
  const generated = pf.scaffoldProvenance(
    String(defaults.doc_id),
    String(defaults.path),
    {
      tier: String(defaults.tier),
      target_depth: String(defaults.target_depth),
      provider: String(defaults.provider),
      flow: String(defaults.flow),
      generated_at: String(defaults.generated_at),
    },
  );
  if (Array.isArray(embedded.sections) && embedded.sections.length) {
    try {
      return pf.migrateV1ToV2(embedded, "", defaults);
    } catch {
      // fall through to scaffold
    }
  } else if (isConvertibleLegacy(embedded)) {
    try {
      return pf.migrateV1ToV2(embedded, "", defaults);
    } catch {
      // fall through to scaffold
    }
  }
  return generated;
}

function publicFor(text, doc) {
  const { state, data } = store.readInline(text);
  const publicMeta = {};
  if (state === "ok") {
    for (const key of ["id", "title", "description"]) {
      if (typeof data[key] === "string" && data[key]) publicMeta[key] = data[key];
    }
  }
  for (const key of ["id", "title", "description"]) {
    if (!publicMeta[key] && doc[key]) publicMeta[key] = doc[key];
  }
  if (!publicMeta.id) publicMeta.id = doc.id || "";
  if (!publicMeta.title) {
    publicMeta.title = (doc.id || "document").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return publicMeta;
}

// Persist provenance to the folder sidecar and leave the markdown clean.
// Stripping is unconditional: this is the one pass that guarantees no
// generated document keeps a frontmatter block.
function writeOutput(repo, doc, text, provenance, dryRun) {
  if (dryRun) return;
  const body = bodyForRewrite(text);
  const filePath = path.join(repo, ...doc.path.split("/"));
  const entry = publicFor(text, doc);
  entry.provenance = provenance;
  store.writeEntry(repo, doc.path, entry);
  fs.writeFileSync(filePath, body.replace(/^\n+/, ""), "utf8");
}

function failDocument(repo, doc, manifest, dryRun, reason, options = {}) {
  const filePath = path.join(repo, ...doc.path.split("/"));
  const text = options.text != null ? options.text : fs.readFileSync(filePath, "utf8");
  const generated = options.provenance && typeof options.provenance === "object"
    ? options.provenance
    : provenanceFromManifest(doc, manifest);
  const demoted = markForAgentRegen(doc);
  let detail = `${reason}; agent must regenerate provenance`;
  if (demoted) detail += "; status -> in_progress";
  const result = { doc: doc.path, action: "failed", detail };
  writeOutput(repo, doc, text, generated, dryRun);
  doc.provenance = generated;
  return result;
}

function regeneratePlanned(repo, doc, manifest, dryRun, reason, text) {
  const generated = provenanceFromManifest(doc, manifest);
  const result = {
    doc: doc.path,
    action: "regenerate",
    detail: `${reason}; wrote provenance ${pf.SCHEMA_VERSION} scaffold from manifest`,
  };
  writeOutput(repo, doc, text, generated, dryRun);
  doc.provenance = generated;
  return result;
}

function writeMigrated(repo, doc, manifest, text, migrated, dryRun, detail, requireComplete) {
  const gaps = requireComplete ? provenanceGaps(migrated) : [];
  if (gaps.length) {
    return failDocument(
      repo,
      doc,
      manifest,
      dryRun,
      `${detail}; incomplete after conversion (${gaps.join(", ")})`,
      { provenance: migrated, text },
    );
  }
  const result = { doc: doc.path, action: "migrate", detail };
  writeOutput(repo, doc, text, migrated, dryRun);
  doc.provenance = migrated;
  return result;
}

function migrateDocumentFile(repo, doc, manifest, dryRun, requireComplete = null) {
  const result = { doc: doc.path, action: "skip", detail: "" };
  if (doc.provenance_mode === "manifest") {
    result.detail = "manifest-only provenance";
    return result;
  }
  const filePath = path.join(repo, ...doc.path.split("/"));
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile() || !doc.path.endsWith(".md")) {
    result.action = "missing";
    result.detail = "file absent";
    return result;
  }
  const mustComplete = requireComplete == null ? WRITTEN.has(doc.status) : Boolean(requireComplete);
  const entry = store.entryFor(repo, doc.path);
  if (entry && entry.provenance && typeof entry.provenance === "object") {
    const defaults = migrationDefaults(doc, manifest);
    let provenance = entry.provenance;
    if (needsProvenanceMigration(provenance)) {
      try {
        provenance = pf.migrateV1ToV2(provenance, "", defaults);
      } catch {
        provenance = provenanceFromManifest(doc, manifest);
      }
      if (!dryRun) {
        const updated = { ...entry, provenance };
        store.writeEntry(repo, doc.path, updated);
      }
      doc.provenance = provenance;
      return { doc: doc.path, action: "migrate", detail: `sidecar schema -> ${pf.SCHEMA_VERSION}` };
    }
    if (mustComplete) {
      const gaps = provenanceGaps(provenance);
      if (gaps.length) {
        const demoted = markForAgentRegen(doc);
        let detail = `incomplete provenance 2.0 (${gaps.join(", ")}); agent must regenerate provenance`;
        if (demoted) detail += "; status -> in_progress";
        doc.provenance = provenance;
        return { doc: doc.path, action: "failed", detail };
      }
    }
    doc.provenance = provenance;
    result.detail = `already sidecar schema ${provenance.schema}`;
    return result;
  }
  const text = fs.readFileSync(filePath, "utf8");
  const parsed = pf.parseFrontmatter(text);
  const defaults = migrationDefaults(doc, manifest);
  if (parsed.state === "missing" || parsed.state === "unparseable") {
    const reasons = {
      missing: "missing provenance",
      unparseable: "unparseable provenance",
    };
    if (mustComplete) {
      return failDocument(repo, doc, manifest, dryRun, reasons[parsed.state], { text });
    }
    return regeneratePlanned(repo, doc, manifest, dryRun, reasons[parsed.state], text);
  }
  if (parsed.state === "legacy" && parsed.provenance) {
    if (isConvertibleLegacy(parsed.provenance)) {
      const { body } = pf.splitFrontmatter(text);
      let migrated;
      try {
        migrated = pf.migrateV1ToV2(parsed.provenance, body, defaults);
      } catch (error) {
        return failDocument(
          repo,
          doc,
          manifest,
          dryRun,
          `legacy conversion failed: ${error.message}`,
          { text },
        );
      }
      return writeMigrated(
        repo,
        doc,
        manifest,
        text,
        migrated,
        dryRun,
        `legacy schema-less -> ${pf.SCHEMA_VERSION}`,
        mustComplete,
      );
    }
    if (mustComplete) {
      return failDocument(repo, doc, manifest, dryRun, "legacy provenance without schema", { text });
    }
    return regeneratePlanned(repo, doc, manifest, dryRun, "legacy provenance without schema", text);
  }
  if (parsed.state === "ok" && !needsProvenanceMigration(parsed.provenance)) {
    if (mustComplete) {
      const gaps = provenanceGaps(parsed.provenance);
      if (gaps.length) {
        return failDocument(
          repo,
          doc,
          manifest,
          dryRun,
          `incomplete provenance 2.0 (${gaps.join(", ")})`,
          { provenance: parsed.provenance, text },
        );
      }
    }
    doc.provenance = parsed.provenance;
    if (dryRun) {
      return { doc: doc.path, action: "migrate", detail: "inline -> sidecar" };
    }
    const action = store.moveInlineToSidecar(repo, doc);
    return {
      doc: doc.path,
      action: action === "moved" ? "migrate" : "skip",
      detail: action === "moved" ? "inline -> sidecar" : action,
    };
  }
  if ((parsed.state !== "ok" && parsed.state !== "obsolete") || !parsed.provenance) {
    if (mustComplete) {
      return failDocument(repo, doc, manifest, dryRun, `unsupported state ${parsed.state}`, { text });
    }
    return regeneratePlanned(repo, doc, manifest, dryRun, `unsupported state ${parsed.state}`, text);
  }
  if (
    !pf.SUPPORTED_SCHEMA_VERSIONS.has(parsed.provenance.schema)
    && parsed.provenance.schema !== pf.LEGACY_SCHEMA
    && !("tool_version" in parsed.provenance)
  ) {
    const reason = `unsupported schema ${parsed.provenance.schema}`;
    if (mustComplete) return failDocument(repo, doc, manifest, dryRun, reason, { text });
    return regeneratePlanned(repo, doc, manifest, dryRun, reason, text);
  }
  const { body } = pf.splitFrontmatter(text);
  let migrated;
  try {
    migrated = pf.migrateV1ToV2(parsed.provenance, body, defaults);
  } catch (error) {
    return failDocument(
      repo,
      doc,
      manifest,
      dryRun,
      `conversion failed: ${error.message}`,
      { text },
    );
  }
  return writeMigrated(
    repo,
    doc,
    manifest,
    text,
    migrated,
    dryRun,
    `schema ${parsed.provenance.schema} -> ${pf.SCHEMA_VERSION}`,
    mustComplete,
  );
}

function seedDescriptions(docs, maps) {
  const seeded = [];
  for (const doc of docs || []) {
    if (doc.description) continue;
    const definition = matchDefinition(
      maps,
      String(doc.id || ""),
      doc.type,
      String(doc.path || ""),
    );
    const summary = (definition && definition.summary) || "";
    if (typeof summary === "string" && summary) {
      doc.description = summary;
      seeded.push(String(doc.id || ""));
    }
  }
  return seeded;
}

function seedDominantForms(docs, maps) {
  // Seed the catalog's `dominant_form` on documents that lack the field;
  // existing values are never overwritten (a user-configured value is a
  // decision, not drift).
  const seeded = [];
  for (const doc of docs || []) {
    if ("dominant_form" in doc) continue;
    const definition = matchDefinition(
      maps,
      String(doc.id || ""),
      doc.type,
      String(doc.path || ""),
    );
    if (definition) {
      doc.dominant_form = definition.dominant_form;
      seeded.push(String(doc.id || ""));
    }
  }
  return seeded;
}

// Scale record for a legacy manifest with no scale field.
//
// Legacy repositories were written before layout existed, at standard paths
// — migration must never silently fold them to compact, so the backfilled
// layout is always `standard` with `decided_by: "migration"`. The `class`
// still comes from live detection, and `detected_layout` records what
// detection would have said so a later revise can show the drift. A present
// `project.scale` is never overwritten.
function backfillProjectScale(repo, tier = "diligence") {
  const detected = computeScale(repo);
  const record = {
    class: detected.class,
    layout: "standard",
    decided_by: "migration",
    decided_at: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    signals: detected.signals,
  };
  if (detected.suggested_layout !== "standard") record.detected_layout = detected.suggested_layout;
  return record;
}

// Upgrade a 1.1–1.3 flow index to 1.4 as part of metadata migration. One bare
// revise leaves every metadata artifact at the newest schema — manifest,
// provenance sidecars, and now the flow ledger. The upgrade is the same
// additive merge `flow_index` performs on load; an absent, unparseable, or
// already-current index is skipped silently.
function migrateFlowIndex(repo, dryRun) {
  const { FLOW_INDEX_VERSION, SUPPORTED_FLOW_INDEX_VERSIONS, upgradeIndex } = require("../../common/js/flow_index_schema.js");
  const target = path.join(repo, ".docforge", "flow-index.json");
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
  let index;
  try {
    index = readJson(target);
  } catch {
    return null;
  }
  if (!index || typeof index !== "object" || Array.isArray(index)) return null;
  const version = String(index.version || "1.1");
  if (version === FLOW_INDEX_VERSION) return null;
  if (!SUPPORTED_FLOW_INDEX_VERSIONS.includes(version)) return null;
  if (!dryRun) {
    upgradeIndex(index);
    fs.writeFileSync(target, JSON.stringify(index, null, 2) + "\n");
  }
  return {
    doc: ".docforge/flow-index.json",
    action: "migrate",
    detail: `flow index version -> ${FLOW_INDEX_VERSION}`,
  };
}

// Force a portfolio manifest off compact. Compact covers spine and diligence
// only, so a manifest written before that rule (or hand-edited) is corrected
// here rather than left generating a folded portfolio layer.
function constrainScaleLayout(project) {
  const record = project.scale;
  if (!record || typeof record !== "object" || record.layout !== "compact") return false;
  const resolved = layoutFor(project.tier || "diligence", "compact", { explicit: false });
  if (resolved.layout === "compact") return false;
  if (record.detected_class === undefined) record.detected_class = record.class;
  record.layout = resolved.layout;
  record.decided_by = resolved.decided_by;
  return true;
}

class AgentOnlyScopeError extends Error {}

// True for a manifest row that names an agent output Docforge 2.28 removed.
function isAgentRow(doc, group = undefined) {
  if (!isPlainObject(doc)) return false;
  const docPath = String(doc.path || "");
  return (
    (group !== undefined ? group : doc.group) === REMOVED_AGENT_GROUP
    || REMOVED_AGENT_DOC_IDS.has(doc.id)
    || isLegacyAgentPath(docPath)
  );
}

// Stop before any write when `agent-context` is the manifest's only group.
// Removing the group would leave an empty `project.groups`, and an empty scope
// means every group: the run would silently widen an agents-only manifest to
// the whole catalog. That is a scope decision for the user.
function checkAgentOnlyScope(manifest) {
  const groups = isPlainObject(manifest.project) ? manifest.project.groups : null;
  if (Array.isArray(groups) && groups.length && groups.every((group) => group === REMOVED_AGENT_GROUP)) {
    throw new AgentOnlyScopeError(
      "manifest scope is agent-context only (project.groups = "
      + "[\"agent-context\"]); Docforge 2.28 no longer writes agent documents, "
      + "and migration will not widen the scope to every group. Nothing was "
      + "changed: choose the human documentation groups to cover and re-run "
      + "`manage_manifest init --group <group>`, or delete the manifest. "
      + "Existing agent files stay on disk untouched.",
    );
  }
}

function stripOrigins(doc) {
  const selection = doc.selection;
  if (!isPlainObject(selection) || !Array.isArray(selection.origins)) return false;
  const origins = selection.origins;
  const kept = origins.filter((origin) => !(
    isPlainObject(origin)
    && (
      origin.kind === "vendor"
      || (origin.kind === "audience" && origin.id === REMOVED_AGENT_AUDIENCE)
      || ((origin.kind === "ancestor" || origin.kind === "compact") && REMOVED_AGENT_DOC_IDS.has(origin.id))
    )
  ));
  if (kept.length === origins.length) return false;
  selection.origins = kept.length ? kept : [{ kind: "dynamic", id: "docforge-2.28-migration" }];
  return true;
}

// Manifest 3.11: remove every agent-output entry an older manifest holds.
// Strips the `coding-agents` audience, `profiles.vendors`, the `agent-context`
// group from `project.groups`, the retired `project.agent_context` state,
// agent document rows, and references to them from the rows that remain.
// Never touches, records, or reports an agent file on disk: AGENTS.md,
// CLAUDE.md, and vendor shims stay the user's and Docforge ignores them.
// Returns one report per stripped row. Call checkAgentOnlyScope first.
function stripAgentOutputs(manifest, repo) {
  const reports = [];
  const project = isPlainObject(manifest.project) ? manifest.project : null;
  if (project) {
    delete project.agent_context;
    const profiles = project.profiles;
    if (isPlainObject(profiles)) {
      delete profiles.vendors;
      if (Array.isArray(profiles.audiences) && profiles.audiences.includes(REMOVED_AGENT_AUDIENCE)) {
        profiles.audiences = profiles.audiences.filter((audience) => audience !== REMOVED_AGENT_AUDIENCE);
      }
    }
    if (Array.isArray(project.groups) && project.groups.includes(REMOVED_AGENT_GROUP)) {
      project.groups = project.groups.filter((group) => group !== REMOVED_AGENT_GROUP);
    }
  }
  const docs = manifest.documents;
  if (!Array.isArray(docs)) return reports;
  const removed = docs.filter((doc) => isAgentRow(doc));
  if (removed.length) manifest.documents = docs.filter((doc) => !isAgentRow(doc));
  for (const doc of manifest.documents) {
    stripOrigins(doc);
    if (Array.isArray(doc.compact_members)) {
      const kept = doc.compact_members.filter((member) => (
        !REMOVED_AGENT_DOC_IDS.has(isPlainObject(member) ? member.id : member)
      ));
      if (kept.length !== doc.compact_members.length) doc.compact_members = kept;
    }
    const override = doc.presentation_override;
    if (isPlainObject(override) && override.primary_audience === REMOVED_AGENT_AUDIENCE) {
      delete override.primary_audience;
      if (!Object.keys(override).length) delete doc.presentation_override;
    }
  }
  for (const doc of removed) {
    reports.push({
      doc: String(doc.path || ""),
      action: "migrate",
      detail: "agent output removed in Docforge 2.28; manifest entry dropped",
    });
  }
  return reports;
}

// Forget Docforge provenance for the agent rows just stripped. The agent
// files themselves are never read or written.
function dropAgentSidecars(repo, reports) {
  for (const item of reports) {
    if (item.action === "migrate" && item.doc) store.removeEntry(repo, item.doc);
  }
}

function migrateManifestObject(manifest, repo, demoteIncomplete = false) {
  let changed = false;
  let upgradedVersion = false;
  const sourceVersion = manifest.version;
  if (MANIFEST_IN_PLACE.includes(sourceVersion) && sourceVersion !== MANIFEST_CURRENT) {
    manifest.version = MANIFEST_CURRENT;
    changed = true;
    upgradedVersion = true;
  }
  // `markdown` storage is gone: normalize the field, and the per-document
  // pass below strips whatever frontmatter that mode left behind.
  if (
    manifest.project
    && typeof manifest.project === "object"
    && manifest.project.provenance_storage !== store.STORAGE_JSON
  ) {
    manifest.project.provenance_storage = store.STORAGE_JSON;
    changed = true;
  }
  if (
    manifest.project &&
    typeof manifest.project === "object" &&
    !Array.isArray(manifest.project.unmanaged_docs)
  ) {
    manifest.project.unmanaged_docs = [];
    changed = true;
  }
  if (
    manifest.project &&
    typeof manifest.project === "object" &&
    !isPlainObject(manifest.project.scale)
  ) {
    manifest.project.scale = backfillProjectScale(repo, manifest.project.tier || "diligence");
    changed = true;
  }
  if (isPlainObject(manifest.project) && constrainScaleLayout(manifest.project)) {
    changed = true;
  }
  // Schema 3.7 added two measurement signals. Refresh them on any upgrade —
  // signals are measurements; class/layout/decided_by (possible user
  // decisions) are never re-derived.
  const scaleRecord = isPlainObject(manifest.project && manifest.project.scale)
    ? manifest.project.scale
    : null;
  if (upgradedVersion && scaleRecord) {
    const signals = scaleRecord.signals;
    if (
      !isPlainObject(signals) ||
      !("declared_dependencies" in signals) ||
      !("flow_candidates" in signals)
    ) {
      scaleRecord.signals = computeScale(repo).signals;
      changed = true;
    }
  }
  const docs = manifest.documents || [];
  if (docs.some((doc) => !doc.description)) {
    if (seedDescriptions(docs, loadCatalogMaps()).length) changed = true;
  }
  if (docs.some((doc) => !("dominant_form" in doc))) {
    if (seedDominantForms(docs, loadCatalogMaps()).length) changed = true;
  }
  for (const doc of docs) {
    const provenance = doc.provenance;
    const defaults = migrationDefaults(doc, manifest);
    if (needsProvenanceMigration(provenance)) {
      try {
        doc.provenance = pf.migrateV1ToV2(provenance, "", defaults);
      } catch {
        doc.provenance = provenanceFromManifest(doc, manifest);
      }
      changed = true;
    } else if (isConvertibleLegacy(provenance)) {
      try {
        doc.provenance = pf.migrateV1ToV2(provenance, "", defaults);
      } catch {
        doc.provenance = provenanceFromManifest(doc, manifest);
      }
      changed = true;
    } else if (!provenance || typeof provenance !== "object") {
      doc.provenance = provenanceFromManifest(doc, manifest);
      changed = true;
    }
    if (demoteIncomplete && WRITTEN.has(doc.status) && provenanceGaps(doc.provenance).length) {
      if (markForAgentRegen(doc)) changed = true;
    }
  }
  return changed;
}

function migrate(repo, manifestPath, dryRun) {
  const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`manifest must be a JSON object: ${manifestPath}`);
  }
  if (!MANIFEST_IN_PLACE.includes(raw.version)) {
    return migrateLegacy(repo, manifestPath, raw, dryRun);
  }
  const manifest = loadManifest(manifestPath, MANIFEST_LOAD);
  checkAgentOnlyScope(manifest);
  const reports = [];
  const agentReports = stripAgentOutputs(manifest, repo);
  const requireComplete = {};
  for (const doc of manifest.documents || []) {
    if (typeof doc.id === "string") requireComplete[doc.id] = WRITTEN.has(doc.status);
  }
  const objectChanged = migrateManifestObject(manifest, repo, false);
  const relativeManifest = path.relative(repo, manifestPath);
  const manifestLabel = (
    relativeManifest
    && relativeManifest !== ".."
    && !relativeManifest.startsWith(`..${path.sep}`)
  )
    ? relativeManifest.split(path.sep).join("/")
    : manifestPath;
  const removedCount = agentReports.filter((item) => item.action === "migrate").length;
  const agentDetail = removedCount ? `; ${removedCount} agent outputs removed` : "";
  const manifestChanged = objectChanged || agentReports.length > 0;
  reports.push({
    doc: manifestLabel,
    action: manifestChanged ? "migrate" : "skip",
    detail: manifestChanged
      ? `manifest version -> ${MANIFEST_CURRENT}; provenance objects normalized${agentDetail}`
      : `manifest already ${manifest.version}`,
  });
  reports.push(...agentReports);
  for (const doc of manifest.documents || []) {
    const mustComplete = Object.prototype.hasOwnProperty.call(requireComplete, doc.id)
      ? requireComplete[doc.id]
      : WRITTEN.has(doc.status);
    reports.push(migrateDocumentFile(repo, doc, manifest, dryRun, mustComplete));
  }
  if (!dryRun) {
    migrateManifestObject(manifest, repo, true);
    dropAgentSidecars(repo, agentReports);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }
  const flowIndexReport = migrateFlowIndex(repo, dryRun);
  if (flowIndexReport) reports.push(flowIndexReport);
  return {
    reports,
    changed: reports.some((item) => (
      item.action === "migrate" || item.action === "regenerate" || item.action === "failed"
    )),
  };
}

function ensureMigrated(repo, manifestPath) {
  migrate(repo, manifestPath, false);
  return loadManifest(manifestPath, MANIFEST_LOAD);
}

// ---------------------------------------------------------------------------
// Legacy manifest re-registration (any pre-3.0 version)
// ---------------------------------------------------------------------------

function legacyProfiles(overlays) {
  const profiles = {};
  for (const dimension of PROFILE_DIMENSIONS) profiles[dimension] = [];
  for (const overlay of overlays) {
    const mapping = LEGACY_OVERLAY_MAP[overlay];
    if (mapping) {
      const [dimension, profileId] = mapping;
      if (!profiles[dimension].includes(profileId)) profiles[dimension].push(profileId);
    }
  }
  if (profiles.audiences.length === 0) profiles.audiences = ["engineers", "beginners"];
  return profiles;
}

function legacyProject(manifest, repo) {
  const ctx = manifest.project_context;
  const proj = manifest.project;
  const base = ctx && typeof ctx === "object" && !Array.isArray(ctx)
    ? ctx
    : proj && typeof proj === "object" && !Array.isArray(proj)
      ? proj
      : {};
  let tier = base.tier;
  if (LEGACY_TIER_MAP[tier]) tier = LEGACY_TIER_MAP[tier];
  if (!["spine", "diligence", "portfolio"].includes(tier)) tier = "spine";
  let overlays = base.overlays;
  if (!Array.isArray(overlays)) overlays = [];
  let profiles = legacyProfiles(overlays);
  if (proj && typeof proj === "object" && proj.profiles && typeof proj.profiles === "object") {
    const merged = {};
    for (const dimension of PROFILE_DIMENSIONS) {
      merged[dimension] = Array.isArray(proj.profiles[dimension])
        ? proj.profiles[dimension].map(String)
        : [];
    }
    if (merged.audiences.length === 0) merged.audiences = profiles.audiences;
    profiles = merged;
  }
  let name = ctx && typeof ctx === "object" ? ctx.repo_name || "" : "";
  name = name || (proj && typeof proj === "object" ? proj.name : null) || path.basename(repo);
  return { tier, profiles, name, root: repo };
}

function legacyDocuments(manifest) {
  const out = [];
  const groups = manifest.document_groups;
  if (Array.isArray(groups)) {
    for (const groupObj of groups) {
      const group = groupObj && typeof groupObj === "object" ? groupObj.group : null;
      const docs = groupObj && typeof groupObj === "object" ? groupObj.documents : null;
      for (const doc of docs || []) {
        if (doc && typeof doc === "object" && !Array.isArray(doc)) {
          out.push([doc, group || "reference"]);
        }
      }
    }
    return out;
  }
  const docs = manifest.documents;
  if (Array.isArray(docs)) {
    for (const doc of docs) {
      if (doc && typeof doc === "object" && !Array.isArray(doc)) {
        out.push([doc, doc.group || "reference"]);
      }
    }
  }
  return out;
}

function legacySections(doc) {
  if (Array.isArray(doc.sections)) return doc.sections;
  const provenance = doc.provenance;
  if (provenance && typeof provenance === "object" && !Array.isArray(provenance)) {
    if (Array.isArray(provenance.sections)) return provenance.sections;
  }
  return [];
}

function legacyEmbeddedProvenance(doc) {
  const provenance = doc.provenance;
  if (
    provenance && typeof provenance === "object" && !Array.isArray(provenance)
    && pf.SUPPORTED_SCHEMA_VERSIONS.has(provenance.schema) && typeof provenance.doc_id === "string"
  ) {
    return provenance;
  }
  return null;
}

function normalizeLegacyOrigins(origins) {
  const out = [];
  for (const origin of origins || []) {
    if (!origin || typeof origin !== "object" || Array.isArray(origin)) continue;
    const kind = origin.kind;
    const originId = origin.id;
    if (kind === "overlay") {
      const mapping = LEGACY_OVERLAY_MAP[originId];
      if (!mapping) continue;
      const [dimension, profileId] = mapping;
      out.push({ kind: dimension === "shapes" ? "shape" : "audience", id: profileId });
      continue;
    }
    if (ORIGIN_KINDS.has(kind) && typeof originId === "string") {
      out.push({ kind, id: originId });
    }
  }
  return out;
}

function loadCatalogMaps() {
  const byId = {};
  const byType = {};
  const byPath = {};
  for (const row of queryCatalog.loadIndex().document_types) {
    const detail = queryCatalog.loadType(row.id);
    byId[detail.id] = detail;
    (byType[detail.type] = byType[detail.type] || []).push(detail);
    if (detail.path) byPath[detail.path] = detail;
  }
  return { byId, byType, byPath };
}

function matchDefinition(maps, docId, legacyType, docPath) {
  if (maps.byId[docId]) return maps.byId[docId];
  const candidates = maps.byType[legacyType] || [];
  if (candidates.length === 1) return candidates[0];
  return maps.byPath[docPath] || null;
}

/** The graph provider to stamp on adopted written documents (schema 2.0 requires
 * one).
 *
 * A recorded lock wins: manifest["graph"] is the provider the user chose, so
 * re-probing here would stamp adopted documents with a provider they declined.
 * Only a genuinely lock-free legacy manifest falls through to detection, and that
 * detection goes through the registry rather than a hardcoded directory ladder —
 * the old ladder claimed gitnexus had `flow: "native"` from the mere presence of
 * a `.gitnexus/` directory, with no artifact and no capability check. */
function probeCodeGraph(repo, manifest) {
  const lock = (manifest || {}).graph;
  if (lock && typeof lock === "object" && lock.provider && lock.flow) {
    return { provider: String(lock.provider), flow: String(lock.flow) };
  }
  const [source] = resolveFirstReady(repo, "code_graph");
  if (!source) return { provider: "none", flow: "none" };
  return { provider: source.name, flow: flowCapabilityOf(repo, source.name) };
}

function provenanceFromLegacySections(sections, docId, docPath, generatedAt, tier, graph, targetDepth, version) {
  const normalized = pf.normalizeSections(
    sections
      .filter((section) => section && typeof section === "object" && !Array.isArray(section))
      .map((section) => ({ id: section.id, sources: section.sources })),
  );
  return {
    schema: pf.SCHEMA_VERSION,
    doc_id: docId,
    path: docPath,
    generated_at: generatedAt,
    generator: { name: pf.GENERATOR_NAME, version },
    tier,
    target_depth: targetDepth,
    graph: { provider: graph.provider, flow: graph.flow },
    sections: normalized,
  };
}

function normalizeEmbedded(embedded) {
  return { ...embedded, sections: pf.normalizeSections(embedded.sections) };
}

function provenanceForLegacyFile(repo, docId, docPath, sections, graph, generatedAt, tier, targetDepth, version, embedded) {
  const target = path.join(repo, docPath);
  const text = fs.readFileSync(target, "utf8");
  const parsed = pf.parseFrontmatter(text);
  const defaults = { doc_id: docId, path: docPath, generated_at: generatedAt, tier, target_depth: targetDepth };
  if (parsed.state === "ok" && parsed.provenance && typeof parsed.provenance === "object") {
    return { provenance: parsed.provenance, detail: `already schema ${parsed.provenance.schema}`, needsRewrite: false };
  }
  if ((parsed.state === "legacy" || parsed.state === "obsolete") && parsed.provenance) {
    try {
      const migrated = pf.migrateV1ToV2(parsed.provenance, bodyForRewrite(text), defaults);
      return { provenance: migrated, detail: `frontmatter migrated to schema ${pf.SCHEMA_VERSION}`, needsRewrite: true };
    } catch (error) {
      return {
        provenance: embedded ? normalizeEmbedded(embedded) : provenanceFromLegacySections(
          sections, docId, docPath, generatedAt, tier, graph, targetDepth, version,
        ),
        detail: `frontmatter conversion failed (${error.message}); provenance from manifest`,
        needsRewrite: true,
      };
    }
  }
  if (parsed.state === "unparseable") {
    return {
      provenance: embedded ? normalizeEmbedded(embedded) : provenanceFromLegacySections(
        sections, docId, docPath, generatedAt, tier, graph, targetDepth, version,
      ),
      detail: "frontmatter unparseable; provenance from manifest",
      needsRewrite: true,
    };
  }
  if (embedded) {
    return { provenance: normalizeEmbedded(embedded), detail: "provenance 2.0 carried from manifest", needsRewrite: true };
  }
  if (Array.isArray(sections) && sections.length) {
    return {
      provenance: provenanceFromLegacySections(sections, docId, docPath, generatedAt, tier, graph, targetDepth, version),
      detail: "provenance from manifest sections",
      needsRewrite: true,
    };
  }
  return {
    provenance: pf.scaffoldProvenance(docId, docPath, {
      tier,
      target_depth: targetDepth,
      provider: graph.provider,
      flow: graph.flow,
      generated_at: generatedAt,
    }),
    detail: "no provenance evidence; scaffolded",
    needsRewrite: true,
  };
}

function buildLegacyEntry(definition, legacyDoc, docPath, group, status, provenance, generatedAt, tier, writeOrder, version) {
  const id = String(legacyDoc.id || "");
  let provenanceMode = legacyDoc.provenance_mode;
  if (provenanceMode !== "sections" && provenanceMode !== "manifest") {
    provenanceMode = "sections";
  }
  const targetDepth = legacyDoc.target_depth || (definition && definition.target_depth) || "orientation";
  let selection = legacyDoc.selection;
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) selection = {};
  let origins = normalizeLegacyOrigins(selection.origins);
  if (origins.length === 0) origins = [{ kind: "dynamic", id: `legacy-v${version}` }];
  const evidence = Array.isArray(selection.evidence) ? selection.evidence : [];
  let requires = legacyDoc.requires;
  if (!Array.isArray(requires)) requires = [...((definition && definition.requires) || [])];
  let writeOrderValue = legacyDoc.write_order;
  if (typeof writeOrderValue !== "number") {
    writeOrderValue = (definition && definition.write_order) || writeOrder;
  }
  const base = {
    id,
    title: legacyDoc.title || (definition && definition.title)
      || id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    path: docPath,
    group,
    selection: { origins, evidence },
    status,
    requires,
    scaffold_template: legacyDoc.scaffold_template || legacyDoc.template
      || (definition && definition.template_file) || "generic.md",
    instruction_file: Object.prototype.hasOwnProperty.call(legacyDoc, "instruction_file")
      ? legacyDoc.instruction_file
      : (definition && definition.instruction_file) || null,
    target_depth: targetDepth,
    write_order: writeOrderValue,
    provenance_mode: provenanceMode,
    audit_profile: legacyDoc.audit_profile || (definition && definition.audit_profile) || "standard",
    provenance: provenance || pf.scaffoldProvenance(id, docPath, {
      tier,
      target_depth: targetDepth,
      generated_at: generatedAt,
    }),
    audit: null,
  };
  if (legacyDoc.type) {
    base.type = legacyDoc.type;
  } else if (definition) {
    base.type = definition.type || "generic";
  } else {
    base.type = "generic";
  }
  const contractRevision = legacyDoc.contract_revision || (definition && definition.contract_revision);
  if (contractRevision) base.contract_revision = contractRevision;
  return base;
}

function migrateLegacy(repo, manifestPath, manifest, dryRun) {
  const version = String(manifest.version || "unknown");
  const reports = [];
  const maps = loadCatalogMaps();
  const project = legacyProject(manifest, repo);
  const generatedAt = manifest.generated_at || new Date().toISOString();
  const graph = probeCodeGraph(repo, manifest);
  const newManifest = {
    version: MANIFEST_CURRENT,
    generated_at: generatedAt,
    project: {
      name: project.name,
      root: project.root,
      tier: project.tier,
      scale: backfillProjectScale(repo, project.tier),
      profiles: project.profiles,
      provenance_storage: store.STORAGE_JSON,
      unmanaged_docs: [],
    },
    discovery: [],
    discovery_gate: null,
    documents: [],
    metadata: {},
  };
  // Defensive: this path rebuilds the manifest from scratch, so anything not
  // named here is dropped. Pre-3.0 manifests predate the lock convention and
  // carry no `graph`, so today this is a no-op — but a rebuild that silently
  // unlocked the provider would send every later step back to registry priority,
  // the exact substitution the lock exists to prevent. In-place upgrades
  // (migrateManifestObject) mutate and already preserve it. Passed through
  // untouched rather than synthesizing a `locked_at`: the schema requires
  // provider/flow/locked_at and forbids extra keys.
  const existingLock = manifest.graph;
  if (
    existingLock &&
    typeof existingLock === "object" &&
    ["provider", "flow", "locked_at"].every((key) => key in existingLock)
  ) {
    newManifest.graph = existingLock;
  }
  let adopted = 0;
  let keptPlanned = 0;
  let skipped = 0;
  let failed = 0;
  let fallback = 0;
  let writeOrder = 1000;
  const agentRows = [];
  for (const [legacyDoc, group] of legacyDocuments(manifest)) {
    const docId = String(legacyDoc.id || "");
    const docPath = String(legacyDoc.path || "");
    if (isAgentRow(legacyDoc, group)) {
      // Agent outputs are not re-registered: their files stay untouched.
      agentRows.push({ id: docId, path: docPath, group: REMOVED_AGENT_GROUP });
      continue;
    }
    let legacyStatus = legacyDoc.status || "planned";
    if (!STATUSES.includes(legacyStatus)) legacyStatus = "planned";
    const sections = legacySections(legacyDoc);
    const embedded = legacyEmbeddedProvenance(legacyDoc);
    const definition = matchDefinition(maps, docId, legacyDoc.type, docPath);
    writeOrder += 1;
    if (legacyStatus === "skipped") {
      newManifest.documents.push(
        buildLegacyEntry(definition, legacyDoc, docPath, group, "skipped", null, generatedAt, project.tier, writeOrder, version),
      );
      skipped += 1;
      reports.push({ doc: docPath, action: "skip", detail: "kept skipped" });
      continue;
    }
    if (!docPath || !fs.existsSync(path.join(repo, docPath)) || !fs.statSync(path.join(repo, docPath)).isFile()) {
      if (WRITTEN.has(legacyStatus)) {
        failed += 1;
        reports.push({ doc: docPath, action: "failed", detail: "file absent; agent must regenerate" });
      }
      newManifest.documents.push(
        buildLegacyEntry(definition, legacyDoc, docPath, group, "planned", null, generatedAt, project.tier, writeOrder, version),
      );
      keptPlanned += 1;
      continue;
    }
    if (!WRITTEN.has(legacyStatus)) {
      newManifest.documents.push(
        buildLegacyEntry(definition, legacyDoc, docPath, group, legacyStatus, null, generatedAt, project.tier, writeOrder, version),
      );
      keptPlanned += 1;
      reports.push({ doc: docPath, action: "migrate", detail: `kept ${legacyStatus}` });
      continue;
    }
    const targetDepth = legacyDoc.target_depth || (definition && definition.target_depth) || "orientation";
    const { provenance, detail, needsRewrite } = provenanceForLegacyFile(
      repo, docId, docPath, sections, graph, generatedAt, project.tier, targetDepth, version, embedded,
    );
    let status = legacyStatus === "complete" ? "generated" : legacyStatus;
    if (!WRITTEN.has(status)) status = "generated";
    if (!definition) fallback += 1;
    newManifest.documents.push(
      buildLegacyEntry(definition, legacyDoc, docPath, group, status, provenance, generatedAt, project.tier, writeOrder, version),
    );
    adopted += 1;
    const entryDetail = definition
      ? `adopted as ${status} (${detail})`
      : `adopted as ${status} without catalog match (${detail})`;
    reports.push({ doc: docPath, action: "migrate", detail: entryDetail });
    if (needsRewrite && WRITTEN.has(status) && docPath.endsWith(".md") && !dryRun) {
      const target = path.join(repo, docPath);
      const text = fs.readFileSync(target, "utf8");
      writeOutput(repo, legacyDoc, text, provenance, dryRun);
    }
  }
  newManifest.documents.push(...agentRows);
  const agentReports = stripAgentOutputs(newManifest, repo);
  if (!dryRun) {
    dropAgentSidecars(repo, agentReports);
    fs.writeFileSync(manifestPath, dumpJson(newManifest), "utf8");
  }
  let manifestLabel;
  try {
    manifestLabel = path.relative(repo, manifestPath);
  } catch {
    manifestLabel = manifestPath;
  }
  reports.unshift({
    doc: manifestLabel,
    action: "migrate",
    detail: `manifest version -> ${MANIFEST_CURRENT}; re-registered from ${version} ` +
      `(${adopted} adopted, ${keptPlanned} planned/in-progress, ${skipped} skipped, ${failed} failed, ${fallback} generic)`,
  });
  reports.splice(1, 0, ...agentReports);
  const flowIndexReport = migrateFlowIndex(repo, dryRun);
  if (flowIndexReport) reports.push(flowIndexReport);
  return { reports, changed: Boolean(adopted || keptPlanned || failed || agentReports.length) };
}

function main(argv) {
  const args = { repo: null, manifest: null, dryRun: false, report: false };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--repo") args.repo = argv[++i];
    else if (arg === "--manifest") args.manifest = argv[++i];
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--report") args.report = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node migrate_metadata.js --repo <repo> [--manifest <path>] [--dry-run] [--report]");
      return 0;
    } else {
      return fail(`unknown argument: ${arg}`, 2);
    }
  }
  if (!args.repo) return fail("--repo is required", 2);
  const repo = path.resolve(args.repo);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    return fail(`not a directory: ${args.repo}`, 2);
  }
  let manifestPath = args.manifest
    ? path.resolve(repo, args.manifest)
    : path.join(repo, ".docforge", "manifest.json");
  if (args.manifest && !fs.existsSync(manifestPath) && path.isAbsolute(args.manifest)) {
    manifestPath = args.manifest;
  }
  try {
    const { reports, changed } = migrate(repo, manifestPath, args.dryRun);
    const migrated = reports.filter((item) => item.action === "migrate").length;
    const regenerated = reports.filter((item) => item.action === "regenerate").length;
    const failed = reports.filter((item) => item.action === "failed");
    const missing = reports.filter((item) => item.action === "missing");
    if (args.report || args.dryRun) {
      console.log(JSON.stringify({ changed, results: reports }, null, 2));
    } else {
      console.log(
        `Migrated ${migrated} metadata targets; regenerated ${regenerated}; failed ${failed.length}.`,
      );
      for (const item of missing) {
        console.log(`MISSING  ${item.doc}  (${item.detail})`);
      }
      for (const item of reports) {
        if (item.action === "regenerate") {
          console.log(`REGENERATED  ${item.doc}  (${item.detail})`);
        } else if (item.action === "failed") {
          console.log(`FAILED  ${item.doc}  (${item.detail})`);
        }
      }
    }
    return (missing.length || failed.length) ? 1 : 0;
  } catch (error) {
    return fail(error.message, 2);
  }
}

if (require.main === module) {
  process.exit(main(process.argv));
}

module.exports = {
  main,
  migrate,
  ensureMigrated,
  loadManifest,
  needsProvenanceMigration,
  provenanceFromManifest,
  provenanceGaps,
  markForAgentRegen,
  stripAgentOutputs,
  checkAgentOnlyScope,
  isAgentRow,
  MANIFEST_CURRENT,
};
