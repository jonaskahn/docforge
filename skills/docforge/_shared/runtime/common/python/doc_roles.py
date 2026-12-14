"""Document roles shared by the audit, the fact ledger, and migration.

A router's only content is one introductory sentence and its child table, so
it owns no fact and is never compared for duplicated content. The set is the
one `scaffold_docs --audit` uses for its README child-coverage check.

Legacy agent files (AGENTS.md, CLAUDE.md, vendor shims, docs/agents/) are
left on disk untouched and ignored: never tracked, reported, archived, or
audited."""

from __future__ import annotations

INDEX_TYPES = frozenset({
    "folder-index", "docs-index", "portfolio-index", "portfolio-decisions-index",
    "ba-index", "po-index", "decision-index", "flow-index",
})
# A merged compact file replaces its folder's index and inherits its routing
# duty; it is not in INDEX_TYPES because it is not otherwise an index -- it
# hosts its members' facts.
COMPACT_TYPE = "compact-doc"
INACTIVE_STATUSES = frozenset({"skipped", "retired"})


def is_router(doc: dict) -> bool:
    return doc.get("type") in INDEX_TYPES


# Files older Docforge releases wrote for AI coding agents.
LEGACY_AGENT_PATHS = frozenset({
    "AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "docs/agents.md",
    ".claude/settings.json", "CONVENTIONS.md", "GEMINI.md",
    ".codex/instructions.md", ".github/copilot-instructions.md",
    ".cursor/rules/agents.mdc", ".windsurf/rules/agents.md",
})
LEGACY_AGENT_PREFIXES = (".claude/", ".agents/", "docs/agents/")


def is_legacy_agent_path(path: str) -> bool:
    """True for a repository-relative path Docforge ignores as an agent file."""
    path = str(path or "").replace("\\", "/")
    while path.startswith("./"):
        path = path[2:]
    return path in LEGACY_AGENT_PATHS or path.startswith(LEGACY_AGENT_PREFIXES)
