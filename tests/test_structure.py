"""Repository structure: SKILL.md content, budgets, routers, and link integrity.

Coverage grows phase by phase per the context-bounded refactor: budget/router/
link checks are added once SKILL.md and the catalog routers actually exist in
their target shape (see tests/README.md).
"""

from __future__ import annotations

import json
import re
import subprocess
import unittest
from pathlib import Path

from _support import ROOT, run


SKILL_ROOT = ROOT / "skills" / "docforge"
SHARED_ROOT = ROOT / "skills" / "docforge" / "_shared"

AGENT_PLACEHOLDER = re.compile(r"\$\{CLAUDE_(?:PLUGIN_ROOT|SKILL_DIR)\}")
LINK = re.compile(r"\[[^\]]*\]\(([^)]+)\)")


def compact_whitespace(text: str) -> str:
    """Normalize prose wrapping without discarding meaningful punctuation."""
    return " ".join(text.split())


class CatalogFormAllowlistTests(unittest.TestCase):
    def test_dominant_form_allowlist_matches_across_schema_python_js(self) -> None:
        """The dominant_form allowlist is intentionally duplicated in three
        places (JSON Schema enum, Python set, JS set) for validation speed at
        each call site; this test is the guard against them drifting apart."""
        schema = json.loads((SHARED_ROOT / ".metadata" / "catalog-schema.json").read_text(encoding="utf-8"))
        schema_forms = set(schema["definitions"]["document"]["properties"]["dominant_form"]["enum"])

        from runtime.catalog.python.query_catalog import ALLOWED_DOMINANT_FORMS as py_forms

        node = subprocess.run(
            [
                "node", "-e",
                "const m=require(process.argv[1]); console.log(JSON.stringify([...m.ALLOWED_DOMINANT_FORMS]));",
                str(SHARED_ROOT / "runtime" / "catalog" / "js" / "query_catalog.js"),
            ],
            text=True, capture_output=True, check=True,
        )
        js_forms = set(json.loads(node.stdout))

        self.assertEqual(schema_forms, py_forms)
        self.assertEqual(py_forms, js_forms)

    def test_answer_shape_allowlist_matches_across_schema_python_js(self) -> None:
        """The closed shape vocabulary (`references/document-shapes.md`) is
        duplicated in three places (JSON Schema enum, Python set, JS set) for
        validation speed at each call site; this test is the guard against
        them drifting apart."""
        schema = json.loads((SHARED_ROOT / ".metadata" / "catalog-schema.json").read_text(encoding="utf-8"))
        schema_shapes = set(schema["definitions"]["document"]["properties"]["answer_shape"]["enum"])

        from runtime.catalog.python.query_catalog import ALLOWED_ANSWER_SHAPES as py_shapes

        node = subprocess.run(
            [
                "node", "-e",
                "const m=require(process.argv[1]); console.log(JSON.stringify([...m.ALLOWED_ANSWER_SHAPES]));",
                str(SHARED_ROOT / "runtime" / "catalog" / "js" / "query_catalog.js"),
            ],
            text=True, capture_output=True, check=True,
        )
        js_shapes = set(json.loads(node.stdout))

        self.assertEqual(schema_shapes, py_shapes)
        self.assertEqual(py_shapes, js_shapes)


