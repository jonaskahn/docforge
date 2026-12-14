"""Historical one-shot migrations: Python/Node parity.

`split_catalog` and `split_document_catalog` are the only historical tools
that were Python-only; both now ship Node peers and are exercised on both
runtimes against a synthetic skill root (`--root`) so the real metadata tree
is never touched.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from _support import (
    MANIFEST_VERSION,
    blob_hash,
    initialize,
    load_manifest,
    normalized,
    provenance,
    run,
    write_written_doc,
)

DOC_CATALOG_SOURCE = """# Document catalog

| Type | Must present | Keep out | Primary mode | Depth |
|---|---|---|---|---|
| docs-index / folder-index | What the area owns, start-here paths | Child facts, invented lore | Explanation | orientation |
| architecture-high-level | System overview, boundaries | Implementation details | Explanation | deep-dive |
| runbook | Steps in order, rollback | Rationale, prose | Procedure | reference |
| release-notes | What changed per release, impact | Speculation, internal chatter | Reference | overview |

## Risk-register routing

Tail risk documentation routes to the risk register.
"""


def seed_skill_root(root: Path) -> None:
    metadata = root / ".metadata"
    metadata.mkdir(parents=True)
    shapes = [
        {"id": "infrastructure-platform", "order": 10, "signals": [], "aliases": ["infra"]},
        {"id": "api-service", "order": 20, "signals": [], "aliases": []},
    ]
    catalog = {
        "$schema": "catalog-schema.json",
        "version": "2.19.0",
        "tiers": [{"id": "spine", "order": 10}, {"id": "diligence", "order": 20}],
        "profiles": {
            "shapes": shapes,
            "platforms": [{"id": "browser", "order": 1, "signals": [], "aliases": []}],
            "frameworks": [{"id": "react", "order": 1, "signals": [], "aliases": []}],
            "concerns": [{"id": "privacy", "order": 1, "signals": [], "aliases": []}],
            "audiences": [{"id": "engineers", "order": 1, "signals": [], "aliases": []}],
        },
        "groups": ["root", "architecture"],
        "capabilities": ["code_graph"],
        "cue_hints": [],
        "documents": [
            {
                "id": "arch_high_level",
                "type": "architecture-high-level",
                "path": "docs/architecture/high-level.md",
                "selection": {"min_tier": "spine", "origins": [], "evidence": []},
            },
            {
                "id": "runbook_deploy",
                "type": "runbook",
                "path": "docs/operations/runbooks/deploy.md",
                "selection": {"min_tier": "diligence", "origins": [], "evidence": []},
            },
        ],
    }
    (metadata / "catalog.json").write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    references = root / "references"
    references.mkdir(parents=True)
    (references / "document-catalog.md").write_text(DOC_CATALOG_SOURCE, encoding="utf-8")


class SplitCatalogParityTests(unittest.TestCase):
    def _run(self, runtime: str, root: Path, *args: str):
        return run(runtime, "split_catalog", "--root", str(root), *args)

    def test_dry_run_parity(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            py_root, js_root = Path(tmp) / "py", Path(tmp) / "js"
            for root in (py_root, js_root):
                root.mkdir()
                seed_skill_root(root)
            py_result = self._run("py", py_root, "--dry-run")
            js_result = self._run("js", js_root, "--dry-run")
            self.assertEqual(py_result.returncode, 0, py_result.stderr)
            self.assertEqual(js_result.returncode, 0, js_result.stderr)
            self.assertEqual(py_result.stdout, js_result.stdout)
            summary = json.loads(py_result.stdout)
            self.assertEqual(summary["version"], "2.19.0")
            self.assertEqual(summary["document_types"], 2)
            self.assertEqual(summary["infra_signals"], 9)
            self.assertEqual(summary["infra_aliases"], ["infra", "deployment-config", "iac"])
            # Dry run writes nothing.
            self.assertFalse((py_root / ".metadata" / "catalog" / "index.json").exists())

    def test_split_trees_are_byte_identical_and_round_trip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            py_root, js_root = Path(tmp) / "py", Path(tmp) / "js"
            for root in (py_root, js_root):
                root.mkdir()
                seed_skill_root(root)
            for runtime, root in (("py", py_root), ("js", js_root)):
                result = self._run(runtime, root)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(f"Wrote .metadata/catalog/index.json + 2 types + 5 profile files (version 2.19.0).", result.stdout)
            for runtime, root in (("py", py_root), ("js", js_root)):
                index = json.loads((root / ".metadata" / "catalog" / "index.json").read_text(encoding="utf-8"))
                self.assertEqual(index["version"], "2.19.0")
                self.assertEqual(index["tiers"], {"spine": {"order": 10}, "diligence": {"order": 20}})
                self.assertEqual(
                    [row["id"] for row in index["document_types"]],
                    ["arch_high_level", "runbook_deploy"],
                )
                infra = json.loads((root / ".metadata" / "catalog" / "profiles" / "shapes.json").read_text(encoding="utf-8"))
                infra_profile = next(item for item in infra if item["id"] == "infrastructure-platform")
                self.assertEqual(infra_profile["aliases"], ["infra", "deployment-config", "iac"])
                self.assertEqual(len(infra_profile["signals"]), 9)
            # Byte-identical split trees across runtimes.
            rel_files = [
                ".metadata/catalog/index.json",
                ".metadata/catalog/types/arch_high_level.json",
                ".metadata/catalog/types/runbook_deploy.json",
                *[f".metadata/catalog/profiles/{d}.json" for d in ("shapes", "platforms", "frameworks", "concerns", "audiences")],
            ]
            for rel in rel_files:
                self.assertEqual(
                    (py_root / rel).read_text(encoding="utf-8"),
                    (js_root / rel).read_text(encoding="utf-8"),
                    rel,
                )
            # Round-trip: drop the monolith and re-run; the split tree is the source.
            for runtime, root in (("py", py_root), ("js", js_root)):
                (root / ".metadata" / "catalog.json").unlink()
                again = self._run(runtime, root)
                self.assertEqual(again.returncode, 0, again.stderr)
                self.assertIn("Wrote .metadata/catalog/index.json + 2 types + 5 profile files (version 2.19.0).", again.stdout)
            for rel in rel_files:
                self.assertEqual(
                    (py_root / rel).read_text(encoding="utf-8"),
                    (js_root / rel).read_text(encoding="utf-8"),
                    f"round-trip {rel}",
                )

    def test_missing_catalog_errors_on_both_runtimes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                root = Path(tmp) / runtime
                root.mkdir()
                result = self._run(runtime, root)
                self.assertEqual(result.returncode, 1)
                self.assertIn("neither", result.stderr)


class SplitDocumentCatalogParityTests(unittest.TestCase):
    def _run(self, runtime: str, root: Path, *args: str):
        return run(runtime, "split_document_catalog", "--root", str(root), *args)

    def test_dry_run_and_write_parity(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            py_root, js_root = Path(tmp) / "py", Path(tmp) / "js"
            for root in (py_root, js_root):
                root.mkdir()
                seed_skill_root(root)
            for runtime, root in (("py", py_root), ("js", js_root)):
                dry = self._run(runtime, root, "--dry-run")
                self.assertEqual(dry.returncode, 0, dry.stderr)
                self.assertIn("would write 5 contract files + README.md", dry.stdout)
                for name in ("architecture-high-level", "docs-index", "folder-index", "release-notes", "runbook"):
                    self.assertIn(f"  {name}.md", dry.stdout)
                self.assertFalse((root / "references" / "catalog-contracts").exists())
            for runtime, root in (("py", py_root), ("js", js_root)):
                result = self._run(runtime, root)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("Wrote 5 contracts under references/catalog-contracts/", result.stdout)
            rel_files = [
                "references/catalog-contracts/README.md",
                "references/document-catalog.md",
                *[f"references/catalog-contracts/{name}.md" for name in
                  ("architecture-high-level", "docs-index", "folder-index", "release-notes", "runbook")],
            ]
            for rel in rel_files:
                self.assertEqual(
                    (py_root / rel).read_text(encoding="utf-8"),
                    (js_root / rel).read_text(encoding="utf-8"),
                    rel,
                )
            readme = (py_root / "references/catalog-contracts/README.md").read_text(encoding="utf-8")
            self.assertIn("## Risk-register routing", readme)
            aliased = (py_root / "references/catalog-contracts/docs-index.md").read_text(encoding="utf-8")
            self.assertIn("Aliased with: `folder-index`", aliased)
            stub = (py_root / "references/document-catalog.md").read_text(encoding="utf-8")
            self.assertIn("has been split for context efficiency", stub)

    def test_missing_source_errors_on_both_runtimes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                root = Path(tmp) / runtime
                root.mkdir()
                result = self._run(runtime, root)
                self.assertEqual(result.returncode, 1)
                self.assertIn("missing", result.stderr)


class Manifest39MigrationParityTests(unittest.TestCase):
    def _semantic_report(self, report: dict, repo: Path) -> dict:
        """Normalize only the repo prefix so payload semantics can be compared.

        The raw manifest label is asserted separately: both runtimes should
        expose the same repository-relative path to callers.
        """
        copied = json.loads(json.dumps(report))
        prefix = f"{repo}/"
        for item in copied["results"]:
            if item["doc"].startswith(prefix):
                item["doc"] = item["doc"][len(prefix):]
        return copied

    def test_3_7_upgrades_directly_to_current_with_runtime_parity(self) -> None:
        reports = []
        snapshots = []
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    result = initialize(
                        runtime, repo, "spine",
                        audiences=("product-owners",), groups=("architecture",),
                        layout="standard",
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    manifest_path = repo / ".docforge" / "manifest.json"
                    manifest = load_manifest(repo)
                    manifest["version"] = "3.7"
                    manifest["documents"] = []
                    scale_before = {
                        field: manifest["project"]["scale"][field]
                        for field in ("class", "layout", "decided_by")
                    }
                    manifest["project"]["scale"]["signals"] = {
                        "tracked_files": 1,
                        "source_files": 1,
                        "confirmed_profiles": 1,
                    }
                    profiles_before = manifest["project"]["profiles"]
                    groups_before = manifest["project"]["groups"]
                    manifest_path.write_text(
                        json.dumps(manifest, indent=2) + "\n", encoding="utf-8",
                    )

                    migrated = run(
                        runtime, "migrate_metadata", "--repo", str(repo), "--report",
                    )
                    self.assertEqual(
                        migrated.returncode, 0, migrated.stderr + migrated.stdout,
                    )
                    reports.append(self._semantic_report(json.loads(migrated.stdout), repo))
                    current = load_manifest(repo)
                    self.assertEqual(current["version"], MANIFEST_VERSION)
                    self.assertEqual(current["project"]["profiles"], profiles_before)
                    self.assertEqual(current["project"]["groups"], groups_before)
                    self.assertEqual(
                        {
                            field: current["project"]["scale"][field]
                            for field in ("class", "layout", "decided_by")
                        },
                        scale_before,
                    )
                    self.assertTrue({"declared_dependencies", "flow_candidates"} <= set(
                        current["project"]["scale"]["signals"]
                    ))
                    snapshots.append({
                        "version": current["version"],
                        "profiles": current["project"]["profiles"],
                        "groups": current["project"]["groups"],
                        "scale": {
                            field: current["project"]["scale"][field]
                            for field in ("class", "layout", "decided_by", "signals")
                        },
                    })

        self.assertEqual(reports[0], reports[1])
        self.assertEqual(snapshots[0], snapshots[1])


    def test_metadata_migration_merges_flow_index_and_backfills_standard_layout(self) -> None:
        """A bare metadata migration leaves every artifact at the newest
        schema: the current manifest version, and the newest flow ledger. A legacy manifest with
        no scale record gets layout `standard` with `decided_by: "migration"`
        (never a silent compact fold), recording what detection would have
        said in `detected_layout`."""
        snapshots = []
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    result = initialize(runtime, repo, "spine", layout="standard")
                    self.assertEqual(result.returncode, 0, result.stderr)
                    manifest_path = repo / ".docforge" / "manifest.json"
                    manifest = load_manifest(repo)
                    manifest["version"] = "3.6"
                    manifest["project"].pop("scale", None)
                    manifest["documents"] = []
                    manifest_path.write_text(
                        json.dumps(manifest, indent=2) + "\n", encoding="utf-8",
                    )

                    flow_index_path = repo / ".docforge" / "flow-index.json"
                    flow_index_body = {
                        "version": "1.1",
                        "generated_at": "2026-07-29T00:00:00+00:00",
                        "project": "fixture",
                        "sources": ["fixture"],
                        "providers": ["gitnexus"],
                        "summary": {
                            "total": 1, "main": 1, "deferred": 0, "placeholder": 0,
                            "documented": 1, "skipped": 0, "confirmed": 0,
                        },
                        "flows": [{
                            "id": "flow-checkout", "name": "Checkout", "display_name": "Checkout",
                            "slug": "checkout", "family": None, "doc_role": "standalone",
                            "composed_into": None, "doc_path": "docs/flows/checkout.md",
                            "entry_ref": {
                                "kind": "http", "signature": "POST /checkout",
                                "filePath": "src/checkout.py", "symbol": "checkout",
                            },
                            "area": "Checkout",
                            "evidence": [{"provider": "gitnexus", "artifact": "fixture", "nodeId": "x"}],
                            "confidence": "candidate",
                            "reach": {"steps": 3, "boundaries": 1, "churn": 0},
                            "rank": 500, "priority": "main", "status": "documented",
                            "summary": "Charges the card and records the order.",
                            "written_at": "2026-07-29T00:00:00+00:00",
                        }],
                    }
                    flow_index_path.write_text(
                        json.dumps(flow_index_body, indent=2) + "\n", encoding="utf-8",
                    )

                    # Dry run plans the flow-index upgrade without writing it.
                    dry = run(runtime, "migrate_metadata", "--repo", str(repo), "--dry-run")
                    self.assertEqual(dry.returncode, 0, dry.stderr)
                    dry_report = json.loads(dry.stdout)
                    dry_docs = {item["doc"].split(f"{repo}/")[-1] for item in dry_report["results"]}
                    self.assertIn(".docforge/flow-index.json", dry_docs)
                    self.assertEqual(
                        json.loads(flow_index_path.read_text(encoding="utf-8"))["version"],
                        "1.1",
                        "dry-run must not mutate the flow index",
                    )

                    migrated = run(runtime, "migrate_metadata", "--repo", str(repo), "--report")
                    self.assertEqual(migrated.returncode, 0, migrated.stderr + migrated.stdout)
                    current = load_manifest(repo)
                    self.assertEqual(current["version"], MANIFEST_VERSION)
                    scale = current["project"]["scale"]
                    self.assertEqual(scale["layout"], "standard")
                    self.assertEqual(scale["decided_by"], "migration")
                    self.assertEqual(scale["detected_layout"], "compact")
                    upgraded_flow = json.loads(flow_index_path.read_text(encoding="utf-8"))
                    self.assertEqual(upgraded_flow["version"], "1.4")
                    self.assertEqual(upgraded_flow["summary"]["written"], 1)
                    self.assertEqual(
                        upgraded_flow["flows"][0]["summary"],
                        "Charges the card and records the order.",
                    )

                    # Idempotent: a second run reports no flow-index work.
                    again = run(runtime, "migrate_metadata", "--repo", str(repo), "--report")
                    self.assertEqual(again.returncode, 0, again.stderr)
                    again_report = json.loads(again.stdout)
                    again_docs = {item["doc"].split(f"{repo}/")[-1] for item in again_report["results"]}
                    self.assertNotIn(".docforge/flow-index.json", again_docs)

                    snapshots.append({
                        "scale": {
                            field: scale[field]
                            for field in ("class", "layout", "decided_by", "detected_layout", "signals")
                        },
                        "flow_index": upgraded_flow,
                    })

        self.assertEqual(snapshots[0], snapshots[1])


class AgentOutputMigrationTests(unittest.TestCase):
    """Manifest 3.11 strips the agent outputs Docforge 2.28 removed. Every
    older manifest that still carries them must load without error, and the
    user's own agent files must never be touched, tracked, or reported."""

    AGENT_FILES = {
        "AGENTS.md": "# Kernel\n\nHand-tuned by the team.\n",
        "CLAUDE.md": "@AGENTS.md\n",
        ".cursor/rules/agents.mdc": "---\nalwaysApply: true\n---\nRules.\n",
    }

    def _agent_row(self, doc_id: str, path: str, status: str, origins: list[dict]) -> dict:
        return {
            "id": doc_id,
            "title": doc_id,
            "type": doc_id.replace("_", "-"),
            "path": path,
            "group": "agent-context",
            "selection": {"origins": origins, "evidence": []},
            "status": status,
            "requires": ["code_graph"],
            "provenance_mode": "manifest",
            "presentation": {
                "primary_audience": "coding-agents",
                "code": "task-focused",
                "related_docs": "none",
                "repository_paths": "actionable-only",
                "source_evidence": "provenance-only",
            },
            "audit": None,
        }

    def _seed_310(self, runtime: str, repo: Path, groups: list[str]) -> Path:
        result = initialize(
            runtime, repo, "spine", groups=("architecture",), layout="standard",
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest_path = repo / ".docforge" / "manifest.json"
        manifest = load_manifest(repo)
        manifest["version"] = "3.10"
        if groups:
            manifest["project"]["groups"] = groups
        else:
            manifest["project"].pop("groups", None)
        manifest["project"]["profiles"]["audiences"].append("coding-agents")
        manifest["project"]["profiles"]["vendors"] = ["codex", "cursor"]

        source = repo / "src" / "app.py"
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text("print('app')\n", encoding="utf-8")
        human = next(doc for doc in manifest["documents"] if doc["id"] == "arch_high_level")
        human["status"] = "generated"
        human["selection"]["origins"].append({"kind": "audience", "id": "coding-agents"})
        human["provenance"] = provenance(
            doc_id=human["id"], path=human["path"], tier="spine",
            target_depth="working", section_id="system-in-context",
            source_path="src/app.py", source_blob=blob_hash(source.read_bytes()),
        )
        write_written_doc(repo, human, "# High level\n\nBody.\n")

        audience = [{"kind": "audience", "id": "coding-agents"}]
        manifest["documents"] = [
            human,
            self._agent_row("agents_kernel", "AGENTS.md", "complete", audience),
            self._agent_row("claude_shim", "CLAUDE.md", "generated", audience),
            self._agent_row(
                "vendor_cursor", ".cursor/rules/agents.mdc", "generated",
                [*audience, {"kind": "vendor", "id": "cursor"}],
            ),
            # Planned and never written: dropped, and nothing to leave on disk.
            self._agent_row("agents_architecture", "docs/agents/architecture.md", "planned", audience),
        ]
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        for rel, body in self.AGENT_FILES.items():
            target = repo / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(body, encoding="utf-8")
        return manifest_path

    def _snapshot(self, repo: Path) -> dict:
        manifest = load_manifest(repo)
        return {
            "version": manifest["version"],
            "profiles": manifest["project"]["profiles"],
            "groups": manifest["project"].get("groups"),
            "unmanaged": sorted(item["path"] for item in manifest["project"]["unmanaged_docs"]),
            "documents": {
                doc["id"]: doc["selection"]["origins"] for doc in manifest["documents"]
            },
        }

    def test_strips_audience_vendors_group_and_agent_rows_with_parity(self) -> None:
        snapshots = []
        reports = []
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    manifest_path = self._seed_310(runtime, repo, ["architecture", "agent-context"])

                    dry = run(runtime, "migrate_metadata", "--repo", str(repo), "--dry-run")
                    self.assertEqual(dry.returncode, 0, dry.stderr + dry.stdout)
                    self.assertEqual(load_manifest(repo)["version"], "3.10")

                    migrated = run(runtime, "migrate_metadata", "--repo", str(repo), "--report")
                    self.assertEqual(migrated.returncode, 0, migrated.stderr + migrated.stdout)
                    report = json.loads(migrated.stdout)
                    self.assertTrue(report["changed"])
                    by_doc = {}
                    for item in report["results"]:
                        by_doc.setdefault(item["doc"], []).append(item["action"])
                    for rel in ("AGENTS.md", "CLAUDE.md", ".cursor/rules/agents.mdc"):
                        self.assertEqual(by_doc[rel], ["migrate"], rel)
                    self.assertEqual(by_doc["docs/agents/architecture.md"], ["migrate"])

                    current = load_manifest(repo)
                    self.assertEqual(current["version"], MANIFEST_VERSION)
                    profiles = current["project"]["profiles"]
                    self.assertNotIn("coding-agents", profiles["audiences"])
                    self.assertNotIn("vendors", profiles)
                    self.assertEqual(current["project"]["groups"], ["architecture"])
                    self.assertNotIn("agent_context", current["project"])
                    self.assertEqual([doc["id"] for doc in current["documents"]], ["arch_high_level"])
                    self.assertEqual(
                        current["documents"][0]["selection"]["origins"],
                        [{"kind": "tier", "id": "spine"}],
                    )
                    self.assertNotIn("coding-agents", manifest_path.read_text(encoding="utf-8"))

                    # The user's agent files stay byte-for-byte and are not recorded.
                    for rel, body in self.AGENT_FILES.items():
                        self.assertEqual((repo / rel).read_text(encoding="utf-8"), body, rel)
                    snapshot = self._snapshot(repo)
                    self.assertEqual(snapshot["unmanaged"], [])

                    # Idempotent: a second run strips nothing more.
                    again = run(runtime, "migrate_metadata", "--repo", str(repo), "--report")
                    self.assertEqual(again.returncode, 0, again.stderr + again.stdout)
                    self.assertNotIn(
                        "unmanaged", [item["action"] for item in json.loads(again.stdout)["results"]]
                    )
                    self.assertEqual(self._snapshot(repo), snapshot)

                    snapshots.append(snapshot)
                    reports.append(sorted(
                        (item["doc"], item["action"], item["detail"])
                        for item in report["results"]
                        if item["doc"] in by_doc and "agent output" in item["detail"]
                    ))
        self.assertEqual(snapshots[0], snapshots[1])
        self.assertEqual(reports[0], reports[1])

    def test_plain_run_never_lists_agent_files_left_on_disk(self) -> None:
        outputs = {}
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    self._seed_310(runtime, repo, [])
                    result = run(runtime, "migrate_metadata", "--repo", str(repo))
                    self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
                    self.assertNotIn("UNMANAGED", result.stdout)
                    for rel in self.AGENT_FILES:
                        self.assertNotIn(rel, result.stdout)
                    lines = result.stdout.splitlines()
                    for rel, body in self.AGENT_FILES.items():
                        self.assertEqual((repo / rel).read_text(encoding="utf-8"), body, rel)
                    # An empty scope stays empty: no group is added or removed.
                    self.assertNotIn("groups", load_manifest(repo)["project"])
                    outputs[runtime] = lines
        self.assertEqual(outputs["py"], outputs["js"])

    def test_agent_files_on_disk_are_ignored_by_migration_audit_and_scan(self) -> None:
        passage = (
            "Receipts enter through the HTTP surface and are finished by the queue "
            "consumers, which own every slow step and retry each failed extraction."
        )
        on_disk = {
            **self.AGENT_FILES,
            "docs/agents.md": "# Agents\n\n" + passage + "\n",
            "docs/agents/architecture.md": "# Architecture\n\n" + passage + "\n",
            "docs/agents/x.md": "# X\n\n" + passage + "\n",
        }
        seen = {}
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    self._seed_310(runtime, repo, ["architecture"])
                    for rel, body in on_disk.items():
                        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
                        (repo / rel).write_text(body, encoding="utf-8")
                    before = {rel: (repo / rel).read_bytes() for rel in on_disk}

                    migrated = run(runtime, "migrate_metadata", "--repo", str(repo))
                    self.assertNotIn("UNMANAGED", migrated.stdout)
                    self.assertEqual(load_manifest(repo)["project"]["unmanaged_docs"], [])
                    for rel, data in before.items():
                        self.assertEqual((repo / rel).read_bytes(), data, rel)

                    manifest_path = repo / ".docforge" / "manifest.json"
                    audit = run(
                        runtime, "scaffold_docs", "--repo", str(repo),
                        "--manifest", str(manifest_path), "--audit",
                    )
                    scan = run(runtime, "dashboard", "scan", "--repo", str(repo), "--json")
                    untracked = [
                        problem["detail"] for problem in json.loads(scan.stdout)["problems"]
                        if problem["kind"] == "untracked"
                    ]
                    for rel in on_disk:
                        self.assertNotIn(rel, audit.stdout, rel)
                        self.assertNotIn(rel, untracked, rel)
                    self.assertNotIn("DUPLICATE-CONTENT", audit.stdout)

                    # Unmanaged triage never takes them: no record, no archive move.
                    for action in ("add", "archive"):
                        refused = run(
                            runtime, "manage_manifest", "unmanaged", "--repo", str(repo),
                            "--action", action, "--path", "docs/agents/x.md",
                        )
                        self.assertEqual(refused.returncode, 2, refused.stdout)
                        self.assertIn("legacy agent file", refused.stderr)
                    self.assertEqual(load_manifest(repo)["project"]["unmanaged_docs"], [])
                    for rel, data in before.items():
                        self.assertEqual((repo / rel).read_bytes(), data, rel)
                    seen[runtime] = (migrated.returncode, audit.returncode, refused.stderr.strip())
        self.assertEqual(seen["py"], seen["js"])

    def test_agents_only_scope_stops_without_widening_or_writing(self) -> None:
        errors = {}
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    manifest_path = self._seed_310(runtime, repo, ["agent-context"])
                    before = manifest_path.read_bytes()
                    for extra in ((), ("--dry-run",)):
                        result = run(runtime, "migrate_metadata", "--repo", str(repo), *extra)
                        self.assertEqual(result.returncode, 2, result.stdout)
                        self.assertIn("agent-context only", result.stderr)
                        self.assertIn("will not widen the scope to every group", result.stderr)
                        self.assertEqual(manifest_path.read_bytes(), before)
                    for rel, body in self.AGENT_FILES.items():
                        self.assertEqual((repo / rel).read_text(encoding="utf-8"), body, rel)
                    errors[runtime] = result.stderr.strip()
        self.assertEqual(errors["py"], errors["js"])


if __name__ == "__main__":
    raise SystemExit(unittest.main())
