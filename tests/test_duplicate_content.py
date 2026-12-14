"""`scaffold_docs --audit` duplicate-content: one fact, written in two docs."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from _support import blob_hash, provenance, run, write_written_doc

PASSAGE = (
    "Receipts enter through the HTTP surface and are finished by the queue "
    "consumers, which own every slow step and retry each failed extraction "
    "with backoff until the receipt is stored."
)
# The same fact with its last words changed: one trailing shingle differs.
NEAR_PASSAGE = (
    "Receipts enter through the HTTP surface and are finished by the queue "
    "consumers, which own every slow step and retry each failed extraction "
    "with backoff until the receipt is durable."
)
# Shares its first half with PASSAGE, then diverges.
HALF_PASSAGE = (
    "Receipts enter through the HTTP surface and are finished by the queue "
    "workers that a separate scheduler starts every night when exports run "
    "against the accounting system."
)
SHORT = "Receipts enter through the HTTP surface first."


class DuplicateContentAuditTests(unittest.TestCase):
    def _fixture(
        self, repo: Path, high: str, low: str, readme: str | None = None, agent: str | None = None,
    ) -> Path:
        """Two written, mutually linked architecture siblings with the given
        extra bodies, and optionally a written section README (a router)."""
        source = repo / "source.txt"
        source.write_text("arch\n", encoding="utf-8")

        def doc(doc_id: str, doc_type: str, path: str, order: int, section: str) -> dict:
            return {
                "id": doc_id, "type": doc_type, "path": path,
                "group": "architecture",
                "selection": {"origins": [], "evidence": []},
                "status": "complete", "requires": [],
                "scaffold_template": "architecture-high-level.md",
                "instruction_file": None, "target_depth": "deep-dive",
                "write_order": order, "provenance_mode": "sections",
                "audit_profile": "architecture", "dominant_form": None,
                "provenance": provenance(
                    doc_id=doc_id, path=path, tier="spine",
                    target_depth="deep-dive", section_id=section,
                    source_path="source.txt",
                    source_blob=blob_hash(source.read_bytes()),
                ),
                "audit": None,
            }

        documents = [
            doc("arch_high_level", "arch-high-level", "docs/architecture/high-level.md", 10, "coverage"),
            doc("arch_low_level", "arch-low-level", "docs/architecture/low-level.md", 11, "coverage"),
        ]
        write_written_doc(repo, documents[0], "# Coverage\n\nSee [low-level](low-level.md).\n\n" + high)
        write_written_doc(repo, documents[1], "# Coverage\n\nSee [high-level](high-level.md).\n\n" + low)
        if readme is not None:
            router = doc("architecture_index", "folder-index", "docs/architecture/README.md", 12, "architecture")
            documents.append(router)
            write_written_doc(
                repo, router,
                "# Architecture\n\n" + readme + "\n\n| Document | Answers |\n|---|---|\n"
                "| [High level](high-level.md) | How it fits together. |\n"
                "| [Low level](low-level.md) | What is inside each block. |\n",
            )
        if agent is not None:
            # A legacy agent row an unmigrated manifest may still hold.
            legacy = doc("agents_architecture", "arch-low-level", "docs/agents/architecture.md", 13, "coverage")
            documents.append(legacy)
            write_written_doc(repo, legacy, "# Coverage\n\n" + agent)
        manifest = {
            "version": "3.10",
            "generated_at": "2026-08-01T00:00:00+00:00",
            "project": {
                "name": "fixture", "root": str(repo), "tier": "spine",
                "provenance_storage": "json",
                "profiles": {"shapes": [], "platforms": [], "frameworks": [],
                             "concerns": [], "audiences": []},
            },
            "discovery": [], "documents": documents, "metadata": {},
        }
        manifest_path = repo / ".docforge" / "manifest.json"
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        return manifest_path

    def _audit_both(self, high: str, low: str, readme: str | None = None, agent: str | None = None):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            manifest_path = self._fixture(repo, high, low, readme, agent)
            outputs = [
                run(runtime, "scaffold_docs", "--repo", str(repo), "--manifest", str(manifest_path), "--audit")
                for runtime in ("py", "js")
            ]
        self.assertEqual(outputs[0].returncode, outputs[1].returncode)
        self.assertEqual(outputs[0].stdout, outputs[1].stdout)
        return outputs[0]

    def assert_flagged(self, result) -> None:
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("DUPLICATE-CONTENT (1)", result.stdout)
        self.assertIn(
            "docs/architecture/high-level.md <-> docs/architecture/low-level.md: 1 near-identical passage(s)",
            result.stdout,
        )

    def assert_clean(self, result) -> None:
        self.assertNotIn("DUPLICATE-CONTENT", result.stdout)
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_identical_paragraph_blocks_the_gate(self) -> None:
        result = self._audit_both(PASSAGE + "\n", PASSAGE + "\n")
        self.assert_flagged(result)
        self.assertIn('e.g. "receipts enter through the http surface and are finished by ..."', result.stdout)

    def test_near_identical_passage_at_threshold_is_flagged(self) -> None:
        self.assert_flagged(self._audit_both(PASSAGE + "\n", NEAR_PASSAGE + "\n"))

    def test_links_and_markup_do_not_hide_a_restated_fact(self) -> None:
        linked = PASSAGE.replace("queue consumers", "[queue consumers](low-level.md#consumers)")
        # A list item in one document and a table row in the other.
        self.assert_flagged(self._audit_both(f"- {linked}\n", f"| Flow | {PASSAGE} |\n|---|---|\n"))

    def test_below_threshold_is_not_flagged(self) -> None:
        self.assert_clean(self._audit_both(PASSAGE + "\n", HALF_PASSAGE + "\n"))

    def test_short_lines_headings_code_and_comments_are_skipped(self) -> None:
        shared = (
            f"{SHORT}\n\n## {PASSAGE}\n\n```text\n{PASSAGE}\n```\n\n<!-- {PASSAGE} -->\n\n"
            "[Receipts enter through the HTTP surface and are finished by the queue](high-level.md) "
            "[consumers which own every slow step and retry each failed extraction](low-level.md)\n"
        )
        self.assert_clean(self._audit_both(shared, shared))

    def test_routers_are_never_compared(self) -> None:
        self.assert_clean(self._audit_both(PASSAGE + "\n", "Nothing shared here.\n", readme=PASSAGE))

    def test_legacy_agent_files_are_never_compared(self) -> None:
        result = self._audit_both(PASSAGE + "\n", "Nothing shared here.\n", agent=PASSAGE + "\n")
        self.assertNotIn("DUPLICATE-CONTENT", result.stdout)
        self.assertNotIn("docs/agents/architecture.md <->", result.stdout)


if __name__ == "__main__":
    unittest.main()