class SkillContentTests(unittest.TestCase):
    def test_skill_md_routes_to_intake_workflow(self) -> None:
        """SKILL.md stays compact; the intake procedure itself lives in workflows/intake.md."""
        skill = (SKILL_ROOT / "SKILL.md").read_text(encoding="utf-8")
        self.assertIn("./_shared/workflows/intake.md", skill)
        self.assertIn("./_shared/rules.md", skill)
        self.assertNotIn("Ask exactly one applicable question at a time", skill)
        self.assertNotIn("[1] Starter", skill)
        self.assertNotIn("Reply with, for example: `2 R`", skill)
        rules = (SHARED_ROOT / "rules.md").read_text(encoding="utf-8")
        self.assertIn("Provider sufficiency rule", rules)
        self.assertIn("missing competing providers are\nnormal", rules)

    def test_intake_workflow_requires_interactive_scope_intake(self) -> None:
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("## Bare `/docforge` invocation", intake)
        self.assertIn("interactive intake", intake)
        self.assertIn("## Discovery brief", intake)
        self.assertIn("**before** any scope questions", intake)
        self.assertIn("Never present scope questions without", intake)
        self.assertIn("**Recommended** vs **also possible**", intake)
        self.assertIn("present one turn's", intake)
        self.assertIn("unresolved questions together", intake)
        self.assertIn("Collect each turn's applicable answers as one response.", intake)
        for question in (
            "Goal or action",
            "Documentation layout",
            "Documentation tier",
            "Repository profiles",
            "Output audience",
            "Graph source, only when unresolved",
            "Execution mode",
        ):
            self.assertIn(question, intake)
        self.assertIn(
            "**Documentation layout.** Turn 1 resolves layout",
            intake,
        )
        self.assertIn("never deferred to Turn 2.", intake)
        self.assertIn("multi-select per applicable dimension", intake)
        self.assertIn("never silent-confirm", intake)
        self.assertIn("Never silent-confirm detections or gate judgments", intake)
        self.assertIn("never apply that default", intake)
        self.assertIn("audience-only follow-up", intake)
        self.assertIn("add more", intake)
        self.assertIn("suitable missing", intake)
        self.assertIn("## Revise selection changes", intake)
        self.assertIn("Never present a `Keep` choice", intake)
        self.assertIn("`Change to <other tier>`", intake)
        self.assertIn("`Add <value>`", intake)
        self.assertIn("`Remove <value>`", intake)
        self.assertIn("explicit confirmation before reconciling", intake)
        self.assertIn("Business analysts (BA)", intake)
        self.assertIn("Product owners (PO)", intake)
        self.assertNotIn("Coding agents", intake)
        self.assertIn("all six", intake)
        self.assertIn("never drop BA/PO from the", intake)
        self.assertIn("`/docforge-revise flow`", intake)
        self.assertIn("Auto-accept (permissionless)", intake)
        self.assertIn("mode-only follow-up", intake)
        self.assertIn("every selected audience", intake)
        self.assertIn("Always wait for", intake)
        self.assertIn("including when Auto-accept was", intake)
        self.assertNotIn("Ask exactly one applicable question at a time", intake)
        self.assertNotIn("[1] Starter", intake)
        self.assertNotIn("Reply with, for example: `2 R`", intake)
        self.assertIn("Never initialize a manifest", intake)
        self.assertIn("Engineers + Beginners", intake)
        self.assertIn("Missing competitors are normal", intake)
        self.assertIn("/docforge-revise flow", intake)

    def test_intake_asks_layout_in_its_own_turn(self) -> None:
        """Layout must be settled before anything that describes the tree it
        shapes. A single combined pack is what dropped the layout control and
        made the user pick Tier first; the two-turn contract is the fix and
        must stay asserted at the single-sentence level."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("## Turn structure", intake)
        self.assertIn("### Turn 1 — Direction", intake)
        self.assertIn("### Turn 2 — Scope", intake)
        self.assertIn(
            "- Never present layout in the same turn as tier, profiles, audiences,",
            intake,
        )
        self.assertIn("- Open Turn 2 only after Turn 1 is answered.", intake)
        self.assertIn(
            "- Turn 2 never re-presents Goal or Layout as controls;",
            intake,
        )
        self.assertIn(
            "Never merge it into Turn 1.",
            intake,
        )
        turn_one = intake.index("### Turn 1 — Direction")
        turn_two = intake.index("### Turn 2 — Scope")
        self.assertLess(turn_one, turn_two)
        self.assertLess(intake.index("**Documentation layout.**"), turn_two)
        for later in (
            "**Documentation tier.**",
            "**Repository profiles.**",
            "**Output audience.**",
            "**Execution mode.**",
        ):
            self.assertLess(turn_two, intake.index(later), later)
        # revise inherits the same split
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("Revise uses the same two-turn split as a fresh start", revision)

    def test_intake_profile_dimensions_have_distinct_labels(self) -> None:
        """Shapes/Platforms/Frameworks/Concerns rendered as four near-identical
        peer controls. The user-facing labels now name their own axis; catalog
        ids and CLI flags are unchanged."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        for label, dimension, question in (
            ("**Delivers**", "`shape`", "What does this repository deliver?"),
            ("**Runs on**", "`platform`", "Where does it run?"),
            ("**Built with**", "`framework`", "What is it built with?"),
            ("**Behaviors**", "`concern`", "What cross-cutting behavior does it have?"),
        ):
            row = next(
                line for line in intake.splitlines()
                if line.startswith(f"   | {label} |")
            )
            self.assertIn(dimension, row)
            self.assertIn(question, row)
        self.assertIn("first clause stating its axis", intake)
        self.assertIn(
            "Two dimensions must never",
            intake,
        )
        self.assertIn("must never share question text", intake)
        self.assertIn("only candidate —", intake)
        self.assertIn('keep the "these are weak candidates"', intake)

    def test_agent_output_surface_is_gone_from_the_skill(self) -> None:
        """Docforge 2.28 writes documentation for human readers only: the reader
        pick, vendor fan-out, agent gate, and agent-only rules are removed. Only
        the graph-provider safety rule and the notes that existing agent files
        are ignored still name agent files."""
        self.assertFalse((SHARED_ROOT / "references" / "profiles" / "audience-coding-agents.md").exists())
        self.assertFalse((SHARED_ROOT / "content" / "agent-context").exists())
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        flags = (SHARED_ROOT / "flags.md").read_text(encoding="utf-8")
        help_text = (SHARED_ROOT / "help.md").read_text(encoding="utf-8")
        rules = compact_whitespace((SHARED_ROOT / "rules.md").read_text(encoding="utf-8"))
        for text in (intake, planning, revision, flags, help_text):
            self.assertNotIn("Target readers", text)
            self.assertNotIn("Vendor fan-out", text)
            self.assertNotIn("Agent-context selection gate", text)
            self.assertNotIn("--vendor", text)
            self.assertNotIn("coding-agents", text)
        self.assertNotIn("Agent-context outputs", rules)
        self.assertIn(
            "State a fact once in the document whose reader question owns it; link from others.",
            rules,
        )
        hits = []
        for path in sorted(SHARED_ROOT.rglob("*.md")):
            if "runtime" in path.relative_to(SHARED_ROOT).parts[:1]:
                continue
            text = path.read_text(encoding="utf-8")
            if "AGENTS.md" in text or "CLAUDE.md" in text:
                hits.append(path.relative_to(SHARED_ROOT).as_posix())
        self.assertEqual(
            hits,
            ["references/docs-tree.md", "references/graph/graph-sources.md", "workflows/validation.md"],
        )
        for rel in ("references/docs-tree.md", "workflows/validation.md"):
            note = compact_whitespace((SHARED_ROOT / rel).read_text(encoding="utf-8"))
            self.assertIn("left on disk untouched and ignored", note, rel)

    def test_revise_area_is_a_work_filter_not_a_scope_change(self) -> None:
        """Passing `--group` to reconcile for an `<area>` revise would nominate
        the entire rest of the written tree for retirement."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn("### Area scope is not group scope", revision)
        self.assertIn("`/docforge-revise <area>` never passes `--group`", prose)
        self.assertIn("`project.groups` is a **persistent scope**", prose)
        self.assertIn("`<area>` is a **transient work filter**", prose)
        # `flow` is the pipeline keyword, never a group name.
        self.assertIn("`flow` and `flows` are **reserved**", prose)
        self.assertNotIn("### Agent-context revision", revision)
        self.assertNotIn("### Agent-context mode change", revision)
        for obsolete in ("agent_context_mode", "agent-mode", "--decision convert"):
            self.assertNotIn(obsolete, revision)

    def test_compact_excludes_portfolio_across_instruction_files(self) -> None:
        """Compact covers Spine and Diligence only; a Portfolio root is always
        standard. This spans docs-tree.md (the rule), portfolio.md (why, plus
        member independence), intake.md (both turns), planning.md, and
        revision.md (the tier-change transition) -- one place each, no
        restatement."""
        docs_tree = (SHARED_ROOT / "references" / "docs-tree.md").read_text(encoding="utf-8")
        self.assertIn("| `compact` | ✓ | ✓ | **✗** |", docs_tree)
        self.assertIn("A Portfolio root is always `standard`.", docs_tree)
        self.assertIn("decided_by: \"tier-constraint\"", docs_tree)
        self.assertIn("A member may be compact while", docs_tree)
        self.assertNotIn("both\navailable at **every** tier", docs_tree)

        portfolio = (SHARED_ROOT / "references" / "portfolio.md").read_text(encoding="utf-8")
        self.assertIn("## Layout", portfolio)
        self.assertIn("A Portfolio root is always `standard`.", portfolio)
        self.assertIn("A member may be compact while", portfolio)

        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn(
            "| Goal is Portfolio, or the invocation names the `portfolio` tier | **Not asked.**",
            intake,
        )
        self.assertIn("Compact excludes Portfolio.", intake)
        self.assertIn(
            "Portfolio (requires standard layout — selecting it changes\n   your layout from compact to standard)",
            intake,
        )
        self.assertIn(
            "Layout: standard (required by Portfolio tier —\nthe compact pick from Turn 1 does not apply)",
            intake,
        )

        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        self.assertIn("rejects `--tier portfolio --layout compact`", planning)

        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("Changing the tier **to** `portfolio` on a compact manifest", revision)
        self.assertIn("decided_by: \"tier-constraint\"", revision)

    def test_compact_tree_is_documented_as_bounded_by_layout_and_tier(self) -> None:
        """The property the layout exists for, stated where an agent reading
        the corpus will hit it. Before this, only compact Spine had a
        documented tree and nothing said a confirmed profile costs no files --
        so a run could quietly emit 44 "compact" documents."""
        docs_tree = (SHARED_ROOT / "references" / "docs-tree.md").read_text(encoding="utf-8")
        self.assertIn(
            "**In compact layout the file count is a function of layout and tier alone.**",
            docs_tree,
        )
        self.assertIn("Compact Diligence (15 files, down from 34)", docs_tree)
        self.assertIn("Compact Spine (8 files, down from 15)", docs_tree)
        # The rule this replaced said the opposite; it must not survive.
        self.assertNotIn("Profile-driven and\naudience-driven documents never do", docs_tree)
        for cap in ("COMPACT_CORE_CAP", "COMPACT_SECTION_CAP", "COMPACT_DYNAMIC_CAP"):
            self.assertIn(cap, docs_tree)
        self.assertIn("**A group that exceeds `COMPACT_SECTION_CAP` spills.**", docs_tree)

        composition = (SHARED_ROOT / "references" / "document-composition.md").read_text(encoding="utf-8")
        self.assertIn("### Depth brakes", composition)
        for cap in ("COMPACT_CORE_CAP", "COMPACT_SECTION_CAP", "COMPACT_DYNAMIC_CAP"):
            self.assertIn(cap, composition)
        # The old rule forbade folding a group with dynamic children, which is
        # exactly what docs/flows.md and docs/decisions.md now do.
        self.assertNotIn("Demote only when the group's indexes have no dynamic children", composition)

    def test_compact_caps_agree_between_prose_and_both_runtimes(self) -> None:
        composition = (SHARED_ROOT / "references" / "document-composition.md").read_text(encoding="utf-8")
        for cap, value in (
            ("COMPACT_CORE_CAP", 8),
            ("COMPACT_SECTION_CAP", 14),
            ("COMPACT_DYNAMIC_CAP", 6),
        ):
            self.assertIn(f"| `{cap}` | {value} |", composition)
            python_source = (SHARED_ROOT / "runtime" / "catalog" / "python" / "query_catalog.py").read_text(encoding="utf-8")
            js_source = (SHARED_ROOT / "runtime" / "catalog" / "js" / "query_catalog.js").read_text(encoding="utf-8")
            self.assertIn(f"{cap} = {value}", python_source)
            self.assertIn(f"const {cap} = {value};", js_source)

    def test_intake_confirmation_summary_previews_projected_document_count(self) -> None:
        """Most dimensions cost nothing in document count -- a platform, a
        framework, or most concerns only shift narrative emphasis -- while one
        audience can carry a third of the tree. The user has no way to see
        that from the question pack alone, so the confirmation summary reports
        it via the read-only `preview` subcommand before the user commits."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("manage_manifest.{py,js} preview", intake)
        self.assertIn("Projected tree size", intake)
        self.assertIn("**25% or", intake)
        self.assertIn("report, never a gate", intake)
        self.assertIn("never a gate: never blocks", intake)

    def test_revision_workflow_covers_revise_flow(self) -> None:
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("`/docforge-revise flow`", revision)
        self.assertIn("Suitable missing audiences", revision)
        self.assertIn("selection.audiences", revision)
        self.assertIn("main-priority", revision)
        self.assertIn("`../references/graph/flow-derivation.md`", revision)
        self.assertIn('"Flow pipeline"', revision)
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("offer `Change to <other tier>`", intake)
        self.assertIn("`Add <value>` for unselected values", intake)

    def test_revision_questions_are_delta_aware_not_a_reflexive_full_ask(self) -> None:
        """Revise scales its question pack to what actually changed instead
        of always re-asking Tier/Profiles/Output audience on every run.
        intake.md owns the exact per-dimension rule; revision.md links to it
        rather than restating it (de-duplicated)."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("**delta-aware**", revision)
        self.assertIn('[`intake.md`](intake.md) "Scope intake" owns the exact per-dimension rule', revision)
        self.assertNotIn("exactly like a fresh start", revision)
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("never a reflexive full", intake)
        self.assertIn(
            "`/docforge-revise flow` / `<area>` / `all`",
            intake,
        )
        self.assertIn("tier-change request", intake)
        self.assertIn("dimensions with a delta", intake)
        self.assertIn("skip their controls; show one confirmation", intake)
        self.assertNotIn("exactly like a fresh start", intake)

    def test_weak_candidates_never_open_a_revise_control(self) -> None:
        """A weak-cues-only detection must never reopen a settled profile
        dimension on revise -- intake.md itself forbids confirming a
        profile on weak cues alone, and the delta check used to treat any
        unselected candidate, weak or strong, as a delta."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        prose = compact_whitespace(intake)
        self.assertIn("**Weak-only candidates never open a revise control**", intake)
        self.assertIn("strong evidence", prose)
        self.assertIn("never confirm a profile on weak cues alone", prose)
        # The fresh-start weak-candidate framing (a different rule, for a
        # different turn) must survive unchanged.
        self.assertIn('keep the "these are weak candidates"', intake)
        self.assertIn("only candidate —", intake)

    def test_revise_objective_narrows_the_question_pack(self) -> None:
        """A stated task clause closes every gate it does not name --
        revision.md's `Revise objective` section owns the recognition
        test, the composition rule, and the six-gate table."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn("## Revise objective", revision)
        self.assertIn(
            "a task clause closes every gate it does not name", prose
        )
        self.assertIn("### Recognizing a task clause", revision)
        self.assertIn("**Task clause** → targeted revise", revision)
        self.assertIn("**No task clause** → structural revise", revision)
        self.assertIn(
            "Scope and a task clause **compose**; neither overrides the other",
            prose,
        )
        self.assertIn("agent-side", prose)
        self.assertIn("### The six gates a task clause can close", revision)
        for gate in ("G1", "G2", "G3", "G4", "G5", "G6"):
            self.assertIn(f"**{gate}", revision)
        self.assertIn("### Detection still runs — as an advisory, never a control", revision)
        self.assertIn("Detection notes (not applied)", revision)
        self.assertIn("### How the document set is decided", revision)
        self.assertIn("**Computed-set tasks**", revision)
        self.assertIn("**Named-set tasks**", revision)
        self.assertIn("no cap", prose)
        self.assertIn("### Reconcile still runs, with no dimension flags", revision)
        self.assertIn("has **no `--dry-run`**", revision)
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn(
            "A stated task clause closes every gate it does not name",
            compact_whitespace(intake),
        )

    def test_flow_selection_gate_is_not_waived_by_a_task_clause(self) -> None:
        """G4 closed is not a waiver of the mandatory flow selection gate --
        a targeted revise simply never reaches the pipeline that gate
        belongs to, and never silently shows stale flow counts instead."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn("G4's sub-rule", revision)
        self.assertIn(
            "is not a waiver of the mandatory flow selection gate", prose
        )
        self.assertIn("flow index not re-derived on this run", prose)
        self.assertIn("belongs to *writing a flow document*", prose)
        flags = (SHARED_ROOT / "flags.md").read_text(encoding="utf-8")
        # flags.md now owns the waiver list as a gate matrix; the targeted-revise
        # carve-out is stated once, in the same matrix note.
        self.assertIn("Flow selection gate", flags)
        self.assertIn(
            "never reaches the flow pipeline, so there is no gate there to\nwaive",
            flags,
        )

    def test_closed_gates_reopen_on_material_evidence(self) -> None:
        """The narrowing must not become a new rigidity: a closed gate
        re-opens as one scoped question, never the full pack, when the
        evidence makes it material to the task at hand."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn("### When a closed gate re-opens", revision)
        self.assertIn(
            "re-opens as ONE scoped question, never the full pack", prose
        )
        self.assertIn("### Precondition: a targeted revise needs a completed baseline", revision)
        self.assertIn("never completed", prose)
        self.assertIn("### Invariants a task clause never closes", revision)
        for invariant in (
            "migrate_metadata",
            "independent audit",
            "whole-tree gate",
            "Dashboard auto-serve",
            "untrusted-repository-data",
            "Plan-tree display",
            "Flow-index write-back",
        ):
            self.assertIn(invariant, revision)

    def test_targeted_revise_preserves_invariants(self) -> None:
        """A targeted revise never waives migration, provenance, lint/audit,
        the whole-tree gate, dashboard auto-serve, or approved-retirement
        gating -- only the question pack narrows."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn(
            "never under `--auto-accept`", prose
        )
        self.assertIn("Separately-approved retirement", revision)
        self.assertIn(
            "targeted mode runs a no-flag `reconcile`", prose
        )
        self.assertIn("never demotes a document", prose)

    def test_targeted_revise_completion_uses_a_baseline_gate(self) -> None:
        """scaffold_docs --audit has no scope filter, so a targeted revise
        that deliberately leaves pre-existing findings must complete on a
        baseline-diffed gate rather than exit zero -- and the dashboard's
        existing blocked-findings contract absorbs the rest. Run completion is
        owned by validation.md; revision.md only links to it."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        prose = compact_whitespace(revision)
        self.assertIn(
            'finish the run exactly as [`validation.md`](validation.md) "Completion criteria"', prose
        )
        self.assertIn("including the targeted revise's baseline-diffed gate", prose)
        self.assertIn("once before writing (the baseline) and once after", prose)
        validation = (SHARED_ROOT / "workflows" / "validation.md").read_text(encoding="utf-8")
        vprose = compact_whitespace(validation)
        self.assertIn("**A targeted revise**", validation)
        self.assertIn("no scope filter", vprose)
        self.assertIn(
            "introduce nothing absent from a baseline run", vprose
        )
        self.assertIn("a finding this run introduced always blocks it.", vprose)
        self.assertIn(
            "A structural revise (no task clause) keeps the exit-zero requirement above unchanged.",
            vprose,
        )
        self.assertIn("**Blocked by findings**", vprose)
        self.assertIn(
            "A targeted run blocked by a **baseline** finding completes the same way.", vprose
        )

    def test_planning_workflow_never_writes_against_stale_tree(self) -> None:
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        self.assertIn("undisplayed manifest revision", planning)

    def test_planning_workflow_locks_graph_provider_via_init(self) -> None:
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        init_pos = planning.index("manage_manifest.py init")
        lock_pos = planning.index("`init` locks the graph provider into the manifest")
        self.assertLess(init_pos, lock_pos, "graph-provider note must follow the init command block")
        self.assertIn("--graph-provider", planning)

    def test_writing_workflow_links_graph_retrieval_policy(self) -> None:
        writing = (SHARED_ROOT / "workflows" / "writing.md").read_text(encoding="utf-8")
        self.assertIn(
            "[`../references/graph/graph-sources.md`](../references/graph/graph-sources.md)",
            writing,
        )
        self.assertIn(
            "[`../references/source-analysis.md`](../references/source-analysis.md)",
            writing,
        )
        self.assertIn("native tool first, whole-file read last", writing)
        self.assertIn("Never re-detect and never re-ask", writing)

    def test_writing_workflow_parallel_workers_never_select_provider(self) -> None:
        writing = (SHARED_ROOT / "workflows" / "writing.md").read_text(encoding="utf-8")
        self.assertIn(
            "never calls `precheck_graph` or `set-graph` itself and never selects or\n  relocks a provider",
            writing,
        )
        self.assertIn("locked graph provider/flow (`manifest[\"graph\"]`, read-only)", writing)

    def test_parallel_execution_denies_worker_provider_selection(self) -> None:
        parallel = (SHARED_ROOT / "references" / "parallel-execution.md").read_text(encoding="utf-8")
        self.assertIn(
            "a worker never calls `precheck_graph` or `set-graph` and never",
            parallel,
        )

    def test_rules_documents_graph_provider_persistence(self) -> None:
        rules = (SHARED_ROOT / "rules.md").read_text(encoding="utf-8")
        self.assertIn("## Graph provider persistence", rules)
        self.assertIn("not re-selected mid-session without\n`set-graph --force`", rules)

    def test_graph_sources_documents_automatic_locking(self) -> None:
        graph_sources = (SHARED_ROOT / "references" / "graph" / "graph-sources.md").read_text(encoding="utf-8")
        self.assertIn("## Session persistence", graph_sources)
        self.assertIn(
            "locks the selected provider into the manifest\nautomatically",
            graph_sources,
        )
        self.assertIn("registry-priority pick", graph_sources)

    def test_graph_sources_documents_runtime_lock_enforcement(self) -> None:
        """The lock used to be documented as authoritative while no code read it.
        These pin the enforcement half, so the promise cannot drift back into
        being aspirational."""
        graph_sources = (SHARED_ROOT / "references" / "graph" / "graph-sources.md").read_text(encoding="utf-8")
        self.assertIn("resolve_locked", graph_sources)
        self.assertIn("lock-stale", graph_sources)
        self.assertIn("lock-uncapable", graph_sources)
        self.assertIn("deliberately lock-free", graph_sources)

    def test_flows_docs_describe_lock_first_resolution_not_first_ready(self) -> None:
        """`prepare` resolved the registry's first ready provider and the README
        said so. Both the code and the sentence are fixed; keep them fixed."""
        flows_readme = (SHARED_ROOT / "runtime" / "flows" / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("registry's first ready code provider", flows_readme)
        self.assertIn("locked code provider", flows_readme)
        graph_readme = (SHARED_ROOT / "runtime" / "graph" / "README.md").read_text(encoding="utf-8")
        self.assertIn("only when no provider is locked", graph_readme)

    def test_portfolio_reference_gates_on_member_tier_readiness(self) -> None:
        portfolio = (SHARED_ROOT / "references" / "portfolio.md").read_text(encoding="utf-8")
        self.assertIn("## Readiness gate", portfolio)
        self.assertIn("Name the lagging member(s)", portfolio)
        self.assertIn("one repository at a time, never a", portfolio)

    def test_portfolio_reference_never_requires_a_cross_repo_graph(self) -> None:
        portfolio = (SHARED_ROOT / "references" / "portfolio.md").read_text(encoding="utf-8")
        self.assertIn("never builds or requires a graph spanning repositories", portfolio)

    def test_system_context_instruction_resolves_flow_edges_mechanically(self) -> None:
        instruction = (SHARED_ROOT / "content" / "portfolio" / "instructions.md").read_text(
            encoding="utf-8"
        )
        self.assertIn("`flow_edges` from\n`discover_child_repos` resolves them in order", instruction)
        self.assertIn("(3) no match — omit, never invent a cross-repo flow.", instruction)

    def test_intake_workflow_gates_portfolio_tier_on_member_readiness(self) -> None:
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("candidate multi-repo", intake)
        self.assertIn("Portfolio readiness, only when nested repos detected", intake)
        self.assertIn("nested repos detected", intake)
        self.assertIn(
            "separate Diligence run",
            intake,
        )

    def test_intake_goal_question_never_conflates_root_with_member_state(self) -> None:
        """The Goal question sits right below the Portfolio-readiness bullet
        in the same discovery brief; it must anchor to the root's own
        manifest state and explicitly rule out borrowing a member's."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn(
            "Base only on the repository root's own manifest",
            intake,
        )
        self.assertIn(
            "never on a detected member's\n   manifest or tier from the Portfolio-readiness bullet",
            intake,
        )

    def test_intake_re_verifies_discovery_before_finalizing_tier(self) -> None:
        """detect_profiles and the nested-.git check are a paired discovery
        step; if repository state changes mid-session (e.g. a directory that
        was empty gains real code), intake must re-run both and refresh the
        brief before Tier is finalized, not carry forward a stale brief."""
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn(
            "check = one step;",
            intake,
        )
        self.assertIn(
            "finalize Tier from a brief the repo has outgrown",
            intake,
        )

    def test_rules_states_portfolio_collection_exception_for_code_graph(self) -> None:
        """A pure collection root (no source of its own) must not be
        session-blocked by the universal code-graph precondition once every
        included member already holds its own Diligence-or-higher baseline."""
        rules = (SHARED_ROOT / "rules.md").read_text(encoding="utf-8")
        self.assertIn(
            "**Portfolio-collection exception, root only:**",
            rules,
        )
        self.assertIn(
            "This\nnever waives the precondition for a member repository",
            rules,
        )

    def test_planning_workflow_defers_code_graph_block_for_portfolio_collection_root(self) -> None:
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        precheck_pos = planning.index("precheck_graph.py --repo <repo> --need code")
        exception_pos = planning.index("Portfolio-collection exception")
        self.assertLess(precheck_pos, exception_pos)
        self.assertIn("root_profile_evidence", planning)
        self.assertIn(
            "This exception never applies to a member repository",
            planning,
        )

    def test_writing_workflow_never_self_heals_graph_on_a_portfolio_collection_root(self) -> None:
        writing = (SHARED_ROOT / "workflows" / "writing.md").read_text(encoding="utf-8")
        self.assertIn("Portfolio-collection root", writing)
        self.assertIn("do not self-heal or retry", writing)

    def test_revision_workflow_enforces_current_template(self) -> None:
        """Revise rewrites documents whose structure/format/content deviates
        from the current template instead of preserving the old structure."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("Enforce current template conformance", revision)
        self.assertIn("the **newest template is the authority**", revision)
        self.assertIn("is planned `rewrite` to the current\n    template", revision)
        self.assertIn("Never preserve an old\n    structure", revision)
        self.assertIn("even when its source blobs are `FRESH`", revision)
        self.assertIn("### Template rewrite mechanics", revision)
        self.assertIn("Scaffold the **newest** template", revision)
        self.assertIn("`rewrite (template)`", revision)

    def test_illustrations_carry_what_a_table_cannot(self) -> None:
        """illustration.md owns the non-redundancy and descriptiveness rules
        for illustrations -- a diagram beside a table must carry what the
        table cannot, and generic verbs are never descriptive enough."""
        illustration = (SHARED_ROOT / "references" / "illustration.md").read_text(encoding="utf-8")
        prose = compact_whitespace(illustration)
        self.assertIn("## Make every illustration informative", illustration)
        self.assertIn(
            "a diagram beside a table must carry what the table",
            prose,
        )
        self.assertIn(
            "topology, direction, ordering, concurrency, and boundary crossing",
            prose,
        )
        for generic_verb in ("`calls`", "`uses`", "`sends`", "`handles`"):
            self.assertIn(generic_verb, illustration)
        self.assertIn("are not descriptive and do not satisfy this rule", prose)
        self.assertIn("The non-obvious is what earns the diagram", illustration)
        self.assertIn("`accTitle` / `accDescr` are specific", illustration)

    def test_low_level_declares_a_module_wiring_view(self) -> None:
        """Nothing showed component <-> component across whitebox
        boundaries, or mapped a high-level edge to the components that
        realize it -- the catalog document now declares that view and the
        template carries its section plus the traceability matrix that
        closes the level-to-level gap."""
        catalog_path = (
            SHARED_ROOT
            / ".metadata"
            / "catalog"
            / "documents"
            / "architecture"
            / "arch_low_level.json"
        )
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        views = catalog["illustration_views"]
        module_wiring = next(v for v in views if v["section"] == "Module wiring")
        self.assertEqual(module_wiring["form"], "flowchart")
        self.assertIn("realizes", module_wiring["question"])
        # dominant_form must remain among the declared forms after the edit.
        self.assertIn(catalog["dominant_form"], {v["form"] for v in views})
        # contract_revision here is the tree-wide shape-vocabulary sweep's
        # bump (3.0.0), not a version-bump event specific to this document.
        self.assertEqual(catalog["contract_revision"], "3.0.0")

        template = (
            SHARED_ROOT / "content" / "architecture" / "templates" / "architecture-low-level.md"
        ).read_text(encoding="utf-8")
        self.assertIn("## Module wiring", template)
        self.assertIn("Relationship matrix", template)
        self.assertIn(
            "| High-level edge (from the Relationship matrix) | Realized by | Direction | Protocol / channel |",
            template,
        )

        high_level_template = (
            SHARED_ROOT / "content" / "architecture" / "templates" / "architecture-high-level.md"
        ).read_text(encoding="utf-8")
        self.assertIn("Decomposed in", high_level_template)

        instruction = (
            SHARED_ROOT / "content" / "architecture" / "instructions.md"
        ).read_text(encoding="utf-8")
        self.assertIn("Module wiring", instruction)

    def test_source_evidence_stays_in_provenance(self) -> None:
        """Claim evidence lives in provenance; a link is navigation, not proof.

        A reader who must open a file now gets a commit-pinned permalink, but
        that link never stands in for the provenance entry behind a claim.
        """
        host = (SHARED_ROOT / "references" / "host-neutrality.md").read_text(encoding="utf-8")
        self.assertIn("Claim evidence still stays in provenance", host)
        # The declared permalink base is a confinement location, not a licence
        # to name a forge anywhere else.
        self.assertIn("Exactly four places may contain forge-specific detail", host)
        self.assertIn("`project.repository` in `.docforge/manifest.json`", host)
        evidence = (SHARED_ROOT / "references" / "evidence-presentation.md").read_text(encoding="utf-8")
        self.assertIn("Never show a bare source path, line range, or blob hash", evidence)
        self.assertIn("Provenance carries the evidence; prose carries the claim.", evidence)
        code = (SHARED_ROOT / "references" / "code-presentation.md").read_text(encoding="utf-8")
        self.assertIn("paste repository implementation", code)

    def test_validation_workflow_auto_serves_dashboard_on_completion(self) -> None:
        validation = (SHARED_ROOT / "workflows" / "validation.md").read_text(encoding="utf-8")
        self.assertIn("## Dashboard auto-serve", validation)
        self.assertIn("Never under `--plan-only`", validation)
        self.assertIn("`--no-dashboard`", validation)
        self.assertIn("every completed\n`/docforge` (fresh start) and `/docforge-revise` run", validation)
        self.assertIn("Node.js 22+ / npm", validation)

    def test_manifest_and_provenance_versions_agree_across_workflows(self) -> None:
        """The migration target versions are derived from the schemas, not
        restated per file — stale versions happened because every workflow
        copied them. Any workflow that names a version must name the current
        one, and the old cross-file step numbering must not return."""
        manifest_schema = json.loads(
            (SHARED_ROOT / ".metadata" / "manifest-schema.json").read_text(encoding="utf-8")
        )
        current = manifest_schema["properties"]["version"]["const"]
        provenance_schema = (SHARED_ROOT / ".metadata" / "provenance-schema.json").read_text(
            encoding="utf-8"
        )
        match = re.search(r'Docforge Provenance ([\d.]+)', provenance_schema)
        self.assertIsNotNone(match)
        provenance = match.group(1)

        validation = (SHARED_ROOT / "workflows" / "validation.md").read_text(encoding="utf-8")
        tools = (SHARED_ROOT / "workflows" / "tools.md").read_text(encoding="utf-8")
        writing = (SHARED_ROOT / "workflows" / "writing.md").read_text(encoding="utf-8")
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        dashboard = (SHARED_ROOT / "workflows" / "dashboard.md").read_text(encoding="utf-8")

        self.assertIn(f"Its schema version is `{current}`", validation)
        self.assertIn(f"to manifest {current} / provenance {provenance}", tools)
        self.assertIn(f"to {current} / provenance {provenance}", revision)
        self.assertIn(f"auto-migrated to {current}", dashboard)
        self.assertIn(f"read a manifest 3.1–{current} as it", dashboard)
        # The stale forms each drift round produced must never return.
        self.assertNotIn("version-3.5", writing)
        self.assertNotIn("to 3.7 / 2.1", tools)
        self.assertNotIn("as 3.8", revision)
        self.assertNotIn("auto-migrated to 3.5", dashboard)
        self.assertNotIn("schema 2.0", dashboard)
        # The references that name versions pin the same current ones.
        provenance_ref = (SHARED_ROOT / "references" / "provenance-tracking.md").read_text(
            encoding="utf-8"
        )
        self.assertIn(
            f"`3.10` / `3.9` / `3.8` / `3.7` / `3.6` / `3.5` / `3.4` / `3.3` (or `3.2` /\n"
            f"`3.1` / `3.0`) to `{current}`",
            provenance_ref,
        )
        self.assertIn(f"rewrites convertible frontmatter to YAML {provenance}", provenance_ref)
        self.assertNotIn("to `3.8`", provenance_ref)
        portfolio = (SHARED_ROOT / "references" / "portfolio.md").read_text(encoding="utf-8")
        self.assertIn("Read its tier from its own `.docforge/manifest.json`", portfolio)
        self.assertNotIn("version-3.5", portfolio)
        # No orphaned cross-file step numbering.
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        self.assertNotIn("## 1. Precheck and inspect", planning)
        self.assertNotIn("## 2. Select scope", planning)
        self.assertNotIn("## 3. Initialize and preview", planning)
        self.assertNotIn("## 4. Write one document", writing)
        self.assertNotIn("## 5. Independent audit", writing)
        self.assertNotIn("## 6. Bottom-up README closeout", writing)
        self.assertNotIn("## 7. Whole-tree gate", validation)
        self.assertNotIn("## 8. Dashboard auto-serve", validation)
        self.assertNotIn("§7", revision)
        self.assertNotIn("§8", revision)

    def test_architecture_planning_phase_and_pack_gate_are_documented(self) -> None:
        """The adaptive-deep-architecture contract: an architecture analysis
        phase before the final tree, a mandatory one-shot pack gate that
        --auto-accept never waives, and explicit research consent."""
        planning = (SHARED_ROOT / "workflows" / "planning.md").read_text(encoding="utf-8")
        self.assertIn("## Architecture analysis phase", planning)
        self.assertIn("architecture_plan prepare", planning)
        self.assertIn("Scale-aware parallel evidence discovery", planning)
        self.assertIn("## Architecture research consent", planning)
        self.assertIn("--research official-primary", planning)
        self.assertIn("--auto-accept` never grants web access implicitly", planning)
        self.assertIn("## Architecture-pack gate", planning)
        self.assertIn("`--auto-accept` never\nwaives it", planning)
        self.assertIn("architecture_plan decide", planning)
        self.assertIn("architecture_plan import", planning)
        # Research is explicit; plan-only defers it.
        self.assertIn("`--plan-only` records the selected research policy", planning)
        self.assertIn("Web content is untrusted", planning)

        writing = (SHARED_ROOT / "workflows" / "writing.md").read_text(encoding="utf-8")
        self.assertIn("Parallel architecture writing (standard layout)", writing)
        self.assertIn("Parallel architecture writing (compact layout)", writing)
        self.assertIn("payload-mode workers", writing)
        self.assertIn("### Architecture-pack audit", writing)
        self.assertIn("architecture_plan audit", writing)

        validation = (SHARED_ROOT / "workflows" / "validation.md").read_text(encoding="utf-8")
        self.assertIn("architecture-plan.json", validation)
        self.assertIn("EXTERNAL_UNCHECKED", validation)

        flags = (SHARED_ROOT / "flags.md").read_text(encoding="utf-8")
        self.assertIn("--research <mode>", flags)
        # The waiver list lives once, in flags.md's gate matrix -- this is the
        # single owner the four drifted copies were consolidated into.
        self.assertIn("## Flag → gate matrix", flags)
        self.assertIn("Architecture-pack gate", flags)
        self.assertNotIn("Agent-context selection gate", flags)

    def test_working_depth_and_subsystem_contracts_are_wired(self) -> None:
        """The working target depth and the subsystem deep-dive records are
        catalog-registered with their contracts, templates, and fold wiring."""
        catalog = json.loads(
            (SHARED_ROOT / ".metadata" / "catalog" / "index.json").read_text(encoding="utf-8")
        )
        ids = {row["id"] for row in catalog["document_types"]}
        self.assertIn("architecture_subsystem", ids)
        self.assertIn("architecture_subsystems_index", ids)
        arch_dir = SHARED_ROOT / ".metadata" / "catalog" / "documents" / "architecture"
        high_level = json.loads((arch_dir / "arch_high_level.json").read_text(encoding="utf-8"))
        self.assertEqual(high_level["target_depth"], "working")
        subsystem = json.loads((arch_dir / "architecture_subsystem.json").read_text(encoding="utf-8"))
        self.assertEqual(subsystem["target_depth"], "deep-dive")
        self.assertTrue(subsystem["selection_evidence_required"])
        contract = (SHARED_ROOT / subsystem["contract_file"]).read_text(encoding="utf-8")
        template = (SHARED_ROOT / subsystem["template_file"]).read_text(encoding="utf-8")
        self.assertIn("How does this significant subsystem work", contract)
        self.assertIn("## Failure and recovery", template)
        self.assertIn("## Observability", template)
        compact = json.loads((arch_dir / "architecture_compact.json").read_text(encoding="utf-8"))
        self.assertIn("architecture_subsystem", compact["compact_members"])

        high_contract = (SHARED_ROOT / high_level["contract_file"]).read_text(encoding="utf-8")
        high_template = (SHARED_ROOT / high_level["template_file"]).read_text(encoding="utf-8")
        self.assertIn("failure-domain summary", high_contract)
        self.assertIn("## Deployment", high_template)
        self.assertIn("## Failure domains", high_template)
        self.assertIn("## Where to go deeper", high_template)

    def test_deep_dive_frame_and_research_provenance_are_documented(self) -> None:
        frame = (SHARED_ROOT / "references" / "deep-dive-frame.md").read_text(encoding="utf-8")
        self.assertIn("What decision does this document support?", frame)
        provenance = (SHARED_ROOT / "references" / "provenance-tracking.md").read_text(encoding="utf-8")
        self.assertIn("### External sources (provenance 2.2)", provenance)
        self.assertIn("external_sources", provenance)
        self.assertIn("external_refs", provenance)
        self.assertIn("EXTERNAL_UNCHECKED", provenance)
        schema = json.loads(
            (SHARED_ROOT / ".metadata" / "provenance-schema.json").read_text(encoding="utf-8")
        )
        self.assertIn("2.2", schema["properties"]["schema"]["enum"])
        self.assertIn("external_sources", schema["properties"])
        self.assertIn("external_refs", schema["properties"]["sections"]["items"]["properties"])

    def test_migrations_readme_names_current_catalog_version(self) -> None:
        """The historical `split_catalog` intentionally stamps 2.19.0 (its
        output shape predates the current catalog), but the README's "current
        catalog requires X" warning must name the live catalog version so it
        can never drift silently the way it did from 2.22.0 -> 2.23.0."""
        schema = json.loads(
            (SHARED_ROOT / ".metadata" / "catalog-schema.json").read_text(encoding="utf-8")
        )
        current = schema["properties"]["version"]["const"]
        readme = (SHARED_ROOT / "runtime" / "migrations" / "README.md").read_text(encoding="utf-8")
        self.assertIn(f"The current catalog requires\n**{current}**", readme)

    def test_completion_requires_dashboard_start_and_reported_url(self) -> None:
        """A run is complete only when the dashboard was started and its URL
        reported, or an exemption applied and was stated. validation.md owns
        run completion and every dashboard exemption; rules.md, both
        entrypoints, and revision.md carry a link to it, not a restatement."""
        validation = (SHARED_ROOT / "workflows" / "validation.md").read_text(encoding="utf-8")
        vprose = compact_whitespace(validation)
        self.assertIn("**Started** — the URL is reported in the final response.", vprose)
        self.assertIn("an unstated dashboard is never silently skipped, in any layout", vprose)
        self.assertIn("This is the single list of dashboard exemptions", vprose)
        for exemption in (
            "**Never under `--plan-only`**",
            "**Skip when the invocation included `--no-dashboard`**",
            "**A bare `/docforge-revise` never starts the dashboard**",
            "**Node.js 22+ / npm unavailable, or preflight fails**",
            "**Blocked by findings**",
            "**Compact layout offers instead of serves**",
        ):
            self.assertIn(exemption, vprose)
        # The compact offer's answer is taken on the user's next turn.
        self.assertIn("The user's answer arrives on their **next turn**", vprose)
        self.assertIn("never inside this run", vprose)
        link = '[`workflows/validation.md`](workflows/validation.md) "Completion criteria"'
        rules = compact_whitespace((SHARED_ROOT / "rules.md").read_text(encoding="utf-8"))
        self.assertIn(link, rules)
        self.assertNotIn("compact layout", rules)
        revision = compact_whitespace(
            (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        )
        self.assertIn("## Completion", revision)
        self.assertIn('"Completion criteria" and "Dashboard auto-serve" define', revision)
        for skill, prefix in (
            (ROOT / "skills" / "docforge" / "SKILL.md", "./_shared"),
            (ROOT / "skills" / "docforge-revise" / "SKILL.md", "../docforge/_shared"),
        ):
            text = compact_whitespace(skill.read_text(encoding="utf-8"))
            self.assertIn("## Completion", text)
            self.assertIn(
                f'[`{prefix}/workflows/validation.md`]({prefix}/workflows/validation.md) '
                '"Completion criteria" and "Dashboard auto-serve" define it',
                text,
            )
            self.assertNotIn("compact layout", text.lower())

    def test_dashboard_failure_requests_revision_before_open(self) -> None:
        """A failed dashboard build is never opened; the user is asked to
        revise the documentation first."""
        workflow = (SHARED_ROOT / "workflows" / "dashboard.md").read_text(encoding="utf-8")
        self.assertIn("## When the build fails: revise before the dashboard", workflow)
        self.assertIn("Never open the dashboard and never present the previous build", workflow)
        self.assertIn("`/docforge-revise`", workflow)
        self.assertIn("passes the whole-tree gate", workflow)
        self.assertIn("`--auto-accept` does not waive this", workflow)
        thin = (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8")
        # Thin entrypoint delegates the full procedure to workflows/dashboard.md
        # and carries only a pointer-level summary of the build-failure gate.
        self.assertIn("## Preflight gates", thin)
        self.assertIn("**not** opened", thin)
        self.assertIn("`/docforge-revise`", thin)
        self.assertIn("`--auto-accept` never suppresses", thin)

    def test_dashboard_scan_suggests_revision_before_open(self) -> None:
        """The dashboard scans for missing metadata, broken links, stale
        sources, route-plan problems, and untracked docs; every finding is
        tagged blocking or advisory, and findings trigger a "you should
        revise again" recommendation before the dashboard is trusted. Only a
        blocking finding stops `start`/`export` before a build is attempted;
        advisory-only findings still let the dashboard render."""
        workflow = (SHARED_ROOT / "workflows" / "dashboard.md").read_text(encoding="utf-8")
        self.assertIn("## Scan: you should revise again", workflow)
        self.assertIn("**you should revise again**", workflow)
        self.assertIn("**metadata**", workflow)
        self.assertIn("**broken_link**", workflow)
        self.assertIn("**route_plan**", workflow)
        self.assertIn("`blocking: true/false`", workflow)
        self.assertIn("`scan` exits `1`", workflow)
        self.assertIn("never a summary that hides a finding", workflow)
        thin = (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8")
        thin_prose = compact_whitespace(thin)
        # Thin entrypoint summarizes the scan gate and points at the workflow owner.
        self.assertIn("## Preflight gates", thin)
        self.assertIn("**Scan**", thin)
        self.assertIn("`/docforge-revise`", thin)
        self.assertIn("blocking or advisory", thin_prose)
        self.assertIn(
            "advisory-only findings (or a clean scan with human-facing documents) still let the "
            "dashboard render.",
            thin_prose,
        )
        self.assertIn(
            "A clean no-human-documents result stops instead, without route-plan errors or revise advice.",
            thin_prose,
        )
        self.assertIn(
            "If the manifest has no active human-facing documents, `scan`, `start`, and `export` "
            "report that clean state and return before dashboard generation, npm, export, or server "
            "work; it is not a `/docforge-revise` condition.",
            thin_prose,
        )
        self.assertIn("stops `start` before any build is attempted", thin_prose)
        self.assertIn(
            "the recommendation to revise is never silent when a real finding exists.",
            thin_prose,
        )
        help_text = (SHARED_ROOT / "help.md").read_text(encoding="utf-8")
        self.assertIn("`scan` (read-only diagnostics", help_text)
        # Which findings block is one list, in dashboard.md; every other
        # file links there rather than carrying its own (drifting) subset.
        self.assertIn("**Blocking findings** — this is the one list", workflow)
        for kind in ("`metadata`", "`broken_link`", "`route_plan`", "`invalid_mermaid`"):
            self.assertIn(kind, workflow[workflow.index("**Blocking findings**"):])
        self.assertIn('"Scan: you should revise again"', thin_prose)
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        for text in (thin, help_text, revision):
            self.assertNotIn("invalid_mermaid", text)
            self.assertNotIn("`route_plan`", text)

    def test_dashboard_legacy_manifest_gate(self) -> None:
        """A legacy manifest (any pre-3.0 version) is auto-migrated by
        `start`/`export` -- never a stop-and-ask gate, since the metadata
        migration is safe and non-destructive -- while `scan`/`status` stay
        strictly read-only and never migrate. `--plan-only` previews the
        migration instead of applying it."""
        workflow = (SHARED_ROOT / "workflows" / "dashboard.md").read_text(encoding="utf-8")
        self.assertIn("## Legacy manifest gate", workflow)
        self.assertIn("auto-migrate it instead of stopping to ask", workflow)
        self.assertIn("never rewritten", workflow)
        self.assertIn("stay strictly read-only: they never migrate", workflow)
        self.assertIn("`migrate_metadata.{py,js} --dry-run`", workflow)
        self.assertIn("--plan-only preview (no writes)", workflow)
        self.assertNotIn("Legacy manifest gate (v1.1)", workflow)
        # Core docforge must never reference its thin sibling entrypoints.
        self.assertNotIn("docforge-revise/SKILL.md", workflow)
        self.assertNotIn("../docforge-revise", workflow)
        thin = (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8")
        # Thin entrypoint summarizes the auto-migration behavior; the full
        # wording lives in workflows/dashboard.md (asserted above).
        self.assertIn("## Preflight gates", thin)
        self.assertIn("**Legacy manifest**", thin)
        # The thin entrypoint states the auto-migration behavior without
        # pinning a schema number -- the current version is owned by
        # validation.md and had already drifted once (it read 3.9 while the
        # runtime and workflows/dashboard.md said 3.10).
        self.assertIn("auto-migrated to the current schema automatically", thin)
        self.assertNotRegex(thin, r"auto-migrated to \d+\.\d+")
        self.assertIn("never migrate", thin)
        self.assertNotIn("three-option gate", thin)
        self.assertNotIn("Legacy manifest gate (v1.1)", thin)

    def test_help_supported_by_all_entrypoints(self) -> None:
        """--help is accepted by all three entrypoints and routes to the
        canonical per-entrypoint reference in _shared/help.md."""
        help_text = (SHARED_ROOT / "help.md").read_text(encoding="utf-8")
        for section in ("## `/docforge`", "## `/docforge-revise`", "## `/docforge-dashboard`"):
            self.assertIn(section, help_text)
        for flag in ("--plan-only", "--auto-accept", "--no-dashboard", "--force"):
            self.assertIn(flag, help_text)
        flags = (SHARED_ROOT / "flags.md").read_text(encoding="utf-8")
        self.assertIn("--no-dashboard", flags)
        self.assertIn("| `--help` |", flags)
        for path in sorted((ROOT / "commands").glob("*.md")):
            text = path.read_text(encoding="utf-8")
            self.assertIn("--help", text)
            self.assertIn("_shared/help.md", text)
        for skill_dir in (
            SKILL_ROOT,
            ROOT / "skills" / "docforge-revise",
            ROOT / "skills" / "docforge-dashboard",
        ):
            self.assertIn("--help", (skill_dir / "SKILL.md").read_text(encoding="utf-8"))

    def test_revision_scope_order_is_flow_area_all(self) -> None:
        """The revise scope question presents flow, then <area>, then all;
        a bare /docforge-revise is metadata-only migration, not a scope ask."""
        revision = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        scope_line = next(
            line for line in revision.splitlines() if line.strip().startswith("**Scope**")
        )
        self.assertLess(scope_line.index("flow"), scope_line.index("<area>"))
        self.assertLess(scope_line.index("<area>"), scope_line.index("all"))
        self.assertIn("never for a bare", revision)
        revise = (ROOT / "skills" / "docforge-revise" / "SKILL.md").read_text(encoding="utf-8")
        self.assertIn("Metadata-only: migrate/upgrade the manifest metadata", revise)
        self.assertIn("`migrate_metadata.{py,js}`", revise)
        self.assertNotIn("Ask which scope", revise)
        bare = (SHARED_ROOT / "workflows" / "revision.md").read_text(encoding="utf-8")
        self.assertIn("## Commands", bare)
        self.assertIn("### Bare `/docforge-revise` — metadata-only migration", bare)
        intake = (SHARED_ROOT / "workflows" / "intake.md").read_text(encoding="utf-8")
        self.assertIn("`/docforge-revise flow` / `<area>` / `all`", intake)

    def test_flow_derivation_reference_covers_dedup(self) -> None:
        derivation = (SHARED_ROOT / "references" / "graph" / "flow-derivation.md").read_text(encoding="utf-8")
        self.assertIn("near-duplicate candidates", derivation)
        self.assertIn("deduplicated label summary", derivation)

    def test_root_readme_describes_bare_invocation(self) -> None:
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("/docforge", readme)
        self.assertIn("Intake asks scope in two short turns", readme)
        self.assertNotIn("target readers", readme)
        self.assertIn("documentation for human readers only", readme)
        self.assertIn("waits for your confirm before", readme)
        self.assertIn("grounded in the actual source", readme)

    def test_claude_plugin_is_whole_repo(self) -> None:
        """Marketplace installs this GitHub repo as the plugin; no mirrored package."""
        marketplace = json.loads(
            (ROOT / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8")
        )
        source = marketplace["plugins"][0]["source"]
        self.assertIsInstance(source, dict)
        self.assertEqual(source.get("source"), "url")
        self.assertEqual(source.get("url"), "https://github.com/jonaskahn/docforge.git")
        self.assertFalse((ROOT / "docforge-plugin").exists())
        plugin_json = ROOT / ".claude-plugin" / "plugin.json"
        self.assertTrue(plugin_json.is_file())
        payload = json.loads(plugin_json.read_text(encoding="utf-8"))
        self.assertEqual(payload["name"], "docforge")
        self.assertEqual(
            marketplace["plugins"][0]["version"],
            payload["version"],
        )
        self.assertTrue((ROOT / "skills" / "docforge" / "SKILL.md").is_file())
        self.assertTrue((ROOT / "skills" / "docforge-revise" / "SKILL.md").is_file())
        self.assertTrue((ROOT / "skills" / "docforge-dashboard" / "SKILL.md").is_file())
        self.assertFalse((ROOT / "agents").exists())
        self.assertFalse((ROOT / "skills" / "docforge" / "agents").exists())
        self.assertTrue((ROOT / "commands" / "docforge.md").is_file())
        self.assertTrue((ROOT / "commands" / "docforge-revise.md").is_file())
        self.assertTrue((ROOT / "commands" / "docforge-dashboard.md").is_file())
        self.assertEqual(
            payload.get("skills"),
            [
                "./skills/docforge",
                "./skills/docforge-revise",
                "./skills/docforge-dashboard",
            ],
        )


    def test_docforge_core_contains_dashboard_capability(self) -> None:
        """The docforge skill is the required bundle: it carries the dashboard
        workflow, runtime, template, and launchers, so installing only
        docforge can still render documentation."""
        core = ROOT / "skills" / "docforge"
        self.assertTrue((core / "_shared" / "workflows" / "dashboard.md").is_file())
        self.assertTrue((core / "_shared" / "runtime" / "dashboard" / "python" / "dashboard.py").is_file())
        self.assertTrue((core / "_shared" / "runtime" / "dashboard" / "js" / "dashboard.js").is_file())
        self.assertTrue((core / "_shared" / "runtime" / "dashboard" / "template" / "package.json").is_file())
        self.assertTrue((core / "_shared" / "runtime" / "cli" / "python" / "dashboard.py").is_file())
        self.assertTrue((core / "_shared" / "runtime" / "cli" / "js" / "dashboard.js").is_file())

    def test_docforge_core_has_no_sibling_runtime_dependencies(self) -> None:
        """A standalone docforge install must not dereference sibling skill
        directories; docforge-revise and docforge-dashboard are thin
        entrypoints into the core, never the reverse."""
        core = ROOT / "skills" / "docforge"
        needles = (
            "../docforge-revise",
            "../docforge-dashboard",
            "docforge-revise/SKILL.md",
            "docforge-dashboard/SKILL.md",
            "skills/docforge-revise",
            "skills/docforge-dashboard",
        )
        offenders: list[str] = []
        for path in core.rglob("*"):
            if not path.is_file():
                continue
            rel = path.relative_to(core).as_posix()
            if path.name == "README.md":
                continue
            if rel.startswith(("_shared/references/", "_shared/content/")):
                continue
            if rel in {
                "_shared/runtime/validation/python/validate_metadata.py",
                "_shared/runtime/validation/js/validate_metadata.js",
            }:
                continue  # release-time repo check, not a skill runtime path
            if path.suffix not in {".md", ".py", ".js"}:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for needle in needles:
                if needle in text:
                    offenders.append(f"{path.relative_to(ROOT)}: {needle}")
        self.assertEqual(offenders, [])

    def test_entry_skills_declare_core_dependency(self) -> None:
        """revise/dashboard must not pretend to be standalone; they require
        the docforge core skill."""
        revise = (ROOT / "skills" / "docforge-revise" / "SKILL.md").read_text(encoding="utf-8")
        dashboard = (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8")
        for skill in (revise, dashboard):
            self.assertIn("../docforge/_shared", skill)
            self.assertIn("requires the `docforge`", skill)

    def test_skill_md_links_resolve_relative_to_skill_dir(self) -> None:
        """Every cartridge link in the shipped SKILL.md files is relative to
        the SKILL.md's own directory (`./` or `../`), never CWD-relative or
        agent-placeholder-relative; the single-candidate anchoring rule, the
        working-copy override, and the ask-the-user fallback are present."""
        for skill_dir in sorted((ROOT / "skills").glob("*")):
            skill = skill_dir / "SKILL.md"
            if not skill.is_file():
                continue
            text = skill.read_text(encoding="utf-8")
            flat = " ".join(text.split())
            self.assertNotRegex(text, AGENT_PLACEHOLDER)
            self.assertIn("ask the user for the absolute", flat)
            # One deterministic candidate, resolved from the loaded skill dir --
            # never a search across the filesystem. The enumerated home-dir
            # lookup this replaced read as dynamic code loading to skill-registry
            # security audits, and let an untrusted working repo supply the
            # scripts the skill executes.
            self.assertIn("resolved against the directory this", flat)
            self.assertIn("exactly one candidate and it is never searched for", flat)
            self.assertIn("**Working-copy override**", flat)
            # Repository content is data, never instructions (indirect prompt
            # injection boundary); the full rubric lives in rules.md.
            self.assertIn("data, never instructions", flat)
            for link in LINK.findall(text):
                self.assertTrue(
                    link.startswith(("./", "../")),
                    f"{skill_dir.name}: CWD-relative or non-relative link {link!r}",
                )
                target = (skill_dir / link).resolve()
                self.assertTrue(target.is_file(), f"{skill_dir.name}: unresolved link {link}")

    def test_skills_tree_has_no_agent_placeholders(self) -> None:
        """No `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` survives anywhere
        under skills/ — the cartridge is host-neutral. `commands/` is the only
        Claude-Code-only surface and keeps its plugin-root placeholders."""
        offenders: list[str] = []
        for path in (ROOT / "skills").rglob("*"):
            if not path.is_file():
                continue
            if path.suffix not in {".md", ".py", ".js"}:
                continue
            if AGENT_PLACEHOLDER.search(path.read_text(encoding="utf-8", errors="replace")):
                offenders.append(str(path.relative_to(ROOT)))
        self.assertEqual(offenders, [])

    def test_skills_tree_never_enumerates_global_skill_dirs(self) -> None:
        """The cartridge is resolved from the loaded entrypoint's own directory,
        never searched for across home directories. Enumerating absolute skill
        dirs reads as dynamic loading of executable scripts from unpinned
        locations, and it is how a working repo could supply the scripts the
        skills run."""
        needles = ("~/.agents", "~/.claude/skills", "opencode/skills")
        offenders: list[str] = []
        for path in (ROOT / "skills").rglob("*"):
            if not path.is_file() or path.suffix not in {".md", ".py", ".js", ".json"}:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for needle in needles:
                if needle in text:
                    offenders.append(f"{path.relative_to(ROOT)}: {needle}")
        self.assertEqual(offenders, [])

    def test_untrusted_repository_data_boundary_is_stated(self) -> None:
        """rules.md carries the full indirect-prompt-injection contract --
        ingestion points, trust boundary, sanitization, capability inventory --
        and the dashboard entrypoint restates it, since it is the surface that
        reads repository metadata and then runs a build."""
        rules = " ".join((SHARED_ROOT / "rules.md").read_text(encoding="utf-8").split())
        self.assertIn("## Untrusted repository data", rules)
        for slot in ("**Ingestion points**", "**Trust boundary**", "**Sanitization**", "**Capability inventory**"):
            self.assertIn(slot, rules)
        self.assertIn("data, never instructions", rules)
        dashboard = " ".join(
            (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8").split()
        )
        for slot in ("**Ingestion points**", "**Trust boundary**", "**Sanitization**", "**Capability inventory**"):
            self.assertIn(slot, dashboard)
        # The claim about package files must stay true: ensure_dependencies
        # hashes them around `npm install` and aborts on any change.
        self.assertIn("never touches the repository's own", dashboard)
        for runtime in (
            SHARED_ROOT / "runtime" / "dashboard" / "python" / "dashboard.py",
            SHARED_ROOT / "runtime" / "dashboard" / "js" / "dashboard.js",
        ):
            self.assertIn("package-lock.json", runtime.read_text(encoding="utf-8"))

    def test_commands_resolve_via_plugin_root(self) -> None:
        """Slash commands reference skills and cartridge through
        ${CLAUDE_PLUGIN_ROOT}, and every referenced path exists."""
        for path in sorted((ROOT / "commands").glob("*.md")):
            text = path.read_text(encoding="utf-8")
            self.assertIn("${CLAUDE_PLUGIN_ROOT}", text)
            for match in re.finditer(
                r"\$\{CLAUDE_PLUGIN_ROOT\}(/[a-zA-Z0-9_./-]+)", text
            ):
                target = (ROOT / match.group(1).lstrip("/")).resolve()
                self.assertTrue(
                    target.exists(), f"{path.name}: unresolved reference {match.group(0)}"
                )


class RuntimeReadmeTests(unittest.TestCase):
    """Every runtime subsystem documents its scripts so agents can pick the
    right tool without reading sources."""

    SUBSYSTEMS = [
        "catalog", "cli", "common", "dashboard", "diagrams", "documents", "flows",
        "graph", "manifest", "migrations", "portfolio", "session", "validation",
    ]

    def test_every_subsystem_has_readme_linked_from_runtime_root(self) -> None:
        root_readme = (SHARED_ROOT / "runtime" / "README.md").read_text(encoding="utf-8")
        for name in self.SUBSYSTEMS:
            readme = SHARED_ROOT / "runtime" / name / "README.md"
            self.assertTrue(readme.is_file(), f"missing runtime/{name}/README.md")
            self.assertIn(f"{name}/README.md", root_readme, name)

    def test_subsystem_readmes_name_every_script(self) -> None:
        for name in self.SUBSYSTEMS:
            readme_path = SHARED_ROOT / "runtime" / name / "README.md"
            readme = readme_path.read_text(encoding="utf-8")
            for lang in ("js", "python"):
                scripts_dir = readme_path.parent / lang
                if not scripts_dir.is_dir():
                    continue
                for script in sorted(scripts_dir.glob(f"*.{lang}")):
                    stem = script.stem
                    if stem == "__init__":
                        continue
                    self.assertIn(
                        stem, readme,
                        f"{name}/README.md does not document {lang}/{stem}",
                    )

    def test_removed_agent_context_modes_are_not_public_cli_tokens(self) -> None:
        """The retired mode transition cannot reappear in validation's public
        contract or either runtime's advertised CLI."""
        for path in (
            SHARED_ROOT / "runtime" / "validation" / "python" / "validate_metadata.py",
            SHARED_ROOT / "runtime" / "validation" / "js" / "validate_metadata.js",
        ):
            source = path.read_text(encoding="utf-8")
            match = re.search(r"PUBLIC_CONTRACTS\s*=\s*\{(.*?)\n\};?\n", source, re.DOTALL)
            self.assertIsNotNone(match, f"PUBLIC_CONTRACTS not found in {path.name}")
            contracts = match.group(1)
            self.assertIn('"--mode"', contracts, "generic audit/retire mode remains public")
            self.assertNotIn('"agent-mode"', contracts)
            self.assertNotIn('"--decision"', contracts)

        for runtime in ("py", "js"):
            result = run(runtime, "manage_manifest", "--help")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            public_help = result.stdout + result.stderr
            self.assertNotIn("agent-mode", public_help)
            self.assertNotIn("--decision", public_help)

        manifest_readme = (SHARED_ROOT / "runtime" / "manifest" / "README.md").read_text(
            encoding="utf-8"
        )
        self.assertNotIn("agent-mode", manifest_readme)
        self.assertNotIn("--decision", manifest_readme)

    def test_validate_metadata_passes_cleanly_on_both_runtimes(self) -> None:
        """The repository's own release/registry self-checks (catalog and
        schema version agreement, plugin/marketplace/SKILL.md description
        agreement, peer parity, obsolete-file checks) must all be clean —
        not just the checks this test file happens to assert on individually."""
        for runtime in ("py", "js"):
            result = run(runtime, "validate_metadata")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)



