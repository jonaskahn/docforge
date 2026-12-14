"use strict";
/**
 * Document roles shared by the audit, the fact ledger, and migration.
 *
 * A router's only content is one introductory sentence and its child table, so
 * it owns no fact and is never compared for duplicated content. The set is the
 * one `scaffold_docs --audit` uses for its README child-coverage check.
 *
 * Legacy agent files (AGENTS.md, CLAUDE.md, vendor shims, docs/agents/) are
 * left on disk untouched and ignored: never tracked, reported, archived, or
 * audited.
 */

const INDEX_TYPES = new Set([
  "folder-index", "docs-index", "portfolio-index", "portfolio-decisions-index",
  "ba-index", "po-index", "decision-index", "flow-index",
]);
// A merged compact file replaces its folder's index and inherits its routing
// duty; it is not in INDEX_TYPES because it is not otherwise an index -- it
// hosts its members' facts.
const COMPACT_TYPE = "compact-doc";
const INACTIVE_STATUSES = new Set(["skipped", "retired"]);

function isRouter(doc) {
  return INDEX_TYPES.has(doc.type);
}

// Files older Docforge releases wrote for AI coding agents.
const LEGACY_AGENT_PATHS = new Set([
  "AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "docs/agents.md",
  ".claude/settings.json", "CONVENTIONS.md", "GEMINI.md",
  ".codex/instructions.md", ".github/copilot-instructions.md",
  ".cursor/rules/agents.mdc", ".windsurf/rules/agents.md",
]);
const LEGACY_AGENT_PREFIXES = [".claude/", ".agents/", "docs/agents/"];

// True for a repository-relative path Docforge ignores as an agent file.
function isLegacyAgentPath(value) {
  let rel = String(value || "").replace(/\\/g, "/");
  while (rel.startsWith("./")) rel = rel.slice(2);
  return LEGACY_AGENT_PATHS.has(rel) || LEGACY_AGENT_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

module.exports = {
  INDEX_TYPES, COMPACT_TYPE, INACTIVE_STATUSES, isRouter,
  LEGACY_AGENT_PATHS, LEGACY_AGENT_PREFIXES, isLegacyAgentPath,
};
