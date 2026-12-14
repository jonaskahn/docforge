"""The writer fact ledger: one host per fact class, every other doc links."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from _support import initialize, run

LEDGER = Path(".docforge/fact-ledger.json")
CAPABILITIES = "The product's main capabilities, stated as outcomes"
QUICK_START = "The shortest verified path to one first result (the quick-start command block)"
CONSTRAINTS = "A bound imposed from outside, immovable"
ROUTER_TYPES = {
    "folder-index", "docs-index", "portfolio-index", "portfolio-decisions-index",
    "ba-index", "po-index", "decision-index", "flow-index",
}


def fact(ledger: dict, name: str) -> dict:
    matches = [row for row in ledger["facts"] if row["fact"] == name]
    if len(matches) != 1:
        raise AssertionError(f"expected one fact row {name!r}, found {len(matches)}")
    return matches[0]


def build_ledger(runtime: str, repo: Path, *extra: str):
    return run(runtime, "manage_manifest", "fact-ledger", "--repo", str(repo), *extra)


class FactLedgerTests(unittest.TestCase):
    def test_owner_hosts_and_contested_documents_link(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            outputs = {}
            for runtime in ("py", "js"):
                repo = Path(tmp) / runtime
                repo.mkdir()
                self.assertEqual(initialize(runtime, repo, "diligence").returncode, 0)
                result = build_ledger(runtime, repo)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("wrote .docforge/fact-ledger.json:", result.stdout)
                outputs[runtime] = (result.stdout, (repo / LEDGER).read_text(encoding="utf-8"))
            # Byte parity: one ledger, whichever runtime the orchestrator runs.
            self.assertEqual(outputs["py"], outputs["js"])

            repo = Path(tmp) / "py"
            ledger = json.loads((repo / LEDGER).read_text(encoding="utf-8"))
            manifest = json.loads((repo / ".docforge/manifest.json").read_text(encoding="utf-8"))
            capabilities = fact(ledger, CAPABILITIES)
            self.assertEqual(capabilities["host"], "product_overview")
            self.assertEqual(capabilities["host_role"], "owner")
            self.assertEqual(capabilities["host_targets"], [{"path": "docs/product/overview.md", "section": None}])
            # The owner states it; the high-level architecture links to it.
            owns = [row["fact"] for row in ledger["documents"]["product_overview"]["owns"]]
            self.assertIn(CAPABILITIES, owns)
            links = {row["fact"]: row for row in ledger["documents"]["arch_high_level"]["links_to"]}
            self.assertEqual(links[CAPABILITIES]["targets"], [{"path": "docs/product/overview.md", "section": None}])
            self.assertNotIn(CAPABILITIES, [row["fact"] for row in ledger["documents"]["arch_high_level"]["owns"]])

            # No quick start is selected without an api/library shape, so its
            # fallback hosts the fact and nobody else states it.
            quick_start = fact(ledger, QUICK_START)
            self.assertFalse(quick_start["owner"]["selected"])
            self.assertEqual(quick_start["host"], "setup_guide")
            self.assertEqual(quick_start["host_role"], "fallback")
            self.assertNotIn("setup_guide", quick_start["linked_from"])

            # One host per fact: a fact is owned by the documents of exactly one type.
            for row in ledger["facts"]:
                owners = [doc_id for doc_id, entry in ledger["documents"].items()
                          if any(owned["fact"] == row["fact"] for owned in entry["owns"])]
                for doc_id in owners:
                    self.assertNotIn(row["fact"], [link["fact"] for link in ledger["documents"][doc_id]["links_to"]])

            # Routers own one sentence and a table: they link no fact.
            for doc in manifest["documents"]:
                if doc["type"] in ROUTER_TYPES:
                    self.assertEqual(ledger["documents"][doc["id"]]["links_to"], [], doc["id"])

    def test_fallback_hosts_when_owner_is_not_selected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    self.assertEqual(initialize(runtime, repo, "diligence").returncode, 0)
                    manifest_file = repo / ".docforge/manifest.json"
                    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
                    for doc in manifest["documents"]:
                        if doc["id"] == "product_overview":
                            doc["status"] = "skipped"
                    manifest_file.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
                    result = build_ledger(runtime, repo, "--document", "arch_high_level")
                    self.assertEqual(result.returncode, 0, result.stderr)
                    card = json.loads(result.stdout)
                    self.assertEqual(card["id"], "arch_high_level")
                    self.assertIn({"fact": CAPABILITIES, "as": "fallback", "section": None}, card["owns"])
                    ledger = json.loads((repo / LEDGER).read_text(encoding="utf-8"))
                    self.assertNotIn("product_overview", ledger["documents"])
                    capabilities = fact(ledger, CAPABILITIES)
                    self.assertEqual(capabilities["host"], "arch_high_level")
                    self.assertEqual(capabilities["host_role"], "fallback")
                    unknown = build_ledger(runtime, repo, "--document", "product_overview")
                    self.assertEqual(unknown.returncode, 2)

    def test_compact_members_are_sections_of_their_host(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            for runtime in ("py", "js"):
                with self.subTest(runtime=runtime):
                    repo = Path(tmp) / runtime
                    repo.mkdir()
                    self.assertEqual(initialize(runtime, repo, "diligence", layout="compact").returncode, 0)
                    result = build_ledger(runtime, repo)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    ledger = json.loads((repo / LEDGER).read_text(encoding="utf-8"))
                    constraints = fact(ledger, CONSTRAINTS)
                    self.assertEqual(
                        constraints["host_targets"],
                        [{"path": "docs/architecture.md", "section": "architecture_constraints"}],
                    )
                    owns = ledger["documents"]["architecture_compact"]["owns"]
                    self.assertIn({"fact": CONSTRAINTS, "as": "owner", "section": "architecture_constraints"}, owns)
                    capabilities = fact(ledger, CAPABILITIES)
                    self.assertEqual(
                        capabilities["host_targets"],
                        [{"path": "docs/product.md", "section": "product_overview"}],
                    )
                    # The architecture host's high-level section links the
                    # product section rather than restating the capabilities.
                    links = [link["fact"] for link in ledger["documents"]["architecture_compact"]["links_to"]]
                    self.assertIn(CAPABILITIES, links)


if __name__ == "__main__":
    unittest.main()