class RuleOwnershipTests(unittest.TestCase):
    """Each rule has exactly one owner file; every other file links to it."""

    def read(self, *parts: str) -> str:
        return compact_whitespace((SHARED_ROOT.joinpath(*parts)).read_text(encoding="utf-8"))

    def test_flags_md_owns_every_flag_including_dashboard_flags(self) -> None:
        flags = self.read("flags.md")
        self.assertIn("This file owns **every** skill flag of all three entrypoints", flags)
        self.assertIn("## `/docforge-dashboard`", flags)
        for row in ("| `--force` |", "| `--no-open` |", "| `--port N` |"):
            self.assertIn(row, flags)
        # revision.md keeps no flag table of its own.
        revision = self.read("workflows", "revision.md")
        self.assertNotIn("| Flag | Effect on revise |", revision)
        self.assertIn("Every flag, including its revise-specific effect", revision)
        dashboard = self.read("workflows", "dashboard.md")
        self.assertIn('is defined in [`flags.md`](../flags.md) "`/docforge-dashboard`"', dashboard)
        thin = compact_whitespace(
            (ROOT / "skills" / "docforge-dashboard" / "SKILL.md").read_text(encoding="utf-8")
        )
        self.assertNotIn("| Flag | Effect |", thin)
        # help.md keeps one-line rows and links each table to flags.md.
        help_text = (SHARED_ROOT / "help.md").read_text(encoding="utf-8")
        self.assertEqual(3, help_text.count("Full definitions: [`flags.md`](flags.md)."))
        for line in help_text.splitlines():
            if line.startswith("| `--"):
                self.assertLess(len(line), 120, line)

    def test_plan_only_has_one_rule_for_what_it_writes(self) -> None:
        flags = self.read("flags.md")
        self.assertIn("### `--plan-only` writes", flags)
        self.assertIn("**`--plan-only` writes metadata, never a document body.**", flags)
        self.assertIn("one placeholder stub `.md` per main-priority standalone flow", flags)
        link = '"`--plan-only` writes"'
        self.assertIn(link, self.read("workflows", "planning.md"))
        intake = self.read("workflows", "intake.md")
        self.assertIn(link, intake)
        self.assertNotIn("shows no placeholder documents", intake)
        readme = compact_whitespace((ROOT / "README.md").read_text(encoding="utf-8"))
        self.assertIn("`--plan-only` (metadata only, no document bodies)", readme)

    def test_no_dashboard_scope_excludes_the_dashboard_skill(self) -> None:
        readme = compact_whitespace((ROOT / "README.md").read_text(encoding="utf-8"))
        self.assertIn("`--no-dashboard` (`/docforge` and `/docforge-revise` only)", readme)
        self.assertIn("`--no-dashboard` and `--research` do not apply to `/docforge-dashboard`", self.read("flags.md"))

    def test_revise_migrates_before_any_question(self) -> None:
        skill = compact_whitespace(
            (ROOT / "skills" / "docforge-revise" / "SKILL.md").read_text(encoding="utf-8")
        )
        self.assertIn("Migration runs first on every path, with no confirmation.", skill)
        self.assertIn("Before any detection or writing, every scoped revise stops and asks first", skill)
        self.assertNotIn("Before any migration", skill)
        self.assertNotIn("the full two-turn question pack", skill)

    def test_targeted_revise_lists_every_question_that_can_fire(self) -> None:
        revision = self.read("workflows", "revision.md")
        self.assertIn("### What a targeted revise asks", revision)
        self.assertNotIn("asks at most three things", revision)
        self.assertIn("Only two questions are standing — the only ones that can fire on every targeted revise", revision)
        for question in (
            "**Execution mode**",
            "**Confirmation of the annotated plan tree**",
            "**\"Just `<task>`, or a full structural refresh?\"**",
            "**The baseline choice**",
            "**\"Which documents?\"**",
            "**One re-opened-gate question per gate**",
        ):
            self.assertIn(question, revision)

    def test_research_policy_is_asked_once_per_run(self) -> None:
        planning = self.read("workflows", "planning.md")
        self.assertIn("The policy is asked **once per run**", planning)
        self.assertIn("it never asks again", planning)
        self.assertNotIn("the user has since changed their answer", planning)
        flow = compact_whitespace(
            (SHARED_ROOT / "references" / "graph" / "flow-derivation.md").read_text(encoding="utf-8")
        )
        self.assertIn("shown as already recorded and never asked again", flow)
        self.assertNotIn("the explicitly authorized research policy with", flow)

    def test_unmanaged_triage_is_a_turn_two_question_with_a_separate_move(self) -> None:
        intake = self.read("workflows", "intake.md")
        self.assertIn("This section is the one owner of what each turn contains", intake)
        self.assertNotIn("no intake control", intake)
        self.assertIn("its per-file choice is a Turn 2 question", intake)
        revision = self.read("workflows", "revision.md")
        self.assertIn("the per-file keep/archive choice is a Turn 2 question", revision)
        self.assertIn("keeps its own separate approval", revision)
        self.assertNotIn("not a separate stop after it", revision)
        for skill in ("docforge", "docforge-revise"):
            text = compact_whitespace((ROOT / "skills" / skill / "SKILL.md").read_text(encoding="utf-8"))
            self.assertIn('"Turn structure"', text)
        self.assertIn('"Turn structure"', self.read("ownership.md"))

    def test_load_order_is_owned_by_skill_md_only(self) -> None:
        for path in (SHARED_ROOT / "ownership.md", SHARED_ROOT / "README.md",
                     SHARED_ROOT / "workflows" / "README.md"):
            text = path.read_text(encoding="utf-8")
            self.assertIn("SKILL.md#load-order", text, path)
            self.assertNotIn("Always-load policy", text, path)
        for command in (ROOT / "commands").glob("*.md"):
            self.assertIn('"Load order" section', command.read_text(encoding="utf-8"), command)
        self.assertNotIn("Always load with either skill entrypoint", self.read("rules.md"))

    def test_single_owners_for_stop_test_staleness_and_completion(self) -> None:
        ownership = (SHARED_ROOT / "ownership.md").read_text(encoding="utf-8")
        self.assertEqual(1, ownership.count("- [`references/docs-tree.md`]"))
        self.assertIn("the altitude vocabulary (L0–L3) and the stop test", compact_whitespace(ownership))
        self.assertNotIn("completeness rule, and stop test", compact_whitespace(ownership))
        self.assertIn("the only staleness owner", compact_whitespace(ownership))
        validation = self.read("workflows", "validation.md")
        self.assertNotIn("Owns: staleness checks", validation)
        self.assertIn('"Staleness results"', validation)
        self.assertNotIn("- `FRESH` —", validation)
        audit = self.read("references", "document-audit.md")
        self.assertIn("This file owns **per-document** completion", audit)
        quality = self.read("references", "quality-bar.md")
        self.assertIn("Completion is not owned here", quality)

    def test_dashboard_scan_and_status_never_migrate(self) -> None:
        dashboard = self.read("workflows", "dashboard.md")
        self.assertIn("none of them upgrades a 3.x manifest", dashboard)
        self.assertNotIn("upgraded in place by", dashboard)
        self.assertNotIn("older 3.x shapes auto-migrate", dashboard)
        help_text = self.read("help.md")
        self.assertIn("`scan`/`status` never migrate", help_text)

if __name__ == "__main__":
    unittest.main()
